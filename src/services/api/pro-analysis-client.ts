/**
 * src/services/api/pro-analysis-client.ts
 * Client BFF Thin-Client per TASK-025 (FLOW-4B #10 — Tier 2 Pro Data Analisi):
 * - Handshake crittografico hardware T7 (`POST /api/v1/telemetry/t7-device-handshake`)
 * - Valutazione pose 2D AI 70% e persistenza isolata in `pro_analysis_sessions` (`POST /api/v1/pro/analysis/live-session`, divieto Catalogo Esercizi)
 * - Analisi incrementale soglie lattato T7 con validazione rigorosa campioni ematici (`POST /api/v1/pro/analysis/wearable-t7/lactate`)
 * - Condivisione rigorosamente 1:1 con consenso GDPR Art. 9 e blocco HTTP 403 broadcast (`POST /api/v1/pro/analysis/share-1to1`).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 1 Pro isolato dal Catalogo), ADR-03 e Regole 01/02/03.
 */

import {
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID,
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
  MAX_BLOOD_LACTATE_MMOLL,
  MAX_HEART_RATE_BPM,
  MIN_BLOOD_LACTATE_MMOLL,
  MIN_HEART_RATE_BPM,
} from '../../types/device';
import {
  SILO1_PRO,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import { readApiEnvironment } from './api-client';
import { getApiAuthCallbacks } from './auth-context-registry';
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
import { computeAuditSha256Hex } from './onboarding-client';

// ============================================================================
// COSTANTI ENDPOINT, CODICI ERRORE & POLICY FLOW-4B #10 (REGOLA 02)
// ============================================================================

export const PRO_ANALYSIS_LIVE_SESSION_ENDPOINT = `${API_BASE_PATH}/pro/analysis/live-session`;
export const PRO_ANALYSIS_LACTATE_ENDPOINT = `${API_BASE_PATH}/pro/analysis/wearable-t7/lactate`;
export const PRO_ANALYSIS_SHARE_1TO1_ENDPOINT = `${API_BASE_PATH}/pro/analysis/share-1to1`;
export const T7_DEVICE_HANDSHAKE_ENDPOINT = `${API_BASE_PATH}/telemetry/t7-device-handshake`;

export const ERR_NON_T7_WEARABLE = 'ERR_NON_T7_WEARABLE';
export const ERR_CATALOG_CROSS_WRITE = 'ERR_CATALOG_CROSS_WRITE';
export const ERR_BROADCAST_FORBIDDEN = 'ERR_BROADCAST_FORBIDDEN';
export const ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED = 'ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED';
export const ERR_PRO_TIER_REQUIRED = 'ERR_PRO_TIER_REQUIRED';

export const AI_INFERENCE_TIER_PRO_70 = 'T7_MODEL_70PCT' as const;
export const PRO_ANALYSIS_STORAGE_DESTINATION = 'DATA_ANALYSIS_VAULT' as const;
export const T7_SERIAL_PATTERN = /^T7-[A-Z0-9-]{3,32}$/i;

const ALLOWED_T7_SERVICE_UUIDS: readonly string[] = Object.freeze([
  GATT_T7_VBT_ENCODER_SERVICE_UUID.toLowerCase(),
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID.toLowerCase(),
]);

const HTTP_STATUS_BAD_REQUEST = 400;

const LT1_MMOLL = 2.0;
const LT2_MMOLL = 4.0;
const MIN_CALIBRATED_LACTATE_SAMPLES = 3;
const MAX_PRO_SHARE_RECIPIENTS = 1;
const KNEE_VALGUS_ALERT_THRESHOLD_DEG = 10.0;
const ASYMMETRY_ALERT_THRESHOLD_PCT = 10.0;
const PELVIC_TILT_ALERT_THRESHOLD_DEG = 6.0;
const DEG_CONV = 180 / Math.PI;
const PERCENT_SCALE = 100;
const DEFAULT_ASPECT_RATIO_16_9 = 16 / 9;
const STRAIGHT_ANGLE_DEG = 180;

export const UNCALIBRATED_HR_PROXY_WARNING =
  'Proxy FC non calibrato: in assenza di campioni ematici di lattato (mmol/L) accoppiati a carico esterno, non è fisiologicamente valido stimare soglie fisse a 2.0 e 4.0 mmol/L dalla sola frequenza cardiaca BLE.';

// ============================================================================
// CONTRATTI DTO REQUEST / RESPONSE FLOW-4B
// ============================================================================

export interface PoseLandmark2D {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly confidence?: number;
}

export interface T7DeviceHandshakeRequest {
  readonly tier: TierLevel;
  readonly deviceId: string;
  readonly deviceSerial: string;
  readonly serviceUuid: string;
  readonly challengeNonce?: string;
}

export interface T7DeviceHandshakeResponse {
  readonly verified: true;
  readonly handshakeToken: string;
  readonly deviceId: string;
  readonly deviceSerial: string;
  readonly serviceUuid: string;
  readonly vendor: 'T7_LABS';
  readonly verifiedAt: string;
}

export interface ProLiveSessionRequest {
  readonly tier: TierLevel;
  readonly coachId: string;
  readonly athleteId: string;
  readonly exerciseName: string;
  readonly t7DeviceSerial?: string;
  readonly catalogSync?: boolean;
  readonly videoMetadata: {
    readonly durationSec: number;
    readonly resolution: '720p' | '1080p';
    readonly fps: number;
    readonly aspectRatio?: number;
  };
  readonly landmarksSample: readonly PoseLandmark2D[];
  readonly siloPartition?: DataSiloPartition;
}

export interface ProLiveCorrectionCue {
  readonly timestampSec: number;
  readonly severity: 'info' | 'warning' | 'critical';
  readonly note: string;
}

export interface ProLiveSessionResponse {
  readonly status: 'success';
  readonly analysisSessionId: string;
  readonly storageDestination: typeof PRO_ANALYSIS_STORAGE_DESTINATION;
  readonly catalogSyncPermitted: false;
  readonly inferenceTier: typeof AI_INFERENCE_TIER_PRO_70;
  readonly primaryAngles: {
    readonly kneeFlexionDeg: number;
    readonly hipAngleDeg: number;
  };
  readonly specificAngles: {
    readonly kneeValgusDeg: number;
    readonly pelvicTiltDeg: number;
    readonly asymmetryLeftRightPct: number;
  };
  readonly realtimeCorrections: readonly ProLiveCorrectionCue[];
  readonly summaryConsiderations: string;
  readonly createdAt: string;
}

export interface T7LactateStepSampleDto {
  readonly step: number;
  readonly externalLoad: number;
  readonly externalLoadUnit: 'km/h' | 'W';
  readonly hrBpm: number;
  readonly bloodLactateMmolL?: number | null;
}

export interface T7LactateStepRequest {
  readonly tier: TierLevel;
  readonly t7DeviceSerial: string;
  readonly handshakeToken?: string;
  readonly testType: 'INCREMENTAL_LACTATE_STEP';
  readonly samples: readonly T7LactateStepSampleDto[];
}

export interface T7LactateStepResponse {
  readonly status: 'success';
  readonly mode: 'CALIBRATED_BLOOD_LACTATE' | 'UNCALIBRATED_HR_PROXY';
  readonly inferenceTier: typeof AI_INFERENCE_TIER_PRO_70;
  readonly aerobicThresholdEstHr: number | null;
  readonly anaerobicThresholdEstHr: number | null;
  readonly aerobicThresholdEstLoad: number | null;
  readonly anaerobicThresholdEstLoad: number | null;
  readonly warningMessage: string | null;
  readonly computedAt: string;
}

export interface ProAnalysisShare1To1Request {
  readonly tier: TierLevel;
  readonly analysisSessionId: string;
  readonly coachId: string;
  readonly recipientAthleteIds: readonly string[];
  readonly gdprConsentConfirmed: boolean;
  readonly note?: string;
}

export interface ProAnalysisShare1To1Response {
  readonly status: 'success';
  readonly shareReceiptId: string;
  readonly analysisSessionId: string;
  readonly recipientAthleteId: string;
  readonly storageDestination: typeof PRO_ANALYSIS_STORAGE_DESTINATION;
  readonly auditHashSha256: string;
  readonly sharedAt: string;
}

export interface ProAnalysisClientOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly getAuthToken?: AuthTokenProvider;
  readonly cloudEnabled?: boolean;
}

