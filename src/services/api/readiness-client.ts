/**
 * src/services/api/readiness-client.ts
 * Client BFF Thin-Client per TASK-023: Readiness Section — I 6 Pilastri Metodologici (Tier 3 ONLY).
 *
 * Espone dietro confine API (`ApiGatewayError`, `TIER_LEVEL_ELITE`, `SILO2_CLUB_BUNKER`, `isBunkerStaffRole`)
 * tutti i calcoli di:
 * 1. Pilastro 1: PVT-B 3 minuti (RT mediano, 1/RT, 10% fastest/slowest, lapsus > 355 ms, false start < 100 ms)
 * 2. Pilastro 2: Comparazione contestuale Mattutino a Digiuno vs Pre-Sessione Acuta
 * 3. Pilastro 3: 4 Domini Disaccoppiati (Fisiologico, Neurocognitivo, Neuromuscolare, Tolleranza Carico)
 * 4. Pilastro 4: Robust Z-Score MAD con soglia calibrazione (< 7 campioni) e fallback MeanAD (1.2533)
 * 5. Pilastro 5: Architettura Rischio Infortuni a Due Fasi (Fase 1 Red Flag Deterministica + Fase 2 Multivariata)
 * 6. Pilastro 6: Modulazione Selettiva dei Carichi e payload ClinicalRedFlagAlert GDPR Art. 9.
 *
 * Conforme ad ADR-01 (Thin-Client), ADR-02 (Silo 2 Bunker), Regola 01 (strict TS, zero any, zero emoji)
 * e Regola 02 (costanti in MAIUSCOLO, JSDoc).
 */

import type { Athlete, AthleticAvailabilityStatus } from '../../types/athlete';
import { asMilliseconds, type Milliseconds } from '../../types/physics';
import {
  BASELINE_ROLLING_WINDOW_DAYS,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_MAX_VALID_RT_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
  type DecoupledSubScores,
  type InjuryAlertLevel,
  type InjuryRiskEvaluation,
  type PvtBMetrics,
  type RobustZScoreWindow,
  type TestingContext,
  type TrainingReadinessComposite,
} from '../../types/readiness';
import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  isBunkerStaffRole,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import type { ClinicalRedFlagPayload } from '../../components/common/ClinicalRedFlagAlert';
import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';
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

// ============================================================================
// COSTANTI METODOLOGICHE E CONTRATTI ENDPOINT READINESS (REGOLA 02)
// ============================================================================

export const MIN_BASELINE_SAMPLES = 7;
export const MEAN_AD_CONSISTENCY_CONSTANT = 1.2533;
export const ASYMMETRY_RED_FLAG_PCT = 15;
export const ACWR_RED_FLAG_THRESHOLD = 1.5;
export const PVTB_MIN_ISI_MS = 1000;
export const PVTB_MAX_ISI_MS = 4000;
export const NEURAL_ZSCORE_RED_FLAG = -1.5;

export const ENDPOINT_READINESS_EVALUATE = `${API_BASE_PATH}/club/readiness/evaluate`;
export const ENDPOINT_READINESS_PVTB_SUBMIT = `${API_BASE_PATH}/club/readiness/pvtb-submit`;

export const ERR_READINESS_TIER3_ONLY = 'ERR_READINESS_TIER3_ONLY';
export const ERR_READINESS_SILO2_REQUIRED = 'ERR_READINESS_SILO2_REQUIRED';
export const ERR_READINESS_ROLE_DENIED = 'ERR_READINESS_ROLE_DENIED';

export const READINESS_BLOCKED_ROLES: readonly UserRole[] = Object.freeze([
  'athlete',
  'researcher',
]);

export const PVTB_LAPSES_RED_FLAG_COUNT = 5;
export const ASYMMETRY_HARD_STOP_PCT = 20;
export const ACWR_HARD_STOP_THRESHOLD = 1.75;
export const TWO_PHASE_RATIONALE_MAX_PCT = 70;

const MS_PER_SECOND_INV = 1000;
const TOP_DECILE_FRACTION = 0.1;
const MIN_DECILE_COUNT = 1;
const SCORE_MIN = 0;
const SCORE_MAX = 100;
const DOMAIN_CAUTION_THRESHOLD = 75;
const DOMAIN_OVERLOAD_THRESHOLD = 55;
const PVTB_OPTIMAL_INV_SPEED = 4.2;
const PVTB_MIN_INV_SPEED = 2.0;
const PVTB_LAPSE_PENALTY_POINTS = 6;
const ROUND_1_DEC_FACTOR = 10;
const ROUND_3_DEC_FACTOR = 1000;
const DELTA_RT_SIGNIFICANT_MS = 25;
const DELTA_INV_RT_SIGNIFICANT = 0.25;
const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
const DEFAULT_USER_ID = 'staff_elite_01';

export {
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_MAX_VALID_RT_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  BASELINE_ROLLING_WINDOW_DAYS,
};

// ============================================================================
// TIPI E CONTRATTI STRICT DEL MODULO READINESS
// ============================================================================

export type BaselineCalibrationStatus = 'CALIBRATING_BASELINE' | 'CALIBRATED';

export type LoadModulationAction = 'BLOCKED' | 'REDUCED' | 'MAINTAINED' | 'PRIORITIZED';

export type RedFlagCode =
  | 'ASYMMETRY_RED_FLAG'
  | 'ACWR_RED_FLAG'
  | 'NEURAL_PVT_DEFICIT'
  | 'CLINICAL_AVAILABILITY_LOCK';

export interface PvtBTrialInput {
  readonly rtMs: number;
  readonly isiMs?: number;
  readonly stimulusIndex?: number;
}

export interface ReadinessFourDomainsView {
  readonly physiologicalScore: number;
  readonly neurocognitiveScore: number;
  readonly neuromuscularScore: number;
  readonly workloadToleranceScore: number;
  readonly subjectiveWellnessScore: number;
}

export type ZScoreDirection = 'higher_is_better' | 'lower_is_better';

export interface RobustZScoreResult extends RobustZScoreWindow {
  readonly baselineStatus: BaselineCalibrationStatus;
  readonly sampleCount: number;
  readonly minRequiredSamples: number;
  readonly usedMeanAdFallback: boolean;
  readonly direction?: ZScoreDirection;
}

export interface DualTestingComparison {
  readonly morningMetrics: PvtBMetrics;
  readonly preSessionMetrics: PvtBMetrics;
  readonly deltaMedianRtMs: number;
  readonly deltaMeanSpeedInvRt: number;
  readonly deltaLapsesCount: number;
  readonly deltaVariabilityMs: number;
  readonly acuteNeuralDropDetected: boolean;
  readonly interpretationSummary: string;
}

export interface RedFlagTrigger {
  readonly code: RedFlagCode;
  readonly severity: 'caution' | 'hard_stop';
  readonly title: string;
  readonly measuredLabel: string;
  readonly thresholdLabel: string;
  readonly operationalNote: string;
}

