/**
 * src/services/api/roster-emr-client.ts
 * Client BFF Thin-Client per TASK-014 (Roster Management, Cartella Clinica EMR & Semaforo RTP):
 * - Proiezione pubblica amministrativa/sportiva (`AthletePublicRosterSummary`, zero diagnosi)
 * - Proiezione clinica isolata (`MedicalRecordRestricted`, GDPR Art. 9 & Art. 348 c.p.)
 * - Registro infortuni & triage carichi delegato via `apiClient` (`POST /api/v1/clinical/triage-impact`)
 * - Enforcement cap `MAX_ATHLETES_TIER2` (50) su `silo1_pro` e supporto `silo2_club_bunker`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import type {
  Athlete,
  AthleticAvailabilityStatus,
  DualTacticalRoleAssignment,
  RtpPhase,
  TacticalRole,
} from '../../types/athlete';
import {
  MAX_ATHLETES_TIER2,
  SENSITIVITY_CLINICAL,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_PRO,
  isClinicalStaff,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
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

// ============================================================================
// COSTANTI ENDPOINT & CODICI ERRORE ROSTER / EMR (REGOLA 02)
// ============================================================================

/** Endpoint REST pubblico/operativo del roster (privo di referti clinici EMR) */
export const ENDPOINT_ROSTER_PUBLIC = `${API_BASE_PATH}/roster/public-summary`;

/** Endpoint REST riservato esclusivamente allo staff sanitario abilitato (GDPR Art. 9) */
export const ENDPOINT_EMR_MEDICAL_RECORD = `${API_BASE_PATH}/clinical/emr-record`;

/** Endpoint REST riservato per registrazione/lettura eventi infortunio in Cartella Clinica */
export const ENDPOINT_EMR_INJURY_REGISTER = `${API_BASE_PATH}/clinical/injuries`;

/** Codici di errore normalizzati TASK-014 */
export const ROSTER_ERROR_EMR_DENIED = 'ERR_EMR_ACCESS_DENIED';
export const ROSTER_ERROR_TIER2_CAP = 'ERR_TIER2_ATHLETE_CAP_EXCEEDED';
export const ROSTER_ERROR_INVALID_INJURY = 'ERR_INVALID_INJURY_RECORD';
export const HTTP_METHOD_GET = 'GET' as const;

// ============================================================================
// TIPI PROIEZIONE PUBBLICA vs PROIEZIONE CLINICA EMR (GDPR ART. 9)
// ============================================================================

/** Proiezione non-clinica del roster accessibile a coach, staff tecnico e amministrazione */
export interface AthletePublicRosterSummary {
  readonly athleteId: string;
  readonly fullName: string;
  readonly tacticalRole: TacticalRole;
  readonly dualRole?: DualTacticalRoleAssignment;
  readonly squadGroup: string;
  readonly availabilityStatus: AthleticAvailabilityStatus;
  readonly currentRtpPhase?: RtpPhase;
  readonly siloPartition: DataSiloPartition;
  readonly contractStatus: 'active' | 'pending' | 'expired';
  readonly optInResearchWarehouse: boolean;
}

/** Stato evolutivo di un evento lesivo nel Registro Infortuni */
export type InjuryRecordStatus = 'active' | 'rehab' | 'resolved';

/** Singolo evento lesivo registrato in Cartella Clinica EMR */
export interface InjuryRecord {
  readonly id: string;
  readonly athleteId: string;
  readonly injuryType: string;
  readonly anatomicalSite: string;
  readonly eventDateIso: string;
  readonly diagnosisSummary: string;
  readonly therapyPlan: string;
  readonly expectedReturnDateIso?: string;
  readonly conditionId?: string;
  readonly status: InjuryRecordStatus;
  readonly recordedByRole: UserRole;
}

/** Proiezione clinica ristretta EMR (mai esposta a coach o ruoli privi di licenza sanitaria) */
export interface MedicalRecordRestricted {
  readonly athleteId: string;
  readonly siloPartition: DataSiloPartition;
  readonly sensitivityClass: typeof SENSITIVITY_CLINICAL;
  readonly allergies: readonly string[];
  readonly activeDiagnoses: readonly string[];
  readonly therapies: readonly string[];
  readonly injuries: readonly InjuryRecord[];
  readonly lastClinicalReviewUtc: string;
  readonly authorizingClinicianLabel: string;
}