// ============================================================================
// FUNZIONI HELPER PURE DI ANALISI LATTATO & CINEMATICA SERVER-EQUIVALENT
// ============================================================================

/**
 * Calcola angolo approssimativo sul piano 2D tra tre landmark identificati per prefisso/nome.
 */
function findLandmark(
  landmarks: readonly PoseLandmark2D[],
  id: string
): PoseLandmark2D | undefined {
  return landmarks.find((lm) => lm.id === id);
}

/**
 * Verifica che un landmark 2D esista e possieda coordinate numeriche finite.
 */
function isFiniteLandmark(landmark: PoseLandmark2D | undefined): landmark is PoseLandmark2D {
  return (
    landmark !== undefined &&
    Number.isFinite(landmark.x) &&
    Number.isFinite(landmark.y)
  );
}

/**
 * Calcola l'angolo articolare in gradi tra due vettori 2D usando `Math.acos` con clamping `[-1, 1]`.
 */
function computeVectorAngleDeg(uX: number, uY: number, vX: number, vY: number): number | null {
  const mag = Math.hypot(uX, uY) * Math.hypot(vX, vY);
  if (!Number.isFinite(mag) || mag <= 1e-6) {
    return null;
  }
  const cos = Math.min(1, Math.max(-1, (uX * vX + uY * vY) / mag));
  const angle = Math.acos(cos) * DEG_CONV;
  return Number.isFinite(angle) ? angle : null;
}