export interface LoadModulationRecommendation {
  readonly id: string;
  readonly stimulusDomain: string;
  readonly action: LoadModulationAction;
  readonly intensityModifierPct: number;
  readonly volumeModifierPct: number;
  readonly rationale: string;
}

export interface ReadinessEvaluationInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly role: UserRole;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly clubId?: string;
  readonly userId?: string;
  readonly subScores: DecoupledSubScores;
  readonly asymmetryPct?: number;
  readonly acwrValue?: number;
  readonly pvtMorning?: PvtBMetrics;
  readonly pvtPreSession?: PvtBMetrics;
  readonly zScores?: readonly RobustZScoreResult[];
  readonly availabilityStatus?: AthleticAvailabilityStatus;
  readonly restrictedClinicalDetail?: string;
  readonly simulateOffline?: boolean;
}

export interface ReadinessEvaluationResponse {
  readonly composite: TrainingReadinessComposite;
  readonly fourDomains: ReadinessFourDomainsView;
  readonly zScores: readonly RobustZScoreResult[];
  readonly riskEvaluation: InjuryRiskEvaluation;
  readonly redFlagTriggers: readonly RedFlagTrigger[];
  readonly loadModulationRecommendations: readonly LoadModulationRecommendation[];
  readonly clinicalRedFlagPayload: ClinicalRedFlagPayload | null;
  readonly dualComparison: DualTestingComparison | null;
  readonly baselineStatus: BaselineCalibrationStatus;
}

export interface PvtBSubmissionInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly role: UserRole;
  readonly athleteId: string;
  readonly clubId?: string;
  readonly userId?: string;
  readonly context: TestingContext;
  readonly trials: readonly (number | PvtBTrialInput)[];
  readonly wasTabHidden: boolean;
  readonly testTimestamp?: string;
  readonly simulateOffline?: boolean;
}

export interface PvtBSubmissionResponse {
  readonly metrics: PvtBMetrics;
  readonly acceptedForBaseline: boolean;
  readonly validationMessage: string;
}

export interface ReadinessClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
  readonly syncQueue?: SyncQueueService;
}

export interface TeamReadinessOverviewItem {
  readonly athleteId: string;
  readonly athleteName: string;
  readonly alertLevel: InjuryAlertLevel;
  readonly fourDomains: ReadinessFourDomainsView;
  readonly baselineStatus: BaselineCalibrationStatus;
  readonly acwrValue: number;
  readonly asymmetryPct: number;
  readonly hasRedFlags: boolean;
}

// ============================================================================
// UTILITY NUMERICHE E STATISTICA ROBUSTA (ZERO NaN / ZERO DIVISIONI PER ZERO)
// ============================================================================

/**
 * Limita un punteggio numerico nell'intervallo canonico [0..100] con arrotondamento sicuro.
 *
 * @param value - Valore numerico grezzo
 * @returns Punteggio intero finito compreso tra 0 e 100
 */
function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return SCORE_MIN;
  }
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, Math.round(value)));
}

/**
 * Arrotonda un numero finito a 1 cifra decimale.
 *
 * @param value - Numero da arrotondare
 * @returns Numero finito arrotondato a 1 decimale
 */
function round1(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * ROUND_1_DEC_FACTOR) / ROUND_1_DEC_FACTOR;
}

/**
 * Arrotonda un numero finito a 3 cifre decimali.
 *
 * @param value - Numero da arrotondare
 * @returns Numero finito arrotondato a 3 decimali
 */
function round3(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * ROUND_3_DEC_FACTOR) / ROUND_3_DEC_FACTOR;
}

/**
 * Calcola la mediana di un array numerico gia ordinato in senso crescente.
 *
 * @param sortedValues - Array ordinato di valori finiti
 * @returns Mediana oppure 0 se array vuoto
 */
function computeMedianFromSorted(sortedValues: readonly number[]): number {
  const count = sortedValues.length;
  if (count === 0) {
    return 0;
  }
  const mid = Math.floor(count / 2);
  if (count % 2 === 1) {
    return sortedValues[mid];
  }
  return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
}

/**
 * Calcola la media aritmetica di un array numerico.
 *
 * @param values - Array di numeri finiti
 * @returns Media aritmetica oppure 0 se vuoto
 */
function computeMean(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  let sum = 0;
  for (const val of values) {
    sum += val;
  }
  return sum / values.length;
}

/**
 * Calcola la deviazione standard campionaria (o 0 con meno di 2 valori).
 *
 * @param values - Array di numeri finiti
 * @returns Deviazione standard finita in ms
 */
function computeSampleStdDev(values: readonly number[]): number {
  if (values.length < 2) {
    return 0;
  }
  const mean = computeMean(values);
  let squaredDiffSum = 0;
  for (const val of values) {
    const diff = val - mean;
    squaredDiffSum += diff * diff;
  }
  return Math.sqrt(squaredDiffSum / (values.length - 1));
}

// ============================================================================
// GUARDIA DI ACCESSO TIER 3 / SILO 2 / RBAC BUNKER STAFF
// ============================================================================

/**
 * Verifica in modo rigoroso che il chiamante soddisfi i vincoli Tier 3 Elite Club,
 * partizione `silo2_club_bunker` e ruolo staff operativo (`isBunkerStaffRole`).
 * Esclude esplicitamente `'athlete'` e `'researcher'`, lanciando `ApiGatewayError` 403.
 *
 * @param tier - Piano abbonamento attivo
 * @param siloPartition - Partizione logica dichiarata
 * @param role - Ruolo RBAC dell'utente corrente
 * @param endpoint - Endpoint gateway per diagnostica
 * @param requestId - Identificativo richiesta opzionale
 */
export function assertReadinessTier3Access(
  tier: TierLevel,
  siloPartition: DataSiloPartition,
  role: UserRole,
  endpoint: string,
  requestId?: string
): void {
  if (tier !== TIER_LEVEL_ELITE) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Sezione Readiness avanzata a 6 Pilastri riservata esclusivamente al piano Club Elite.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_READINESS_TIER3_ONLY },
    });
  }

  if (siloPartition !== SILO2_CLUB_BUNKER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Contesto dati protetto del club obbligatorio per il monitoraggio readiness.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_READINESS_SILO2_REQUIRED },
    });
  }

  if (!isBunkerStaffRole(role)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Accesso riservato allo staff tecnico e sanitario autorizzato del club.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_READINESS_ROLE_DENIED, role },
    });
  }
}

// ============================================================================
// PILASTRO 1: ELABORAZIONE PVT-B (3 MINUTI / BASNER & DINGES)
// ============================================================================

