/**
 * src/services/api/enterprise-onboarding-client.ts
 * Client BFF Thin-Client per TASK-013 (FLOW-1C Enterprise Bunker Onboarding, KYB, SAML/KMS & RBAC - Tier 3):
 * - Verifica KYB societaria (REA, UBO, visura camerale) e inizializzazione enclave Silo 2 Bunker KMS
 * - Federazione SAML 2.0 / Okta / Microsoft Entra ID, FIDO2 e mTLS lato server (marcato SIMULATED_LOCAL_PREVIEW in dev)
 * - Parsing censimento organico CSV con flag consenso optInResearchWarehouse (Silo 3)
 * - Matrice permessi RBAC a 9 ruoli con segregazione ermetica EMR (GDPR Art. 9)
 * - Registro Audit WORM immutabile firmato SHA-256
 *
 * Conforme a ADR-01, ADR-02, ADR-04, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import { SILO2_CLUB_BUNKER } from '../../types/tier';
import { parseDelimitedLine } from '../../parser/file-readers';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
  type EngineExecutionSource,
} from './contracts';
import {
  computeElapsedLatencyMs,
  generateUuidV4,
  nowMs,
} from './engine-adapter';
import {
  AUTH_SCHEME_BEARER,
  DEFAULT_API_TIMEOUT_MS,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type FetchLike,
} from './http-engine-adapter';
import { getApiAuthCallbacks } from './auth-context-registry';
import { CLOUD_BACKEND_FLAG_ENABLED, readApiEnvironment } from './api-client';
import { computeAuditSha256Hex } from './onboarding-client';

// ============================================================================
// COSTANTI ENDPOINT, RUOLI ORGANIGRAMMA, KMS & CODICI ERRORE (REGOLA 02)
// ============================================================================

/** Endpoint REST Enterprise per verifica KYB societaria (REA, UBO, Visura) */
export const ENDPOINT_ENTERPRISE_KYB_VERIFY = `${API_BASE_PATH}/enterprise/kyb-verify`;

/** Endpoint REST Enterprise per provisioning Silo 2 KMS, censimento organico e RBAC */
export const ENDPOINT_ENTERPRISE_BUNKER_PROVISION = `${API_BASE_PATH}/enterprise/bunker/provision`;

/** Tag esplicito richiesto da ADR-04 / TASK-013 per anteprime SAML/FIDO2/KMS/mTLS locali */
export const ENTERPRISE_PREVIEW_TAG = 'SIMULATED_LOCAL_PREVIEW' as const;

/** Tag server-verified in produzione dietro API Gateway + mTLS */
export const ENTERPRISE_PROD_TAG = 'SERVER_VERIFIED_PRODUCTION' as const;

/** Organigramma canonico completo del club (staff tecnico, sanitario, analitico, admin, atleti) */
export const CLUB_ORGANIGRAM_ROLES = Object.freeze([
  'HEAD_COACH',
  'STRENGTH_CONDITIONING_HEAD',
  'CLUB_DOCTOR',
  'CLUB_PHYSIOTHERAPIST',
  'TACTICAL_MATCH_ANALYST',
  'DATA_SCIENTIST',
  'NUTRITIONIST',
  'ADMIN',
  'PLAYER',
] as const);

/** Sottoinsieme esclusivo dei ruoli sanitari autorizzati alla Cartella Clinica EMR (GDPR Art. 9) */
export const CLINICAL_CLUB_ROLES = Object.freeze([
  'CLUB_DOCTOR',
  'CLUB_PHYSIOTHERAPIST',
  'NUTRITIONIST',
] as const);

/** Provider SAML 2.0 Enterprise supportati */
export const SAML_PROVIDERS = Object.freeze([
  'OKTA',
  'MICROSOFT_ENTRA_ID',
  'CUSTOM_SAML2',
] as const);

/** Codici di errore normalizzati FLOW-1C */
export const ENTERPRISE_ERROR_KYB_REJECTED = 'ERR_KYB_REJECTED';
export const ENTERPRISE_ERROR_EMR_SEGREGATION = 'ERR_EMR_SEGREGATION_VIOLATION';
export const ENTERPRISE_ERROR_EMPTY_CENSUS = 'ERR_EMPTY_CENSUS';
export const ENTERPRISE_ERROR_INVALID_SAML = 'ERR_BAD_SAML_ASSERT';

