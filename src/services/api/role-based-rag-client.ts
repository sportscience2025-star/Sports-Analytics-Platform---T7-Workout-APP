/**
 * src/services/api/role-based-rag-client.ts
 *
 * Scopo:
 * Facade sottile del client BFF Thin-Client per TASK-029 (Cross-Module Baseline Bridge & Private
 * Role-Based RAG — FLOW-4C #16 Tier 3). Estende `BaseBffClient` per chiamate JSON authenticate,
 * delega upload `multipart/form-data`, validazioni e risposte sandbox ai sottomoduli in `./role-based-rag/`.
 *
 * Usato da:
 * - `src/services/api/index.ts`
 * - `src/features/analysis/*` (`ClubVaultExerciseSaver`, `ConflictAlertBanner`, `CrossModuleBaselineBridge`, `RoleBasedRagProxyPanel`)
 * - `tests/role-based-rag-task029.test.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/base-bff-client.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/role-based-rag/*`
 */

import { SILO2_CLUB_BUNKER } from '../../types/tier';
import { BaseBffClient } from './base-bff-client';
import { ApiGatewayError, type EngineApiResponse } from './contracts';
import { generateUuidV4, nowMs } from './engine-adapter';
import type { AuthTokenProvider, ClubTenantIdProvider } from './http-engine-adapter';
import {
  buildLocalBaselineSyncResponse, buildLocalRagQueryResponse, buildLocalUniversalUploadResponse,
  buildLocalVaultSaveResponse, buildLocalVerifyPlanResponse,
} from './role-based-rag/conflictEvaluator';
import {
  ALLOWED_UNIVERSAL_UPLOAD_MIMES, AUDIO_MIME_CHROMIUM_WEBM, AUDIO_MIME_IOS_MP4,
  ENDPOINT_CLUB_BASELINE_SYNC, ENDPOINT_CLUB_RAG_QUERY_VERIFY, ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
  ENDPOINT_CLUB_VAULT_SAVE_EXERCISE, ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN,
  ERR_BASELINE_BRIDGE_ACUTE_SEPARATED, ERR_BASELINE_BRIDGE_INVALID_VALUE,
  ERR_BASELINE_BRIDGE_SILO2_REQUIRED, ERR_BASELINE_BRIDGE_TIER3_ONLY, ERR_KMS_AUTH_FAILED,
  ERR_MISSING_METRIC_MAP, ERR_PREVENTIVE_CONFLICT, ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN,
  ERR_RAG_ENCLAVE_SILO2_REQUIRED, ERR_RAG_ENCLAVE_TIER3_ONLY, ERR_RAG_FILE_TOO_LARGE,
  ERR_RAG_UNSUPPORTED_MEDIA_TYPE, ERR_ROLE_MASKED_DATA, ERR_UNPARSABLE_FORMAT,
  ERR_VAULT_SAVER_INVALID_PAYLOAD, ERR_VAULT_SAVER_ROLE_FORBIDDEN,
  ERR_VAULT_SAVER_SILO2_REQUIRED, ERR_VAULT_SAVER_TIER3_ONLY, ERR_VECTOR_SEARCH_FAIL,
  MAX_UNIVERSAL_UPLOAD_BYTES, RAG_EMBEDDING_DIMENSIONS, RAG_PRIVACY_LEVEL_KMS, RAG_RLS_POLICY_LABEL,
} from './role-based-rag/constants';
import type {
  ClubVaultSaveRequest, ClubVaultSaveResponse, RagQueryVerifyRequest, RagQueryVerifyResponse,
  RoleBasedRagClientOptions, SeasonalBaselineSyncRequest, SeasonalBaselineSyncResponse,
  UniversalUploadRequest, UniversalUploadResponse, VerifyWorkoutPlanRequest, VerifyWorkoutPlanResponse,
} from './role-based-rag/types';
import {
  assertRagTier3AndSilo2, assertValidBaselineSyncRequest, assertValidUniversalUploadRequest,
  assertValidVaultSaveRequest, buildRlsScopedCitation, buildUniversalUploadFormData,
  mapRagQueryHttpStatusToErrorCode, mapUploadHttpStatusToErrorCode, mapVerifyPlanHttpStatusToErrorCode,
  performCloudMultipartPost, resolvePreferredAudioMimeType, validateUniversalUploadFile,
} from './role-based-rag/validatorsAndMasking';