/** Contesto chiamante RBAC & Silo per le operazioni Roster/EMR */
export interface RosterCallerContext {
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
}

/** Payload creazione nuovo evento lesivo in Cartella Clinica */
export interface CreateInjuryEventRequest {
  readonly athleteId: string;
  readonly injuryType: string;
  readonly anatomicalSite: string;
  readonly eventDateIso: string;
  readonly diagnosisSummary: string;
  readonly therapyPlan: string;
  readonly expectedReturnDateIso?: string;
  readonly conditionId?: string;
  readonly status: InjuryRecordStatus;
}

/** Risultato della proiezione roster con stato enforcement cap Tier 2 */
export interface PublicRosterProjectionResult {
  readonly items: readonly AthletePublicRosterSummary[];
  readonly totalCount: number;
  readonly maxAllowed: number | null;
  readonly capExceeded: boolean;
}

/** Opzioni factory per createRosterEmrClient */
export interface RosterEmrClientOptions {
  readonly useCloudBackend?: boolean | string;
  readonly apiBaseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/** Contratto asincrono del client Roster & Cartella Clinica EMR */
export interface RosterEmrClient {
  readonly executionSource: EngineExecutionSource;
  projectPublicRoster(
    athletes: readonly Athlete[],
    tier: TierLevel,
    siloPartition: DataSiloPartition
  ): PublicRosterProjectionResult;
  fetchRestrictedMedicalRecord(
    athleteId: string,
    caller: RosterCallerContext
  ): Promise<EngineApiResponse<MedicalRecordRestricted>>;
  recordInjuryEvent(
    request: CreateInjuryEventRequest,
    caller: RosterCallerContext
  ): Promise<EngineApiResponse<InjuryRecord>>;
}

// ============================================================================
// HELPER PURI DI SEGREGAZIONE EMR, PROIEZIONE & CAP TIER 2
// ============================================================================

/**
 * Determina in modo puro se il chiamante possiede sia ruolo clinico riconosciuto
 * sia licenza sanitaria attiva verificata (`GDPR Art. 9` + `Art. 348 c.p.`).
 *
 * @param role - Ruolo RBAC dell'utente
 * @param hasClinicalLicense - Flag abilitazione sanitaria verificata
 * @returns true solo per medici, fisioterapisti e nutrizionisti clinici/dietisti abilitati
 */
export function canAccessMedicalRecord(
  role: UserRole,
  hasClinicalLicense: boolean
): boolean {
  return isClinicalStaff(role) && hasClinicalLicense === true;
}

/**
 * Impone la barriera di accesso EMR: solleva `ApiGatewayError` HTTP 403 (`ERR_EMR_ACCESS_DENIED`)
 * qualora un ruolo non sanitario o senza licenza tenti di leggere o scrivere referti clinici.
 */
export function assertClinicalEmrAccess(
  role: UserRole,
  hasClinicalLicense: boolean,
  endpoint: string
): void {
  if (!canAccessMedicalRecord(role, hasClinicalLicense)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Accesso alla Cartella Clinica EMR negato: riservato esclusivamente allo staff sanitario abilitato (GDPR Art. 9 / Art. 348 c.p.).',
      retryable: false,
      endpoint,
      details: {
        internalCode: ROSTER_ERROR_EMR_DENIED,
        role,
        hasClinicalLicense,
      },
    });
  }
}

/**
 * Proietta la lista atleti nel sommario operativo pubblico/amministrativo applicando il cap
 * `MAX_ATHLETES_TIER2` (50) quando il piano attivo e Tier 2 Pro (`silo1_pro`).
 * Garantisce l'assenza di qualsiasi campo clinico diagnostico nei DTO di roster.
 */
