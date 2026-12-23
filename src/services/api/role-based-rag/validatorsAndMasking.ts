/**
 * src/services/api/role-based-rag/validatorsAndMasking.ts
 *
 * Scopo:
 * Helper puri per selezione codec audio cross-platform (`MediaRecorder`), validazione MIME/size
 * degli upload verso Engine 4, mascheramento citazioni `RLS-Before-LLM`, guardia Tier 3 / Silo 2
 * e mappatura degli HTTP status code sui codici errore di dominio RAG.
 *
 * Usato da:
 * - `src/services/api/role-based-rag/conflictEvaluator.ts`
 * - `src/services/api/role-based-rag-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/role-based-rag/constants.ts`
 * - `src/services/api/role-based-rag/types.ts`
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  isBunkerStaffRole,
  isClinicalStaff,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../../types/tier';
import { getApiAuthCallbacks } from '../auth-context-registry';
import { buildBffEndpointUrl } from '../base-bff-client';
import {
  API_ERROR_CODE_CONFLICT,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_UNAUTHORIZED,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  HTTP_STATUS_CONFLICT,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNAUTHORIZED,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
} from '../contracts';
import { computeElapsedLatencyMs } from '../engine-adapter';
import {
  AUTH_SCHEME_BEARER,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type ClubTenantIdProvider,
  type FetchLike,
} from '../http-engine-adapter';
import {
  ABORT_ERROR_NAME,
  ALLOWED_UNIVERSAL_UPLOAD_MIMES,
  ANONYMIZED_CLINICIAN_LABEL,
  ANONYMIZED_SOURCE_LABEL,
  AUDIO_MIME_CHROMIUM_WEBM,
  AUDIO_MIME_IOS_MP4,
  ENDPOINT_CLUB_BASELINE_SYNC,
  ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
  ENDPOINT_CLUB_VAULT_SAVE_EXERCISE,
  ERR_BASELINE_BRIDGE_ACUTE_SEPARATED,
  ERR_BASELINE_BRIDGE_INVALID_VALUE,
  ERR_KMS_AUTH_FAILED,
  ERR_MISSING_METRIC_MAP,
  ERR_PREVENTIVE_CONFLICT,
  ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN,
  ERR_RAG_FILE_TOO_LARGE,
  ERR_RAG_UNSUPPORTED_MEDIA_TYPE,
  ERR_ROLE_MASKED_DATA,
  ERR_UNPARSABLE_FORMAT,
  ERR_VAULT_SAVER_INVALID_PAYLOAD,
  ERR_VAULT_SAVER_ROLE_FORBIDDEN,
  ERR_VECTOR_SEARCH_FAIL,
  HTTP_STATUS_BAD_REQUEST,
  HTTP_STATUS_INTERNAL_ERROR,
  MAX_UNIVERSAL_UPLOAD_BYTES,
} from './constants';
import type {
  AudioMimeResolverOptions,
  ClubVaultSaveRequest,
  FileValidationResult,
  RagSourceCitation,
  RagSourceCitationRaw,
  SeasonalBaselineSyncRequest,
  UniversalUploadRequest,
} from './types';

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

/**
 * Verifica che il contesto attivo appartenga a Tier 3 Elite e Silo 2 Club Bunker,
 * sollevando `ApiGatewayError` 403 con codice `details.errorCode` specifico di dominio.
 *
 * @param tier Piano abbonamento attivo
 * @param siloPartition Partizione Silo dichiarata
 * @param requestId Identificativo richiesta
 * @param endpoint Endpoint target
 * @param tierErrorCode Codice errore da emettere se tier != `tier3`
 * @param siloErrorCode Codice errore da emettere se silo != `silo2_club_bunker`
 */
