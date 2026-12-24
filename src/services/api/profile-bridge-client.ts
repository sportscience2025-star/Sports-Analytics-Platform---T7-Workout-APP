/**
 * src/services/api/profile-bridge-client.ts
 * Client BFF Thin-Client per Profilo Personale Utente, Dossier Salute & App Switcher 3-in-1 Bridge (TASK-039).
 *
 * Responsabilità:
 * - Gestione del Dossier Salute personale (`silo1_consumer` / `silo1_pro`, GDPR Art. 9) protetto da sessione JWT.
 * - Validazione rigorosa MIME type e dimensione upload documenti sanitari (PDF/JPEG/PNG <= 10 MB).
 * - Blocco assoluto di qualsiasi ritorno dati sanitari Art. 9 verso il tenant HR di Movely (ponte unidirezionale).
 * - Generazione di token di passaggio SSO Tier-aware tramite `/api/v1/sso/bridge-token` tra:
 *   - T7 Workout (app corrente)
 *   - Movely Workplace (`FLOW-M1`, zero dati Art. 9 verso HR)
 *   - Together Social (`FLOW-TS1` Tier 1, `FLOW-TS2` Tier 2 Marketplace Pro, `FLOW-TS3` Tier 3 Ghost Mode + isolamento club).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (3 Silos Stagni), GDPR Art. 9,
 * Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import {
  SILO1_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import { generateUuidV4 } from '../../utils/uuid';
import { BaseBffClient, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_UNAUTHORIZED,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNAUTHORIZED,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  type EngineApiResponse,
} from './contracts';
import { nowMs } from './engine-adapter';

// ============================================================================
// COSTANTI ENDPOINT, LIMITI UPLOAD E CODICI ERRORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_PROFILE_HEALTH_DOSSIER = `${API_BASE_PATH}/profile/health-dossier`;
export const ENDPOINT_SSO_BRIDGE_TOKEN = `${API_BASE_PATH}/sso/bridge-token`;

export const MAX_HEALTH_DOC_SIZE_BYTES = 10 * 1024 * 1024;
export const BRIDGE_TOKEN_TTL_SECONDS = 300;
export const BRIDGE_TOKEN_PREFIX = 't7_bridge_';

export const ALLOWED_HEALTH_DOC_MIME_TYPES: readonly string[] = Object.freeze([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

export const ERR_AUTH_REQUIRED_DOSSIER = 'ERR_AUTH_REQUIRED_DOSSIER';
export const ERR_MOVELY_HR_ART9_FORBIDDEN = 'ERR_MOVELY_HR_ART9_FORBIDDEN';
export const ERR_HEALTH_DOC_MIME_FORBIDDEN = 'ERR_HEALTH_DOC_MIME_FORBIDDEN';
export const ERR_HEALTH_DOC_SIZE_EXCEEDED = 'ERR_HEALTH_DOC_SIZE_EXCEEDED';

const BYTES_PER_KB = 1024;
const BYTES_PER_MB = 1024 * 1024;

// ============================================================================
// TIPI DEL DOMINIO PROFILO, DOSSIER SALUTE E APP SWITCHER BRIDGE
// ============================================================================

export type HealthDocumentCategory = 'medical_certificate' | 'lab_report' | 'clinical_plan';
export type HealthDocumentStatus = 'valid' | 'expiring_soon' | 'expired';

export interface PersonalHealthDocument {
  readonly docId: string;
  readonly title: string;
  readonly category: HealthDocumentCategory;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly uploadedAt: string;
  readonly expiresAt?: string;
  readonly status: HealthDocumentStatus;
  readonly storageArea: 'silo1_consumer' | 'silo1_pro';
  readonly sharedWithMovelyHr: false;
}

export interface HealthDocumentValidationResult {
  readonly valid: boolean;
  readonly errorCode?: string;
  readonly message?: string;
}

export interface PersonalDossierAccessParams {
  readonly isAuthenticated: boolean;
  readonly simulatorEnabled?: boolean;
}

export interface UploadHealthDocumentParams extends PersonalDossierAccessParams {
  readonly tier: TierLevel;
  readonly title: string;
  readonly category: HealthDocumentCategory;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly expiresAt?: string;
}

export type BridgeTargetApp = 't7_workout' | 'movely' | 'together';

export interface BridgeTargetPolicy {
  readonly targetApp: BridgeTargetApp;
  readonly displayName: string;
  readonly subtitle: string;
  readonly flowCode: string;
  readonly modeLabel: string;
  readonly ghostModeDefault: boolean;
  readonly clubIsolationEnforced: boolean;
  readonly marketplaceProEnabled: boolean;
  readonly art9DataShared: false;
}

export interface RequestBridgeTokenParams {
  readonly targetApp: BridgeTargetApp;
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly ghostMode?: boolean;
  readonly includesArt9HealthData?: boolean;
  readonly returnToHrTenant?: boolean;
}

export interface SsoBridgeTokenResponse {
  readonly bridgeToken: string;
  readonly targetApp: BridgeTargetApp;
  readonly targetUrl: string;
  readonly expiresAt: string;
  readonly expiresInSeconds: number;
  readonly flowCode: string;
  readonly modeLabel: string;
  readonly ghostMode: boolean;
  readonly clubIsolationEnforced: boolean;
  readonly marketplaceProEnabled: boolean;
  readonly art9DataShared: false;
  readonly summaryMessage: string;
}

// ============================================================================
// ETICHETTE UMANE IN ITALIANO (REGOLA 11)
// ============================================================================

export const HEALTH_DOC_CATEGORY_LABELS: Readonly<Record<HealthDocumentCategory, string>> =
  Object.freeze({
    medical_certificate: 'Certificato medico sportivo',
    lab_report: 'Referto esami / diagnostica',
    clinical_plan: 'Piano clinico personale',
  });

export const HEALTH_DOC_STATUS_LABELS: Readonly<Record<HealthDocumentStatus, string>> =
  Object.freeze({
    valid: 'Valido',
    expiring_soon: 'In scadenza',
    expired: 'Scaduto',
  });

// ============================================================================
// GUARDIE PURE DI SICUREZZA, VALIDAZIONE UPLOAD E POLICY TIER-AWARE
// ============================================================================

/**
 * Formatta una dimensione in byte in stringa leggibile (KB o MB).
 * @param sizeBytes Numero di byte
 * @returns Stringa formattata (es. `420 KB` o `1.8 MB`)
 */
