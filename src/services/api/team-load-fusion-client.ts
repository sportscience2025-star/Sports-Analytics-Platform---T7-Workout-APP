/**
 * src/services/api/team-load-fusion-client.ts
 * Client BFF Thin-Client per TASK-028 (Team GPS/HRV Fusion, Dual-Role Weighting & Cold Start — FLOW-4C #16 Tier 3).
 * Comunica esclusivamente con Cloud Run Engine 3 (`POST /api/v1/team/z-score-microcycle`) su `silo2_club_bunker`
 * senza mai scaricare nel browser serie storiche Art. 9 grezze dell'intera rosa.
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 KMS), ADR-03 (ms, m) e Regole 01/02/03.
 */

import type { TacticalRole } from '../../types/athlete';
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

// ============================================================================
// COSTANTI ENDPOINT, RUOLI CANONICI & FALLBACK COLD START (REGOLA 02)
// ============================================================================

export const ENDPOINT_TEAM_ZSCORE_MICROCYCLE = `${API_BASE_PATH}/team/z-score-microcycle`;
export const ERR_TEAM_FUSION_TIER3_ONLY = 'ERR_TEAM_FUSION_TIER3_ONLY';
export const ERR_TEAM_FUSION_SILO2_REQUIRED = 'ERR_TEAM_FUSION_SILO2_REQUIRED';

export const INDIVIDUAL_BASELINE_MIN_DAYS = 28;
export const CLUB_COHORT_MIN_ATHLETES = 3;
export const COLD_START_BENCHMARK_BAND_PCT = 20;

const WEIGHT_PRECISION_FACTOR = 1000;
const ZSCORE_FATIGUE_THRESHOLD = -1.2;
const ZSCORE_MODERATE_THRESHOLD = -0.5;
const DEFAULT_HRV_BASELINE_LN = 3.95;
const DEFAULT_HRV_SD_LN = 0.25;
const DEFAULT_HSR_REF_M = 2800;
const DEFAULT_DISTANCE_REF_M = 26000;
const DEFAULT_SD_EXT_RATIO = 0.22;

/** Mapper canonico tra `TacticalRole` (`src/types/athlete.ts`) e codici OpenAPI */
export const TACTICAL_ROLE_TO_OPENAPI_CODE: Readonly<Record<TacticalRole, string>> = Object.freeze({
  goalkeeper: 'PORTIERE',
  center_back: 'DIFENSORE_CENTRALE',
  full_back: 'TERZINO_FLUIDIFICANTE',
  defensive_midfielder: 'MEDIANO_INTERDITTORE',
  central_midfielder: 'CENTROCAMPISTA_CENTRALE',
  attacking_midfielder: 'TREQUARTISTA',
  winger: 'ALA_ATTACCO',
  striker: 'ATTACCANTE_CENTRALE',
  generic_athlete: 'ATLETA_GENERICO',
});

/** Etichette italiane leggibili per ciascun `TacticalRole` */
export const TACTICAL_ROLE_LABELS_IT: Readonly<Record<TacticalRole, string>> = Object.freeze({
  goalkeeper: 'Portiere',
  center_back: 'Difensore Centrale',
  full_back: 'Terzino Fluidificante',
  defensive_midfielder: 'Mediano Interdittore',
  central_midfielder: 'Centrocampista Centrale',
  attacking_midfielder: 'Trequartista',
  winger: 'Ala Offensiva',
  striker: 'Attaccante Centrale',
  generic_athlete: 'Atleta Generico',
});

const ROLE_HSR_COEFFICIENTS: Readonly<Record<TacticalRole, number>> = Object.freeze({
  goalkeeper: 0.25,
  center_back: 0.78,
  full_back: 1.15,
  defensive_midfielder: 0.98,
  central_midfielder: 1.05,
  attacking_midfielder: 1.1,
  winger: 1.25,
  striker: 1.02,
  generic_athlete: 1.0,
});

// ============================================================================
// CONTRATTI DTO ENGINE 3 (`POST /api/v1/team/z-score-microcycle`)
// ============================================================================