/**
 * Elabora le metriche psicometriche del test PVT-B filtrando false start (< 100 ms),
 * lapsus (> 355 ms), risposte valide ([100..2000 ms]) e invalidazione automatica
 * in caso di perdita visibilita scheda (`wasTabHidden === true`).
 *
 * @param trials - Sequenza dei tempi di reazione in ms (numeri o oggetti `PvtBTrialInput`)
 * @param context - Contesto somministrazione (`morning_fasted` vs `pre_session_acute`)
 * @param wasTabHidden - Flag di cambio tab/perdita focus durante la prova
 * @param testTimestamp - Timestamp ISO opzionale del completamento
 * @returns Struttura canonica `PvtBMetrics` con stato di validita
 */
export function computePvtBMetricsFromTrials(
  trials: readonly (number | PvtBTrialInput)[],
  context: TestingContext,
  wasTabHidden: boolean,
  testTimestamp: string = new Date().toISOString()
): PvtBMetrics {
  const validRts: number[] = [];
  let totalStimuliCount = 0;
  let falseStartsCount = 0;
  let lapsesCount = 0;

  for (const item of trials) {
    const rtMs = typeof item === 'number' ? item : item.rtMs;
    if (!Number.isFinite(rtMs)) {
      continue;
    }

    totalStimuliCount += 1;

    if (rtMs < PVTB_FALSE_START_THRESHOLD_MS) {
      falseStartsCount += 1;
      continue;
    }

    if (rtMs <= PVTB_MAX_VALID_RT_MS) {
      validRts.push(rtMs);
      if (rtMs > PVTB_LAPSE_THRESHOLD_MS) {
        lapsesCount += 1;
      }
      continue;
    }

    // Risposta oltre 2000 ms: esclusa dai tempi validi e conteggiata come lapsus da mancata reazione
    lapsesCount += 1;
  }

  const validResponsesCount = validRts.length;
  const isTestValid = !wasTabHidden && validResponsesCount >= 1;

  if (validResponsesCount === 0) {
    return {
      testTimestamp,
      context,
      totalStimuliCount,
      validResponsesCount: 0,
      medianRtMs: asMilliseconds(0),
      mean10PercentFastestMs: asMilliseconds(0),
      mean10PercentSlowestMs: asMilliseconds(0),
      meanSpeedInvRt: 0,
      lapsesCount,
      falseStartsCount,
      intraIndividualVariabilityMs: asMilliseconds(0),
      isTestValid: false,
    };
  }

  const sortedValid = [...validRts].sort((a, b) => a - b);
  const decileCount = Math.max(
    MIN_DECILE_COUNT,
    Math.ceil(sortedValid.length * TOP_DECILE_FRACTION)
  );
  const fastestDecile = sortedValid.slice(0, decileCount);
  const slowestDecile = sortedValid.slice(-decileCount);

  let invRtSum = 0;
  for (const rt of sortedValid) {
    invRtSum += MS_PER_SECOND_INV / rt;
  }

  const medianRtMs = asMilliseconds(round1(computeMedianFromSorted(sortedValid)));
  const mean10PercentFastestMs = asMilliseconds(round1(computeMean(fastestDecile)));
  const mean10PercentSlowestMs = asMilliseconds(round1(computeMean(slowestDecile)));
  const meanSpeedInvRt = round3(invRtSum / validResponsesCount);
  const intraIndividualVariabilityMs = asMilliseconds(
    round1(computeSampleStdDev(sortedValid))
  );

  return {
    testTimestamp,
    context,
    totalStimuliCount,
    validResponsesCount,
    medianRtMs,
    mean10PercentFastestMs,
    mean10PercentSlowestMs,
    meanSpeedInvRt,
    lapsesCount,
    falseStartsCount,
    intraIndividualVariabilityMs,
    isTestValid,
  };
}

// ============================================================================
// PILASTRO 2: PROTOCOLLO DUAL-TESTING (MATTUTINO VS PRE-SESSIONE ACUTA)
// ============================================================================

/**
 * Confronta il test mattutino a digiuno (baseline diurna) con la verifica acuta pre-sessione,
 * evidenziando cali di vigilanza neurale o incremento dei lapsus prima dell'allenamento.
 *
 * @param morningMetrics - Metriche PVT-B del test mattutino a digiuno
 * @param preSessionMetrics - Metriche PVT-B del test pre-sessione acuta
 * @returns Oggetto comparativo `DualTestingComparison` con delta e sintesi operativa
 */
export function compareDualTestingProtocols(
  morningMetrics: PvtBMetrics,
  preSessionMetrics: PvtBMetrics
): DualTestingComparison {
  const deltaMedianRtMs = round1(
    Number(preSessionMetrics.medianRtMs) - Number(morningMetrics.medianRtMs)
  );
  const deltaMeanSpeedInvRt = round3(
    preSessionMetrics.meanSpeedInvRt - morningMetrics.meanSpeedInvRt
  );
  const deltaLapsesCount = preSessionMetrics.lapsesCount - morningMetrics.lapsesCount;
  const deltaVariabilityMs = round1(
    Number(preSessionMetrics.intraIndividualVariabilityMs) -
      Number(morningMetrics.intraIndividualVariabilityMs)
  );

  const hasInvalidTest = !morningMetrics.isTestValid || !preSessionMetrics.isTestValid;
  const acuteNeuralDropDetected =
    !hasInvalidTest &&
    (deltaMedianRtMs >= DELTA_RT_SIGNIFICANT_MS ||
      deltaMeanSpeedInvRt <= -DELTA_INV_RT_SIGNIFICANT ||
      deltaLapsesCount >= 2);

  let interpretationSummary =
    'Vigilanza pre-sessione allineata al riferimento mattutino: sistema nervoso centrale pronto al carico programmato.';

  if (hasInvalidTest) {
    interpretationSummary =
      'Almeno una rilevazione non risulta valida per cambio finestra o risposte insufficienti: ripetere la prova prima di modulare il carico.';
  } else if (acuteNeuralDropDetected) {
    interpretationSummary =
      'Rilevato calo acuto della reattività neurale rispetto al mattino: ridurre le richieste ad alta velocità reattiva e privilegiare attivazione controllata.';
  } else if (deltaMedianRtMs <= -DELTA_RT_SIGNIFICANT_MS && deltaLapsesCount <= 0) {
    interpretationSummary =
      'Attivazione neurale in miglioramento rispetto al mattino: buona disponibilità ai blocchi esplosivi e cognitivi.';
  }

  return {
    morningMetrics,
    preSessionMetrics,
    deltaMedianRtMs,
    deltaMeanSpeedInvRt,
    deltaLapsesCount,
    deltaVariabilityMs,
    acuteNeuralDropDetected,
    interpretationSummary,
  };
}

// ============================================================================
// PILASTRO 3: MAPPATURA 4 DOMINI DISACCOPPIATI
// ============================================================================

/**
 * Converte le metriche PVT-B valide in un indice normalizzato [0..100] per il dominio neurocognitivo.
 *
 * @param pvtMetrics - Metriche PVT-B validate
 * @returns Punteggio 0-100 coerente con velocità reciproca (1/RT) e penalità lapsus
 */