export function formatFileSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return '0 KB';
  }
  if (sizeBytes >= BYTES_PER_MB) {
    return `${(sizeBytes / BYTES_PER_MB).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(sizeBytes / BYTES_PER_KB))} KB`;
}

/**
 * Risolve l'area personale di archiviazione per il Dossier Salute (mai l'area club aziendale).
 * @param tier Livello di abbonamento attivo
 * @returns `'silo1_pro'` per il piano Pro, `'silo1_consumer'` negli altri casi
 */
export function resolvePersonalDossierArea(tier: TierLevel): 'silo1_consumer' | 'silo1_pro' {
  return tier === TIER_LEVEL_PRO ? 'silo1_pro' : 'silo1_consumer';
}

/**
 * Valida formato MIME e dimensione di un documento destinato al Dossier Salute personale.
 * @param params Nome file, tipo MIME e dimensione in byte
 * @returns Esito di validazione con eventuale codice di errore
 */
export function validateHealthDocumentUpload(params: {
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}): HealthDocumentValidationResult {
  const normalizedMime = params.mimeType.trim().toLowerCase();
  if (!ALLOWED_HEALTH_DOC_MIME_TYPES.includes(normalizedMime)) {
    return {
      valid: false,
      errorCode: ERR_HEALTH_DOC_MIME_FORBIDDEN,
      message: 'Formato non consentito. Carica solo file PDF, JPEG o PNG.',
    };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      valid: false,
      errorCode: ERR_HEALTH_DOC_SIZE_EXCEEDED,
      message: 'Il file selezionato risulta vuoto o non valido.',
    };
  }
  if (params.sizeBytes > MAX_HEALTH_DOC_SIZE_BYTES) {
    return {
      valid: false,
      errorCode: ERR_HEALTH_DOC_SIZE_EXCEEDED,
      message: 'Dimensione massima superata: limite consentito 10 MB per documento.',
    };
  }
  return { valid: true };
}

