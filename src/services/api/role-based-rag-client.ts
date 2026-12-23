/**
 * src/services/api/role-based-rag-client.ts
 * Client BFF Thin-Client per TASK-029 (Cross-Module Baseline Bridge & Private Role-Based RAG — FLOW-4C #16 Tier 3).
 * Comunica esclusivamente con Cloud Run Engine 4 (`/api/v1/club/analysis/universal-upload`,
 * `/api/v1/club/rag/query-and-verify`, `/api/v1/club/rag/verify-workout-plan`,
 * `/api/v1/club/analysis/baseline-sync`, `/api/v1/club/catalog/vault-exercises`) su `silo2_club_bunker`
 * KMS con politica PostgreSQL `FORCE ROW LEVEL SECURITY` (`RLS-Before-LLM`).
 * Non importa mai `src/rag/vector-store.ts` né esegue ASR Whisper, OCR o chunking nel browser (ADR-01 / ADR-04).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 KMS), ADR-04 (Engine 4 & VECTOR(768)) e Regole 01/02/03.
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  isBunkerStaffRole,
  isClinicalStaff,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { readApiEnvironment } from './api-client';
import { getApiAuthCallbacks } from './auth-context-registry';
import {
  API_BASE_PATH,
  API_ERROR_CODE_CONFLICT,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_UNAUTHORIZED,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_CONFLICT,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNAUTHORIZED,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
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
  type ClubTenantIdProvider,
  type FetchLike,
} from './http-engine-adapter';

// ============================================================================
// COSTANTI ENDPOINT, ENCLAVE KMS, CODEC AUDIO & CODICI ERRORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_CLUB_UNIVERSAL_UPLOAD = `${API_BASE_PATH}/club/analysis/universal-upload`;
export const ENDPOINT_CLUB_RAG_QUERY_VERIFY = `${API_BASE_PATH}/club/rag/query-and-verify`;
export const ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN = `${API_BASE_PATH}/club/rag/verify-workout-plan`;
export const ENDPOINT_CLUB_BASELINE_SYNC = `${API_BASE_PATH}/club/analysis/baseline-sync`;
export const ENDPOINT_CLUB_VAULT_SAVE_EXERCISE = `${API_BASE_PATH}/club/catalog/vault-exercises`;

export const RAG_EMBEDDING_DIMENSIONS = 768;
export const RAG_PRIVACY_LEVEL_KMS = '100_PERCENT_PRIVATE_KMS' as const;
export const RAG_RLS_POLICY_LABEL = 'FORCE_ROW_LEVEL_SECURITY_BEFORE_LLM' as const;

export const AUDIO_MIME_IOS_MP4 = 'audio/mp4' as const;
export const AUDIO_MIME_CHROMIUM_WEBM = 'audio/webm' as const;
export const MAX_UNIVERSAL_UPLOAD_BYTES = 25 * 1024 * 1024;

export const ALLOWED_UNIVERSAL_UPLOAD_MIMES: readonly string[] = Object.freeze([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/csv',
  AUDIO_MIME_IOS_MP4,
  AUDIO_MIME_CHROMIUM_WEBM,
]);

export const ERR_RAG_ENCLAVE_TIER3_ONLY = 'ERR_RAG_ENCLAVE_TIER3_ONLY';
export const ERR_RAG_ENCLAVE_SILO2_REQUIRED = 'ERR_RAG_ENCLAVE_SILO2_REQUIRED';
export const ERR_RAG_UNSUPPORTED_MEDIA_TYPE = 'ERR_RAG_UNSUPPORTED_MEDIA_TYPE';
export const ERR_RAG_FILE_TOO_LARGE = 'ERR_RAG_FILE_TOO_LARGE';
export const ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN = 'ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN';

export const ERR_UNPARSABLE_FORMAT = 'ERR_UNPARSABLE_FORMAT';
export const ERR_KMS_AUTH_FAILED = 'ERR_KMS_AUTH_FAILED';
export const ERR_ROLE_MASKED_DATA = 'ERR_ROLE_MASKED_DATA';
export const ERR_PREVENTIVE_CONFLICT = 'ERR_PREVENTIVE_CONFLICT';
export const ERR_MISSING_METRIC_MAP = 'ERR_MISSING_METRIC_MAP';
export const ERR_VECTOR_SEARCH_FAIL = 'ERR_VECTOR_SEARCH_FAIL';

export const ERR_BASELINE_BRIDGE_TIER3_ONLY = 'ERR_BASELINE_BRIDGE_TIER3_ONLY';
export const ERR_BASELINE_BRIDGE_SILO2_REQUIRED = 'ERR_BASELINE_BRIDGE_SILO2_REQUIRED';
export const ERR_BASELINE_BRIDGE_ACUTE_SEPARATED = 'ERR_BASELINE_BRIDGE_ACUTE_SEPARATED';
export const ERR_BASELINE_BRIDGE_INVALID_VALUE = 'ERR_BASELINE_BRIDGE_INVALID_VALUE';

export const ERR_VAULT_SAVER_TIER3_ONLY = 'ERR_VAULT_SAVER_TIER3_ONLY';
export const ERR_VAULT_SAVER_SILO2_REQUIRED = 'ERR_VAULT_SAVER_SILO2_REQUIRED';
export const ERR_VAULT_SAVER_ROLE_FORBIDDEN = 'ERR_VAULT_SAVER_ROLE_FORBIDDEN';
export const ERR_VAULT_SAVER_INVALID_PAYLOAD = 'ERR_VAULT_SAVER_INVALID_PAYLOAD';

const HTTP_STATUS_BAD_REQUEST = 400;
const HTTP_STATUS_INTERNAL_ERROR = 500;
const ABORT_ERROR_NAME = 'AbortError';
const DEFAULT_BASELINE_VERSION = 12;
const DEFAULT_CHUNK_BYTES = 1800;
const ANONYMIZED_SOURCE_LABEL = 'Referto clinico interno protetto';
const ANONYMIZED_CLINICIAN_LABEL = 'Staff Sanitario Autorizzato';

// ============================================================================
// TIPI & INTERFACCE DTO PER ENGINE 4, BRIDGE & VAULT
// ============================================================================

export type UniversalDocumentType =
  | 'MEDICAL_REPORT'
  | 'VOICE_NOTE'
  | 'GPS_CSV'
  | 'VBT_RAW'
  | 'WORKOUT_DOC';

export type ConfidentialityLevel =
  | 'RESTRICTED_MEDICAL'
  | 'STAFF_OPERATIONAL'
  | 'ATHLETE_VISIBLE';

export type RagTargetLanguage = 'it' | 'en' | 'es' | 'fr';

export type RagConflictSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type SeasonalBaselineScope = 'SEASONAL_BASELINE' | 'ACUTE_READINESS';

export type SeasonalBaselineMetricKey =
  | 'vbt_mean_velocity_mps'
  | 'f0_relative_n_kg'
  | 'pmax_w_kg'
  | 'hrv_ln_rmssd'
  | 'hsr_distance_m'
  | 'gait_symmetry_pct';

export interface ClubConflictRule {
  readonly ruleId: string;
  readonly targetAthleteId: string;
  readonly jointConstraint: string;
  readonly exercisePattern: string;
  readonly maxEccentricLoadKg: number;
  readonly validatedByClinician: boolean;
  readonly originDocumentId: string;
  readonly isActive: boolean;
}

export interface RagSourceCitationRaw {
  readonly documentId: string;
  readonly sourceName: string;
  readonly clinicianLabel: string;
  readonly date: string;
}

export interface RagSourceCitation extends RagSourceCitationRaw {
  readonly isAnonymized: boolean;
}

export interface RagConflictAlert {
  readonly alertId: string;
  readonly hasConflict: boolean;
  readonly severity: RagConflictSeverity;
  readonly ruleId: string;
  readonly validatedByClinician: boolean;
  readonly summary: string;
  readonly motorLimitations: readonly string[];
  readonly sourceCitation: RagSourceCitation;
  readonly suggestedModification: string;
  readonly restrictedClinicalDetail?: string;
  readonly isRoleMasked: boolean;
}

export interface UniversalUploadRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly uploaderRole: UserRole;
  readonly documentType: UniversalDocumentType;
  readonly confidentialityLevel: ConfidentialityLevel;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly fileBlob?: Blob;
}

export interface UniversalUploadResponse {
  readonly status: 'success';
  readonly documentId: string;
  readonly privacyLevel: typeof RAG_PRIVACY_LEVEL_KMS;
  readonly chunksCreated: number;
  readonly embeddingDimensions: typeof RAG_EMBEDDING_DIMENSIONS;
  readonly roleAccessGranted: readonly UserRole[];
  readonly conflictRulesExtracted: readonly ClubConflictRule[];
  readonly processingEngine: 'ENGINE_4_SERVER_SIDE';
}

export interface RagQueryVerifyRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly hasClinicalLicense?: boolean;
  readonly query: string;
  readonly proposedExerciseName?: string;
  readonly proposedEccentricLoadKg?: number;
  readonly enableCoachStyleCloning: boolean;
  readonly targetLanguage: RagTargetLanguage;
  readonly customRules?: readonly ClubConflictRule[];
}

export interface RagQueryVerifyResponse {
  readonly status: 'ok' | 'conflict_detected';
  readonly answer: string;
  readonly rlsEnforced: true;
  readonly rlsPolicy: typeof RAG_RLS_POLICY_LABEL;
  readonly embeddingDimensions: typeof RAG_EMBEDDING_DIMENSIONS;
  readonly isRoleMasked: boolean;
  readonly coachStyleToneApplied: boolean;
  readonly targetLanguage: RagTargetLanguage;
  readonly citations: readonly RagSourceCitation[];
  readonly conflictAlert: RagConflictAlert | null;
}

export interface VerifyWorkoutPlanRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly hasClinicalLicense?: boolean;
  readonly exerciseName: string;
  readonly proposedEccentricLoadKg: number;
  readonly customRules?: readonly ClubConflictRule[];
}

export interface VerifyWorkoutPlanResponse {
  readonly status: 'validated' | 'conflict_detected';
  readonly rlsEnforced: true;
  readonly conflictAlert: RagConflictAlert | null;
  readonly checkedRulesCount: number;
  readonly isRoleMasked: boolean;
}

export interface SeasonalBaselineSyncRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly scope: SeasonalBaselineScope;
  readonly metricKey: SeasonalBaselineMetricKey;
  readonly metricValue: number;
  readonly unit: string;
  readonly sourceModule: 'analysis';
}

export interface SeasonalBaselineSyncResponse {
  readonly status: 'accepted' | 'outlier_rejected';
  readonly baselineVersion: number;
  readonly athleteId: string;
  readonly metricKey: SeasonalBaselineMetricKey;
  readonly acceptedValue: number;
  readonly unit: string;
  readonly outlierFilterMode: 'MAD_IQR_SERVER_SIDE';
  readonly filteredOutlierCount: number;
  readonly propagatedModules: readonly ['programming', 'readiness'];
  readonly syncedAtIso: string;
}

export interface ClubVaultCorrectionItem {
  readonly timestampSec: number;
  readonly jointLabel: string;
  readonly note: string;
}

export interface ClubVaultSaveRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly title: string;
  readonly videoUri: string;
  readonly exerciseCategory: string;
  readonly corrections: readonly ClubVaultCorrectionItem[];
}

export interface ClubVaultSaveResponse {
  readonly status: 'saved';
  readonly vaultExerciseId: string;
  readonly clubId: string;
  readonly watermarkToken: string;
  readonly catalogModule: 'FLOW_2C_CATALOG';
  readonly correctionsCount: number;
  readonly savedAtIso: string;
}

export interface RoleBasedRagClientOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly getAuthToken?: AuthTokenProvider;
  readonly getClubTenantId?: ClubTenantIdProvider;
  readonly cloudEnabled?: boolean;
}

export interface AudioMimeResolverOptions {
  readonly isIosSafari?: boolean;
  readonly isTypeSupported?: (mime: string) => boolean;
}

export interface FileValidationResult {
  readonly valid: boolean;
  readonly errorCode?: string;
  readonly message?: string;
}

// ============================================================================
// REGOLE DETERMINISTICHE DEV-ONLY (`club_conflict_rules` SANDBOX)
// ============================================================================

const DEFAULT_CLUB_CONFLICT_RULES: readonly ClubConflictRule[] = Object.freeze([
  {
    ruleId: 'RULE_KNEE_ECC_120',
    targetAthleteId: 'ath_default',
    jointConstraint: 'KNEE_LEFT',
    exercisePattern: 'squat',
    maxEccentricLoadKg: 120,
    validatedByClinician: true,
    originDocumentId: 'doc_rag_4418fa',
    isActive: true,
  },
]);

const DEFAULT_RAW_CITATION: RagSourceCitationRaw = Object.freeze({
  documentId: 'doc_rag_4418fa',
  sourceName: 'Referto Medico-Funzionale Staff Dr. Rossi',
  clinicianLabel: 'Dr. M. Rossi (Medico Sociale)',
  date: '2026-12-10',
});

const DEFAULT_RESTRICTED_CLINICAL_DETAIL =
  'Tendinopatia rotulea sinistra grado I-II confermata da ecografia clinica; divieto di carichi eccentrici > 120 kg su flessione ginocchio per 10 giorni.';

const SQUAT_KEYWORDS = ['squat', 'eccentric', 'eccentrico', 'ginocchio', 'carico'];

// ============================================================================
// HELPER PURI DETERMINISTICI (AUDIO, VALIDAZIONE UPLOAD, RLS CITAZIONI)
// ============================================================================

/**
 * Determina il MIME type ottimale per `MediaRecorder` in base al runtime browser:
 * `audio/mp4` su iOS Safari e `audio/webm` su Chromium/desktop (ADR-04).
 *
 * @param options Override opzionali per iOS Safari e funzione `isTypeSupported`
 * @returns MIME type supportato o `null` se `MediaRecorder` non supporta alcun codec
 */
