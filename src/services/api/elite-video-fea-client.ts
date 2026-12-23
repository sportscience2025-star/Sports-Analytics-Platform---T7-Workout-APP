/**
 * src/services/api/elite-video-fea-client.ts
 * Client BFF Thin-Client per TASK-019 (Suite Multi-Camera 4K & FEA Muscle Stress - Tier 3 Elite):
 * - Policy multi-camera: 4K HLS-DRM desktop (fino a 4 stream) vs max 2 stream con proxy 1080p mobile/tablet
 * - Sincronizzazione offset temporale per offset camera-to-camera via requestVideoFrameCallback
 * - Mappa stress muscolare FEA pre-calcolata lato server (N / MPa, ZERO solver FEA client-side)
 * - Workflow doppia firma digitale congiunta FIDO2 (Medico Sociale + Head S&C) su Silo 2 Bunker KMS + WORM
 *
 * Conforme a ADR-01, ADR-02, ADR-04, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  isOrthopedicRehabClinician,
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
  isApiGatewayError,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
} from './contracts';
export { isApiGatewayError };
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
import { readApiEnvironment } from './api-client';
import { computeAuditSha256Hex } from './onboarding-client';

// ============================================================================
// COSTANTI SUITE ELITE 4K, FEA SERVER-SIDE & SECRET VAULT DUAL SIGN (REGOLA 02)
// ============================================================================

export const MAX_SIMULTANEOUS_STREAMS_MOBILE = 2;
export const MAX_SIMULTANEOUS_STREAMS_DESKTOP = 4;
export const ELITE_VIDEO_RES_4K = '4K' as const;
export const ELITE_VIDEO_PROXY_RES_MOBILE = '1080p' as const;
export const MAX_SYNC_OFFSET_MS = 5000;
export const MIN_SYNC_OFFSET_MS = -5000;
export const FEA_STRESS_UNIT_NEWTON = 'N' as const;
export const FEA_STRESS_UNIT_MPA = 'MPa' as const;

export const ENDPOINT_ELITE_FEA_MAP = `${API_BASE_PATH}/catalog/elite/fea-stress-map`;
export const ENDPOINT_ELITE_VAULT_DUAL_SIGN = `${API_BASE_PATH}/catalog/elite/vault/dual-sign`;

export const ELITE_VIDEO_ERROR_TIER3_ONLY = 'ERR_ELITE_TIER3_ONLY';
export const ELITE_VIDEO_ERROR_SILO2_REQUIRED = 'ERR_ELITE_SILO2_REQUIRED';
export const ELITE_VIDEO_ERROR_SAME_SIGNER = 'ERR_ELITE_DUAL_SIGN_SAME_ACCOUNT';
export const ELITE_VIDEO_ERROR_INVALID_SIGNER_ROLE = 'ERR_ELITE_DUAL_SIGN_INVALID_ROLE';
export const ELITE_VIDEO_ERROR_FIDO2_REQUIRED = 'ERR_ELITE_FIDO2_REQUIRED';

export type FeaStressUnit = typeof FEA_STRESS_UNIT_NEWTON | typeof FEA_STRESS_UNIT_MPA;
export type FeaRiskZone = 'nominal' | 'elevated' | 'critical';
export type VaultDualSignSlot = 'team_doctor' | 'head_sc';
export type VaultApprovalStatus =
  | 'locked_pending_signatures'
  | 'partially_signed'
  | 'unlocked_in_secret_vault';

/** Singolo campione FEA pre-calcolato dal solver biomeccanico lato server. */
export interface FeaMuscleStressSample {
  readonly regionId: string;
  readonly muscleName: string;
  readonly peakForceN: number;
  readonly peakStressMpa: number;
  readonly normalizedLoadRatio: number;
  readonly riskZone: FeaRiskZone;
}

/** Payload FEA pre-calcolato server-side su Silo 2 Bunker (zero solver client). */
export interface ServerPrecomputedFeaPayload {
  readonly exerciseId: string;
  readonly solverJobId: string;
  readonly computedServerSide: true;
  readonly siloPartition: 'silo2_club_bunker';
  readonly samples: readonly FeaMuscleStressSample[];
  readonly generatedAtIso: string;
}