/**
 * Verifica che il Dossier Salute personale sia accessibile tramite sessione JWT attiva
 * (oppure modalità simulata esplicitamente abilitata in sviluppo).
 * @param params Stato autenticazione e flag simulatore
 */
export function assertPersonalDossierAccess(params: PersonalDossierAccessParams): void {
  if (!params.isAuthenticated && params.simulatorEnabled !== true) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_UNAUTHORIZED,
      status: HTTP_STATUS_UNAUTHORIZED,
      message: 'Accedi con il tuo account personale per consultare il Dossier Salute.',
      retryable: false,
      details: { errorCode: ERR_AUTH_REQUIRED_DOSSIER },
    });
  }
}

/**
 * Impedisce in modo categorico qualsiasi invio o ritorno di dati sanitari Art. 9 verso Movely HR.
 * Il ponte SSO da Movely verso l'area personale T7 è rigorosamente unidirezionale.
 * @param payload Destinazione e indicatori di presenza dati sanitari / tenant HR
 */
export function assertNoArt9ReturnToMovelyHr(payload: {
  readonly targetApp: BridgeTargetApp;
  readonly includesArt9HealthData?: boolean;
  readonly returnToHrTenant?: boolean;
}): void {
  if (
    payload.targetApp === 'movely' &&
    (payload.includesArt9HealthData === true || payload.returnToHrTenant === true)
  ) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Trasferimento bloccato: nessun dato sanitario personale può essere inviato all’area aziendale HR di Movely.',
      retryable: false,
      details: { errorCode: ERR_MOVELY_HR_ART9_FORBIDDEN, targetApp: payload.targetApp },
    });
  }
}

/**
 * Calcola la policy Tier-aware per ciascuna app dell'App Switcher 3-in-1.
 * @param targetApp Applicazione di destinazione
 * @param tier Livello di abbonamento attivo
 * @returns Descrittore operativo privo di fuga dati Art. 9
 */
export function resolveBridgeTargetPolicy(
  targetApp: BridgeTargetApp,
  tier: TierLevel
): BridgeTargetPolicy {
  if (targetApp === 't7_workout') {
    return {
      targetApp: 't7_workout',
      displayName: 'T7 Workout',
      subtitle: 'Applicazione attiva per allenamento, analisi dati e profilo personale.',
      flowCode: 'APP_CORE',
      modeLabel: 'Sessione corrente attiva',
      ghostModeDefault: false,
      clubIsolationEnforced: tier === TIER_LEVEL_ELITE,
      marketplaceProEnabled: tier === TIER_LEVEL_PRO,
      art9DataShared: false,
    };
  }

  if (targetApp === 'movely') {
    return {
      targetApp: 'movely',
      displayName: 'Movely Workplace',
      subtitle: 'Ponte unidirezionale verso il programma benessere aziendale. Nessun referto viene condiviso con l’azienda.',
      flowCode: 'FLOW-M1',
      modeLabel: 'Ponte volontario unidirezionale',
      ghostModeDefault: false,
      clubIsolationEnforced: false,
      marketplaceProEnabled: false,
      art9DataShared: false,
    };
  }

  if (tier === TIER_LEVEL_ELITE) {
    return {
      targetApp: 'together',
      displayName: 'Together Social',
      subtitle: 'Modalità riservata attiva per impostazione predefinita con isolamento completo dei dati della società.',
      flowCode: 'FLOW-TS3',
      modeLabel: 'Ghost Mode e isolamento club',
      ghostModeDefault: true,
      clubIsolationEnforced: true,
      marketplaceProEnabled: false,
      art9DataShared: false,
    };
  }

  if (tier === TIER_LEVEL_PRO) {
    return {
      targetApp: 'together',
      displayName: 'Together Social',
      subtitle: 'Accesso alla community e alla vetrina professionale per collaborazioni con gli atleti.',
      flowCode: 'FLOW-TS2',
      modeLabel: 'Community e Marketplace Pro',
      ghostModeDefault: false,
      clubIsolationEnforced: false,
      marketplaceProEnabled: true,
      art9DataShared: false,
    };
  }

  return {
    targetApp: 'together',
    displayName: 'Together Social',
    subtitle: 'Community personale collegata al tuo diario allenamenti e ai traguardi condivisi.',
    flowCode: 'FLOW-TS1',
    modeLabel: 'Community personale',
    ghostModeDefault: false,
    clubIsolationEnforced: false,
    marketplaceProEnabled: false,
    art9DataShared: false,
  };
}