function computeNeurocognitiveScoreFromPvt(pvtMetrics: PvtBMetrics): number {
  const speedSpan = Math.max(0.1, PVTB_OPTIMAL_INV_SPEED - PVTB_MIN_INV_SPEED);
  const normalizedSpeed =
    ((pvtMetrics.meanSpeedInvRt - PVTB_MIN_INV_SPEED) / speedSpan) * SCORE_MAX;
  const lapsePenalty = pvtMetrics.lapsesCount * PVTB_LAPSE_PENALTY_POINTS;
  return clampScore(normalizedSpeed - lapsePenalty);
}

/**
 * Mappa i campi canonici di `DecoupledSubScores` nei 4 domini indipendenti della Readiness
 * senza mai comprimere o mascherare un deficit acuto in una media unica.
 *
 * @param subScores - Punteggi disaccoppiati canonici (sonno, HRV, neuromuscolare, carico, benessere)
 * @param pvtMetrics - Eventuale prova PVT-B attiva per affinare il dominio neurocognitivo
 * @returns Vista strutturata dei 4 domini disaccoppiati [0..100]
 */
export function mapSubScoresToFourDomains(
  subScores: DecoupledSubScores,
  pvtMetrics?: PvtBMetrics
): ReadinessFourDomainsView {
  const physiologicalScore = clampScore(
    (subScores.sleepScore + subScores.hrvRmssdScore) / 2
  );
  const neuromuscularScore = clampScore(subScores.neuromuscularScore);
  const neurocognitiveScore =
    pvtMetrics && pvtMetrics.isTestValid
      ? computeNeurocognitiveScoreFromPvt(pvtMetrics)
      : neuromuscularScore;
  const workloadToleranceScore = clampScore(subScores.workloadBalanceScore);
  const subjectiveWellnessScore = clampScore(subScores.subjectiveWellnessScore);

  return {
    physiologicalScore,
    neurocognitiveScore,
    neuromuscularScore,
    workloadToleranceScore,
    subjectiveWellnessScore,
  };
}

// ============================================================================
// PILASTRO 4: ROBUST Z-SCORE MAD CON GESTIONE SINGOLARITA & CALIBRAZIONE
// ============================================================================

/**
 * Calcola lo Z-Score robusto basato su Mediana e MAD (costante di consistenza normale 1.4826).
 * - Se `historicalSamples.length < MIN_BASELINE_SAMPLES` (7): restituisce stato `'CALIBRATING_BASELINE'`,
 *   `robustZScore: 0`, `medianAbsoluteDeviation: 0`.
 * - Se `MAD === 0` (singolarita da serie piatta): applica fallback `MEAN_AD_CONSISTENCY_CONSTANT * MeanAD` (1.2533 * MeanAD);
 *   se ancora 0, restituisce `robustZScore: 0` garantendo assenza totale di `NaN` o divisioni per zero.
 *
 * @param metricName - Nome leggibile della metrica monitorata
 * @param currentValue - Valore odierno della metrica
 * @param historicalSamples - Serie storica individuale (finestra mobile 28 giorni)
 * @param windowDays - Ampiezza della finestra rolling in giorni (default 28)
 * @returns Risultato statistico robusto completo di stato di calibrazione
 */
export function computeRobustZScoreWindow(
  metricName: string,
  currentValue: number,
  historicalSamples: readonly number[],
  windowDays: number = BASELINE_ROLLING_WINDOW_DAYS,
  direction?: ZScoreDirection
): RobustZScoreResult {
  const finiteSamples = historicalSamples.filter((v) => Number.isFinite(v));
  const safeCurrent = Number.isFinite(currentValue) ? currentValue : 0;
  const safeWindowDays =
    Number.isFinite(windowDays) && windowDays > 0
      ? Math.round(windowDays)
      : BASELINE_ROLLING_WINDOW_DAYS;

  if (finiteSamples.length < MIN_BASELINE_SAMPLES) {
    const partialSorted = [...finiteSamples].sort((a, b) => a - b);
    const partialMedian =
      partialSorted.length > 0 ? round3(computeMedianFromSorted(partialSorted)) : 0;

    return {
      metricName,
      median: partialMedian,
      medianAbsoluteDeviation: 0,
      robustZScore: 0,
      windowDays: safeWindowDays,
      baselineStatus: 'CALIBRATING_BASELINE',
      sampleCount: finiteSamples.length,
      minRequiredSamples: MIN_BASELINE_SAMPLES,
      usedMeanAdFallback: false,
      ...(direction ? { direction } : {}),
    };
  }

  const sorted = [...finiteSamples].sort((a, b) => a - b);
  const median = computeMedianFromSorted(sorted);
  const absDeviations = sorted.map((val) => Math.abs(val - median));
  const sortedDeviations = [...absDeviations].sort((a, b) => a - b);
  const mad = computeMedianFromSorted(sortedDeviations);

  let robustZScore = 0;
  let usedMeanAdFallback = false;

  if (mad > 0) {
    const scale = mad * MAD_NORMAL_CONSISTENCY_CONSTANT;
    robustZScore = scale > 0 ? (safeCurrent - median) / scale : 0;
  } else {
    usedMeanAdFallback = true;
    const meanAd = computeMean(absDeviations);
    const fallbackScale = MEAN_AD_CONSISTENCY_CONSTANT * meanAd;
    robustZScore = fallbackScale > 0 ? (safeCurrent - median) / fallbackScale : 0;
  }

  const safeZScore = Number.isFinite(robustZScore) ? round3(robustZScore) : 0;

  return {
    metricName,
    median: round3(median),
    medianAbsoluteDeviation: round3(mad),
    robustZScore: safeZScore,
    windowDays: safeWindowDays,
    baselineStatus: 'CALIBRATED',
    sampleCount: finiteSamples.length,
    minRequiredSamples: MIN_BASELINE_SAMPLES,
    usedMeanAdFallback,
    ...(direction ? { direction } : {}),
  };
}

// ============================================================================
// PILASTRI 5 & 6: MODELLO RISCHIO INFORTUNI A DUE FASI & MODULAZIONE CARICHI
// ============================================================================

/**
 * Costruisce la matrice deterministica di Red Flag clinico-biomeccaniche (Fase 1).
 *
 * @param input - Input completo di valutazione readiness
 * @param activePvt - Prova PVT-B più recente disponibile
 * @returns Array ordinato di trigger Red Flag rilevati
 */