export function projectAthletesToPublicRoster(
  athletes: readonly Athlete[],
  tier: TierLevel,
  siloPartition: DataSiloPartition
): PublicRosterProjectionResult {
  const effectiveSilo =
    tier === TIER_LEVEL_PRO && siloPartition !== SILO2_CLUB_BUNKER
      ? SILO1_PRO
      : siloPartition;

  const isTier2 = tier === TIER_LEVEL_PRO;
  const maxAllowed = isTier2 ? MAX_ATHLETES_TIER2 : null;
  const capExceeded = isTier2 && athletes.length > MAX_ATHLETES_TIER2;
  const sliced = isTier2 ? athletes.slice(0, MAX_ATHLETES_TIER2) : athletes;

  const items: AthletePublicRosterSummary[] = sliced.map((athlete) => ({
    athleteId: athlete.id,
    fullName: `${athlete.name} ${athlete.surname}`.trim(),
    tacticalRole: athlete.tacticalRole,
    ...(athlete.dualRole ? { dualRole: athlete.dualRole } : {}),
    squadGroup: athlete.teamId ?? 'Prima Squadra',
    availabilityStatus: athlete.availabilityStatus,
    ...(athlete.currentRtpPhase ? { currentRtpPhase: athlete.currentRtpPhase } : {}),
    siloPartition: effectiveSilo,
    contractStatus: 'active',
    optInResearchWarehouse: athlete.optInResearchWarehouse,
  }));

  return {
    items,
    totalCount: athletes.length,
    maxAllowed,
    capExceeded,
  };
}

// ============================================================================
// FIXTURE CLINICHE DEMO & IMPLEMENTAZIONI LOCAL / HTTP
// ============================================================================

const SEEDED_EMR_RECORDS: Readonly<Record<string, Omit<MedicalRecordRestricted, 'siloPartition'>>> =
  Object.freeze({
    ath_01: {
      athleteId: 'ath_01',
      sensitivityClass: SENSITIVITY_CLINICAL,
      allergies: ['Nessuna allergia farmacologica nota'],
      activeDiagnoses: ['Idoneità agonistica piena — controllo isocinetico regolare'],
      therapies: ['Prevenzione eccentrica hamstring (Nordic protocol 2x/sett)'],
      injuries: [
        {
          id: 'inj_01_hist',
          athleteId: 'ath_01',
          injuryType: 'Contrattura bicipite femorale sx',
          anatomicalSite: 'Coscia posteriore sinistra',
          eventDateIso: '2026-09-12',
          diagnosisSummary: 'Affaticamento miofasciale senza lesione ecografica',
          therapyPlan: 'Terapia manuale + scarico 72h',
          expectedReturnDateIso: '2026-09-18',
          conditionId: 'hamstring_strain',
          status: 'resolved',
          recordedByRole: 'physiotherapist',
        },
      ],
      lastClinicalReviewUtc: '2026-12-01T10:00:00Z',
      authorizingClinicianLabel: 'Dott.ssa E. Neri (FNOMCEO)',
    },
    ath_02: {
      athleteId: 'ath_02',
      sensitivityClass: SENSITIVITY_CLINICAL,
      allergies: ['FANS (ketoprofene)'],
      activeDiagnoses: ['Tendinopatia rotulea reattiva monolaterale (grado lieve)'],
      therapies: ['Isometria quadricipite HSR + modulazione volumi salto'],
      injuries: [
        {
          id: 'inj_02_act',
          athleteId: 'ath_02',
          injuryType: 'Tendinopatia rotulea destra',
          anatomicalSite: 'Ginocchio destro',
          eventDateIso: '2026-11-18',
          diagnosisSummary: 'Sovraccarico inserzionale prossimale del tendine rotuleo',
          therapyPlan: 'Protocollo isometrico 4x45s @70% MVC, esclusione pliometria ad alta caduta',
          expectedReturnDateIso: '2026-12-20',
          conditionId: 'patellar_tendinopathy',
          status: 'rehab',
          recordedByRole: 'team_doctor',
        },
      ],
      lastClinicalReviewUtc: '2026-12-05T14:30:00Z',
      authorizingClinicianLabel: 'P. Gialli (FNOFI)',
    },
    ath_03: {
      athleteId: 'ath_03',
      sensitivityClass: SENSITIVITY_CLINICAL,
      allergies: ['Nessuna segnalata'],
      activeDiagnoses: ['Lombalgia meccanica subacuta post-impatto'],
      therapies: ['Stabilizzazione core anti-rotazione + terapia fisica'],
      injuries: [
        {
          id: 'inj_03_act',
          athleteId: 'ath_03',
          injuryType: 'Lombalgia acuta L4-L5',
          anatomicalSite: 'Rachide lombare',
          eventDateIso: '2026-11-28',
          diagnosisSummary: 'Contrattura paravertebrale reattiva senza deficit neurologico',
          therapyPlan: 'Stop sovraccarichi assiali, rieducazione motoria controllata',
          expectedReturnDateIso: '2026-12-19',
          conditionId: 'lower_back_pain',
          status: 'active',
          recordedByRole: 'sports_doctor',
        },
      ],
      lastClinicalReviewUtc: '2026-12-06T09:15:00Z',
      authorizingClinicianLabel: 'Dott. M. Conti (FNOMCEO)',
    },
  });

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
    // Ignora payload non JSON
  }
  return fallback;
}