/**
 * Interpola linearmente frequenza cardiaca e carico esterno per una concentrazione target di lattato.
 * Richiede una curva monotona ordinata per lattato ematico e non effettua mai estrapolazione oltre
 * l'intervallo osservato: restituisce `null` se la soglia cade fuori dal range dei campioni.
 */
function interpolateThresholdFromSamples(
  samples: readonly (T7LactateStepSampleDto & { bloodLactateMmolL: number })[],
  targetLactateMmol: number
): { hrBpm: number; externalLoad: number } | null {
  if (!Number.isFinite(targetLactateMmol) || samples.length < 2) {
    return null;
  }

  const validSamples = samples.filter(
    (s) =>
      Number.isFinite(s.bloodLactateMmolL) &&
      Number.isFinite(s.hrBpm) &&
      Number.isFinite(s.externalLoad)
  );
  if (validSamples.length < 2) {
    return null;
  }

  const sortedByLactate = [...validSamples].sort(
    (a, b) =>
      a.bloodLactateMmolL - b.bloodLactateMmolL ||
      a.externalLoad - b.externalLoad ||
      a.step - b.step
  );

  const minObserved = sortedByLactate[0].bloodLactateMmolL;
  const maxObserved = sortedByLactate[sortedByLactate.length - 1].bloodLactateMmolL;
  if (targetLactateMmol < minObserved || targetLactateMmol > maxObserved) {
    return null;
  }

  for (let i = 0; i < sortedByLactate.length - 1; i += 1) {
    const a = sortedByLactate[i];
    const b = sortedByLactate[i + 1];

    if (targetLactateMmol >= a.bloodLactateMmolL && targetLactateMmol <= b.bloodLactateMmolL) {
      const span = b.bloodLactateMmolL - a.bloodLactateMmolL;
      const ratio = Math.abs(span) < 1e-6 ? 0.5 : (targetLactateMmol - a.bloodLactateMmolL) / span;
      const hrBpm = Math.round(a.hrBpm + ratio * (b.hrBpm - a.hrBpm));
      const externalLoad = Number((a.externalLoad + ratio * (b.externalLoad - a.externalLoad)).toFixed(1));
      if (!Number.isFinite(hrBpm) || !Number.isFinite(externalLoad)) {
        return null;
      }
      return { hrBpm, externalLoad };
    }
  }

  return null;
}