function evaluatePhase1DeterministicRedFlags(
  input: ReadinessEvaluationInput,
  activePvt?: PvtBMetrics
): readonly RedFlagTrigger[] {
  const triggers: RedFlagTrigger[] = [];

  if (
    typeof input.asymmetryPct === 'number' &&
    Number.isFinite(input.asymmetryPct) &&
    input.asymmetryPct > ASYMMETRY_RED_FLAG_PCT
  ) {
    const isHardStop = input.asymmetryPct >= ASYMMETRY_HARD_STOP_PCT;
    triggers.push({
      code: 'ASYMMETRY_RED_FLAG',
      severity: isHardStop ? 'hard_stop' : 'caution',
      title: 'Asimmetria neuromuscolare bilaterale oltre soglia',
      measuredLabel: `${round1(input.asymmetryPct)}%`,
      thresholdLabel: `<= ${ASYMMETRY_RED_FLAG_PCT}%`,
      operationalNote:
        'Sospendere i carichi pliometrici massimali bilaterali e inserire riequilibrio unilaterale controllato.',
    });
  }

  if (
    typeof input.acwrValue === 'number' &&
    Number.isFinite(input.acwrValue) &&
    input.acwrValue > ACWR_RED_FLAG_THRESHOLD
  ) {
    const isHardStop = input.acwrValue >= ACWR_HARD_STOP_THRESHOLD;
    triggers.push({
      code: 'ACWR_RED_FLAG',
      severity: isHardStop ? 'hard_stop' : 'caution',
      title: 'Picco acuto del rapporto carico acuto/cronico',
      measuredLabel: `${input.acwrValue.toFixed(2)}`,
      thresholdLabel: `<= ${ACWR_RED_FLAG_THRESHOLD.toFixed(2)}`,
      operationalNote:
        'Tagliare il volume ad alta velocità di corsa e proteggere le strutture tendinee nelle prossime 48 ore.',
    });
  }

  const neuralZ = (input.zScores ?? []).find((z) => {
    if (z.baselineStatus !== 'CALIBRATED') {
      return false;
    }
    const lowerName = z.metricName.toLowerCase();
    const isNeuralMetric =
      lowerName.includes('pvt') ||
      lowerName.includes('neuro') ||
      lowerName.includes('reattivit');
    if (!isNeuralMetric) {
      return false;
    }
    // Per metriche di latenza (`lower_is_better`), un peggioramento corrisponde a Z-Score positivo >= +1.5
    if (z.direction === 'lower_is_better') {
      return z.robustZScore >= Math.abs(NEURAL_ZSCORE_RED_FLAG);
    }
    return z.robustZScore <= NEURAL_ZSCORE_RED_FLAG;
  });

  const pvtInvalid = activePvt !== undefined && !activePvt.isTestValid;
  const pvtExcessLapses =
    activePvt !== undefined && activePvt.lapsesCount >= PVTB_LAPSES_RED_FLAG_COUNT;

  if (neuralZ !== undefined || pvtInvalid || pvtExcessLapses) {
    const measuredDetail = neuralZ
      ? `Z-Score ${neuralZ.robustZScore.toFixed(2)}`
      : pvtInvalid
        ? 'Prova invalidata (cambio finestra o dati assenti)'
        : `${activePvt?.lapsesCount ?? 0} lapsus (> 355 ms)`;
    const neuralThresholdLabel =
      neuralZ?.direction === 'lower_is_better'
        ? `Z < +${Math.abs(NEURAL_ZSCORE_RED_FLAG)} / Lapsus < ${PVTB_LAPSES_RED_FLAG_COUNT}`
        : `Z > ${NEURAL_ZSCORE_RED_FLAG} / Lapsus < ${PVTB_LAPSES_RED_FLAG_COUNT}`;

    triggers.push({
      code: 'NEURAL_PVT_DEFICIT',
      severity: pvtExcessLapses ? 'hard_stop' : 'caution',
      title: 'Deficit di vigilanza e reattività del sistema nervoso centrale',
      measuredLabel: measuredDetail,
      thresholdLabel: neuralThresholdLabel,
      operationalNote:
        'Ridurre esercitazioni reattive complesse e cambi di direzione ad alta velocità fino al ripristino della vigilanza.',
    });
  }

  if (input.availabilityStatus === 'injured' || input.availabilityStatus === 'rehab') {
    triggers.push({
      code: 'CLINICAL_AVAILABILITY_LOCK',
      severity: input.availabilityStatus === 'injured' ? 'hard_stop' : 'caution',
      title:
        input.availabilityStatus === 'injured'
          ? 'Indisponibilità clinica attiva'
          : 'Atleta in percorso di riatletizzazione controllata',
      measuredLabel:
        input.availabilityStatus === 'injured' ? 'Infortunato' : 'In riatletizzazione',
      thresholdLabel: 'Idoneità piena',
      operationalNote:
        'Applicare esclusivamente i vincoli motori autorizzati dallo staff sanitario.',
    });
  }

  return triggers;
}

/**
 * Costruisce le prescrizioni selettive di modulazione del carico (Pilastro 6)
 * combinando i 4 domini disaccoppiati e i trigger della Fase 1.
 *
 * @param fourDomains - Punteggi dei 4 domini indipendenti
 * @param triggers - Red Flag rilevate in Fase 1
 * @param alertLevel - Livello complessivo di allerta
 * @returns Raccomandazioni operative differenziate per dominio di stimolo
 */
function buildSelectiveLoadModulations(
  fourDomains: ReadinessFourDomainsView,
  triggers: readonly RedFlagTrigger[],
  alertLevel: InjuryAlertLevel
): readonly LoadModulationRecommendation[] {
  const recommendations: LoadModulationRecommendation[] = [];
  const hasAsymmetryFlag = triggers.some((t) => t.code === 'ASYMMETRY_RED_FLAG');
  const hasAcwrFlag = triggers.some((t) => t.code === 'ACWR_RED_FLAG');
  const hasNeuralFlag = triggers.some((t) => t.code === 'NEURAL_PVT_DEFICIT');
  const hasClinicalLock = triggers.some((t) => t.code === 'CLINICAL_AVAILABILITY_LOCK');

  if (hasClinicalLock) {
    recommendations.push({
      id: 'mod_clinical_lock',
      stimulusDomain: 'Carico di Gruppo e Contrasti',
      action: 'BLOCKED',
      intensityModifierPct: -100,
      volumeModifierPct: -100,
      rationale:
        'Atleta escluso dal lavoro di squadra: consentite solo progressioni protette validate dallo staff sanitario.',
    });
  }

  if (hasAsymmetryFlag || fourDomains.neuromuscularScore < DOMAIN_OVERLOAD_THRESHOLD) {
    recommendations.push({
      id: 'mod_asymmetry_eccentric',
      stimulusDomain: 'Pliometria Massimale e Carichi Eccentrici Bilaterali',
      action: hasAsymmetryFlag ? 'BLOCKED' : 'REDUCED',
      intensityModifierPct: hasAsymmetryFlag ? -40 : -20,
      volumeModifierPct: hasAsymmetryFlag ? -50 : -30,
      rationale:
        'Asimmetria o fatica neuromuscolare acuta: sostituire i salti reattivi ad alto impatto con forza isometrica ed eccentrica unilaterale controllata.',
    });
  } else {
    recommendations.push({
      id: 'mod_neuromuscular_ok',
      stimulusDomain: 'Forza e Potenza Neuromuscolare',
      action: 'MAINTAINED',
      intensityModifierPct: 0,
      volumeModifierPct: 0,
      rationale:
        'Profilo neuromuscolare stabile: mantenere intensità target e monitoraggio velocità concentrica.',
    });
  }

  if (hasAcwrFlag || fourDomains.workloadToleranceScore < DOMAIN_OVERLOAD_THRESHOLD) {
    recommendations.push({
      id: 'mod_acwr_metabolic',
      stimulusDomain: 'Corsa ad Alta Velocità e Volume Metabolico',
      action: 'REDUCED',
      intensityModifierPct: -15,
      volumeModifierPct: -35,
      rationale:
        'Tolleranza al carico compressa o ACWR elevato: tagliare il volume di sprint ripetuti mantenendo qualità tecnica breve.',
    });
  }

  if (hasNeuralFlag || fourDomains.neurocognitiveScore < DOMAIN_OVERLOAD_THRESHOLD) {
    recommendations.push({
      id: 'mod_neural_cognitive',
      stimulusDomain: 'Esercitazioni Reattive ad Alta Complessità Cognitiva',
      action: 'REDUCED',
      intensityModifierPct: -25,
      volumeModifierPct: -30,
      rationale:
        'Rallentamento neurocognitivo al test PVT-B: ridurre stimoli decisionali complessi per contenere il rischio di infortunio da ritardo di risposta.',
    });
  }

  if (fourDomains.physiologicalScore < DOMAIN_CAUTION_THRESHOLD || alertLevel !== 'optimal') {
    recommendations.push({
      id: 'mod_recovery_priority',
      stimulusDomain: 'Rigenerazione Autonomica e Mobilità Controllata',
      action: 'PRIORITIZED',
      intensityModifierPct: 0,
      volumeModifierPct: 20,
      rationale:
        'Inserire protocollo di recupero parasimpatico, igiene del sonno e decompressione articolare post-seduta.',
    });
  }

  return recommendations;
}