/**
 * Simulazione dev/offline del servizio Roster & EMR con separazione rigorosa GDPR Art. 9.
 */
export class LocalRosterEmrSimulationClient implements RosterEmrClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_LOCAL;

  private readonly customInjuriesByAthlete = new Map<string, InjuryRecord[]>();

  public projectPublicRoster(
    athletes: readonly Athlete[],
    tier: TierLevel,
    siloPartition: DataSiloPartition
  ): PublicRosterProjectionResult {
    return projectAthletesToPublicRoster(athletes, tier, siloPartition);
  }

  public async fetchRestrictedMedicalRecord(
    athleteId: string,
    caller: RosterCallerContext
  ): Promise<EngineApiResponse<MedicalRecordRestricted>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    assertClinicalEmrAccess(
      caller.role,
      caller.hasClinicalLicense,
      ENDPOINT_EMR_MEDICAL_RECORD
    );

    const baseSeed = SEEDED_EMR_RECORDS[athleteId];
    const extraInjuries = this.customInjuriesByAthlete.get(athleteId) ?? [];

    const record: MedicalRecordRestricted = baseSeed
      ? {
          ...baseSeed,
          siloPartition: caller.siloPartition,
          injuries: [...extraInjuries, ...baseSeed.injuries],
        }
      : {
          athleteId,
          siloPartition: caller.siloPartition,
          sensitivityClass: SENSITIVITY_CLINICAL,
          allergies: ['Nessuna allergia registrata'],
          activeDiagnoses: ['Nessuna patologia acuta attiva segnalata in cartella'],
          therapies: ['Monitoraggio ordinario di prevenzione'],
          injuries: [...extraInjuries],
          lastClinicalReviewUtc: new Date().toISOString(),
          authorizingClinicianLabel: `Staff Sanitario (${caller.role})`,
        };

    return {
      data: record,
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  public async recordInjuryEvent(
    request: CreateInjuryEventRequest,
    caller: RosterCallerContext
  ): Promise<EngineApiResponse<InjuryRecord>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    assertClinicalEmrAccess(
      caller.role,
      caller.hasClinicalLicense,
      ENDPOINT_EMR_INJURY_REGISTER
    );

    if (
      !request.athleteId.trim() ||
      !request.injuryType.trim() ||
      !request.anatomicalSite.trim() ||
      !request.diagnosisSummary.trim()
    ) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Tipo lesione, sede anatomica e sintesi diagnostica sono obbligatori.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_EMR_INJURY_REGISTER,
        details: { internalCode: ROSTER_ERROR_INVALID_INJURY },
      });
    }

    const newInjury: InjuryRecord = {
      id: `inj_${generateUuidV4().slice(0, 8)}`,
      athleteId: request.athleteId,
      injuryType: request.injuryType.trim(),
      anatomicalSite: request.anatomicalSite.trim(),
      eventDateIso: request.eventDateIso || new Date().toISOString().slice(0, 10),
      diagnosisSummary: request.diagnosisSummary.trim(),
      therapyPlan: request.therapyPlan.trim() || 'Piano riabilitativo in definizione',
      ...(request.expectedReturnDateIso ? { expectedReturnDateIso: request.expectedReturnDateIso } : {}),
      ...(request.conditionId ? { conditionId: request.conditionId } : {}),
      status: request.status,
      recordedByRole: caller.role,
    };

    const existing = this.customInjuriesByAthlete.get(request.athleteId) ?? [];
    this.customInjuriesByAthlete.set(request.athleteId, [newInjury, ...existing]);

    return {
      data: newInjury,
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }
}