// ============================================================================
// DOCUMENTI INIZIALI DI ESEMPIO PER IL DOSSIER SALUTE PERSONALE
// ============================================================================

function createInitialHealthDocuments(): PersonalHealthDocument[] {
  return [
    {
      docId: 'doc-cert-01',
      title: 'Certificato di idoneità sportiva agonistica',
      category: 'medical_certificate',
      fileName: 'certificato_idoneita_2026.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 428_500,
      uploadedAt: '2026-09-12T10:15:00.000Z',
      expiresAt: '2027-09-12',
      status: 'valid',
      storageArea: 'silo1_consumer',
      sharedWithMovelyHr: false,
    },
    {
      docId: 'doc-lab-02',
      title: 'Esami ematici stagionali di controllo',
      category: 'lab_report',
      fileName: 'pannello_ematico_autunno.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 812_400,
      uploadedAt: '2026-10-20T08:40:00.000Z',
      status: 'valid',
      storageArea: 'silo1_consumer',
      sharedWithMovelyHr: false,
    },
    {
      docId: 'doc-plan-03',
      title: 'Piano di recupero mobilità e prevenzione',
      category: 'clinical_plan',
      fileName: 'piano_prevenzione_personale.png',
      mimeType: 'image/png',
      sizeBytes: 1_240_000,
      uploadedAt: '2026-11-05T17:10:00.000Z',
      expiresAt: '2027-01-15',
      status: 'expiring_soon',
      storageArea: 'silo1_consumer',
      sharedWithMovelyHr: false,
    },
  ];
}

// ============================================================================
// CLASSE CLIENT BFF PROFILO PERSONALE & APP SWITCHER BRIDGE
// ============================================================================

/**
 * Client Thin-Client per consultazione/upload del Dossier Salute personale e
 * generazione di token SSO Tier-aware verso Movely e Together Social.
 */
export class ProfileBridgeClient extends BaseBffClient {
  private documents: PersonalHealthDocument[];

  /**
   * Inizializza il client vincolandolo di default all'area personale dell'utente.
   * @param options Opzioni BFF opzionali (`fetchFn`, `baseUrl`, `cloudEnabled`, ecc.)
   */
  constructor(options: BaseBffClientOptions = {}) {
    super({
      ...options,
      defaultSiloPartition: options.defaultSiloPartition ?? SILO1_CONSUMER,
    });
    this.documents = createInitialHealthDocuments();
  }

  /**
   * Restituisce i documenti del Dossier Salute personale dopo verifica autenticazione.
   * @param params Stato autenticazione e livello piano
   * @returns Elenco immutabile dei documenti personali mai condivisi con Movely HR
   */
  public async listHealthDocuments(
    params: PersonalDossierAccessParams & { readonly tier: TierLevel }
  ): Promise<EngineApiResponse<readonly PersonalHealthDocument[]>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertPersonalDossierAccess(params);

    const personalArea = resolvePersonalDossierArea(params.tier);
    if (this.shouldUseCloud()) {
      return this.getJson<readonly PersonalHealthDocument[]>(ENDPOINT_PROFILE_HEALTH_DOSSIER, {
        siloPartition: personalArea,
        requestId,
      });
    }