/**
 * Esegue la valutazione completa a 6 pilastri (Due Fasi, 4 Domini Disaccoppiati, MAD Z-Score e Modulazione)
 * imponendo il confine Tier 3 Elite + Silo 2 + Staff del club.
 *
 * @param input - Payload completo della valutazione atleta
 * @returns Risposta strutturata con punteggi disaccoppiati, Z-Score, Red Flag e modulazione carichi
 */
export function evaluateTwoPhaseInjuryRisk(
  input: ReadinessEvaluationInput
): ReadinessEvaluationResponse {
  assertReadinessTier3Access(
    input.tier,
    input.siloPartition,
    input.role,
    ENDPOINT_READINESS_EVALUATE
  );

  const activePvt = input.pvtPreSession ?? input.pvtMorning;
  const fourDomains = mapSubScoresToFourDomains(input.subScores, activePvt);
  const dualComparison =
    input.pvtMorning && input.pvtPreSession
      ? compareDualTestingProtocols(input.pvtMorning, input.pvtPreSession)
      : null;

  const zScores = input.zScores ?? [];
  const hasCalibratingSeries = zScores.some(
    (z) => z.baselineStatus === 'CALIBRATING_BASELINE'
  );
  const baselineStatus: BaselineCalibrationStatus =
    zScores.length === 0 || hasCalibratingSeries ? 'CALIBRATING_BASELINE' : 'CALIBRATED';

  const redFlagTriggers = evaluatePhase1DeterministicRedFlags(input, activePvt);
  const hasRedFlags = redFlagTriggers.length > 0;
  const hasHardStop = redFlagTriggers.some((t) => t.severity === 'hard_stop');
  const minDomainScore = Math.min(
    fourDomains.physiologicalScore,
    fourDomains.neurocognitiveScore,
    fourDomains.neuromuscularScore,
    fourDomains.workloadToleranceScore
  );

  let alertLevel: InjuryAlertLevel = 'optimal';
  if (hasHardStop || redFlagTriggers.length >= 2 || input.availabilityStatus === 'injured') {
    alertLevel = 'clinical_restriction';
  } else if (hasRedFlags || minDomainScore < DOMAIN_OVERLOAD_THRESHOLD) {
    alertLevel = 'high_fatigue_overload';
  } else if (
    minDomainScore < DOMAIN_CAUTION_THRESHOLD ||
    input.availabilityStatus === 'caution' ||
    dualComparison?.acuteNeuralDropDetected === true
  ) {
    alertLevel = 'moderate_monitor';
  }

  const medicalReviewRequired =
    hasRedFlags &&
    redFlagTriggers.some(
      (t) =>
        t.severity === 'hard_stop' ||
        t.code === 'ASYMMETRY_RED_FLAG' ||
        t.code === 'ACWR_RED_FLAG' ||
        t.code === 'CLINICAL_AVAILABILITY_LOCK'
    );

  // Fase 2: indice ponderato esposto solo per tracciamento macro (mai in sostituzione dei 4 domini)
  const compositeScore = clampScore(
    fourDomains.physiologicalScore * 0.25 +
      fourDomains.neurocognitiveScore * 0.25 +
      fourDomains.neuromuscularScore * 0.25 +
      fourDomains.workloadToleranceScore * 0.25
  );

  const contributingRiskFactors: string[] = redFlagTriggers.map(
    (trigger) => `${trigger.title} (${trigger.measuredLabel})`
  );
  if (fourDomains.physiologicalScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Recupero fisiologico ridotto (${fourDomains.physiologicalScore}/100)`
    );
  }
  if (fourDomains.neurocognitiveScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Vigilanza neurocognitiva ridotta (${fourDomains.neurocognitiveScore}/100)`
    );
  }
  if (fourDomains.neuromuscularScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Prontezza neuromuscolare ridotta (${fourDomains.neuromuscularScore}/100)`
    );
  }
  if (fourDomains.workloadToleranceScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Tolleranza al carico ridotta (${fourDomains.workloadToleranceScore}/100)`
    );
  }

  const loadModulationRecommendations = buildSelectiveLoadModulations(
    fourDomains,
    redFlagTriggers,
    alertLevel
  );

  const recommendationSummary = hasRedFlags
    ? `Rilevate ${redFlagTriggers.length} segnalazioni critiche di Fase 1: applicare modulazione selettiva immediata dei carichi.`
    : alertLevel === 'moderate_monitor'
      ? 'Monitoraggio attivo consigliato: modulare selettivamente il dominio sotto soglia preservando la qualità tecnica.'
      : 'Tutti i domini risultano stabili: procedere con il programma tecnico-atletico previsto.';

  const evaluationDate = new Date().toISOString();

  const riskEvaluation: InjuryRiskEvaluation = {
    athleteId: input.athleteId,
    evaluationDate,
    alertLevel,
    hasRedFlags,
    twoPhaseRationalePercentage: TWO_PHASE_RATIONALE_MAX_PCT,
    contributingRiskFactors,
    medicalReviewRequired,
  };

  const composite: TrainingReadinessComposite = {
    athleteId: input.athleteId,
    date: evaluationDate,
    compositeScore,
    subScores: input.subScores,
    alertLevel,
    pvtMetrics: activePvt,
    calculatedZScores: zScores,
    recommendationSummary,
  };

  const clinicalRedFlagPayload: ClinicalRedFlagPayload | null = hasRedFlags
    ? {
        id: `rf_${input.athleteId}_${evaluationDate.slice(0, 10)}`,
        athleteName: input.athleteName,
        severity: alertLevel === 'clinical_restriction' ? 'hard_stop' : 'caution',
        rtpColor: alertLevel === 'clinical_restriction' ? 'red' : 'yellow',
        operationalSummary: recommendationSummary,
        motorLimitations: redFlagTriggers.map((t) => t.operationalNote),
        authorizingClinicianLabel: 'Protocollo Pre-Sessione Staff Tecnico e Sanitario',
        restrictedClinicalDetail:
          input.restrictedClinicalDetail ??
          `Fattori rilevati: ${contributingRiskFactors.join('; ')}. Verifica clinica raccomandata prima del carico massimale.`,
        requiresDualSign: alertLevel === 'clinical_restriction',
        isDoctorSigned: false,
        isCoachSigned: false,
      }
    : null;

  return {
    composite,
    fourDomains,
    zScores,
    riskEvaluation,
    redFlagTriggers,
    loadModulationRecommendations,
    clinicalRedFlagPayload,
    dualComparison,
    baselineStatus,
  };
}

