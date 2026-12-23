/**
 * src/services/api/video-biomechanics-client.ts
 * Client BFF Thin-Client per TASK-027 (Kinepose Kinematic Viewport & Sprint Gait Cockpit — FLOW-4C #16 Tier 3).
 * Gestisce `POST /api/v1/video/analyze-biomechanics` su Silo 2 Club Bunker KMS:
 * - Gating rigoroso Tier 3 (`ERR_BIOMECHANICS_TIER3_ONLY`) e Silo 2 (`ERR_BIOMECHANICS_SILO2_REQUIRED`);
 * - Readout metrici (`10 M TIME`, `STEP`) bloccati a `null` se `isCalibrated === false` (`--` UI, zero numeri fittizi);
 * - Sprite filmstrip server-side (<= 20 frame, prevenzione OOM su iOS/iPadOS Safari);
 * - Serie temporali stickman 60/120fps, profilo sprint DRIVER vs BOUNCER, onda stride L/R, matrice 4x2 e watermark forense.
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 KMS), ADR-03 (ms, s, m, °), ADR-04 e Regole 01/02/03.
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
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
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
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

// ============================================================================
// COSTANTI ENDPOINT, CODICI ERRORE & POLICY FLOW-4C #16 (REGOLA 02)
// ============================================================================

export const ENDPOINT_VIDEO_ANALYZE_BIOMECHANICS = `${API_BASE_PATH}/video/analyze-biomechanics`;
export const ERR_BIOMECHANICS_TIER3_ONLY = 'ERR_BIOMECHANICS_TIER3_ONLY';
export const ERR_BIOMECHANICS_SILO2_REQUIRED = 'ERR_BIOMECHANICS_SILO2_REQUIRED';

export const AI_INFERENCE_TIER_ELITE_100 = 'T7_MODEL_100PCT' as const;
export const MAX_SERVER_FILMSTRIP_THUMBS = 20;
export const DEFAULT_GAIT_FPS = 60;
export const MIN_GAIT_FPS = 15;
export const MS_PER_SECOND = 1000;

const SIM_FRAME_COUNT = 16;
const SIM_THUMB_COUNT = 12;
const SIM_DURATION_SEC = 2.6;
const SIM_CONTACT_GCT_MS = 133;
const SIM_FLIGHT_TIME_MS = 167;
const SIM_TEN_METER_TIME_S = 1.36;
const SIM_STEP_LENGTH_M = 2.30;
const SIM_DUTY_FACTOR_PCT = 44;

// ============================================================================
// CONTRATTI DTO REQUEST / RESPONSE KINEPOSE-GRADE (ZERO ANY)
// ============================================================================

export type HomographyMatrix3x3 = readonly [
  number, number, number,
  number, number, number,
  number, number, number
];

export interface GroundCalibrationPoint {
  readonly id: string;
  readonly label: string;
  /** Coordinata normalizzata immagine [0..1] */
  readonly imageX: number;
  readonly imageY: number;
  /** Coordinata metrica nota al suolo in metri (lunghezza 0..10 m, larghezza 0..2 m) */
  readonly worldX: number;
  readonly worldY: number;
}

export interface KinematicLandmark2D {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly side?: 'R' | 'L' | 'C';
}

export interface KinematicBoneEdge {
  readonly fromId: string;
  readonly toId: string;
}

export interface GaitEventMarker {
  readonly id: string;
  readonly timeSec: number;
  readonly frameIndex: number;
  readonly eventType: 'TOUCHDOWN' | 'TOE_OFF';
  readonly side: 'R' | 'L';
  readonly label: string;
}

export interface BilateralJointAngles {
  readonly knee: { readonly rightDeg: number; readonly leftDeg: number };
  readonly hip: { readonly rightDeg: number; readonly leftDeg: number };
  readonly ankle: { readonly rightDeg: number; readonly leftDeg: number };
  readonly elbow: { readonly rightDeg: number; readonly leftDeg: number };
}

export interface KinematicFrameSample {
  readonly frameIndex: number;
  readonly timestampSec: number;
  readonly comNormalized: { readonly x: number; readonly y: number };
  readonly groundContactSide: 'R' | 'L' | 'FLIGHT';
  readonly landmarks: readonly KinematicLandmark2D[];
  readonly jointAngles: BilateralJointAngles;
}