const REA_NUMBER_REGEX = /^[A-Z]{2}-?\d{5,8}$/;
const HTTPS_URL_REGEX = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
const KMS_RESOURCE_PREFIX =
  'projects/t7-enterprise/locations/europe-west1/keyRings/club-vaults/cryptoKeys';
const KMS_ALGORITHM_LABEL = 'AES-256-GCM' as const;
const CLUB_TENANT_PREFIX = 'club_';
const CLUB_TENANT_SLICE = 8;
const TRUTHY_FLAG_SET: ReadonlySet<string> = new Set(['true', '1', 'si', 'yes']);

// ============================================================================
// TIPI E CONTRATTI DTO FLOW-1C (TIER 3 BUNKER KMS)
// ============================================================================

export type ClubOrganigramRole = (typeof CLUB_ORGANIGRAM_ROLES)[number];
export type SamlIdentityProvider = (typeof SAML_PROVIDERS)[number];
export type EnterpriseExecutionMode =
  | typeof ENTERPRISE_PREVIEW_TAG
  | typeof ENTERPRISE_PROD_TAG;

/** Richiesta di verifica KYB societaria e configurazione SAML/FIDO2/mTLS */
export interface EnterpriseKybRequest {
  readonly clubLegalName: string;
  readonly reaNumber: string;
  readonly uboFullName: string;
  readonly visuraCameraleRef: string;
  readonly samlProvider: SamlIdentityProvider;
  readonly ssoMetadataUrl: string;
  readonly requireFido2HardwareKey: boolean;
  readonly requireMtlsCertificate: boolean;
}

/** Esito verifica KYB societaria con chiave KMS dedicata e ricevuta WORM */
export interface EnterpriseKybResponse {
  readonly kybStatus: 'VERIFIED';
  readonly clubTenantId: string;
  readonly siloPartition: typeof SILO2_CLUB_BUNKER;
  readonly kmsKeyResourceName: string;
  readonly kmsAlgorithm: typeof KMS_ALGORITHM_LABEL;
  readonly wormAuditReceiptId: string;
  readonly executionMode: EnterpriseExecutionMode;
  readonly verifiedAtUtc: string;
}

/** Singolo membro dell'organico importato tramite censimento CSV/XLSX o inserimento manuale */
export interface RosterCensusMember {
  readonly id: string;
  readonly fullName: string;
  readonly corporateEmail: string;
  readonly role: ClubOrganigramRole;
  readonly squadGroup: string;
  readonly optInResearchWarehouse: boolean;
}

/** Riga permessi RBAC per uno specifico ruolo dell'organigramma societario */
export interface RbacRolePermissionRow {
  readonly role: ClubOrganigramRole;
  readonly canViewRtpAvailability: boolean;
  readonly canViewEmr: boolean;
  readonly canEditPrograms: boolean;
  readonly canViewTacticalVideo: boolean;
  readonly canExportResearchSilo3: boolean;
  readonly canManageClubAdmin: boolean;
}

/** Voce immutabile del registro di audit WORM di Silo 2 */
export interface WormAuditLogEntry {
  readonly id: string;
  readonly timestampUtc: string;
  readonly actorLabel: string;
  readonly action: string;
  readonly targetResource: string;
  readonly sha256Seal: string;
  readonly immutable: true;
}

/** Richiesta di provisioning Bunker Silo 2 con censimento organico e matrice RBAC */
export interface EnterpriseProvisionRequest {
  readonly clubTenantId: string;
  readonly kybReceiptId: string;
  readonly censusMembers: readonly RosterCensusMember[];
  readonly rbacMatrix: readonly RbacRolePermissionRow[];
}

/** Risposta di attivazione Bunker KMS e riepilogo censimento su Silo 2 */
export interface EnterpriseProvisionResponse {
  readonly bunkerStatus: 'BUNKER_MOUNTED';
  readonly clubTenantId: string;
  readonly siloPartition: typeof SILO2_CLUB_BUNKER;
  readonly kmsKeyResourceName: string;
  readonly registeredMembersCount: number;
  readonly researchOptInCount: number;
  readonly executionMode: EnterpriseExecutionMode;
  readonly wormAuditLogs: readonly WormAuditLogEntry[];
  readonly provisionedAtUtc: string;
}