/**
 * Implementazione HTTP di produzione per Cartella Clinica EMR & Registro Infortuni.
 */
export class HttpRosterEmrClient implements RosterEmrClient {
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

  public projectPublicRoster(
    athletes: readonly Athlete[],
    tier: TierLevel,
    siloPartition: DataSiloPartition
  ): PublicRosterProjectionResult {
    return projectAthletesToPublicRoster(athletes, tier, siloPartition);
  }

  private async requestJson<TRes>(
    method: typeof HTTP_METHOD_GET | typeof HTTP_METHOD_POST,
    endpoint: string,
    siloPartition: DataSiloPartition,
    bodyPayload?: unknown
  ): Promise<EngineApiResponse<TRes>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const url = joinGatewayUrl(this.baseUrl, endpoint);

    const headers: Record<string, string> = {
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_SILO_PARTITION]: siloPartition,
    };
    if (method === HTTP_METHOD_POST) {
      headers[HEADER_CONTENT_TYPE] = MIME_APPLICATION_JSON;
      headers[HEADER_IDEMPOTENCY_KEY] = generateUuidV4();
    }
    if (this.getAuthToken) {
      const token = await this.getAuthToken();
      if (token && token.trim().length > 0) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token.trim()}`;
      }
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method,
        headers,
        ...(bodyPayload !== undefined ? { body: JSON.stringify(bodyPayload) } : {}),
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
          message: `Timeout richiesta EMR dopo ${this.timeoutMs}ms.`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Errore di rete nella comunicazione con il servizio EMR.',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  public fetchRestrictedMedicalRecord(
    athleteId: string,
    caller: RosterCallerContext
  ): Promise<EngineApiResponse<MedicalRecordRestricted>> {
    assertClinicalEmrAccess(
      caller.role,
      caller.hasClinicalLicense,
      ENDPOINT_EMR_MEDICAL_RECORD
    );
    return this.requestJson<MedicalRecordRestricted>(
      HTTP_METHOD_GET,
      `${ENDPOINT_EMR_MEDICAL_RECORD}?athleteId=${encodeURIComponent(athleteId)}`,
      caller.siloPartition
    );
  }

  public recordInjuryEvent(
    request: CreateInjuryEventRequest,
    caller: RosterCallerContext
  ): Promise<EngineApiResponse<InjuryRecord>> {
    assertClinicalEmrAccess(
      caller.role,
      caller.hasClinicalLicense,
      ENDPOINT_EMR_INJURY_REGISTER
    );
    return this.requestJson<InjuryRecord>(
      HTTP_METHOD_POST,
      ENDPOINT_EMR_INJURY_REGISTER,
      caller.siloPartition,
      request
    );
  }
}

/**
 * Factory deterministica del client Roster & EMR.
 */
export function createRosterEmrClient(
  options: RosterEmrClientOptions = {}
): RosterEmrClient {
  const env = readApiEnvironment();
  const useCloud =
    options.useCloudBackend !== undefined
      ? options.useCloudBackend === true ||
        (typeof options.useCloudBackend === 'string' &&
          options.useCloudBackend.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED)
      : env.useCloudBackend;

  const resolvedBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();

  if (useCloud && resolvedBaseUrl.length > 0) {
    return new HttpRosterEmrClient({
      baseUrl: resolvedBaseUrl,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new LocalRosterEmrSimulationClient();
}