// Riesportazioni pubbliche invariate per piena retrocompatibilità
export {
  ENDPOINT_CLUB_UNIVERSAL_UPLOAD, ENDPOINT_CLUB_RAG_QUERY_VERIFY, ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN,
  ENDPOINT_CLUB_BASELINE_SYNC, ENDPOINT_CLUB_VAULT_SAVE_EXERCISE,
  RAG_EMBEDDING_DIMENSIONS, RAG_PRIVACY_LEVEL_KMS, RAG_RLS_POLICY_LABEL,
  AUDIO_MIME_IOS_MP4, AUDIO_MIME_CHROMIUM_WEBM, MAX_UNIVERSAL_UPLOAD_BYTES, ALLOWED_UNIVERSAL_UPLOAD_MIMES,
  ERR_RAG_ENCLAVE_TIER3_ONLY, ERR_RAG_ENCLAVE_SILO2_REQUIRED, ERR_RAG_UNSUPPORTED_MEDIA_TYPE,
  ERR_RAG_FILE_TOO_LARGE, ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN, ERR_UNPARSABLE_FORMAT,
  ERR_KMS_AUTH_FAILED, ERR_ROLE_MASKED_DATA, ERR_PREVENTIVE_CONFLICT, ERR_MISSING_METRIC_MAP,
  ERR_VECTOR_SEARCH_FAIL, ERR_BASELINE_BRIDGE_TIER3_ONLY, ERR_BASELINE_BRIDGE_SILO2_REQUIRED,
  ERR_BASELINE_BRIDGE_ACUTE_SEPARATED, ERR_BASELINE_BRIDGE_INVALID_VALUE,
  ERR_VAULT_SAVER_TIER3_ONLY, ERR_VAULT_SAVER_SILO2_REQUIRED, ERR_VAULT_SAVER_ROLE_FORBIDDEN,
  ERR_VAULT_SAVER_INVALID_PAYLOAD,
  resolvePreferredAudioMimeType, validateUniversalUploadFile, buildRlsScopedCitation,
};
export type * from './role-based-rag/types';

/**
 * Client Thin-Client per l'enclave Role-Based RAG Tier 3, il Baseline Bridge
 * e il salvataggio clip nella Vault di club (`silo2_club_bunker`).
 */
export class RoleBasedRagClient extends BaseBffClient {
  private readonly authTokenOverride?: AuthTokenProvider;
  private readonly clubTenantOverride?: ClubTenantIdProvider;

  /**
   * Costruisce un'istanza del client BFF Role-Based RAG.
   *
   * @param options Opzioni di configurazione endpoint, auth, fetch e timeout
   */
  public constructor(options: RoleBasedRagClientOptions = {}) {
    super({
      baseUrl: options.baseUrl,
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
      getAuthToken: options.getAuthToken,
      getClubTenantId: options.getClubTenantId,
      cloudEnabled: options.cloudEnabled,
      defaultSiloPartition: SILO2_CLUB_BUNKER,
    });
    this.authTokenOverride = options.getAuthToken;
    this.clubTenantOverride = options.getClubTenantId;
  }

  /**
   * Carica un documento multi-formato o una nota vocale verso Engine 4 (`POST /api/v1/club/analysis/universal-upload`).
   *
   * @param request Richiesta di upload universale nel Bunker Silo 2
   * @returns Ricevuta `Engine 4` con numero di chunk ed eventuali `club_conflict_rules` estratte
   */
  public async uploadDocument(request: UniversalUploadRequest): Promise<EngineApiResponse<UniversalUploadResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertRagTier3AndSilo2(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_UNIVERSAL_UPLOAD, ERR_RAG_ENCLAVE_TIER3_ONLY, ERR_RAG_ENCLAVE_SILO2_REQUIRED);
    assertValidUniversalUploadRequest(request, requestId);