export type ColdStartFallbackLevel =
  | 'INDIVIDUAL_HISTORICAL'
  | 'CLUB_COHORT_WEIGHTED_MEDIAN'
  | 'SILO3_BENCHMARK_BAND_20';

export type GpsVendorId = 'Catapult' | 'STATSports' | 'WIMU' | 'GPEXE' | 'T7 GPS';

export interface DualRoleWeightResult {
  readonly primaryWeight: number;
  readonly secondaryWeight: number;
  readonly totalMinutes: number;
  readonly isZeroMinutesFallback: boolean;
}

export interface MicrocycleMetricsInput {
  readonly hrvRmssdMs: number;
  readonly pvtReactionTimeMs: number;
  readonly totalGpsDistanceM: number;
  readonly highSpeedRunningDistanceM: number;
  readonly sprintDistanceM: number;
  readonly accelerationsCount: number;
}

export interface TeamZScoreMicrocycleRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly athleteHistoryDays: number;
  readonly clubCohortSize: number;
  readonly gpsVendor: GpsVendorId;
  readonly primaryRole: TacticalRole;
  readonly secondaryRole?: TacticalRole;
  readonly primaryMinutes: number;
  readonly secondaryMinutes: number;
  readonly currentMicrocycleMetrics: MicrocycleMetricsInput;
}

export interface TeamZScoreMicrocycleResponse {
  readonly status: 'success';
  readonly analysisId: string;
  readonly compositeReadinessZ: number;
  readonly lnRmssd: number;
  readonly lnRmssdZ: number;
  readonly externalLoadZ: number;
  readonly laggedCoupling24hR: number;
  readonly laggedCoupling48hR: number;
  readonly laggedCoupling72hR: number;
  readonly baselineMode: ColdStartFallbackLevel;
  readonly confidenceBandPct: number;
  readonly roleWeightsApplied: Readonly<Record<string, number>>;
  readonly alertFlag: 'OPTIMAL' | 'MODERATE_FATIGUE' | 'HIGH_FATIGUE_RISK';
  readonly recommendedAction: string;
  readonly individualHistoryDays: number;
  readonly clubCohortSize: number;
  readonly computedAt: string;
}

export interface TeamLoadFusionClientOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly getAuthToken?: AuthTokenProvider;
  readonly cloudEnabled?: boolean;
}

// ============================================================================
// FUNZIONI PURE DI MAPPING RUOLI, PONDERAZIONE & COLD START
// ============================================================================

/**
 * Converte un `TacticalRole` canonico del client nel corrispondente codice OpenAPI di `Engine 3`.
 *
 * @param role Ruolo tattico canonico da `src/types/athlete.ts`
 * @returns Codice stringa OpenAPI (es. `TERZINO_FLUIDIFICANTE`)
 */
export function mapTacticalRoleToOpenApi(role: TacticalRole): string {
  return TACTICAL_ROLE_TO_OPENAPI_CODE[role] ?? 'ATLETA_GENERICO';
}

/**
 * Normalizza i minuti giocati nel ruolo primario e secondario garantendo sempre
 * l'invariante `primaryWeight + secondaryWeight === 1.0` e protezione assoluta contro `0/0` (`NaN`).
 *
 * @param primaryMinutes Minuti disputati nel ruolo primario
 * @param secondaryMinutes Minuti disputati nel ruolo secondario
 * @returns Pesi normalizzati `w1` e `w2` la cui somma e esattamente 1.0
 */