/** Opzioni factory per createEnterpriseOnboardingClient */
export interface EnterpriseOnboardingClientOptions {
  readonly useCloudBackend?: boolean | string;
  readonly apiBaseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/** Contratto asincrono del client Enterprise Bunker Onboarding */
export interface EnterpriseOnboardingClient {
  readonly executionSource: EngineExecutionSource;
  verifyCorporateKyb(
    request: EnterpriseKybRequest
  ): Promise<EngineApiResponse<EnterpriseKybResponse>>;
  provisionBunkerAndRoster(
    request: EnterpriseProvisionRequest
  ): Promise<EngineApiResponse<EnterpriseProvisionResponse>>;
}

// ============================================================================
// HELPER PURI DI SEGREGAZIONE EMR, KYB, RBAC & PARSING CENSIMENTO CSV
// ============================================================================

/**
 * Stabilisce in modo deterministico se un ruolo societario appartiene allo staff sanitario
 * autorizzato alla consultazione delle cartelle cliniche EMR (GDPR Art. 9).
 *
 * @param role - Ruolo organigramma club
 * @returns true solo per CLUB_DOCTOR, CLUB_PHYSIOTHERAPIST e NUTRITIONIST
 */
export function isClinicalClubRole(role: ClubOrganigramRole): boolean {
  return CLINICAL_CLUB_ROLES.some((clinicalRole) => clinicalRole === role);
}

/**
 * Valida formalmente il numero REA camerale italiano (es. `MI-2145902` o `TO1182940`).
 *
 * @param rea - Numero REA inserito in fase KYB
 * @returns true se conforme al formato REA provinciale + numero progressivo
 */
export function isValidReaNumber(rea: string): boolean {
  if (typeof rea !== 'string') {
    return false;
  }
  return REA_NUMBER_REGEX.test(rea.trim().toUpperCase());
}

/**
 * Genera la matrice predefinita di permessi RBAC per tutti i 9 ruoli dell'organigramma,
 * applicando segregazione ermetica dei referti EMR verso i ruoli non sanitari.
 *
 * @returns Matrice RBAC iniziale immutabile (copia sicura modificabile dai controllori)
 */
export function createDefaultRbacMatrix(): readonly RbacRolePermissionRow[] {
  return CLUB_ORGANIGRAM_ROLES.map((role): RbacRolePermissionRow => {
    const clinical = isClinicalClubRole(role);
    return {
      role,
      canViewRtpAvailability: role !== 'PLAYER',
      canViewEmr: clinical,
      canEditPrograms:
        role === 'HEAD_COACH' ||
        role === 'STRENGTH_CONDITIONING_HEAD' ||
        role === 'CLUB_PHYSIOTHERAPIST',
      canViewTacticalVideo:
        role === 'HEAD_COACH' ||
        role === 'TACTICAL_MATCH_ANALYST' ||
        role === 'STRENGTH_CONDITIONING_HEAD',
      canExportResearchSilo3:
        role === 'DATA_SCIENTIST' ||
        role === 'CLUB_DOCTOR' ||
        role === 'STRENGTH_CONDITIONING_HEAD',
      canManageClubAdmin: role === 'ADMIN',
    };
  });
}

/**
 * Verifica in modo rigoroso che nessun ruolo non sanitario possieda `canViewEmr === true`.
 * Solleva un errore di sicurezza HTTP 403 (`ERR_EMR_SEGREGATION_VIOLATION`) in caso di violazione.
 *
 * @param matrix - Matrice RBAC configurata per il provisioning Bunker
 */
export function assertHermeticEmrSegregation(
  matrix: readonly RbacRolePermissionRow[]
): void {
  for (const row of matrix) {
    if (!isClinicalClubRole(row.role) && row.canViewEmr) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: `Segregazione ermetica GDPR Art. 9 violata: il ruolo ${row.role} non può accedere alla Cartella Clinica EMR.`,
        retryable: false,
        endpoint: ENDPOINT_ENTERPRISE_BUNKER_PROVISION,
        details: {
          internalCode: ENTERPRISE_ERROR_EMR_SEGREGATION,
          offendingRole: row.role,
        },
      });
    }
  }
}

/**
 * Normalizza un valore grezzo di ruolo importato da CSV/XLSX su uno dei 9 ruoli canonici.
 */