/** Descrittore singolo flusso video multi-camera HLS-DRM 4K / proxy mobile 1080p. */
export interface CameraStreamDescriptor {
  readonly id: string;
  readonly label: string;
  readonly hlsManifestUrl: string;
  readonly proxy1080pUrl: string;
  readonly offsetMs: number;
  readonly forensicDrmWatermarkToken: string;
}

/** Policy di riproduzione multi-stream calcolata in base al dispositivo (ADR-04). */
export interface StreamPlaybackPolicy {
  readonly maxActiveStreams: number;
  readonly activeStreamCount: number;
  readonly resolutionLabel: typeof ELITE_VIDEO_RES_4K | typeof ELITE_VIDEO_PROXY_RES_MOBILE;
  readonly transportLabel: string;
}

/** Firma digitale FIDO2 di uno degli slot (Medico Sociale oppure Head S&C). */
export interface VaultFido2Signature {
  readonly slot: VaultDualSignSlot;
  readonly accountId: string;
  readonly signerName: string;
  readonly signerRole: UserRole;
  readonly fido2AssertionHash: string;
  readonly signedAtIso: string;
}

/** Stato persistito di approvazione Secret Vault su Silo 2 Bunker KMS + WORM. */
export interface VaultDualSignRecord {
  readonly vaultItemId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly siloPartition: 'silo2_club_bunker';
  readonly status: VaultApprovalStatus;
  readonly doctorSignature: VaultFido2Signature | null;
  readonly coachSignature: VaultFido2Signature | null;
  readonly kmsKeyId: string;
  readonly wormLocked: boolean;
  readonly auditHashSha256: string;
}

/** Richiesta di recupero mappa stress FEA pre-calcolata server-side. */
export interface FetchPrecomputedFeaRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly exerciseId: string;
}

/** Richiesta di apposizione firma digitale FIDO2 su Secret Vault. */
export interface VaultDualSignRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly currentRecord: VaultDualSignRecord;
  readonly slot: VaultDualSignSlot;
  readonly signerAccountId: string;
  readonly signerName: string;
  readonly signerRole: UserRole;
  readonly signerHasClinicalLicense: boolean;
  readonly fido2AssertionToken: string;
}

export interface EliteVideoFeaClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
}

/**
 * Calcola la policy multi-camera conforme ad ADR-04:
 * - Mobile / Tablet: massimo 2 stream simultanei con proxy 1080p per prevenire OOM decoder
 * - Desktop: fino a 4 stream simultanei 4K tramite HLS-DRM
 *
 * @param requestedStreams - Numero di stream disponibili
 * @param isMobileOrTablet - Flag dispositivo mobile o tablet
 * @returns Policy vincolante su conteggio stream e risoluzione
 */
export function resolveStreamPlaybackPolicy(
  requestedStreams: number,
  isMobileOrTablet: boolean
): StreamPlaybackPolicy {
  const safeRequested = Number.isFinite(requestedStreams) ? Math.max(0, Math.floor(requestedStreams)) : 0;
  if (isMobileOrTablet) {
    const activeStreamCount = Math.min(safeRequested, MAX_SIMULTANEOUS_STREAMS_MOBILE);
    return {
      maxActiveStreams: MAX_SIMULTANEOUS_STREAMS_MOBILE,
      activeStreamCount,
      resolutionLabel: ELITE_VIDEO_PROXY_RES_MOBILE,
      transportLabel: `Proxy ${ELITE_VIDEO_PROXY_RES_MOBILE} Mobile (Max ${MAX_SIMULTANEOUS_STREAMS_MOBILE} Stream)`,
    };
  }

  const activeStreamCount = Math.min(safeRequested, MAX_SIMULTANEOUS_STREAMS_DESKTOP);
  return {
    maxActiveStreams: MAX_SIMULTANEOUS_STREAMS_DESKTOP,
    activeStreamCount,
    resolutionLabel: ELITE_VIDEO_RES_4K,
    transportLabel: `HLS-DRM ${ELITE_VIDEO_RES_4K} Desktop (Max ${MAX_SIMULTANEOUS_STREAMS_DESKTOP} Stream)`,
  };
}

