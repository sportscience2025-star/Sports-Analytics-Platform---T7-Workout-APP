/**
 * src/services/api/readiness/pvtbAnalytics.ts
 *
 * Scopo:
 * Funzioni pure di elaborazione numerica/statistica base, metriche PVT-B 3 minuti (Pilastro 1),
 * comparazione Dual-Testing Mattutino vs Pre-Sessione (Pilastro 2) e mappatura sui 4 domini
 * disaccoppiati della Readiness (Pilastro 3).
 *
 * Usato da:
 * - `src/services/api/readiness/riskAndZScore.ts`
 * - `src/services/api/readiness-client.ts`
 *
 * Dipende da:
 * - `src/types/physics.ts`
 * - `src/types/readiness.ts`
 * - `src/services/api/readiness/constants.ts`
 * - `src/services/api/readiness/types.ts`
 */

import { asMilliseconds } from '../../../types/physics';
import type {
  DecoupledSubScores,
  PvtBMetrics,
  TestingContext,
} from '../../../types/readiness';
import {
  DELTA_INV_RT_SIGNIFICANT,
  DELTA_RT_SIGNIFICANT_MS,
  DUAL_DROP_MIN_LAPSES_DELTA,
  MIN_DECILE_COUNT,
  MIN_SPEED_SPAN,
  MS_PER_SECOND_INV,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_PENALTY_POINTS,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_MAX_VALID_RT_MS,
  PVTB_MIN_INV_SPEED,
  PVTB_OPTIMAL_INV_SPEED,
  ROUND_1_DEC_FACTOR,
  ROUND_3_DEC_FACTOR,
  SCORE_MAX,
  SCORE_MIN,
  TOP_DECILE_FRACTION,
} from './constants';
import type {
  DualTestingComparison,
  PvtBTrialInput,
  ReadinessFourDomainsView,
} from './types';

// ============================================================================
// UTILITY NUMERICHE E STATISTICA ROBUSTA (ZERO NaN / ZERO DIVISIONI PER ZERO)
// ============================================================================

/**
 * Limita un punteggio numerico nell'intervallo canonico [0..100] con arrotondamento sicuro.
 *
 * @param value - Valore numerico grezzo
 * @returns Punteggio intero finito compreso tra 0 e 100
 */
export function clampScore(value: number): number {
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
export function round1(value: number): number {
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
export function round3(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * ROUND_3_DEC_FACTOR) / ROUND_3_DEC_FACTOR;
}

/**
 * Calcola la mediana di un array numerico già ordinato in senso crescente.
 *
 * @param sortedValues - Array ordinato di valori finiti
 * @returns Mediana oppure 0 se array vuoto
 */
export function computeMedianFromSorted(sortedValues: readonly number[]): number {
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
export function computeMean(values: readonly number[]): number {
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
// PILASTRO 1: ELABORAZIONE PVT-B (3 MINUTI / BASNER & DINGES)
// ============================================================================

/**
 * Elabora le metriche psicometriche del test PVT-B filtrando false start (< 100 ms),
 * lapsus (> 355 ms), risposte valide ([100..2000 ms]) e invalidazione automatica
 * in caso di perdita visibilità scheda (`wasTabHidden === true`).
 *
 * @param trials - Sequenza dei tempi di reazione in ms (numeri o oggetti `PvtBTrialInput`)
 * @param context - Contesto somministrazione (`morning_fasted` vs `pre_session_acute`)
 * @param wasTabHidden - Flag di cambio tab/perdita focus durante la prova
 * @param testTimestamp - Timestamp ISO opzionale del completamento
 * @returns Struttura canonica `PvtBMetrics` con stato di validità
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
      deltaLapsesCount >= DUAL_DROP_MIN_LAPSES_DELTA);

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
  const speedSpan = Math.max(MIN_SPEED_SPAN, PVTB_OPTIMAL_INV_SPEED - PVTB_MIN_INV_SPEED);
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