export interface SprintProfileSummary {
  readonly archetype: 'DRIVER' | 'BOUNCER' | 'BALANCED';
  readonly intensityLabel: string;
  readonly dutyFactorPct: number;
  readonly avgGroundNote: string;
  readonly rationale: string;
  readonly radarScores: {
    readonly stepLengthScore: number;
    readonly frequencyScore: number;
    readonly horizontalForceScore: number;
    readonly stiffnessScore: number;
  };
}

export interface StrideWaveformSeries {
  readonly cycleLabelsPct: readonly string[];
  readonly rightKneeDeg: readonly number[];
  readonly leftKneeDeg: readonly number[];
  readonly rightAverageDeg: number;
  readonly leftAverageDeg: number;
  readonly touchdownCyclePct: number;
}

export interface GaitHeroKpis {
  /** Null se la calibrazione omografica a 4 punti non e stata completata (UI mostra `--`) */
  readonly tenMeterTimeS: number | null;
  readonly contactGctMs: number;
  readonly flightTimeMs: number;
  /** Null se la calibrazione omografica a 4 punti non e stata completata (UI mostra `--`) */
  readonly stepLengthM: number | null;
  readonly temporalUncertaintyMs: number;
}

export interface VideoBiomechanicsRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly fps: number;
  readonly isCalibrated: boolean;
  readonly calibrationPoints?: readonly GroundCalibrationPoint[];
  readonly homographyMatrix?: HomographyMatrix3x3 | null;
  readonly clipLabel?: string;
}

export interface VideoBiomechanicsResponse {
  readonly status: 'success';
  readonly analysisId: string;
  readonly inferenceTier: typeof AI_INFERENCE_TIER_ELITE_100;
  readonly fps: number;
  readonly durationSec: number;
  readonly isCalibrated: boolean;
  readonly kpis: GaitHeroKpis;
  readonly events: readonly GaitEventMarker[];
  readonly edges: readonly KinematicBoneEdge[];
  readonly frames: readonly KinematicFrameSample[];
  readonly sprintProfile: SprintProfileSummary;
  readonly strideWaveform: StrideWaveformSeries;
  readonly filmstripThumbnails: readonly string[];
  readonly forensicWatermark: string;
  readonly analyzedAt: string;
}

export interface VideoBiomechanicsClientOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly getAuthToken?: AuthTokenProvider;
  readonly cloudEnabled?: boolean;
}

// ============================================================================
// GENERATORI DETERMINISTICI DI SNAPSHOT & DATASET CINEMATICO SERVER-EQUIVALENT
// ============================================================================

const STICKMAN_EDGES: readonly KinematicBoneEdge[] = Object.freeze([
  { fromId: 'head', toId: 'neck' },
  { fromId: 'neck', toId: 'shoulder_r' },
  { fromId: 'neck', toId: 'shoulder_l' },
  { fromId: 'shoulder_r', toId: 'elbow_r' },
  { fromId: 'elbow_r', toId: 'wrist_r' },
  { fromId: 'shoulder_l', toId: 'elbow_l' },
  { fromId: 'elbow_l', toId: 'wrist_l' },
  { fromId: 'neck', toId: 'hip_c' },
  { fromId: 'hip_c', toId: 'hip_r' },
  { fromId: 'hip_c', toId: 'hip_l' },
  { fromId: 'hip_r', toId: 'knee_r' },
  { fromId: 'knee_r', toId: 'ankle_r' },
  { fromId: 'hip_l', toId: 'knee_l' },
  { fromId: 'knee_l', toId: 'ankle_l' },
]);

/**
 * Genera miniature SVG leggere lato server (<= 20 frame) per prevenire OOM su Safari iOS.
 */