/**
 * Genera un set di input realistici e deterministici per l'atleta selezionato nel contesto attivo,
 * includendo serie storiche per il calcolo dello Z-Score MAD e doppio test PVT-B.
 *
 * @param athlete - Profilo atleta attivo (opzionale)
 * @param role - Ruolo RBAC corrente
 * @param tier - Piano attivo
 * @param siloPartition - Partizione dati corrente
 * @returns Input pronto per la valutazione readiness lato server
 */
export function buildDefaultReadinessInputForAthlete(
  athlete: Athlete | null,
  role: UserRole,
  tier: TierLevel,
  siloPartition: DataSiloPartition
): ReadinessEvaluationInput {
  const athleteId = athlete?.id ?? 'athlete_default';
  const athleteName = athlete
    ? `${athlete.name} ${athlete.surname}`.trim()
    : 'Atleta Selezionato';
  const availability = athlete?.availabilityStatus ?? 'fit';

  const isCaution = availability === 'caution';
  const isRehabOrInjured = availability === 'rehab' || availability === 'injured';

  const subScores: DecoupledSubScores = isRehabOrInjured
    ? {
        sleepScore: 68,
        hrvRmssdScore: 54,
        neuromuscularScore: 46,
        workloadBalanceScore: 48,
        subjectiveWellnessScore: 58,
      }
    : isCaution
      ? {
          sleepScore: 72,
          hrvRmssdScore: 64,
          neuromuscularScore: 68,
          workloadBalanceScore: 61,
          subjectiveWellnessScore: 70,
        }
      : {
          sleepScore: 86,
          hrvRmssdScore: 82,
          neuromuscularScore: 88,
          workloadBalanceScore: 84,
          subjectiveWellnessScore: 85,
        };

  const morningTrials = isRehabOrInjured
    ? [268, 274, 282, 290, 276, 365, 285, 292]
    : [228, 234, 240, 232, 245, 238, 241, 236];

  const preSessionTrials = isRehabOrInjured
    ? [298, 312, 362, 378, 305, 390, 368, 372, 384]
    : isCaution
      ? [258, 266, 272, 264, 360, 275, 268, 270]
      : [226, 231, 235, 229, 242, 233, 237, 234];

  const pvtMorning = computePvtBMetricsFromTrials(
    morningTrials,
    'morning_fasted',
    false
  );
  const pvtPreSession = computePvtBMetricsFromTrials(
    preSessionTrials,
    'pre_session_acute',
    false
  );

  // Per atleti in rehab simuliamo fase di calibrazione (< 7 campioni) su uno degli indicatori
  const hrvHistory = isRehabOrInjured
    ? [62, 60, 58, 61]
    : [74, 76, 72, 75, 78, 74, 73, 76, 77, 75];
  const pvtSpeedHistory = isRehabOrInjured
    ? [3.95, 3.88, 3.92, 3.85, 3.9, 3.87, 3.91, 3.86]
    : [4.25, 4.18, 4.3, 4.22, 4.28, 4.2, 4.24, 4.27];
  const cmjPowerHistory = [52.4, 52.4, 52.4, 52.4, 53.0, 52.4, 52.4, 51.8];

  const zScores: readonly RobustZScoreResult[] = [
    computeRobustZScoreWindow(
      'HRV Notturna (rMSSD)',
      isRehabOrInjured ? 50 : isCaution ? 66 : 76,
      hrvHistory
    ),
    computeRobustZScoreWindow(
      'Velocità Reattiva PVT-B (1/RT)',
      pvtPreSession.meanSpeedInvRt,
      pvtSpeedHistory
    ),
    computeRobustZScoreWindow(
      'Potenza Relativa Salto (W/kg)',
      isRehabOrInjured ? 46.2 : isCaution ? 50.1 : 52.6,
      cmjPowerHistory
    ),
  ];

  return {
    tier,
    siloPartition,
    role,
    athleteId,
    athleteName,
    subScores,
    asymmetryPct: isRehabOrInjured ? 17.4 : isCaution ? 11.2 : 4.8,
    acwrValue: isRehabOrInjured ? 1.56 : isCaution ? 1.34 : 1.08,
    pvtMorning,
    pvtPreSession,
    zScores,
    availabilityStatus: availability,
  };
}

// ============================================================================
// CLIENT BFF THIN-CLIENT (HTTP CLOUD RUN + SIMULAZIONE LOCALE + OFFLINE QUEUE)
// ============================================================================

/**
 * Verifica se un errore catturato rappresenta un problema di rete o timeout idoneo a fallback.
 *
 * @param error - Errore catturato
 * @returns true se `NETWORK_ERROR` o `TIMEOUT`
 */
function isNetworkOrTimeoutError(error: unknown): boolean {
  return (
    error instanceof ApiGatewayError &&
    (error.code === API_ERROR_CODE_NETWORK || error.code === API_ERROR_CODE_TIMEOUT)
  );
}

/**
 * Client BFF Thin-Client dedicato alla sezione Readiness (Tier 3 Club Bunker).
 */
export class ReadinessClient {
  private readonly baseUrl: string;
  private readonly cloudEnabled: boolean;
  private readonly timeoutMs: number;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly fetchImpl?: FetchLike;
  private readonly syncQueue: SyncQueueService;