export function normalizeClubRoleInput(rawRole: string): ClubOrganigramRole {
  const normalized = rawRole.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const matched = CLUB_ORGANIGRAM_ROLES.find((role) => role === normalized);
  if (matched) {
    return matched;
  }
  if (normalized === 'MEDICO' || normalized === 'DOCTOR' || normalized === 'MEDICO_SOCIALE') {
    return 'CLUB_DOCTOR';
  }
  if (normalized === 'FISIO' || normalized === 'FISIOTERAPISTA' || normalized === 'PHYSIO') {
    return 'CLUB_PHYSIOTHERAPIST';
  }
  if (normalized === 'PREPARATORE' || normalized === 'S&C' || normalized === 'SC_COACH') {
    return 'STRENGTH_CONDITIONING_HEAD';
  }
  if (normalized === 'ALLENATORE' || normalized === 'COACH') {
    return 'HEAD_COACH';
  }
  if (normalized === 'ANALYST' || normalized === 'MATCH_ANALYST') {
    return 'TACTICAL_MATCH_ANALYST';
  }
  if (normalized === 'NUTRIZIONISTA' || normalized === 'DIETISTA') {
    return 'NUTRITIONIST';
  }
  if (normalized === 'RICERCATORE' || normalized === 'SCIENTIST') {
    return 'DATA_SCIENTIST';
  }
  if (normalized === 'DIRIGENTE' || normalized === 'AMMINISTRATORE') {
    return 'ADMIN';
  }
  return 'PLAYER';
}

/**
 * Parsifica un testo CSV di censimento organico riutilizzando `parseDelimitedLine` da `src/parser/`.
 * Attese colonne: `fullName,corporateEmail,role,squadGroup,optInResearchWarehouse`
 * (con supporto opzionale per riga intestazione).
 *
 * @param csvText - Contenuto CSV delimitato da `,`, `;` o tab
 * @returns Array tipizzato di `RosterCensusMember` pronto per revisione e invio
 */
export function parseRosterCensusCsv(csvText: string): RosterCensusMember[] {
  if (typeof csvText !== 'string' || csvText.trim().length === 0) {
    return [];
  }

  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const members: RosterCensusMember[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const cols = parseDelimitedLine(lines[i]);
    if (cols.length < 2) {
      continue;
    }

    const firstColLower = cols[0].toLowerCase();
    const secondColLower = cols[1].toLowerCase();
    if (
      i === 0 &&
      (firstColLower.includes('name') ||
        firstColLower.includes('nome') ||
        secondColLower.includes('email'))
    ) {
      continue;
    }

    const fullName = cols[0].trim();
    const corporateEmail = cols[1].trim();
    const role = normalizeClubRoleInput(cols[2] ?? 'PLAYER');
    const squadGroup = (cols[3] ?? 'Prima Squadra').trim() || 'Prima Squadra';
    const rawOptIn = (cols[4] ?? 'false').trim().toLowerCase();
    const optInResearchWarehouse = TRUTHY_FLAG_SET.has(rawOptIn);

    if (fullName.length === 0 || corporateEmail.length === 0) {
      continue;
    }

    members.push({
      id: `mem_${i + 1}_${generateUuidV4().slice(0, 6)}`,
      fullName,
      corporateEmail,
      role,
      squadGroup,
      optInResearchWarehouse,
    });
  }

  return members;
}

function slugifyTenantName(clubLegalName: string): string {
  const clean = clubLegalName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  const suffix = generateUuidV4().slice(0, CLUB_TENANT_SLICE);
  return `${CLUB_TENANT_PREFIX}${clean || 'enterprise'}_${suffix}`;
}