    if (this.cloudEnabled && this.fetchImpl) {
      return performCloudMultipartPost<UniversalUploadResponse>({
        baseUrl: this.baseUrl,
        endpoint: ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
        formData: buildUniversalUploadFormData(request),
        clubId: request.clubId,
        requestId,
        startMs,
        timeoutMs: this.timeoutMs,
        fetchImpl: this.fetchImpl,
        authTokenOverride: this.authTokenOverride,
        clubTenantOverride: this.clubTenantOverride,
        errorCodeMapper: mapUploadHttpStatusToErrorCode,
      });
    }
    return this.buildLocalResponse(buildLocalUniversalUploadResponse(request, requestId), startMs, requestId);
  }

  /**
   * Interroga l'enclave Role-Based RAG (`POST /api/v1/club/rag/query-and-verify`) con politica `RLS-Before-LLM`.
   *
   * @param request Query semantica e parametri RBAC
   * @returns Risposta testuale scoped, citazioni anonimizzate se non clinici ed eventuale `conflictAlert`
   */
  public async queryAndVerify(request: RagQueryVerifyRequest): Promise<EngineApiResponse<RagQueryVerifyResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertRagTier3AndSilo2(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_RAG_QUERY_VERIFY, ERR_RAG_ENCLAVE_TIER3_ONLY, ERR_RAG_ENCLAVE_SILO2_REQUIRED);

    if (this.cloudEnabled && this.fetchImpl) {
      return this.postJsonWithErrorCode<RagQueryVerifyRequest, RagQueryVerifyResponse>(
        ENDPOINT_CLUB_RAG_QUERY_VERIFY,
        request,
        request.clubId,
        requestId,
        mapRagQueryHttpStatusToErrorCode
      );
    }
    return this.buildLocalResponse(buildLocalRagQueryResponse(request), startMs, requestId);
  }

  /**
   * Verifica deterministicamente una proposta di esercizio rispetto alle `club_conflict_rules` validate dal medico.
   *
   * @param request Scheda proposta e profilo RBAC del richiedente
   * @returns Esito della verifica con eventuale `RagConflictAlert` mascherato secondo `RLS-Before-LLM`
   */
  public async verifyWorkoutPlan(request: VerifyWorkoutPlanRequest): Promise<EngineApiResponse<VerifyWorkoutPlanResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertRagTier3AndSilo2(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN, ERR_RAG_ENCLAVE_TIER3_ONLY, ERR_RAG_ENCLAVE_SILO2_REQUIRED);

    if (this.cloudEnabled && this.fetchImpl) {
      return this.postJsonWithErrorCode<VerifyWorkoutPlanRequest, VerifyWorkoutPlanResponse>(
        ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN,
        request,
        request.clubId,
        requestId,
        mapVerifyPlanHttpStatusToErrorCode
      );
    }
    return this.buildLocalResponse(buildLocalVerifyPlanResponse(request), startMs, requestId);
  }

  /**
   * Inoltra l'aggiornamento controllato della baseline stagionale (`POST /api/v1/club/analysis/baseline-sync`).
   *
   * @param request Parametri metrici e scope stagionale
   * @returns Stato di propagazione verso Programmazione (#15) e Readiness
   */
  public async syncSeasonalBaseline(request: SeasonalBaselineSyncRequest): Promise<EngineApiResponse<SeasonalBaselineSyncResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertRagTier3AndSilo2(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_BASELINE_SYNC, ERR_BASELINE_BRIDGE_TIER3_ONLY, ERR_BASELINE_BRIDGE_SILO2_REQUIRED);
    assertValidBaselineSyncRequest(request, requestId);

    if (this.cloudEnabled && this.fetchImpl) {
      return this.postJsonWithErrorCode<SeasonalBaselineSyncRequest, SeasonalBaselineSyncResponse>(
        ENDPOINT_CLUB_BASELINE_SYNC,
        request,
        request.clubId,
        requestId
      );
    }
    return this.buildLocalResponse(buildLocalBaselineSyncResponse(request), startMs, requestId);
  }

  /**
   * Esporta una sessione clip con annotazioni biomeccaniche nella Vault del club (`FLOW-2C #14`).
   *
   * @param request Metadati della clip e correzioni biomeccaniche trascritte
   * @returns Ricevuta con identificativo Vault e token watermark
   */
  public async saveClipToClubVault(request: ClubVaultSaveRequest): Promise<EngineApiResponse<ClubVaultSaveResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertRagTier3AndSilo2(request.tier, request.siloPartition, requestId, ENDPOINT_CLUB_VAULT_SAVE_EXERCISE, ERR_VAULT_SAVER_TIER3_ONLY, ERR_VAULT_SAVER_SILO2_REQUIRED);
    assertValidVaultSaveRequest(request, requestId);

    if (this.cloudEnabled && this.fetchImpl) {
      return this.postJsonWithErrorCode<ClubVaultSaveRequest, ClubVaultSaveResponse>(
        ENDPOINT_CLUB_VAULT_SAVE_EXERCISE,
        request,
        request.clubId,
        requestId
      );
    }
    return this.buildLocalResponse(buildLocalVaultSaveResponse(request, requestId), startMs, requestId);
  }

  /**
   * Esegue una POST JSON tramite `BaseBffClient.postJson` arricchendo eventuali errori HTTP
   * con il codice `details.errorCode` specifico di Engine 4.
   *
   * @param endpoint Percorso endpoint REST
   * @param payload Corpo JSON
   * @param clubId Tenant club Silo 2
   * @param requestId Identificativo richiesta
   * @param errorCodeMapper Mapper opzionale HTTP status -> errorCode
   * @returns Envelope `EngineApiResponse<TResponse>`
   */
  private async postJsonWithErrorCode<TRequest, TResponse>(
    endpoint: string,
    payload: TRequest,
    clubId: string,
    requestId: string,
    errorCodeMapper?: (status: number) => string
  ): Promise<EngineApiResponse<TResponse>> {
    try {
      return await this.postJson<TRequest, TResponse>(endpoint, payload, {
        clubId,
        siloPartition: SILO2_CLUB_BUNKER,
        requestId,
      });
    } catch (error: unknown) {
      if (error instanceof ApiGatewayError && error.status !== null && errorCodeMapper) {
        throw new ApiGatewayError({
          code: error.code,
          status: error.status,
          message: error.message,
          retryable: error.retryable,
          requestId: error.requestId ?? requestId,
          endpoint: error.endpoint ?? endpoint,
          details: { ...(error.details ?? {}), errorCode: errorCodeMapper(error.status) },
        });
      }
      throw error;
    }
  }
}

/**
 * Factory per creare istanze configurabili di `RoleBasedRagClient`.
 *
 * @param options Opzioni opzionali di endpoint e fetch
 * @returns Nuova istanza di `RoleBasedRagClient`
 */
export function createRoleBasedRagClient(options: RoleBasedRagClientOptions = {}): RoleBasedRagClient {
  return new RoleBasedRagClient(options);
}

/** Istanza singleton predefinita usata dai componenti UI e bridge Tier 3 */
export const roleBasedRagClient = new RoleBasedRagClient();