function buildServerFilmstripThumbnails(count: number): readonly string[] {
  const safeCount = Math.min(MAX_SERVER_FILMSTRIP_THUMBS, Math.max(1, count));
  const thumbs: string[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const strideX = Math.round(28 + (i / Math.max(1, safeCount - 1)) * 104);
    const kneeLift = Math.round(Math.sin((i / safeCount) * Math.PI * 3) * 10);
    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90">',
      '<rect width="160" height="90" fill="#020408"/>',
      '<line x1="8" y1="74" x2="152" y2="74" stroke="#fbbf24" stroke-opacity="0.45" stroke-width="1"/>',
      `<circle cx="${strideX}" cy="24" r="4" fill="#f8fafc"/>`,
      `<line x1="${strideX}" y1="28" x2="${strideX - 4}" y2="48" stroke="#f8fafc" stroke-width="2"/>`,
      `<line x1="${strideX - 4}" y1="48" x2="${strideX + 10}" y2="${60 + kneeLift}" stroke="#22c55e" stroke-width="2"/>`,
      `<line x1="${strideX - 4}" y1="48" x2="${strideX - 14}" y2="${64 - kneeLift}" stroke="#eab308" stroke-width="2"/>`,
      '</svg>',
    ].join('');
    thumbs.push(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
  }

  return thumbs;
}

/**
 * Costruisce una serie cinematica di 16 campioni chiave sincronizzabili sul ciclo del passo.
 */
function buildSimulatedKinematicFrames(durationSec: number, fps: number): readonly KinematicFrameSample[] {
  const frames: KinematicFrameSample[] = [];
  for (let i = 0; i < SIM_FRAME_COUNT; i += 1) {
    const progress = i / (SIM_FRAME_COUNT - 1);
    const phase = progress * Math.PI * 2;
    const comX = Number((0.28 + progress * 0.44).toFixed(3));
    const comY = Number((0.46 - Math.abs(Math.sin(phase)) * 0.04).toFixed(3));
    const swing = Math.sin(phase) * 0.08;
    const oppSwing = Math.sin(phase + Math.PI) * 0.08;

    const landmarks: KinematicLandmark2D[] = [
      { id: 'head', x: comX + 0.02, y: comY - 0.24, side: 'C' },
      { id: 'neck', x: comX + 0.01, y: comY - 0.17, side: 'C' },
      { id: 'shoulder_r', x: comX + 0.015, y: comY - 0.15, side: 'R' },
      { id: 'elbow_r', x: comX - 0.04 + oppSwing * 0.5, y: comY - 0.07, side: 'R' },
      { id: 'wrist_r', x: comX + 0.02 + oppSwing * 0.7, y: comY - 0.04, side: 'R' },
      { id: 'shoulder_l', x: comX - 0.005, y: comY - 0.15, side: 'L' },
      { id: 'elbow_l', x: comX + 0.04 + swing * 0.5, y: comY - 0.07, side: 'L' },
      { id: 'wrist_l', x: comX + 0.08 + swing * 0.7, y: comY - 0.11, side: 'L' },
      { id: 'hip_c', x: comX, y: comY, side: 'C' },
      { id: 'hip_r', x: comX + 0.008, y: comY + 0.01, side: 'R' },
      { id: 'knee_r', x: comX + 0.03 + swing, y: comY + 0.16, side: 'R' },
      { id: 'ankle_r', x: comX + 0.01 + swing * 1.1, y: Math.min(0.84, comY + 0.31), side: 'R' },
      { id: 'hip_l', x: comX - 0.008, y: comY + 0.01, side: 'L' },
      { id: 'knee_l', x: comX + 0.02 + oppSwing, y: comY + 0.16, side: 'L' },
      { id: 'ankle_l', x: comX - 0.01 + oppSwing * 1.1, y: Math.min(0.84, comY + 0.31), side: 'L' },
    ];

    const rightKnee = Math.round(115 + Math.sin(phase) * 39);
    const leftKnee = Math.round(115 + Math.sin(phase + Math.PI) * 39);
    const rightHip = Math.round(138 + Math.cos(phase) * 32);
    const leftHip = Math.round(138 + Math.cos(phase + Math.PI) * 32);
    const rightAnkle = Math.round(112 + Math.sin(phase) * 14);
    const leftAnkle = Math.round(112 + Math.sin(phase + Math.PI) * 14);
    const rightElbow = Math.round(82 + Math.cos(phase) * 18);
    const leftElbow = Math.round(84 + Math.cos(phase + Math.PI) * 19);

    const groundContactSide: KinematicFrameSample['groundContactSide'] =
      Math.sin(phase) > 0.35 ? 'R' : Math.sin(phase) < -0.35 ? 'L' : 'FLIGHT';

    const timestampSec = Number((progress * durationSec).toFixed(3));
    frames.push({
      frameIndex: Math.round(timestampSec * fps),
      timestampSec,
      comNormalized: { x: comX, y: comY },
      groundContactSide,
      landmarks,
      jointAngles: {
        knee: { rightDeg: rightKnee, leftDeg: leftKnee },
        hip: { rightDeg: rightHip, leftDeg: leftHip },
        ankle: { rightDeg: rightAnkle, leftDeg: leftAnkle },
        elbow: { rightDeg: rightElbow, leftDeg: leftElbow },
      },
    });
  }
  return frames;
}