export function resolvePreferredAudioMimeType(
  options: AudioMimeResolverOptions = {}
): typeof AUDIO_MIME_IOS_MP4 | typeof AUDIO_MIME_CHROMIUM_WEBM | null {
  const isIosSafari =
    typeof options.isIosSafari === 'boolean'
      ? options.isIosSafari
      : typeof navigator !== 'undefined' &&
        /iPad|iPhone|iPod/i.test(navigator.userAgent) &&
        !/CriOS|FxiOS/i.test(navigator.userAgent);

  const checkSupported: (mime: string) => boolean =
    options.isTypeSupported ??
    ((mime: string): boolean => {
      if (
        typeof MediaRecorder !== 'undefined' &&
        typeof MediaRecorder.isTypeSupported === 'function'
      ) {
        return MediaRecorder.isTypeSupported(mime);
      }
      return false;
    });

  const candidates: readonly (typeof AUDIO_MIME_IOS_MP4 | typeof AUDIO_MIME_CHROMIUM_WEBM)[] = isIosSafari
    ? [AUDIO_MIME_IOS_MP4, AUDIO_MIME_CHROMIUM_WEBM]
    : [AUDIO_MIME_CHROMIUM_WEBM, AUDIO_MIME_IOS_MP4];

  for (const candidate of candidates) {
    if (checkSupported(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Valida formato MIME e dimensione massima del documento prima dell'invio a Engine 4.
 *
 * @param fileName Nome del file originale
 * @param mimeType Tipo MIME dichiarato
 * @param sizeBytes Dimensione in byte
 * @returns Risultato di validazione con eventuale codice errore tipizzato
 */
export function validateUniversalUploadFile(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): FileValidationResult {
  const trimmedName = fileName.trim();
  const normalizedMime = mimeType.trim().toLowerCase().split(';')[0] ?? '';

  if (trimmedName.length === 0 || !ALLOWED_UNIVERSAL_UPLOAD_MIMES.includes(normalizedMime)) {
    return {
      valid: false,
      errorCode: ERR_RAG_UNSUPPORTED_MEDIA_TYPE,
      message: 'Formato file o traccia audio non supportato.',
    };
  }

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_UNIVERSAL_UPLOAD_BYTES) {
    return {
      valid: false,
      errorCode: ERR_RAG_FILE_TOO_LARGE,
      message: 'La dimensione del file supera il limite consentito di 25 MB o è vuota.',
    };
  }

  return { valid: true };
}

/**
 * Applica la politica `RLS-Before-LLM` alle citazioni delle fonti interne:
 * espone il nome del referto medico e del clinico solo allo staff sanitario con licenza attiva;
 * maschera e anonimizza la citazione per tutti i ruoli non clinici (Art. 348 c.p. / GDPR Art. 9).
 *
 * @param raw Citazione originaria interna del Bunker Silo 2
 * @param viewerRole Ruolo RBAC richiedente
 * @param hasClinicalLicense Flag licenza clinica abilitata
 * @returns Citazione scoped secondo i privilegi dell'utente
 */
export function buildRlsScopedCitation(
  raw: RagSourceCitationRaw,
  viewerRole: UserRole,
  hasClinicalLicense: boolean
): RagSourceCitation {
  const canInspectFullMedicalCitation = isClinicalStaff(viewerRole) && hasClinicalLicense;

  if (canInspectFullMedicalCitation) {
    return {
      documentId: raw.documentId,
      sourceName: raw.sourceName,
      clinicianLabel: raw.clinicianLabel,
      date: raw.date,
      isAnonymized: false,
    };
  }

  return {
    documentId: raw.documentId,
    sourceName: ANONYMIZED_SOURCE_LABEL,
    clinicianLabel: ANONYMIZED_CLINICIAN_LABEL,
    date: raw.date,
    isAnonymized: true,
  };
}

// ============================================================================
// CLIENT BFF PRIVATE ROLE-BASED RAG, BASELINE BRIDGE & VAULT (ENGINE 4)
// ============================================================================

/**
 * Client Thin-Client per l'enclave Role-Based RAG Tier 3, il Baseline Bridge
 * e il salvataggio clip nella Vault di club (`silo2_club_bunker`).
 */
export class RoleBasedRagClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl?: FetchLike;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly getClubTenantId?: ClubTenantIdProvider;
  private readonly cloudEnabled: boolean;

  /**
   * Costruisce un'istanza del client BFF Role-Based RAG.
   *
   * @param options Opzioni di configurazione endpoint, auth, fetch e timeout
   */
  public constructor(options: RoleBasedRagClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = options.baseUrl ?? env.apiBaseUrl;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.getClubTenantId =
      options.getClubTenantId ?? (() => getApiAuthCallbacks().getClubTenantId?.());
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
  }

  /**
   * Carica un documento multi-formato o una nota vocale verso Engine 4 (`POST /api/v1/club/analysis/universal-upload`).
   * Tutta l'estrazione ASR Whisper, OCR, chunking e vettorizzazione `VECTOR(768)` avviene esclusivamente lato server.
   *
   * @param request Richiesta di upload universale nel Bunker Silo 2
   * @returns Ricevuta `Engine 4` con numero di chunk ed eventuali `club_conflict_rules` estratte
   */
  public async uploadDocument(
    request: UniversalUploadRequest
  ): Promise<EngineApiResponse<UniversalUploadResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    this.assertTier3AndSilo2(
      request.tier,
      request.siloPartition,
      requestId,
      ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
      ERR_RAG_ENCLAVE_TIER3_ONLY,
      ERR_RAG_ENCLAVE_SILO2_REQUIRED
    );

    if (request.uploaderRole === 'athlete' || !isBunkerStaffRole(request.uploaderRole)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Solo lo staff autorizzato del club può caricare documenti nell\'archivio protetto del club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
        details: { errorCode: ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN },
      });
    }

    const validation = validateUniversalUploadFile(
      request.fileName,
      request.mimeType,
      request.sizeBytes
    );
    if (!validation.valid) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: validation.message ?? 'File non valido per il caricamento.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
        details: { errorCode: validation.errorCode ?? ERR_UNPARSABLE_FORMAT },
      });
    }

    if (this.cloudEnabled && this.fetchImpl) {
      const formData = new FormData();
      formData.append('clubId', request.clubId);
      formData.append('uploaderRole', request.uploaderRole);
      formData.append('documentType', request.documentType);
      formData.append('confidentialityLevel', request.confidentialityLevel);
      const uploadBlob =
        request.fileBlob ??
        (typeof Blob !== 'undefined'
          ? new Blob([request.fileName], { type: request.mimeType })
          : undefined);
      if (uploadBlob) {
        formData.append('file', uploadBlob, request.fileName);
      }

      const data = await this.executeCloudMultipartPost<UniversalUploadResponse>(
        ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
        formData,
        request.clubId,
        requestId,
        this.mapUploadHttpStatusToErrorCode
      );
      return this.wrapResponse(data, EXECUTION_SOURCE_CLOUD, startMs, requestId);
    }

    const chunksCreated = Math.max(1, Math.ceil(request.sizeBytes / DEFAULT_CHUNK_BYTES));
    const data: UniversalUploadResponse = {
      status: 'success',
      documentId: `doc_rag_${requestId.slice(0, 8)}`,
      privacyLevel: RAG_PRIVACY_LEVEL_KMS,
      chunksCreated,
      embeddingDimensions: RAG_EMBEDDING_DIMENSIONS,
      roleAccessGranted:
        request.confidentialityLevel === 'RESTRICTED_MEDICAL'
          ? ['team_doctor', 'sports_doctor', 'physiotherapist']
          : ['head_coach', 'sc_coach', 'physiotherapist', 'team_doctor', 'sports_doctor'],
      conflictRulesExtracted:
        request.documentType === 'MEDICAL_REPORT' || request.documentType === 'VOICE_NOTE'
          ? [DEFAULT_CLUB_CONFLICT_RULES[0]]
          : [],
      processingEngine: 'ENGINE_4_SERVER_SIDE',
    };
    return this.wrapResponse(data, EXECUTION_SOURCE_LOCAL, startMs, requestId);
  }

  /**
   * Interroga l'enclave Role-Based RAG (`POST /api/v1/club/rag/query-and-verify`) con
   * controllo accessi gerarchico `RLS-Before-LLM`, clonazione stile del coach opzionale e
   * rilevamento deterministico dei conflitti tramite `club_conflict_rules`.
   *
   * @param request Query semantica e parametri RBAC
   * @returns Risposta testuale scoped, citazioni anonimizzate se non clinici ed eventuale `conflictAlert`
   */
  public async queryAndVerify(
    request: RagQueryVerifyRequest
  ): Promise<EngineApiResponse<RagQueryVerifyResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    this.assertTier3AndSilo2(
      request.tier,
      request.siloPartition,
      requestId,
      ENDPOINT_CLUB_RAG_QUERY_VERIFY,
      ERR_RAG_ENCLAVE_TIER3_ONLY,
      ERR_RAG_ENCLAVE_SILO2_REQUIRED
    );

    if (this.cloudEnabled && this.fetchImpl) {
      const data = await this.executeCloudJsonPost<RagQueryVerifyResponse>(
        ENDPOINT_CLUB_RAG_QUERY_VERIFY,
        request,
        request.clubId,
        requestId,
        this.mapRagQueryHttpStatusToErrorCode
      );
      return this.wrapResponse(data, EXECUTION_SOURCE_CLOUD, startMs, requestId);
    }

    const canSeeMedical = isClinicalStaff(request.userRole) && Boolean(request.hasClinicalLicense);
    const scopedCitation = buildRlsScopedCitation(
      DEFAULT_RAW_CITATION,
      request.userRole,
      Boolean(request.hasClinicalLicense)
    );
    const conflictAlert = this.evaluateDeterministicConflict({
      athleteId: request.athleteId,
      exerciseName: request.proposedExerciseName ?? request.query,
      proposedEccentricLoadKg: request.proposedEccentricLoadKg,
      queryText: request.query,
      userRole: request.userRole,
      hasClinicalLicense: Boolean(request.hasClinicalLicense),
      rules: request.customRules,
    });

    const tonePrefix = request.enableCoachStyleCloning
      ? 'Indicazione operativa nello stile del mister: '
      : 'Analisi tecnica archivio del club: ';
    const answerText = conflictAlert
      ? `${tonePrefix}rilevato vincolo attivo su ${conflictAlert.motorLimitations[0] ?? 'carico eccentrico'}. ${conflictAlert.suggestedModification}`
      : `${tonePrefix}nessuna violazione rilevata sulle regole attive nell'archivio del club (${request.targetLanguage.toUpperCase()}).`;

    const data: RagQueryVerifyResponse = {
      status: conflictAlert ? 'conflict_detected' : 'ok',
      answer: answerText,
      rlsEnforced: true,
      rlsPolicy: RAG_RLS_POLICY_LABEL,
      embeddingDimensions: RAG_EMBEDDING_DIMENSIONS,
      isRoleMasked: !canSeeMedical,
      coachStyleToneApplied: request.enableCoachStyleCloning,
      targetLanguage: request.targetLanguage,
      citations: [scopedCitation],
      conflictAlert,
    };

    return this.wrapResponse(data, EXECUTION_SOURCE_LOCAL, startMs, requestId);
  }

  /**
   * Verifica deterministicamente una proposta di esercizio rispetto alle `club_conflict_rules`
   * validate dal medico (`POST /api/v1/club/rag/verify-workout-plan`).
   *
   * @param request Scheda proposta e profilo RBAC del richiedente
   * @returns Esito della verifica con eventuale `RagConflictAlert` mascherato secondo `RLS-Before-LLM`
   */
  public async verifyWorkoutPlan(
    request: VerifyWorkoutPlanRequest
  ): Promise<EngineApiResponse<VerifyWorkoutPlanResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    this.assertTier3AndSilo2(
      request.tier,
      request.siloPartition,
      requestId,
      ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN,
      ERR_RAG_ENCLAVE_TIER3_ONLY,
      ERR_RAG_ENCLAVE_SILO2_REQUIRED
    );

    if (this.cloudEnabled && this.fetchImpl) {
      const data = await this.executeCloudJsonPost<VerifyWorkoutPlanResponse>(
        ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN,
        request,
        request.clubId,
        requestId,
        this.mapVerifyPlanHttpStatusToErrorCode
      );
      return this.wrapResponse(data, EXECUTION_SOURCE_CLOUD, startMs, requestId);
    }

    const canSeeMedical = isClinicalStaff(request.userRole) && Boolean(request.hasClinicalLicense);
    const activeRules = (request.customRules && request.customRules.length > 0
      ? request.customRules
      : DEFAULT_CLUB_CONFLICT_RULES
    ).filter((rule) => rule.isActive);

    const conflictAlert = this.evaluateDeterministicConflict({
      athleteId: request.athleteId,
      exerciseName: request.exerciseName,
      proposedEccentricLoadKg: request.proposedEccentricLoadKg,
      queryText: request.exerciseName,
      userRole: request.userRole,
      hasClinicalLicense: Boolean(request.hasClinicalLicense),
      rules: activeRules,
    });

    const data: VerifyWorkoutPlanResponse = {
      status: conflictAlert ? 'conflict_detected' : 'validated',
      rlsEnforced: true,
      conflictAlert,
      checkedRulesCount: activeRules.length,
      isRoleMasked: !canSeeMedical,
    };

    return this.wrapResponse(data, EXECUTION_SOURCE_LOCAL, startMs, requestId);
  }

  /**
   * Inoltra l'aggiornamento controllato della baseline stagionale al backend (`POST /api/v1/club/analysis/baseline-sync`),
   * mantenendo rigorosamente separata la baseline stagionale (`SEASONAL_BASELINE`) dalla readiness acuta
   * e delegando al server il filtro outlier MAD/IQR.
   *
   * @param request Parametri metrici e scope stagionale
   * @returns Stato di propagazione verso Programmazione (#15) e Readiness
   */
  public async syncSeasonalBaseline(
    request: SeasonalBaselineSyncRequest
  ): Promise<EngineApiResponse<SeasonalBaselineSyncResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    this.assertTier3AndSilo2(
      request.tier,
      request.siloPartition,
      requestId,
      ENDPOINT_CLUB_BASELINE_SYNC,
      ERR_BASELINE_BRIDGE_TIER3_ONLY,
      ERR_BASELINE_BRIDGE_SILO2_REQUIRED
    );

    if (request.scope !== 'SEASONAL_BASELINE') {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'La baseline stagionale è separata dalla readiness acuta giornaliera.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_BASELINE_SYNC,
        details: { errorCode: ERR_BASELINE_BRIDGE_ACUTE_SEPARATED },
      });
    }

    if (!Number.isFinite(request.metricValue) || request.metricValue <= 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Valore baseline non valido per la sincronizzazione server-side.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_BASELINE_SYNC,
        details: { errorCode: ERR_BASELINE_BRIDGE_INVALID_VALUE },
      });
    }

    if (this.cloudEnabled && this.fetchImpl) {
      const data = await this.executeCloudJsonPost<SeasonalBaselineSyncResponse>(
        ENDPOINT_CLUB_BASELINE_SYNC,
        request,
        request.clubId,
        requestId
      );
      return this.wrapResponse(data, EXECUTION_SOURCE_CLOUD, startMs, requestId);
    }

    const data: SeasonalBaselineSyncResponse = {
      status: 'accepted',
      baselineVersion: DEFAULT_BASELINE_VERSION,
      athleteId: request.athleteId,
      metricKey: request.metricKey,
      acceptedValue: Number(request.metricValue.toFixed(3)),
      unit: request.unit,
      outlierFilterMode: 'MAD_IQR_SERVER_SIDE',
      filteredOutlierCount: 0,
      propagatedModules: ['programming', 'readiness'],
      syncedAtIso: new Date().toISOString(),
    };

    return this.wrapResponse(data, EXECUTION_SOURCE_LOCAL, startMs, requestId);
  }

  /**
   * Esporta una sessione clip con annotazioni biomeccaniche nella Vault del club (`FLOW-2C #14`),
   * applicando un watermark forense societario server-side.
   *
   * @param request Metadati della clip e correzioni biomeccaniche trascritte
   * @returns Ricevuta con identificativo Vault e token watermark
   */
  public async saveClipToClubVault(
    request: ClubVaultSaveRequest
  ): Promise<EngineApiResponse<ClubVaultSaveResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    this.assertTier3AndSilo2(
      request.tier,
      request.siloPartition,
      requestId,
      ENDPOINT_CLUB_VAULT_SAVE_EXERCISE,
      ERR_VAULT_SAVER_TIER3_ONLY,
      ERR_VAULT_SAVER_SILO2_REQUIRED
    );

    if (!isBunkerStaffRole(request.userRole)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Solo lo staff del club può salvare clip nell\'Archivio esercizi del club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_VAULT_SAVE_EXERCISE,
        details: { errorCode: ERR_VAULT_SAVER_ROLE_FORBIDDEN },
      });
    }

    if (request.title.trim().length === 0 || request.videoUri.trim().length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Titolo esercizio e URI video sono obbligatori per il salvataggio nell\'Archivio esercizi del club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_VAULT_SAVE_EXERCISE,
        details: { errorCode: ERR_VAULT_SAVER_INVALID_PAYLOAD },
      });
    }

    if (this.cloudEnabled && this.fetchImpl) {
      const data = await this.executeCloudJsonPost<ClubVaultSaveResponse>(
        ENDPOINT_CLUB_VAULT_SAVE_EXERCISE,
        request,
        request.clubId,
        requestId
      );
      return this.wrapResponse(data, EXECUTION_SOURCE_CLOUD, startMs, requestId);
    }

    const data: ClubVaultSaveResponse = {
      status: 'saved',
      vaultExerciseId: `vault_ex_${requestId.slice(0, 8)}`,
      clubId: request.clubId,
      watermarkToken: `T7-KMS-WM-${request.clubId.toUpperCase()}-${requestId.slice(0, 6).toUpperCase()}`,
      catalogModule: 'FLOW_2C_CATALOG',
      correctionsCount: request.corrections.length,
      savedAtIso: new Date().toISOString(),
    };

    return this.wrapResponse(data, EXECUTION_SOURCE_LOCAL, startMs, requestId);
  }

  /**
   * Verifica che il contesto attivo appartenga a Tier 3 Elite e Silo 2 Club Bunker.
   */
  private assertTier3AndSilo2(
    tier: TierLevel,
    siloPartition: DataSiloPartition,
    requestId: string,
    endpoint: string,
    tierErrorCode: string,
    siloErrorCode: string
  ): void {
    if (tier !== TIER_LEVEL_ELITE) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'L\'archivio privato del club e la sincronizzazione della baseline richiedono il piano Club Elite.',
        retryable: false,
        requestId,
        endpoint,
        details: { errorCode: tierErrorCode },
      });
    }

    if (siloPartition !== SILO2_CLUB_BUNKER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Operazione riservata all\'area protetta del club.',
        retryable: false,
        requestId,
        endpoint,
        details: { errorCode: siloErrorCode },
      });
    }
  }

  /**
   * Valuta deterministicamente `club_conflict_rules` in simulazione locale dev-only,
   * applicando lo stesso mascheramento GDPR Art. 9 (`RLS-Before-LLM`) del backend.
   */
  private evaluateDeterministicConflict(params: {
    readonly athleteId: string;
    readonly exerciseName: string;
    readonly proposedEccentricLoadKg?: number;
    readonly queryText: string;
    readonly userRole: UserRole;
    readonly hasClinicalLicense: boolean;
    readonly rules?: readonly ClubConflictRule[];
  }): RagConflictAlert | null {
    const activeRules = (params.rules && params.rules.length > 0
      ? params.rules
      : DEFAULT_CLUB_CONFLICT_RULES
    ).filter((rule) => rule.isActive && rule.validatedByClinician);

    const normalizedTarget = `${params.exerciseName} ${params.queryText}`.toLowerCase();
    const matchedRule = activeRules.find((rule) => {
      const pattern = rule.exercisePattern.toLowerCase();
      const mentionsExercise =
        normalizedTarget.includes(pattern) ||
        SQUAT_KEYWORDS.some((kw) => normalizedTarget.includes(kw));
      if (!mentionsExercise) {
        return false;
      }
      if (typeof params.proposedEccentricLoadKg === 'number') {
        return params.proposedEccentricLoadKg > rule.maxEccentricLoadKg;
      }
      const numericMatch = normalizedTarget.match(/(\d+(?:[.,]\d+)?)\s*kg/i);
      if (numericMatch && numericMatch[1]) {
        const parsedKg = Number.parseFloat(numericMatch[1].replace(',', '.'));
        return Number.isFinite(parsedKg) && parsedKg > rule.maxEccentricLoadKg;
      }
      return normalizedTarget.includes('140');
    });

    if (!matchedRule) {
      return null;
    }

    const canViewClinical = isClinicalStaff(params.userRole) && params.hasClinicalLicense;
    const citation = buildRlsScopedCitation(
      DEFAULT_RAW_CITATION,
      params.userRole,
      params.hasClinicalLicense
    );

    const baseAlert: RagConflictAlert = {
      alertId: `alert_${matchedRule.ruleId.toLowerCase()}`,
      hasConflict: true,
      severity: 'HIGH',
      ruleId: matchedRule.ruleId,
      validatedByClinician: matchedRule.validatedByClinician,
      summary: `Conflitto operativo rilevato per ${params.athleteId}: carico eccentrico superiore al limite (${matchedRule.maxEccentricLoadKg} kg) su vincolo ${matchedRule.jointConstraint}.`,
      motorLimitations: [
        `Carico eccentrico massimo <= ${matchedRule.maxEccentricLoadKg} kg (${matchedRule.jointConstraint})`,
        'Evitare flessione profonda sotto carico eccentrico elevato fino a rivalutazione clinica',
      ],
      sourceCitation: citation,
      suggestedModification:
        'Sostituire lo squat eccentrico pesante con leg press monopodalica a range controllato entro il limite autorizzato.',
      isRoleMasked: !canViewClinical,
    };

    if (canViewClinical) {
      return {
        ...baseAlert,
        restrictedClinicalDetail: DEFAULT_RESTRICTED_CLINICAL_DETAIL,
      };
    }

    return baseAlert;
  }

  /**
   * Esegue una POST JSON autenticata verso l'API Gateway con timeout `AbortController`.
   */
  private async executeCloudJsonPost<TResponse>(
    endpoint: string,
    payload: unknown,
    clubId: string,
    requestId: string,
    errorCodeMapper?: (status: number) => string
  ): Promise<TResponse> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: 0,
        message: 'Fetch API non disponibile nel runtime corrente.',
        retryable: true,
        requestId,
        endpoint,
      });
    }

    const headers: Record<string, string> = {
      [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_IDEMPOTENCY_KEY]: requestId,
      [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
      [HEADER_CLUB_TENANT_ID]: this.resolveTenantId(clubId),
    };

    return this.performCloudFetch<TResponse>(
      endpoint,
      headers,
      JSON.stringify(payload),
      requestId,
      errorCodeMapper
    );
  }

  /**
   * Esegue una POST `multipart/form-data` autenticata senza forzare manualmente `Content-Type`
   * per preservare il boundary generato dal runtime.
   */
  private async executeCloudMultipartPost<TResponse>(
    endpoint: string,
    formData: FormData,
    clubId: string,
    requestId: string,
    errorCodeMapper?: (status: number) => string
  ): Promise<TResponse> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: 0,
        message: 'Fetch API non disponibile nel runtime corrente.',
        retryable: true,
        requestId,
        endpoint,
      });
    }

    const headers: Record<string, string> = {
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_IDEMPOTENCY_KEY]: requestId,
      [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
      [HEADER_CLUB_TENANT_ID]: this.resolveTenantId(clubId),
    };

    return this.performCloudFetch<TResponse>(
      endpoint,
      headers,
      formData,
      requestId,
      errorCodeMapper
    );
  }

  /**
   * Esegue la richiesta `fetch` verso Cloud Run gestendo JWT Bearer, timeout ed errori HTTP mappati.
   */
  private async performCloudFetch<TResponse>(
    endpoint: string,
    headers: Record<string, string>,
    body: BodyInit,
    requestId: string,
    errorCodeMapper?: (status: number) => string
  ): Promise<TResponse> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: 0,
        message: 'Fetch API non disponibile.',
        retryable: true,
        requestId,
        endpoint,
      });
    }

    const token = this.getAuthToken ? await this.getAuthToken() : null;
    if (token) {
      headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token}`;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller !== null ? setTimeout(() => controller.abort(), this.timeoutMs) : null;

    try {
      const response = await this.fetchImpl(`${this.baseUrl}${endpoint}`, {
        method: HTTP_METHOD_POST,
        headers,
        body,
        signal: controller ? controller.signal : undefined,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        const specificErrorCode = errorCodeMapper ? errorCodeMapper(response.status) : mapped.code;
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: mapped.defaultMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint,
          details: { errorCode: specificErrorCode },
        });
      }

      return (await response.json()) as TResponse;
    } catch (error: unknown) {
      if (error instanceof ApiGatewayError) {
        throw error;
      }
      if (error instanceof Error && error.name === ABORT_ERROR_NAME) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_TIMEOUT,
          status: 0,
          message: `Timeout superato verso ${endpoint} (${this.timeoutMs} ms).`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: error instanceof Error ? error.message : 'Errore di rete durante la comunicazione con il servizio di analisi documentale.',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  private resolveTenantId(fallbackClubId: string): string {
    const providerTenant = this.getClubTenantId ? this.getClubTenantId() : null;
    return providerTenant && providerTenant.trim().length > 0 ? providerTenant : fallbackClubId;
  }

  private mapUploadHttpStatusToErrorCode(status: number): string {
    switch (status) {
      case HTTP_STATUS_BAD_REQUEST:
        return ERR_UNPARSABLE_FORMAT;
      case HTTP_STATUS_UNAUTHORIZED:
        return ERR_KMS_AUTH_FAILED;
      case HTTP_STATUS_FORBIDDEN:
        return ERR_ROLE_MASKED_DATA;
      case HTTP_STATUS_UNPROCESSABLE_ENTITY:
        return ERR_MISSING_METRIC_MAP;
      default:
        return status >= HTTP_STATUS_INTERNAL_ERROR ? ERR_VECTOR_SEARCH_FAIL : API_ERROR_CODE_VALIDATION;
    }
  }

  private mapRagQueryHttpStatusToErrorCode(status: number): string {
    switch (status) {
      case HTTP_STATUS_UNAUTHORIZED:
        return ERR_KMS_AUTH_FAILED;
      case HTTP_STATUS_FORBIDDEN:
        return ERR_ROLE_MASKED_DATA;
      default:
        return status >= HTTP_STATUS_INTERNAL_ERROR ? ERR_VECTOR_SEARCH_FAIL : API_ERROR_CODE_UNAUTHORIZED;
    }
  }

  private mapVerifyPlanHttpStatusToErrorCode(status: number): string {
    if (status === HTTP_STATUS_CONFLICT) {
      return ERR_PREVENTIVE_CONFLICT;
    }
    if (status === HTTP_STATUS_FORBIDDEN) {
      return ERR_ROLE_MASKED_DATA;
    }
    return status === HTTP_STATUS_UNAUTHORIZED ? ERR_KMS_AUTH_FAILED : API_ERROR_CODE_CONFLICT;
  }

  private wrapResponse<TData>(
    data: TData,
    executionSource: typeof EXECUTION_SOURCE_CLOUD | typeof EXECUTION_SOURCE_LOCAL,
    startMs: number,
    requestId: string
  ): EngineApiResponse<TData> {
    return {
      data,
      executionSource,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Factory per creare istanze configurabili di `RoleBasedRagClient`.
 *
 * @param options Opzioni opzionali di endpoint e fetch
 * @returns Nuova istanza di `RoleBasedRagClient`
 */
export function createRoleBasedRagClient(
  options: RoleBasedRagClientOptions = {}
): RoleBasedRagClient {
  return new RoleBasedRagClient(options);
}

/** Istanza singleton predefinita usata dai componenti UI e bridge Tier 3 */
export const roleBasedRagClient = new RoleBasedRagClient();