/**
 * Deriva gli angoli specifici e le correzioni live AI 70% dai landmark compatti inviati dal Worker.
 */
function deriveLiveCorrectionsFromLandmarks(
  landmarks: readonly PoseLandmark2D[],
  aspectRatio: number = DEFAULT_ASPECT_RATIO_16_9
): {
  primaryAngles: ProLiveSessionResponse['primaryAngles'];
  specificAngles: ProLiveSessionResponse['specificAngles'];
  realtimeCorrections: readonly ProLiveCorrectionCue[];
  summaryConsiderations: string;
} {
  const safeAspect =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? aspectRatio
      : DEFAULT_ASPECT_RATIO_16_9;

  const hipR = findLandmark(landmarks, 'hip_r');
  const hipL = findLandmark(landmarks, 'hip_l');
  const kneeR = findLandmark(landmarks, 'knee_r');
  const kneeL = findLandmark(landmarks, 'knee_l');
  const ankleR = findLandmark(landmarks, 'ankle_r');
  const shoulderR = findLandmark(landmarks, 'shoulder_r');

  let kneeFlexionDeg = 148.0;
  let hipAngleDeg = 160.0;
  let kneeValgusDeg = 4.2;
  let pelvicTiltDeg = 2.4;
  let asymmetryLeftRightPct = 3.8;

  if (isFiniteLandmark(hipR) && isFiniteLandmark(kneeR) && isFiniteLandmark(ankleR)) {
    const uX = hipR.x - kneeR.x;
    const uY = hipR.y - kneeR.y;
    const vX = ankleR.x - kneeR.x;
    const vY = ankleR.y - kneeR.y;
    const rawKneeAngle = computeVectorAngleDeg(uX, uY, vX, vY);
    if (rawKneeAngle !== null) {
      kneeFlexionDeg = Number(rawKneeAngle.toFixed(1));
    }

    // Angolo frontale di valgismo reale in gradi compensato per aspect ratio dell'immagine
    const scaledUX = uX * safeAspect;
    const scaledVX = vX * safeAspect;
    const dot = scaledUX * scaledVX + uY * vY;
    const crossMag = Math.abs(scaledUX * vY - uY * scaledVX);
    const frontalAngleDeg = computeVectorAngleDeg(scaledUX, uY, scaledVX, vY);
    if (frontalAngleDeg !== null && Number.isFinite(dot) && Number.isFinite(crossMag)) {
      const valgusFromAtan2 = Math.atan2(crossMag, -dot) * DEG_CONV;
      const valgusFromAcos = Math.abs(STRAIGHT_ANGLE_DEG - frontalAngleDeg);
      const resolvedValgus = Number.isFinite(valgusFromAtan2) ? valgusFromAtan2 : valgusFromAcos;
      kneeValgusDeg = Number(resolvedValgus.toFixed(1));
    }
  }

  if (isFiniteLandmark(shoulderR) && isFiniteLandmark(hipR) && isFiniteLandmark(kneeR)) {
    const uX = shoulderR.x - hipR.x;
    const uY = shoulderR.y - hipR.y;
    const vX = kneeR.x - hipR.x;
    const vY = kneeR.y - hipR.y;
    const rawHipAngle = computeVectorAngleDeg(uX, uY, vX, vY);
    if (rawHipAngle !== null) {
      hipAngleDeg = Number(rawHipAngle.toFixed(1));
    }
  }

  if (isFiniteLandmark(hipR) && isFiniteLandmark(hipL)) {
    const dx = Math.abs(hipR.x - hipL.x);
    const dy = Math.abs(hipR.y - hipL.y);
    pelvicTiltDeg = dx > 1e-4 ? Number((Math.atan2(dy, dx) * DEG_CONV).toFixed(1)) : 2.0;
  }

  if (
    isFiniteLandmark(kneeR) &&
    isFiniteLandmark(kneeL) &&
    isFiniteLandmark(hipR) &&
    isFiniteLandmark(hipL)
  ) {
    const diff = Math.abs(Math.abs(kneeR.y - hipR.y) - Math.abs(kneeL.y - hipL.y));
    const base = Math.max(0.05, (Math.abs(kneeR.y - hipR.y) + Math.abs(kneeL.y - hipL.y)) / 2);
    asymmetryLeftRightPct = Number(((diff / base) * PERCENT_SCALE).toFixed(1));
  }

  const cues: ProLiveCorrectionCue[] = [];
  if (kneeValgusDeg >= KNEE_VALGUS_ALERT_THRESHOLD_DEG) {
    cues.push({
      timestampSec: 0,
      severity: 'critical',
      note: 'Valgismo dinamico ginocchio rilevato: allinea rotula sul secondo dito del piede.',
    });
  }
  if (pelvicTiltDeg >= PELVIC_TILT_ALERT_THRESHOLD_DEG) {
    cues.push({
      timestampSec: 0,
      severity: 'warning',
      note: 'Inclinazione pelvica laterale: stabilizza il bacino in fase di appoggio.',
    });
  }
  if (asymmetryLeftRightPct >= ASYMMETRY_ALERT_THRESHOLD_PCT) {
    cues.push({
      timestampSec: 0,
      severity: 'warning',
      note: `Asimmetria bilaterale ${asymmetryLeftRightPct.toFixed(1)}%: verifica distribuzione carico L/R.`,
    });
  }
  if (cues.length === 0) {
    cues.push({
      timestampSec: 0,
      severity: 'info',
      note: 'Allineamento segmentale entro i parametri fisiologici di riferimento.',
    });
  }

  const summaryConsiderations =
    cues[0].severity === 'info'
      ? 'Controllo cinematico adeguato con deviazione frontale e asimmetria nei limiti di sicurezza.'
      : `Rilevate compensazioni cinematiche (${cues.map((c) => c.note).join(' ')})`;

  return {
    primaryAngles: { kneeFlexionDeg, hipAngleDeg },
    specificAngles: { kneeValgusDeg, pelvicTiltDeg, asymmetryLeftRightPct },
    realtimeCorrections: cues,
    summaryConsiderations,
  };
}