export function normalizeDualRoleWeights(
  primaryMinutes: number,
  secondaryMinutes: number
): DualRoleWeightResult {
  const safePrimary = Number.isFinite(primaryMinutes) && primaryMinutes > 0 ? primaryMinutes : 0;
  const safeSecondary = Number.isFinite(secondaryMinutes) && secondaryMinutes > 0 ? secondaryMinutes : 0;
  const totalMinutes = safePrimary + safeSecondary;

  if (totalMinutes <= 0) {
    return {
      primaryWeight: 1.0,
      secondaryWeight: 0.0,
      totalMinutes: 0,
      isZeroMinutesFallback: true,
    };
  }

  const rawPrimary = safePrimary / totalMinutes;
  const primaryWeight = Math.round(rawPrimary * WEIGHT_PRECISION_FACTOR) / WEIGHT_PRECISION_FACTOR;
  const secondaryWeight = Number((1 - primaryWeight).toFixed(3));

  return {
    primaryWeight,
    secondaryWeight,
    totalMinutes,
    isZeroMinutesFallback: false,
  };
}

/**
 * Determina il livello di fallback Cold Start a 3 stadi per atleti senza storico semestrale:
 * 1. `INDIVIDUAL_HISTORICAL`: storico individuale >= 28 giorni
 * 2. `CLUB_COHORT_WEIGHTED_MEDIAN`: coorte interna di ruolo >= 3 atleti
 * 3. `SILO3_BENCHMARK_BAND_20`: benchmark anonimizzato Silo 3 con banda +/- 20%.
 *
 * @param individualDays Giorni di storico individuale continuo
 * @param clubCohortCount Numero di atleti nello stesso ruolo presenti nel club
 * @returns Livello Cold Start attivo
 */
export function resolveColdStartLevel(
  individualDays: number,
  clubCohortCount: number
): ColdStartFallbackLevel {
  const safeDays = Number.isFinite(individualDays) ? Math.max(0, individualDays) : 0;
  const safeCohort = Number.isFinite(clubCohortCount) ? Math.max(0, clubCohortCount) : 0;

  if (safeDays >= INDIVIDUAL_BASELINE_MIN_DAYS) {
    return 'INDIVIDUAL_HISTORICAL';
  }
  if (safeCohort >= CLUB_COHORT_MIN_ATHLETES) {
    return 'CLUB_COHORT_WEIGHTED_MEDIAN';
  }
  return 'SILO3_BENCHMARK_BAND_20';
}

// ============================================================================
// CLIENT BFF TEAM LOAD FUSION (ENGINE 3)
// ============================================================================

/**
 * Client Thin-Client per `POST /api/v1/team/z-score-microcycle` (Cloud Run Engine 3).
 */