export function assertRagTier3AndSilo2(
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
 * Mappa lo status HTTP dell'upload universale al relativo codice errore di dominio Engine 4.
 *
 * @param status Codice HTTP ricevuto dal gateway
 * @returns Codice errore tipizzato di dominio
 */
export function mapUploadHttpStatusToErrorCode(status: number): string {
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

/**
 * Mappa lo status HTTP della query RAG al relativo codice errore di dominio Engine 4.
 *
 * @param status Codice HTTP ricevuto dal gateway
 * @returns Codice errore tipizzato di dominio
 */
export function mapRagQueryHttpStatusToErrorCode(status: number): string {
  switch (status) {
    case HTTP_STATUS_UNAUTHORIZED:
      return ERR_KMS_AUTH_FAILED;
    case HTTP_STATUS_FORBIDDEN:
      return ERR_ROLE_MASKED_DATA;
    default:
      return status >= HTTP_STATUS_INTERNAL_ERROR ? ERR_VECTOR_SEARCH_FAIL : API_ERROR_CODE_UNAUTHORIZED;
  }
}

/**
 * Mappa lo status HTTP della verifica scheda al relativo codice errore di dominio Engine 4.
 *
 * @param status Codice HTTP ricevuto dal gateway
 * @returns Codice errore tipizzato di dominio
 */
export function mapVerifyPlanHttpStatusToErrorCode(status: number): string {
  if (status === HTTP_STATUS_CONFLICT) {
    return ERR_PREVENTIVE_CONFLICT;
  }
  if (status === HTTP_STATUS_FORBIDDEN) {
    return ERR_ROLE_MASKED_DATA;
  }
  return status === HTTP_STATUS_UNAUTHORIZED ? ERR_KMS_AUTH_FAILED : API_ERROR_CODE_CONFLICT;
}

/**
 * Valida ruolo e metadati file per upload universale verso Engine 4.
 *
 * @param request Richiesta di upload universale
 * @param requestId Identificativo richiesta
 */
export function assertValidUniversalUploadRequest(
  request: UniversalUploadRequest,
  requestId: string
): void {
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
  const validation = validateUniversalUploadFile(request.fileName, request.mimeType, request.sizeBytes);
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
}

/**
 * Costruisce il `FormData` multipart pronto per l'endpoint Engine 4 `universal-upload`.
 *
 * @param request Richiesta di upload validata
 * @returns Oggetto `FormData` popolato
 */
export function buildUniversalUploadFormData(request: UniversalUploadRequest): FormData {
  const formData = new FormData();
  formData.append('clubId', request.clubId);
  formData.append('uploaderRole', request.uploaderRole);
  formData.append('documentType', request.documentType);
  formData.append('confidentialityLevel', request.confidentialityLevel);
  const uploadBlob =
    request.fileBlob ??
    (typeof Blob !== 'undefined' ? new Blob([request.fileName], { type: request.mimeType }) : undefined);
  if (uploadBlob) {
    formData.append('file', uploadBlob, request.fileName);
  }
  return formData;
}

/**
 * Valida scope stagionale e valore numerico per il bridge baseline stagionale.
 *
 * @param request Richiesta baseline sync
 * @param requestId Identificativo richiesta
 */
export function assertValidBaselineSyncRequest(
  request: SeasonalBaselineSyncRequest,
  requestId: string
): void {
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
}

/**
 * Valida ruolo staff e metadati obbligatori per il salvataggio clip nella Vault del club.
 *
 * @param request Richiesta salvataggio nella Vault
 * @param requestId Identificativo richiesta
 */
export function assertValidVaultSaveRequest(
  request: ClubVaultSaveRequest,
  requestId: string
): void {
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
}

/** Opzioni di trasporto per POST `multipart/form-data` verso Cloud Run Engine 4 */
export interface MultipartCloudPostParams {
  readonly baseUrl: string;
  readonly endpoint: string;
  readonly formData: FormData;
  readonly clubId: string;
  readonly requestId: string;
  readonly startMs: number;
  readonly timeoutMs: number;
  readonly fetchImpl?: FetchLike;
  readonly authTokenOverride?: AuthTokenProvider;
  readonly clubTenantOverride?: ClubTenantIdProvider;
  readonly errorCodeMapper: (status: number) => string;
}

/**
 * Esegue una POST `multipart/form-data` autenticata senza forzare `Content-Type`
 * per preservare il boundary generato dal runtime.
 *
 * @param params Parametri di chiamata HTTP multipart e override autenticazione
 * @returns Envelope `EngineApiResponse<TResponse>` con `executionSource = 'CLOUD_RUN_HTTP'`
 */
export async function performCloudMultipartPost<TResponse>(
  params: MultipartCloudPostParams
): Promise<EngineApiResponse<TResponse>> {
  if (!params.fetchImpl) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_NETWORK,
      status: 0,
      message: 'Fetch API non disponibile nel runtime corrente.',
      retryable: true,
      requestId: params.requestId,
      endpoint: params.endpoint,
    });
  }

  const tenantProvider = params.clubTenantOverride ?? getApiAuthCallbacks().getClubTenantId;
  const providerTenant = tenantProvider ? tenantProvider() : null;
  const resolvedTenant =
    providerTenant && providerTenant.trim().length > 0 ? providerTenant : params.clubId;
  const headers: Record<string, string> = {
    [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
    [HEADER_REQUEST_ID]: params.requestId,
    [HEADER_IDEMPOTENCY_KEY]: params.requestId,
    [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
    [HEADER_CLUB_TENANT_ID]: resolvedTenant,
  };

  const tokenProvider = params.authTokenOverride ?? getApiAuthCallbacks().getAuthToken;
  const token = tokenProvider ? await tokenProvider() : null;
  if (token) {
    headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token}`;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId =
    controller !== null ? setTimeout(() => controller.abort(), params.timeoutMs) : null;
  try {
    const response = await params.fetchImpl(buildBffEndpointUrl(params.baseUrl, params.endpoint), {
      method: HTTP_METHOD_POST,
      headers,
      body: params.formData,
      signal: controller ? controller.signal : undefined,
    });
    if (!response.ok) {
      const mapped = mapHttpStatusToGatewayError(response.status);
      throw new ApiGatewayError({
        code: mapped.code,
        status: response.status,
        message: mapped.defaultMessage,
        retryable: mapped.retryable,
        requestId: params.requestId,
        endpoint: params.endpoint,
        details: { errorCode: params.errorCodeMapper(response.status) },
      });
    }
    const data = (await response.json()) as TResponse;
    return {
      data,
      executionSource: EXECUTION_SOURCE_CLOUD,
      latencyMs: computeElapsedLatencyMs(params.startMs),
      requestId: params.requestId,
    };
  } catch (error: unknown) {
    if (error instanceof ApiGatewayError) {
      throw error;
    }
    if (error instanceof Error && error.name === ABORT_ERROR_NAME) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_TIMEOUT,
        status: 0,
        message: `Timeout superato verso ${params.endpoint} (${params.timeoutMs} ms).`,
        retryable: true,
        requestId: params.requestId,
        endpoint: params.endpoint,
      });
    }
    throw new ApiGatewayError({
      code: API_ERROR_CODE_NETWORK,
      status: null,
      message:
        error instanceof Error
          ? error.message
          : 'Errore di rete durante la comunicazione con il servizio di analisi documentale.',
      retryable: true,
      requestId: params.requestId,
      endpoint: params.endpoint,
    });
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}