/**
 * Calcola il timestamp sincronizzato (in millisecondi) per una camera secondaria
 * applicando un offset vincolato entro [-5000, +5000] ms senza valori negativi o NaN.
 *
 * @param masterTimeMs - Tempo corrente della camera master (ms)
 * @param offsetMs - Offset temporale della camera secondaria (ms)
 * @returns Timestamp sincronizzato non negativo in millisecondi
 */
export function computeSyncedFrameTimestampMs(masterTimeMs: number, offsetMs: number): number {
  const safeMaster = Number.isFinite(masterTimeMs) ? masterTimeMs : 0;
  const rawOffset = Number.isFinite(offsetMs) ? offsetMs : 0;
  const clampedOffset = Math.max(MIN_SYNC_OFFSET_MS, Math.min(MAX_SYNC_OFFSET_MS, rawOffset));
  return Math.max(0, Math.round(safeMaster + clampedOffset));
}

/**
 * Crea un payload FEA di esempio deterministico emesso dal solver server-side Silo 2.
 *
 * @param exerciseId - ID dell'esercizio analizzato
 * @returns Payload FEA pre-calcolato con tensioni in Newton (N) e Megapascal (MPa)
 */
export function buildDemoServerPrecomputedFeaPayload(exerciseId: string): ServerPrecomputedFeaPayload {
  return {
    exerciseId: exerciseId || 'cli_01',
    solverJobId: `fea_srv_${(exerciseId || 'cli_01').slice(0, 10)}_2026`,
    computedServerSide: true,
    siloPartition: 'silo2_club_bunker',
    generatedAtIso: '2026-12-09T21:00:00.000Z',
    samples: [
      {
        regionId: 'quads',
        muscleName: 'Vasto Laterale & Retto Femorale',
        peakForceN: 2480,
        peakStressMpa: 0.42,
        normalizedLoadRatio: 0.88,
        riskZone: 'critical',
      },
      {
        regionId: 'glutes',
        muscleName: 'Grande Gluteo',
        peakForceN: 1940,
        peakStressMpa: 0.34,
        normalizedLoadRatio: 0.72,
        riskZone: 'elevated',
      },
      {
        regionId: 'hamstrings',
        muscleName: 'Bicipite Femorale (Co-contrazione)',
        peakForceN: 1120,
        peakStressMpa: 0.21,
        normalizedLoadRatio: 0.48,
        riskZone: 'nominal',
      },
      {
        regionId: 'core',
        muscleName: 'Erettori Spinali & Core Profondo',
        peakForceN: 1380,
        peakStressMpa: 0.25,
        normalizedLoadRatio: 0.56,
        riskZone: 'elevated',
      },
      {
        regionId: 'calves',
        muscleName: 'Complesso Gastrocnemio-Soleo',
        peakForceN: 860,
        peakStressMpa: 0.16,
        normalizedLoadRatio: 0.35,
        riskZone: 'nominal',
      },
    ],
  };
}

/**
 * Crea un record iniziale bloccato per il workflow a doppia firma Secret Vault.
 *
 * @param exerciseId - Identificativo esercizio
 * @param exerciseName - Nome leggibile dell'esercizio
 * @returns Record Vault nello stato iniziale `locked_pending_signatures`
 */
export function createInitialVaultDualSignRecord(
  exerciseId: string,
  exerciseName: string
): VaultDualSignRecord {
  return {
    vaultItemId: `vault_${exerciseId || 'elite_01'}`,
    exerciseId: exerciseId || 'elite_01',
    exerciseName: exerciseName || 'Protocollo Archivio esercizi del club',
    siloPartition: 'silo2_club_bunker',
    status: 'locked_pending_signatures',
    doctorSignature: null,
    coachSignature: null,
    kmsKeyId: 'kms-silo2-club-eu-west1-v4',
    wormLocked: false,
    auditHashSha256: 'pending-dual-fido2-signature',
  };
}

/**
 * Client BFF per la Suite Elite 4K, viewer FEA passivo server-side e Secret Vault FIDO2.
 */
export class EliteVideoFeaClient {
  private readonly baseUrl: string;
  private readonly cloudEnabled: boolean;
  private readonly timeoutMs: number;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly fetchImpl?: FetchLike;