export class TeamLoadFusionClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl?: FetchLike;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly cloudEnabled: boolean;

  /**
   * Inizializza il client BFF Team Load Fusion Tier 3.
   *
   * @param options Opzioni custom di endpoint, timeout e fetch
   */
  public constructor(options: TeamLoadFusionClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = options.baseUrl ?? env.apiBaseUrl;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
  }

  /**
   * Invia le metriche del microciclo e i minuti per ruolo a `Engine 3` ricevendo Z-Score composito,
   * coupling GPS/HRV lagged (24h/48h/72h) e livello di fallback Cold Start applicato.
   *
   * @param request Parametri microciclo, ruolo primario/secondario, minuti e storico disponibile
   * @returns Risposta aggregata `TeamZScoreMicrocycleResponse` senza serie raw della rosa
   */
  public async calculateMicrocycleZScore(
    request: TeamZScoreMicrocycleRequest
  ): Promise<EngineApiResponse<TeamZScoreMicrocycleResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier !== TIER_LEVEL_ELITE) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'La fusione GPS/HRV di squadra e il doppio ruolo sono riservati al piano Club Elite.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_TEAM_ZSCORE_MICROCYCLE,
        details: { errorCode: ERR_TEAM_FUSION_TIER3_ONLY },
      });
    }

    if (request.siloPartition !== SILO2_CLUB_BUNKER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Il calcolo Z-Score di squadra richiede l\'area protetta riservata al club.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_TEAM_ZSCORE_MICROCYCLE,
        details: { errorCode: ERR_TEAM_FUSION_SILO2_REQUIRED },
      });
    }

    const metrics = request.currentMicrocycleMetrics;
    const hasValidMetrics =
      metrics !== null &&
      typeof metrics === 'object' &&
      Number.isFinite(metrics.hrvRmssdMs) &&
      metrics.hrvRmssdMs > 0 &&
      Number.isFinite(metrics.pvtReactionTimeMs) &&
      metrics.pvtReactionTimeMs >= 0 &&
      Number.isFinite(metrics.totalGpsDistanceM) &&
      metrics.totalGpsDistanceM >= 0 &&
      Number.isFinite(metrics.highSpeedRunningDistanceM) &&
      metrics.highSpeedRunningDistanceM >= 0 &&
      Number.isFinite(metrics.sprintDistanceM) &&
      metrics.sprintDistanceM >= 0 &&
      Number.isFinite(metrics.accelerationsCount) &&
      metrics.accelerationsCount >= 0;

    if (!hasValidMetrics) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Metriche del microciclo non valide: inserire valori numerici finiti e non negativi (HRV rMSSD > 0 ms).',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_TEAM_ZSCORE_MICROCYCLE,
      });
    }

    const weights = normalizeDualRoleWeights(
      request.primaryMinutes,
      request.secondaryRole ? request.secondaryMinutes : 0
    );
    const primaryCode = mapTacticalRoleToOpenApi(request.primaryRole);
    const secondaryCode = request.secondaryRole
      ? mapTacticalRoleToOpenApi(request.secondaryRole)
      : null;

    const roleWeightsApplied: Record<string, number> = { [primaryCode]: weights.primaryWeight };
    if (secondaryCode && secondaryCode !== primaryCode && weights.secondaryWeight > 0) {
      roleWeightsApplied[secondaryCode] = weights.secondaryWeight;
    } else {
      roleWeightsApplied[primaryCode] = 1.0;
    }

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

        const response = await this.fetchImpl(`${this.baseUrl}${ENDPOINT_TEAM_ZSCORE_MICROCYCLE}`, {
          method: HTTP_METHOD_POST,
          headers,
          body: JSON.stringify({
            ...request,
            tacticalRolesMinutes:
              secondaryCode && secondaryCode !== primaryCode
                ? { [primaryCode]: request.primaryMinutes, [secondaryCode]: request.secondaryMinutes }
                : { [primaryCode]: request.primaryMinutes },
          }),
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
            endpoint: ENDPOINT_TEAM_ZSCORE_MICROCYCLE,
          });
        }

        const data = (await response.json()) as TeamZScoreMicrocycleResponse;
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
            endpoint: ENDPOINT_TEAM_ZSCORE_MICROCYCLE,
          });
        }
        throw new ApiGatewayError({
          code: API_ERROR_CODE_NETWORK,
          status: null,
          message: error instanceof Error ? error.message : 'Errore di rete durante il calcolo del carico di squadra.',
          retryable: true,
          requestId,
          endpoint: ENDPOINT_TEAM_ZSCORE_MICROCYCLE,
        });
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
      }
    }

    const baselineMode = resolveColdStartLevel(
      request.athleteHistoryDays,
      request.clubCohortSize
    );
    const confidenceBandPct =
      baselineMode === 'SILO3_BENCHMARK_BAND_20' ? COLD_START_BENCHMARK_BAND_PCT : 10;

    const safeRmssd = Math.max(5, request.currentMicrocycleMetrics.hrvRmssdMs);
    const lnRmssd = Number(Math.log(safeRmssd).toFixed(3));
    const lnRmssdZ = Number(((lnRmssd - DEFAULT_HRV_BASELINE_LN) / DEFAULT_HRV_SD_LN).toFixed(2));

    const coeffPrimary = ROLE_HSR_COEFFICIENTS[request.primaryRole] ?? 1.0;
    const coeffSecondary = request.secondaryRole
      ? (ROLE_HSR_COEFFICIENTS[request.secondaryRole] ?? 1.0)
      : coeffPrimary;
    const weightedRoleFactor =
      weights.primaryWeight * coeffPrimary + weights.secondaryWeight * coeffSecondary;

    const expectedHsr = DEFAULT_HSR_REF_M * weightedRoleFactor;
    const expectedDist = DEFAULT_DISTANCE_REF_M * (0.85 + 0.15 * weightedRoleFactor);
    const hsrRatio = (request.currentMicrocycleMetrics.highSpeedRunningDistanceM - expectedHsr) / (expectedHsr * DEFAULT_SD_EXT_RATIO);
    const distRatio = (request.currentMicrocycleMetrics.totalGpsDistanceM - expectedDist) / (expectedDist * DEFAULT_SD_EXT_RATIO);
    const externalLoadZ = Number(((hsrRatio * 0.6 + distRatio * 0.4)).toFixed(2));

    const rawCompositeReadinessZ = Number((lnRmssdZ * 0.62 - Math.max(0, externalLoadZ - 0.8) * 0.38).toFixed(2));
    const isCompositeFinite = Number.isFinite(rawCompositeReadinessZ);
    const compositeReadinessZ = isCompositeFinite ? rawCompositeReadinessZ : 0;

    // Coefficienti di coupling lagged GPS esterno -> ln(rMSSD) interno (24h, 48h, 72h)
    const rawCoupling = 0.58 + Math.abs(externalLoadZ) * 0.12;
    const baseCoupling = Number.isFinite(rawCoupling) ? Math.min(0.92, Math.max(0.25, rawCoupling)) : 0.58;
    const laggedCoupling24hR = Number((-baseCoupling * 0.88).toFixed(2));
    const laggedCoupling48hR = Number((-baseCoupling).toFixed(2));
    const laggedCoupling72hR = Number((-baseCoupling * 0.64).toFixed(2));

    // Un compositeReadinessZ non finito non deve mai restituire 'OPTIMAL'
    const alertFlag: TeamZScoreMicrocycleResponse['alertFlag'] =
      !isCompositeFinite || compositeReadinessZ <= ZSCORE_FATIGUE_THRESHOLD
        ? 'HIGH_FATIGUE_RISK'
        : compositeReadinessZ <= ZSCORE_MODERATE_THRESHOLD
          ? 'MODERATE_FATIGUE'
          : 'OPTIMAL';

    const recommendedAction =
      !isCompositeFinite
        ? 'Dati insufficienti o non validi per il calcolo della prontezza composita: verificare i sensori e ripetere l\'acquisizione.'
        : alertFlag === 'HIGH_FATIGUE_RISK'
          ? 'Riduzione 25-30% volume HSR e accelerazioni ad alta intensità nel prossimo microciclo.'
          : alertFlag === 'MODERATE_FATIGUE'
            ? 'Mantenere stimolo neuromuscolare controllato monitorando HRV mattutina a 48h.'
            : 'Carico esterno GPS e risposta autonomica ln(rMSSD) in equilibrio ottimale.';

    return {
      data: {
        status: 'success',
        analysisId: `fuse_${generateUuidV4().slice(0, 10)}`,
        compositeReadinessZ,
        lnRmssd,
        lnRmssdZ,
        externalLoadZ,
        laggedCoupling24hR,
        laggedCoupling48hR,
        laggedCoupling72hR,
        baselineMode,
        confidenceBandPct,
        roleWeightsApplied,
        alertFlag,
        recommendedAction,
        individualHistoryDays: Number.isFinite(request.athleteHistoryDays)
          ? Math.max(0, Math.round(request.athleteHistoryDays))
          : 0,
        clubCohortSize: Number.isFinite(request.clubCohortSize)
          ? Math.max(0, Math.round(request.clubCohortSize))
          : 0,
        computedAt: new Date().toISOString(),
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Factory per istanziare un client BFF `TeamLoadFusionClient`.
 *
 * @param options Opzioni di configurazione custom
 * @returns Nuova istanza di TeamLoadFusionClient
 */
export function createTeamLoadFusionClient(
  options: TeamLoadFusionClientOptions = {}
): TeamLoadFusionClient {
  return new TeamLoadFusionClient(options);
}

/** Istanza singleton condivisa per il modulo Team GPS/HRV Fusion (TASK-028) */
export const teamLoadFusionClient = new TeamLoadFusionClient();