// ============================================================================
// CLIENT BFF VIDEO BIOMECHANICS TIER 3 (FLOW-4C #16)
// ============================================================================

/**
 * Client Thin-Client per l'analisi cinematica Kinepose-grade e Sprint Gait Cockpit (Tier 3 Elite).
 */
export class VideoBiomechanicsClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl?: FetchLike;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly cloudEnabled: boolean;

  /**
   * Inizializza il client BFF Video Biomeccanica Tier 3.
   *
   * @param options Opzioni custom di endpoint, timeout e fetch
   */
  public constructor(options: VideoBiomechanicsClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = options.baseUrl ?? env.apiBaseUrl;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
  }

  /**
   * Inoltra la richiesta di analisi cinematica 60/120fps verso `POST /api/v1/video/analyze-biomechanics`.
   * Applica il gating Tier 3 + Silo 2 KMS e restituisce `--` (`null`) per `10 M TIME` e `STEP`
   * quando la calibrazione omografica 4-punti non e stata completata.
   *
   * @param request Parametri clip, FPS, stato calibrazione e punti omografici
   * @returns Serie temporali stickman, KPI gait, sprint profile, onda stride e watermark forense
   */
  public async analyzeBiomechanics(
    request: VideoBiomechanicsRequest
  ): Promise<EngineApiResponse<VideoBiomechanicsResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier !== TIER_LEVEL_ELITE) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'L\'analisi cinematica avanzata della corsa è riservata al piano Club Elite.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_VIDEO_ANALYZE_BIOMECHANICS,
        details: { errorCode: ERR_BIOMECHANICS_TIER3_ONLY },
      });
    }

    if (request.siloPartition !== SILO2_CLUB_BUNKER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'I flussi video biomeccanici di club richiedono l\'area protetta riservata al club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_VIDEO_ANALYZE_BIOMECHANICS,
        details: { errorCode: ERR_BIOMECHANICS_SILO2_REQUIRED },
      });
    }

    const safeFps = Number.isFinite(request.fps) && request.fps >= MIN_GAIT_FPS
      ? Math.round(request.fps)
      : DEFAULT_GAIT_FPS;

    if (this.cloudEnabled && this.fetchImpl) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId =
        controller !== null ? setTimeout(() => controller.abort(), this.timeoutMs) : null;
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

        const response = await this.fetchImpl(`${this.baseUrl}${ENDPOINT_VIDEO_ANALYZE_BIOMECHANICS}`, {
          method: HTTP_METHOD_POST,
          headers,
          body: JSON.stringify(request),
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
            endpoint: ENDPOINT_VIDEO_ANALYZE_BIOMECHANICS,
          });
        }

        const data = (await response.json()) as VideoBiomechanicsResponse;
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
            endpoint: ENDPOINT_VIDEO_ANALYZE_BIOMECHANICS,
          });
        }
        throw new ApiGatewayError({
          code: API_ERROR_CODE_NETWORK,
          status: null,
          message: error instanceof Error ? error.message : 'Errore di rete durante l\'analisi biomeccanica video.',
          retryable: true,
          requestId,
          endpoint: ENDPOINT_VIDEO_ANALYZE_BIOMECHANICS,
        });
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
      }
    }

    const temporalUncertaintyMs = Number((MS_PER_SECOND / safeFps).toFixed(1));
    const analyzedAt = new Date().toISOString();
    const dateStamp = analyzedAt.slice(0, 10);
    const hasValidHomography =
      Array.isArray(request.homographyMatrix) &&
      request.homographyMatrix.length === 9 &&
      request.homographyMatrix.every(Number.isFinite);
    const calibratedReady = request.isCalibrated === true && hasValidHomography;

    const events: GaitEventMarker[] = [
      {
        id: 'evt_td_r1',
        timeSec: 0.42,
        frameIndex: Math.round(0.42 * safeFps),
        eventType: 'TOUCHDOWN',
        side: 'R',
        label: 'R Touchdown',
      },
      {
        id: 'evt_to_r1',
        timeSec: 0.553,
        frameIndex: Math.round(0.553 * safeFps),
        eventType: 'TOE_OFF',
        side: 'R',
        label: 'R Toe-Off',
      },
      {
        id: 'evt_td_l1',
        timeSec: 1.02,
        frameIndex: Math.round(1.02 * safeFps),
        eventType: 'TOUCHDOWN',
        side: 'L',
        label: 'L Touchdown',
      },
      {
        id: 'evt_to_l1',
        timeSec: 1.153,
        frameIndex: Math.round(1.153 * safeFps),
        eventType: 'TOE_OFF',
        side: 'L',
        label: 'L Toe-Off',
      },
    ];

    return {
      data: {
        status: 'success',
        analysisId: `kine_${generateUuidV4().slice(0, 10)}`,
        inferenceTier: AI_INFERENCE_TIER_ELITE_100,
        fps: safeFps,
        durationSec: SIM_DURATION_SEC,
        isCalibrated: calibratedReady,
        kpis: {
          tenMeterTimeS: calibratedReady ? SIM_TEN_METER_TIME_S : null,
          contactGctMs: SIM_CONTACT_GCT_MS,
          flightTimeMs: SIM_FLIGHT_TIME_MS,
          stepLengthM: calibratedReady ? SIM_STEP_LENGTH_M : null,
          temporalUncertaintyMs,
        },
        events,
        edges: STICKMAN_EDGES,
        frames: buildSimulatedKinematicFrames(SIM_DURATION_SEC, safeFps),
        sprintProfile: {
          archetype: 'DRIVER',
          intensityLabel: 'RED: STRONG (> 8.0)',
          dutyFactorPct: SIM_DUTY_FACTOR_PCT,
          avgGroundNote: 'AVG 5% GROUND · LENGTH VS FREQUENCY',
          rationale: 'Spinta orizzontale prolungata: passi ampi e tempo di contatto elevato in accelerazione.',
          radarScores: {
            stepLengthScore: 86,
            frequencyScore: 68,
            horizontalForceScore: 88,
            stiffnessScore: 74,
          },
        },
        strideWaveform: {
          cycleLabelsPct: ['20%', '30%', '40%', '50%', '60%', '70%', '80%', '90%', '100%'],
          rightKneeDeg: [82, 94, 112, 134, 154, 142, 116, 88, 76],
          leftKneeDeg: [78, 89, 106, 128, 148, 136, 109, 84, 74],
          rightAverageDeg: 107,
          leftAverageDeg: 102,
          touchdownCyclePct: 60,
        },
        filmstripThumbnails: buildServerFilmstripThumbnails(SIM_THUMB_COUNT),
        forensicWatermark: `T7-ELITE | ${request.clubId} | ${request.athleteId} | ${dateStamp}`,
        analyzedAt,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Factory helper per istanziare un client BFF `VideoBiomechanicsClient`.
 *
 * @param options Opzioni di configurazione custom
 * @returns Nuova istanza di VideoBiomechanicsClient
 */
export function createVideoBiomechanicsClient(
  options: VideoBiomechanicsClientOptions = {}
): VideoBiomechanicsClient {
  return new VideoBiomechanicsClient(options);
}

/** Istanza singleton predefinita per il Sprint Gait Cockpit Tier 3 */
export const videoBiomechanicsClient = new VideoBiomechanicsClient();