  constructor(options: EliteVideoFeaClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = (options.baseUrl ?? env.apiBaseUrl).replace(/\/+$/, '');
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
  }

  private async postJson<TRequest, TResponse>(
    endpoint: string,
    payload: TRequest
  ): Promise<EngineApiResponse<TResponse>> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Connessione di rete non disponibile per il servizio video avanzato.',
        retryable: true,
        endpoint,
      });
    }

    const requestId = generateUuidV4();
    const startMs = nowMs();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller !== null
        ? setTimeout(() => controller.abort(), this.timeoutMs)
        : null;

    try {
      const headers: Record<string, string> = {
        [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
        [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
        [HEADER_REQUEST_ID]: requestId,
        [HEADER_IDEMPOTENCY_KEY]: requestId,
        [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
      };
      const token = this.getAuthToken ? await this.getAuthToken() : null;
      if (token) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token}`;
      }

      const response = await this.fetchImpl(`${this.baseUrl}${endpoint}`, {
        method: HTTP_METHOD_POST,
        headers,
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: mapped.defaultMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint,
        });
      }

      const data = (await response.json()) as TResponse;
      return {
        data,
        executionSource: EXECUTION_SOURCE_CLOUD,
        latencyMs: computeElapsedLatencyMs(startMs),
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
          message: `Timeout gateway dopo ${this.timeoutMs} ms`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: error instanceof Error ? error.message : 'Errore di rete durante il servizio video avanzato.',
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

  /**
   * Recupera dal backend la mappa di tensione FEA pre-calcolata su Silo 2 Club Bunker.
   * Nessun calcolo agli elementi finiti viene mai eseguito nel client.
   *
   * @param request - Tier attivo, partizione Silo 2 ed ID esercizio
   * @returns Mappa FEA pre-calcolata con valori in Newton (N) e Megapascal (MPa)
   */
  async fetchPrecomputedFeaStressMap(
    request: FetchPrecomputedFeaRequest
  ): Promise<EngineApiResponse<ServerPrecomputedFeaPayload>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier !== TIER_LEVEL_ELITE) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Video multi-camera 4K e mappe di stress muscolare riservati esclusivamente al piano Club Elite.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ELITE_FEA_MAP,
        details: { errorCode: ELITE_VIDEO_ERROR_TIER3_ONLY },
      });
    }

    if (request.siloPartition !== SILO2_CLUB_BUNKER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Accesso riservato all\'area protetta del club per le mappe di stress muscolare.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ELITE_FEA_MAP,
        details: { errorCode: ELITE_VIDEO_ERROR_SILO2_REQUIRED },
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<FetchPrecomputedFeaRequest, ServerPrecomputedFeaPayload>(
        ENDPOINT_ELITE_FEA_MAP,
        request
      );
    }

    return {
      data: buildDemoServerPrecomputedFeaPayload(request.exerciseId),
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Appone una firma FIDO2 sullo slot richiesto (Medico Sociale oppure Head S&C).
   * Sblocca il Secret Vault (`unlocked_in_secret_vault`, `wormLocked: true`) solo quando
   * entrambe le firme sono presenti su due account distinti.
   *
   * @param request - Richiesta di firma con ruolo, licenza clinica e token FIDO2
   * @returns Stato aggiornato del record Vault
   */
  async signSecretVaultExercise(
    request: VaultDualSignRequest
  ): Promise<EngineApiResponse<VaultDualSignRecord>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier !== TIER_LEVEL_ELITE) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Doppia firma dell\'Archivio esercizi del club riservata esclusivamente al piano Club Elite.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ELITE_VAULT_DUAL_SIGN,
        details: { errorCode: ELITE_VIDEO_ERROR_TIER3_ONLY },
      });
    }

    if (request.siloPartition !== SILO2_CLUB_BUNKER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Archivio esercizi del club disponibile solo nell\'area protetta del club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ELITE_VAULT_DUAL_SIGN,
        details: { errorCode: ELITE_VIDEO_ERROR_SILO2_REQUIRED },
      });
    }

    if (!request.fido2AssertionToken.trim()) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Asserzione crittografica FIDO2 obbligatoria per firmare nell\'Archivio esercizi del club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_ELITE_VAULT_DUAL_SIGN,
        details: { errorCode: ELITE_VIDEO_ERROR_FIDO2_REQUIRED },
      });
    }

    if (request.slot === 'team_doctor') {
      if (!isOrthopedicRehabClinician(request.signerRole) || !request.signerHasClinicalLicense) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_FORBIDDEN,
          status: HTTP_STATUS_FORBIDDEN,
          message: 'Lo slot Medico Sociale richiede Medico o Fisioterapista con licenza attiva.',
          retryable: false,
          requestId,
          endpoint: ENDPOINT_ELITE_VAULT_DUAL_SIGN,
          details: { errorCode: ELITE_VIDEO_ERROR_INVALID_SIGNER_ROLE },
        });
      }
      if (request.currentRecord.coachSignature?.accountId === request.signerAccountId) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_FORBIDDEN,
          status: HTTP_STATUS_FORBIDDEN,
          message: 'La doppia firma congiunta richiede due account distinti per Medico Sociale e Head S&C.',
          retryable: false,
          requestId,
          endpoint: ENDPOINT_ELITE_VAULT_DUAL_SIGN,
          details: { errorCode: ELITE_VIDEO_ERROR_SAME_SIGNER },
        });
      }
    } else {
      if (request.signerRole !== 'head_coach' && request.signerRole !== 'sc_coach') {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_FORBIDDEN,
          status: HTTP_STATUS_FORBIDDEN,
          message: 'Lo slot Head S&C richiede il ruolo di Capo Allenatore o Preparatore Atletico.',
          retryable: false,
          requestId,
          endpoint: ENDPOINT_ELITE_VAULT_DUAL_SIGN,
          details: { errorCode: ELITE_VIDEO_ERROR_INVALID_SIGNER_ROLE },
        });
      }
      if (request.currentRecord.doctorSignature?.accountId === request.signerAccountId) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_FORBIDDEN,
          status: HTTP_STATUS_FORBIDDEN,
          message: 'La doppia firma congiunta richiede due account distinti per Medico Sociale e Head S&C.',
          retryable: false,
          requestId,
          endpoint: ENDPOINT_ELITE_VAULT_DUAL_SIGN,
          details: { errorCode: ELITE_VIDEO_ERROR_SAME_SIGNER },
        });
      }
    }

    if (this.cloudEnabled) {
      return this.postJson<VaultDualSignRequest, VaultDualSignRecord>(
        ENDPOINT_ELITE_VAULT_DUAL_SIGN,
        request
      );
    }

    const signedAtIso = new Date().toISOString();
    const fido2AssertionHash = await computeAuditSha256Hex(
      `${request.slot}:${request.signerAccountId}:${request.fido2AssertionToken}:${signedAtIso}`
    );

    const newSignature: VaultFido2Signature = {
      slot: request.slot,
      accountId: request.signerAccountId,
      signerName: request.signerName,
      signerRole: request.signerRole,
      fido2AssertionHash,
      signedAtIso,
    };

    const doctorSignature =
      request.slot === 'team_doctor' ? newSignature : request.currentRecord.doctorSignature;
    const coachSignature =
      request.slot === 'head_sc' ? newSignature : request.currentRecord.coachSignature;

    const bothSigned = Boolean(doctorSignature && coachSignature);
    const nextStatus: VaultApprovalStatus = bothSigned
      ? 'unlocked_in_secret_vault'
      : 'partially_signed';

    const auditHashSha256 = await computeAuditSha256Hex(
      `${request.currentRecord.vaultItemId}:${doctorSignature?.accountId ?? 'none'}:${coachSignature?.accountId ?? 'none'}:${nextStatus}`
    );

    return {
      data: {
        ...request.currentRecord,
        status: nextStatus,
        doctorSignature,
        coachSignature,
        wormLocked: bothSigned,
        auditHashSha256,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Factory helper per istanziare `EliteVideoFeaClient`.
 * @param options - Opzioni opzionali di endpoint, timeout e fetch custom
 * @returns Nuova istanza di `EliteVideoFeaClient`
 */
export function createEliteVideoFeaClient(
  options: EliteVideoFeaClientOptions = {}
): EliteVideoFeaClient {
  return new EliteVideoFeaClient(options);
}

export const eliteVideoFeaClient = new EliteVideoFeaClient();