    const mapped = this.documents.map((doc) => ({
      ...doc,
      storageArea: personalArea,
      sharedWithMovelyHr: false as const,
    }));
    return this.buildLocalResponse(Object.freeze(mapped), startedAtMs, requestId);
  }

  /**
   * Carica un nuovo documento nel Dossier Salute personale con validazione MIME e limite 10 MB.
   * @param params Metadati del file, categoria e stato autenticazione
   * @returns Documento salvato con garanzia `sharedWithMovelyHr: false`
   */
  public async uploadHealthDocument(
    params: UploadHealthDocumentParams
  ): Promise<EngineApiResponse<PersonalHealthDocument>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertPersonalDossierAccess(params);

    const validation = validateHealthDocumentUpload({
      fileName: params.fileName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
    });
    if (!validation.valid) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: validation.message ?? 'Documento non valido.',
        retryable: false,
        details: { errorCode: validation.errorCode },
      });
    }

    const personalArea = resolvePersonalDossierArea(params.tier);
    if (this.shouldUseCloud()) {
      return this.postJson<UploadHealthDocumentParams, PersonalHealthDocument>(
        ENDPOINT_PROFILE_HEALTH_DOSSIER,
        params,
        { siloPartition: personalArea, requestId }
      );
    }

    const newDoc: PersonalHealthDocument = {
      docId: `doc-${generateUuidV4().slice(0, 8)}`,
      title: params.title.trim() || params.fileName.trim(),
      category: params.category,
      fileName: params.fileName.trim(),
      mimeType: params.mimeType.trim().toLowerCase(),
      sizeBytes: params.sizeBytes,
      uploadedAt: new Date().toISOString(),
      expiresAt: params.expiresAt,
      status: 'valid',
      storageArea: personalArea,
      sharedWithMovelyHr: false,
    };

    this.documents = [newDoc, ...this.documents];
    return this.buildLocalResponse(newDoc, startedAtMs, requestId);
  }

  /**
   * Genera un token temporaneo SSO tramite `/api/v1/sso/bridge-token` applicando le regole Tier-aware
   * e bloccando categoricamente qualsiasi ritorno di dati Art. 9 verso Movely HR.
   * @param params App di destinazione, piano attivo e opzione Ghost Mode
   * @returns Payload del token di ponte pronto per il cambio applicazione sicuro
   */
  public async requestBridgeToken(
    params: RequestBridgeTokenParams
  ): Promise<EngineApiResponse<SsoBridgeTokenResponse>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertNoArt9ReturnToMovelyHr({
      targetApp: params.targetApp,
      includesArt9HealthData: params.includesArt9HealthData,
      returnToHrTenant: params.returnToHrTenant,
    });

    const policy = resolveBridgeTargetPolicy(params.targetApp, params.tier);
    const effectiveGhostMode =
      params.targetApp === 'together' && params.tier === TIER_LEVEL_ELITE
        ? true
        : Boolean(params.ghostMode ?? policy.ghostModeDefault);

    if (this.shouldUseCloud()) {
      return this.postJson<RequestBridgeTokenParams, SsoBridgeTokenResponse>(
        ENDPOINT_SSO_BRIDGE_TOKEN,
        { ...params, ghostMode: effectiveGhostMode },
        { siloPartition: params.siloPartition, requestId }
      );
    }

    const tokenId = generateUuidV4().replace(/-/g, '').slice(0, 20);
    const expiresAt = new Date(Date.now() + BRIDGE_TOKEN_TTL_SECONDS * 1000).toISOString();
    const targetUrl =
      params.targetApp === 'movely'
        ? 'https://movely.local/bridge/entry'
        : params.targetApp === 'together'
          ? 'https://together.local/bridge/entry'
          : '#dashboard';

    const response: SsoBridgeTokenResponse = {
      bridgeToken: `${BRIDGE_TOKEN_PREFIX}${tokenId}`,
      targetApp: params.targetApp,
      targetUrl,
      expiresAt,
      expiresInSeconds: BRIDGE_TOKEN_TTL_SECONDS,
      flowCode: policy.flowCode,
      modeLabel: policy.modeLabel,
      ghostMode: effectiveGhostMode,
      clubIsolationEnforced: policy.clubIsolationEnforced,
      marketplaceProEnabled: policy.marketplaceProEnabled,
      art9DataShared: false,
      summaryMessage:
        params.targetApp === 'movely'
          ? 'Accesso protetto a Movely pronto. Nessun dato sanitario verrà condiviso con l’azienda.'
          : params.targetApp === 'together' && policy.clubIsolationEnforced
            ? 'Accesso protetto a Together pronto in Ghost Mode con isolamento completo dei dati club.'
            : params.targetApp === 'together' && policy.marketplaceProEnabled
              ? 'Accesso protetto a Together pronto con vetrina Marketplace Pro abilitata.'
              : `Accesso protetto a ${policy.displayName} pronto.`,
    };

    return this.buildLocalResponse(response, startedAtMs, requestId);
  }
}

export const profileBridgeClient = new ProfileBridgeClient();