// ============================================================================
// CLIENT BFF PRO DATA ANALISI (FLOW-4B #10)
// ============================================================================

/**
 * Client Thin-Client per orchestrare Live Camera AI 70%, Handshake T7 BLE,
 * analisi incrementale lattato e condivisione 1:1 su Silo 1 Pro.
 */
export class ProAnalysisClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl?: FetchLike;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly cloudEnabled: boolean;

  /**
   * Inizializza il client BFF Pro Data Analisi leggendo la configurazione runtime.
   *
   * @param options Opzioni custom per endpoint, timeout, fetch e auth token
   */
  public constructor(options: ProAnalysisClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = options.baseUrl ?? env.apiBaseUrl;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
  }

  /**
   * Esegue richiesta POST JSON verso il gateway Envoy / Cloud Run.
   */
  private async postJson<TReq, TRes>(endpoint: string, payload: TReq): Promise<EngineApiResponse<TRes>> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Fetch API non disponibile per ProAnalysisClient.',
        retryable: true,
        endpoint,
      });
    }

    const requestId = generateUuidV4();
    const startMs = nowMs();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller !== null ? setTimeout(() => controller.abort(), this.timeoutMs) : null;

    try {
      const headers: Record<string, string> = {
        [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
        [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
        [HEADER_REQUEST_ID]: requestId,
        [HEADER_IDEMPOTENCY_KEY]: requestId,
        [HEADER_SILO_PARTITION]: SILO1_PRO,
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

      const data = (await response.json()) as TRes;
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
        message: error instanceof Error ? error.message : 'Errore di rete durante l\'analisi video.',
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
   * Verifica che il dispositivo BLE associato esponga un servizio GATT certificato T7 e seriale valido.
   *
   * @param request Richiesta di handshake hardware T7
   * @returns Token di sessione hardware T7 verificato
   */
  public async verifyT7DeviceHandshake(
    request: T7DeviceHandshakeRequest
  ): Promise<EngineApiResponse<T7DeviceHandshakeResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier === TIER_LEVEL_CONSUMER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Connessione wearable T7 non consentita nel piano Base.',
        retryable: false,
        requestId,
        endpoint: T7_DEVICE_HANDSHAKE_ENDPOINT,
        details: { errorCode: ERR_PRO_TIER_REQUIRED },
      });
    }

    const normalizedUuid = request.serviceUuid.trim().toLowerCase();
    const isUuidValid = ALLOWED_T7_SERVICE_UUIDS.includes(normalizedUuid);
    const isSerialValid = T7_SERIAL_PATTERN.test(request.deviceSerial.trim());

    if (!isUuidValid || !isSerialValid) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'Dispositivo non supportato nel piano Professionista: connetti un sensore ufficiale a marchio T7.',
        retryable: false,
        requestId,
        endpoint: T7_DEVICE_HANDSHAKE_ENDPOINT,
        details: { errorCode: ERR_NON_T7_WEARABLE },
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<T7DeviceHandshakeRequest, T7DeviceHandshakeResponse>(
        T7_DEVICE_HANDSHAKE_ENDPOINT,
        request
      );
    }

    const verifiedAt = new Date().toISOString();
    const digest = await computeAuditSha256Hex(
      `${request.deviceId}:${request.deviceSerial}:${normalizedUuid}:${verifiedAt}`
    );

    return {
      data: {
        verified: true,
        handshakeToken: `t7hs_${digest.slice(0, 24)}`,
        deviceId: request.deviceId,
        deviceSerial: request.deviceSerial.trim().toUpperCase(),
        serviceUuid: normalizedUuid,
        vendor: 'T7_LABS',
        verifiedAt,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Invia i landmark 2D compatti estratti on-device al modello AI 70% e salva esclusivamente
   * in `pro_analysis_sessions` (Silo 1 Pro), bloccando ogni scrittura verso il Catalogo Esercizi.
   *
   * @param request Payload leggero con landmark 2D e metadati sessione
   * @returns Risultato di analisi AI 70% e conferma destinazione Data Analisi Vault
   */
  public async evaluateLivePoseAndSaveSession(
    request: ProLiveSessionRequest
  ): Promise<EngineApiResponse<ProLiveSessionResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier === TIER_LEVEL_CONSUMER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Analisi video in tempo reale disponibile esclusivamente dal piano Professionista.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
        details: { errorCode: ERR_PRO_TIER_REQUIRED },
      });
    }

    if (request.catalogSync === true && request.tier === TIER_LEVEL_PRO) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Salvataggio nel Catalogo Esercizi non consentito nel piano Professionista: le analisi video restano confinate nell\'archivio di Data Analysis.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
        details: { errorCode: ERR_CATALOG_CROSS_WRITE },
      });
    }

    if (request.landmarksSample.length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Nessun landmark 2D estratto dal Worker on-device.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<ProLiveSessionRequest, ProLiveSessionResponse>(
        PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
        {
          ...request,
          catalogSync: false,
          siloPartition: SILO1_PRO,
        }
      );
    }

    const derived = deriveLiveCorrectionsFromLandmarks(
      request.landmarksSample,
      request.videoMetadata.aspectRatio
    );

    return {
      data: {
        status: 'success',
        analysisSessionId: `an_sess_${generateUuidV4().slice(0, 10)}`,
        storageDestination: PRO_ANALYSIS_STORAGE_DESTINATION,
        catalogSyncPermitted: false,
        inferenceTier: AI_INFERENCE_TIER_PRO_70,
        primaryAngles: derived.primaryAngles,
        specificAngles: derived.specificAngles,
        realtimeCorrections: derived.realtimeCorrections,
        summaryConsiderations: derived.summaryConsiderations,
        createdAt: new Date().toISOString(),
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Analizza un protocollo incrementale di lattato su sensori T7.
   * Calcola LT1 (2.0 mmol/L) e LT2 (4.0 mmol/L) solo in presenza di almeno 3 campioni ematici reali;
   * in assenza di lattato ematico restituisce soglie nulle e avviso esplicito di proxy FC non calibrato.
   *
   * @param request Campioni incrementali e seriale T7
   * @returns Soglie metaboliche stimate oppure modalita proxy FC non calibrata
   */
  public async analyzeT7LactateStepTest(
    request: T7LactateStepRequest
  ): Promise<EngineApiResponse<T7LactateStepResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier === TIER_LEVEL_CONSUMER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Analisi soglie lattato T7 riservata ai piani Professionista e Club Elite.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_LACTATE_ENDPOINT,
        details: { errorCode: ERR_PRO_TIER_REQUIRED },
      });
    }

    if (!T7_SERIAL_PATTERN.test(request.t7DeviceSerial.trim())) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'Seriale sensore T7 non valido o dispositivo terzo non autorizzato.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_LACTATE_ENDPOINT,
        details: { errorCode: ERR_NON_T7_WEARABLE },
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<T7LactateStepRequest, T7LactateStepResponse>(
        PRO_ANALYSIS_LACTATE_ENDPOINT,
        request
      );
    }

    const calibratedSamples = request.samples.filter(
      (s): s is T7LactateStepSampleDto & { bloodLactateMmolL: number } =>
        typeof s.bloodLactateMmolL === 'number' &&
        Number.isFinite(s.bloodLactateMmolL) &&
        s.bloodLactateMmolL >= MIN_BLOOD_LACTATE_MMOLL &&
        s.bloodLactateMmolL <= MAX_BLOOD_LACTATE_MMOLL &&
        Number.isFinite(s.externalLoad) &&
        s.externalLoad > 0 &&
        Number.isFinite(s.hrBpm) &&
        s.hrBpm >= MIN_HEART_RATE_BPM &&
        s.hrBpm <= MAX_HEART_RATE_BPM
    );

    if (calibratedSamples.length < MIN_CALIBRATED_LACTATE_SAMPLES) {
      return {
        data: {
          status: 'success',
          mode: 'UNCALIBRATED_HR_PROXY',
          inferenceTier: AI_INFERENCE_TIER_PRO_70,
          aerobicThresholdEstHr: null,
          anaerobicThresholdEstHr: null,
          aerobicThresholdEstLoad: null,
          anaerobicThresholdEstLoad: null,
          warningMessage: UNCALIBRATED_HR_PROXY_WARNING,
          computedAt: new Date().toISOString(),
        },
        executionSource: EXECUTION_SOURCE_LOCAL,
        latencyMs: computeElapsedLatencyMs(startMs),
        requestId,
      };
    }

    const sorted = [...calibratedSamples].sort(
      (a, b) =>
        a.bloodLactateMmolL - b.bloodLactateMmolL ||
        a.externalLoad - b.externalLoad ||
        a.step - b.step
    );
    const minLactate = sorted[0].bloodLactateMmolL;
    const maxLactate = sorted[sorted.length - 1].bloodLactateMmolL;
    const lt1 = interpolateThresholdFromSamples(sorted, LT1_MMOLL);
    const lt2 = interpolateThresholdFromSamples(sorted, LT2_MMOLL);

    const outOfRangeLabels: string[] = [];
    if (lt1 === null) {
      outOfRangeLabels.push(`LT1 (${LT1_MMOLL.toFixed(1)} mmol/L)`);
    }
    if (lt2 === null) {
      outOfRangeLabels.push(`LT2 (${LT2_MMOLL.toFixed(1)} mmol/L)`);
    }
    const warningMessage =
      outOfRangeLabels.length > 0
        ? `Impossibile determinare ${outOfRangeLabels.join(' e ')} senza estrapolazione: i campioni osservati coprono l'intervallo ${minLactate.toFixed(1)}–${maxLactate.toFixed(1)} mmol/L.`
        : null;

    return {
      data: {
        status: 'success',
        mode: 'CALIBRATED_BLOOD_LACTATE',
        inferenceTier: AI_INFERENCE_TIER_PRO_70,
        aerobicThresholdEstHr: lt1?.hrBpm ?? null,
        anaerobicThresholdEstHr: lt2?.hrBpm ?? null,
        aerobicThresholdEstLoad: lt1?.externalLoad ?? null,
        anaerobicThresholdEstLoad: lt2?.externalLoad ?? null,
        warningMessage,
        computedAt: new Date().toISOString(),
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Condivide una sessione di analisi video Pro in rapporto strettamente 1:1 con un singolo atleta.
   * Blocca qualsiasi tentativo multi-destinatario con HTTP 403 senza mai auto-selezionare un destinatario.
   *
   * @param request Richiesta di condivisione 1:1 con consenso GDPR Art. 9
   * @returns Ricevuta auditata di condivisione 1:1
   */
  public async shareProAnalysisOneToOne(
    request: ProAnalysisShare1To1Request
  ): Promise<EngineApiResponse<ProAnalysisShare1To1Response>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier === TIER_LEVEL_CONSUMER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Condivisione 1:1 analisi biomeccanica non disponibile nel piano Base.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
        details: { errorCode: ERR_PRO_TIER_REQUIRED },
      });
    }

    if (request.recipientAthleteIds.length !== MAX_PRO_SHARE_RECIPIENTS) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Condivisione multipla o massiva non consentita nel piano Professionista: seleziona esattamente 1 singolo atleta destinatario.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
        details: { errorCode: ERR_BROADCAST_FORBIDDEN },
      });
    }

    if (!request.gdprConsentConfirmed) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Conferma il consenso esplicito GDPR Art. 9 prima della condivisione 1:1.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
        details: { errorCode: ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED },
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<ProAnalysisShare1To1Request, ProAnalysisShare1To1Response>(
        PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
        request
      );
    }

    const recipientAthleteId = request.recipientAthleteIds[0];
    const sharedAt = new Date().toISOString();
    const auditHashSha256 = await computeAuditSha256Hex(
      `${request.analysisSessionId}:${request.coachId}:${recipientAthleteId}:${SILO1_PRO}:${sharedAt}`
    );

    return {
      data: {
        status: 'success',
        shareReceiptId: `shr_pro_${generateUuidV4().slice(0, 10)}`,
        analysisSessionId: request.analysisSessionId,
        recipientAthleteId,
        storageDestination: PRO_ANALYSIS_STORAGE_DESTINATION,
        auditHashSha256,
        sharedAt,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Factory per istanziare un client BFF ProAnalysisClient dedicato.
 *
 * @param options Opzioni di configurazione custom
 * @returns Nuova istanza di ProAnalysisClient
 */
export function createProAnalysisClient(
  options: ProAnalysisClientOptions = {}
): ProAnalysisClient {
  return new ProAnalysisClient(options);
}

/** Istanza singleton predefinita per il modulo Data Analisi Pro (FLOW-4B #10) */
export const proAnalysisClient = new ProAnalysisClient();