function joinGatewayUrl(baseUrl: string, endpoint: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${cleanBase}${cleanEndpoint}`;
}

async function readHttpErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === 'object' && parsed !== null && 'message' in parsed) {
      const candidate = (parsed as { message?: unknown }).message;
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }
  } catch {
    // Ignora errori JSON e usa messaggio default
  }
  return fallback;
}

// ============================================================================
// IMPLEMENTAZIONI SIMULATED_LOCAL_PREVIEW & CLOUD HTTP (SILO 2 BUNKER)
// ============================================================================

/**
 * Simulazione locale dev conforme ad ADR-04: ogni risposta espone `executionMode = 'SIMULATED_LOCAL_PREVIEW'`.
 * Applica gli stessi controlli di KYB societaria e segregazione ermetica EMR del server.
 */
export class LocalEnterpriseOnboardingSimulationClient implements EnterpriseOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_LOCAL;

  /**
   * Simula verifica KYB societaria (REA, UBO, Visura) e federazione SAML/FIDO2/mTLS.
   */
  public async verifyCorporateKyb(
    request: EnterpriseKybRequest
  ): Promise<EngineApiResponse<EnterpriseKybResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    if (!request.clubLegalName || request.clubLegalName.trim().length < 3) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Denominazione legale della società sportiva o federazione mancante.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ENTERPRISE_KYB_VERIFY,
        details: { internalCode: ENTERPRISE_ERROR_KYB_REJECTED },
      });
    }

    if (!isValidReaNumber(request.reaNumber)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Numero REA camerale non valido (atteso es. MI-2145902).',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ENTERPRISE_KYB_VERIFY,
        details: { internalCode: ENTERPRISE_ERROR_KYB_REJECTED },
      });
    }

    if (!request.uboFullName.trim() || !request.visuraCameraleRef.trim()) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Titolare Effettivo (UBO) e riferimento Visura Camerale obbligatori per KYB.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ENTERPRISE_KYB_VERIFY,
        details: { internalCode: ENTERPRISE_ERROR_KYB_REJECTED },
      });
    }

    if (!HTTPS_URL_REGEX.test(request.ssoMetadataUrl.trim())) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'URL metadati SAML 2.0 / OIDC non valido: richiesto endpoint HTTPS.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ENTERPRISE_KYB_VERIFY,
        details: { internalCode: ENTERPRISE_ERROR_INVALID_SAML },
      });
    }

    const clubTenantId = slugifyTenantName(request.clubLegalName);
    const kmsKeyResourceName = `${KMS_RESOURCE_PREFIX}/${clubTenantId}`;
    const wormAuditReceiptId = `worm_${generateUuidV4().slice(0, 12)}`;

    return {
      data: {
        kybStatus: 'VERIFIED',
        clubTenantId,
        siloPartition: SILO2_CLUB_BUNKER,
        kmsKeyResourceName,
        kmsAlgorithm: KMS_ALGORITHM_LABEL,
        wormAuditReceiptId,
        executionMode: ENTERPRISE_PREVIEW_TAG,
        verifiedAtUtc: new Date().toISOString(),
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  /**
   * Provisiona la partizione Silo 2 Bunker KMS, il censimento organico e la matrice RBAC
   * applicando la segregazione ermetica EMR e generando voci di audit WORM SHA-256.
   */
  public async provisionBunkerAndRoster(
    request: EnterpriseProvisionRequest
  ): Promise<EngineApiResponse<EnterpriseProvisionResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    if (!request.clubTenantId || !request.kybReceiptId) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Ricevuta KYB e codice società obbligatori per la configurazione dell\'area del club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ENTERPRISE_BUNKER_PROVISION,
        details: { internalCode: ENTERPRISE_ERROR_KYB_REJECTED },
      });
    }

    if (!request.censusMembers || request.censusMembers.length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Inserire o importare almeno un membro nell\'organigramma prima della configurazione.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ENTERPRISE_BUNKER_PROVISION,
        details: { internalCode: ENTERPRISE_ERROR_EMPTY_CENSUS },
      });
    }

    assertHermeticEmrSegregation(request.rbacMatrix);

    const kmsKeyResourceName = `${KMS_RESOURCE_PREFIX}/${request.clubTenantId}`;
    const researchOptInCount = request.censusMembers.filter(
      (member) => member.optInResearchWarehouse
    ).length;
    const nowIso = new Date().toISOString();

    const seal1 = await computeAuditSha256Hex(
      JSON.stringify({
        event: 'KYB_AND_KMS_KEYRING_INIT',
        clubTenantId: request.clubTenantId,
        kybReceiptId: request.kybReceiptId,
        kmsKeyResourceName,
        nowIso,
      })
    );
    const seal2 = await computeAuditSha256Hex(
      JSON.stringify({
        event: 'ROSTER_RBAC_MATRIX_PROVISIONED',
        clubTenantId: request.clubTenantId,
        membersCount: request.censusMembers.length,
        researchOptInCount,
        nowIso,
      })
    );

    const wormAuditLogs: readonly WormAuditLogEntry[] = [
      {
        id: `worm_${generateUuidV4().slice(0, 8)}`,
        timestampUtc: nowIso,
        actorLabel: 'KMS_ENCLAVE_ORCHESTRATOR',
        action: 'KYB_VERIFIED_AND_CMEK_KEYRING_CREATED',
        targetResource: `${SILO2_CLUB_BUNKER}/${request.clubTenantId}`,
        sha256Seal: seal1,
        immutable: true,
      },
      {
        id: `worm_${generateUuidV4().slice(0, 8)}`,
        timestampUtc: nowIso,
        actorLabel: 'RBAC_CENSUS_PROVISIONER',
        action: `ORGANIGRAM_MOUNTED (${request.censusMembers.length} membri, consenso ricerca: ${researchOptInCount})`,
        targetResource: kmsKeyResourceName,
        sha256Seal: seal2,
        immutable: true,
      },
    ];

    return {
      data: {
        bunkerStatus: 'BUNKER_MOUNTED',
        clubTenantId: request.clubTenantId,
        siloPartition: SILO2_CLUB_BUNKER,
        kmsKeyResourceName,
        registeredMembersCount: request.censusMembers.length,
        researchOptInCount,
        executionMode: ENTERPRISE_PREVIEW_TAG,
        wormAuditLogs,
        provisionedAtUtc: nowIso,
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }
}

/**
 * Implementazione HTTP di produzione verso Cloud Run Enterprise Bunker Gateway (`silo2_club_bunker`).
 */
export class HttpEnterpriseOnboardingClient implements EnterpriseOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_CLOUD;

  private readonly baseUrl: string;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;

  constructor(options: {
    readonly baseUrl: string;
    readonly getAuthToken?: AuthTokenProvider;
    readonly timeoutMs?: number;
    readonly fetchFn?: FetchLike;
  }) {
    this.baseUrl = options.baseUrl;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.fetchFn =
      options.fetchFn ??
      ((input: string, init?: RequestInit) => globalThis.fetch(input, init));
  }

  private async postJson<TReq, TRes>(
    endpoint: string,
    payload: TReq,
    clubTenantId?: string
  ): Promise<EngineApiResponse<TRes>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const idempotencyKey = generateUuidV4();
    const url = joinGatewayUrl(this.baseUrl, endpoint);

    const headers: Record<string, string> = {
      [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_IDEMPOTENCY_KEY]: idempotencyKey,
      [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
    };

    if (clubTenantId && clubTenantId.trim().length > 0) {
      headers[HEADER_CLUB_TENANT_ID] = clubTenantId.trim();
    }

    if (this.getAuthToken) {
      const token = await this.getAuthToken();
      if (token && token.trim().length > 0) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token.trim()}`;
      }
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: HTTP_METHOD_POST,
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        const serverMessage = await readHttpErrorMessage(response, mapped.defaultMessage);
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: serverMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint,
        });
      }

      const data = (await response.json()) as TRes;
      return {
        data,
        executionSource: this.executionSource,
        latencyMs: computeElapsedLatencyMs(startedAt),
        requestId,
      };
    } catch (error) {
      if (error instanceof ApiGatewayError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_TIMEOUT,
          status: null,
          message: `Timeout richiesta di configurazione club dopo ${this.timeoutMs} ms.`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Errore di rete durante la comunicazione con il servizio di configurazione del club.',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  public verifyCorporateKyb(
    request: EnterpriseKybRequest
  ): Promise<EngineApiResponse<EnterpriseKybResponse>> {
    return this.postJson<EnterpriseKybRequest, EnterpriseKybResponse>(
      ENDPOINT_ENTERPRISE_KYB_VERIFY,
      request
    );
  }

  public provisionBunkerAndRoster(
    request: EnterpriseProvisionRequest
  ): Promise<EngineApiResponse<EnterpriseProvisionResponse>> {
    assertHermeticEmrSegregation(request.rbacMatrix);
    return this.postJson<EnterpriseProvisionRequest, EnterpriseProvisionResponse>(
      ENDPOINT_ENTERPRISE_BUNKER_PROVISION,
      request,
      request.clubTenantId
    );
  }
}

/**
 * Factory deterministica del client Enterprise Bunker Onboarding (FLOW-1C / Tier 3).
 *
 * @param options - Override opzionali per trasporto HTTP Cloud Run o anteprima locale dev
 * @returns Istanza conforme a EnterpriseOnboardingClient
 */
export function createEnterpriseOnboardingClient(
  options: EnterpriseOnboardingClientOptions = {}
): EnterpriseOnboardingClient {
  const env = readApiEnvironment();
  const useCloud =
    options.useCloudBackend !== undefined
      ? options.useCloudBackend === true ||
        (typeof options.useCloudBackend === 'string' &&
          options.useCloudBackend.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED)
      : env.useCloudBackend;

  const resolvedBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();

  if (useCloud && resolvedBaseUrl.length > 0) {
    return new HttpEnterpriseOnboardingClient({
      baseUrl: resolvedBaseUrl,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new LocalEnterpriseOnboardingSimulationClient();
}