  /**
   * Inizializza il client BFF Readiness.
   *
   * @param options - Opzioni opzionali di configurazione rete, timeout e coda offline
   */
  constructor(options: ReadinessClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = (options.baseUrl ?? env.apiBaseUrl).replace(/\/+$/, '');
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.fetchImpl =
      options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.syncQueue = options.syncQueue ?? syncQueueService;
  }

  /**
   * Determina se il runtime corrente risulta offline.
   *
   * @param simulateOffline - Flag esplicito di simulazione offline
   * @returns true se offline
   */
  private isRuntimeOffline(simulateOffline?: boolean): boolean {
    if (simulateOffline === true) {
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return true;
    }
    return false;
  }

  /**
   * Esegue una chiamata HTTP POST JSON verso l'API Gateway con isolamento tenant ed idempotenza.
   *
   * @param endpoint - Path endpoint REST
   * @param payload - Corpo richiesta JSON
   * @param clubId - Identificativo tenant club
   * @returns Envelope `EngineApiResponse<TResponse>`
   */
  private async postJson<TRequest, TResponse>(
    endpoint: string,
    payload: TRequest,
    clubId?: string
  ): Promise<EngineApiResponse<TResponse>> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Connessione di rete non disponibile per il servizio Readiness.',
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
        [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
      };
      if (clubId && clubId.trim()) {
        headers[HEADER_CLUB_TENANT_ID] = clubId.trim();
      }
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
        message: error instanceof Error ? error.message : 'Errore di rete durante la valutazione Readiness.',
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
   * Valuta la Readiness completa a 6 Pilastri dietro gateway Tier 3 + Silo 2 + Staff Club.
   *
   * @param input - Dati atleta, domini disaccoppiati, Z-Score MAD e metriche PVT-B
   * @returns Envelope con `ReadinessEvaluationResponse`
   */
  public async evaluateReadiness(
    input: ReadinessEvaluationInput
  ): Promise<EngineApiResponse<ReadinessEvaluationResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertReadinessTier3Access(
      input.tier,
      input.siloPartition,
      input.role,
      ENDPOINT_READINESS_EVALUATE,
      requestId
    );

    if (this.cloudEnabled && !this.isRuntimeOffline(input.simulateOffline)) {
      try {
        return await this.postJson<ReadinessEvaluationInput, ReadinessEvaluationResponse>(
          ENDPOINT_READINESS_EVALUATE,
          input,
          input.clubId
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    const evaluation = evaluateTwoPhaseInjuryRisk(input);
    return {
      data: evaluation,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Elabora e trasmette un test PVT-B da 3 minuti con validazione visibilita finestra
   * e accodamento offline resiliente su `syncQueueService`.
   *
   * @param input - Dati sessione PVT-B, array di trial e stato visibilita scheda
   * @returns Envelope con `PvtBSubmissionResponse`
   */
  public async submitPvtBTest(
    input: PvtBSubmissionInput
  ): Promise<EngineApiResponse<PvtBSubmissionResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertReadinessTier3Access(
      input.tier,
      input.siloPartition,
      input.role,
      ENDPOINT_READINESS_PVTB_SUBMIT,
      requestId
    );

    if (!Array.isArray(input.trials)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Elenco trial PVT-B non valido.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_READINESS_PVTB_SUBMIT,
      });
    }

    const metrics = computePvtBMetricsFromTrials(
      input.trials,
      input.context,
      input.wasTabHidden,
      input.testTimestamp
    );

    const safeClubId = input.clubId?.trim() || DEFAULT_CLUB_ID;
    const userId = input.userId?.trim() || DEFAULT_USER_ID;

    const payload: PvtBSubmissionResponse = {
      metrics,
      acceptedForBaseline: metrics.isTestValid,
      validationMessage: input.wasTabHidden
        ? 'Test invalidato automaticamente: la scheda del browser ha perso visibilità durante la prova.'
        : metrics.isTestValid
          ? 'Test PVT-B validato e registrato per il confronto baseline individuale.'
          : 'Test privo di risposte valide nell\'intervallo [100..2000 ms].',
    };

    if (this.cloudEnabled && !this.isRuntimeOffline(input.simulateOffline)) {
      try {
        return await this.postJson<PvtBSubmissionInput, PvtBSubmissionResponse>(
          ENDPOINT_READINESS_PVTB_SUBMIT,
          input,
          safeClubId
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    await this.syncQueue.enqueue({
      idempotencyKey: requestId,
      endpoint: ENDPOINT_READINESS_PVTB_SUBMIT,
      method: HTTP_METHOD_POST,
      payload: {
        athleteId: input.athleteId,
        tier: input.tier,
        siloPartition: input.siloPartition,
        role: input.role,
        context: input.context,
        trials: input.trials,
        wasTabHidden: input.wasTabHidden,
        testTimestamp: input.testTimestamp ?? metrics.testTimestamp,
        clubId: safeClubId,
        userId,
        metrics,
      },
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: safeClubId,
      userId,
    });

    return {
      data: payload,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Restituisce una panoramica readiness di squadra (RBAC + Tier 3 + Silo 2) calcolata
   * a partire dallo stato di disponibilità reale di ciascun atleta nel roster.
   *
   * @param tier - Piano attivo del chiamante
   * @param siloPartition - Partizione dati attiva
   * @param role - Ruolo RBAC corrente (blocca `athlete` e `researcher`)
   * @param athletes - Elenco atleti del roster da valutare
   * @returns Elenco di `TeamReadinessOverviewItem`
   */
  public getTeamReadinessOverview(
    tier: TierLevel,
    siloPartition: DataSiloPartition,
    role: UserRole,
    athletes: readonly Athlete[]
  ): readonly TeamReadinessOverviewItem[] {
    const requestId = generateUuidV4();
    assertReadinessTier3Access(
      tier,
      siloPartition,
      role,
      ENDPOINT_READINESS_EVALUATE,
      requestId
    );

    return athletes.map((athlete) => {
      const input = buildDefaultReadinessInputForAthlete(athlete, role, tier, siloPartition);
      const evaluation = evaluateTwoPhaseInjuryRisk(input);
      const athleteName = `${athlete.name} ${athlete.surname}`.trim() || 'Atleta Selezionato';

      return {
        athleteId: athlete.id,
        athleteName,
        alertLevel: evaluation.riskEvaluation.alertLevel,
        fourDomains: evaluation.fourDomains,
        baselineStatus: evaluation.baselineStatus,
        acwrValue: input.acwrValue ?? 0,
        asymmetryPct: input.asymmetryPct ?? 0,
        hasRedFlags: evaluation.riskEvaluation.hasRedFlags,
      };
    });
  }
}

/**
 * Factory helper per istanziare `ReadinessClient` con opzioni personalizzate o mock di test.
 *
 * @param options - Configurazione endpoint, cloud, timeout e syncQueue
 * @returns Nuova istanza di `ReadinessClient`
 */
export function createReadinessClient(options: ReadinessClientOptions = {}): ReadinessClient {
  return new ReadinessClient(options);
}

export const readinessClient = new ReadinessClient();
