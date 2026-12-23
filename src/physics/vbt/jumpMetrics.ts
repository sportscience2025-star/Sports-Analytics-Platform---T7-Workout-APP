/**
 * Scopo: Calcoli biomeccanici elementari SI (Forza, Potenza) e profilazione dei salti (EUR, RSI).
 * Usato da: src/physics/vbt/tables.ts, src/physics/physics-engine.ts, src/physics/pap-benchmark-data.ts, src/hooks/usePAPAnalysis.ts.
 * Dipende da: src/physics/vbt/constants.ts.
 */

import {
  CM_PER_METER,
  EUR_LOWER_THRESHOLD,
  EUR_UPPER_THRESHOLD,
  JUMP_HEIGHT_UNIT_CONVERSION_THRESHOLD,
  RSI_HIGH_THRESHOLD,
  RSI_LOW_THRESHOLD,
  RSI_MODERATE_THRESHOLD,
  STANDARD_GRAVITY_MPS2
} from './constants';

/**
 * Calcola la forza peso (Newton) = massa (kg) * STANDARD_GRAVITY_MPS2 (m/s²).
 *
 * @param massKg - Massa in chilogrammi.
 * @returns Forza in Newton.
 */
export function calculateForce(massKg: number): number {
  if (typeof massKg !== 'number' || !Number.isFinite(massKg) || massKg <= 0) return 0;
  return massKg * STANDARD_GRAVITY_MPS2;
}

/**
 * Calcola la potenza meccanica (Watt) = forza (N) * velocità (m/s).
 *
 * @param forceN - Forza in Newton.
 * @param velocityMs - Velocità in m/s.
 * @returns Potenza in Watt.
 */
export function calculatePower(forceN: number, velocityMs: number): number {
  if (
    typeof forceN !== 'number' ||
    typeof velocityMs !== 'number' ||
    !Number.isFinite(forceN) ||
    !Number.isFinite(velocityMs)
  ) {
    return 0;
  }
  return Math.max(0, forceN * velocityMs);
}

/**
 * Calcola l'Eccentric Utilization Ratio (EUR) = altezza CMJ / altezza SJ.
 *
 * @param cmjHeight - Altezza Countermovement Jump (cm).
 * @param sjHeight - Altezza Squat Jump (cm).
 * @returns Indice EUR (adimensionale).
 */
export function calculateEUR(cmjHeight: number, sjHeight: number): number {
  if (
    typeof cmjHeight !== 'number' ||
    typeof sjHeight !== 'number' ||
    !Number.isFinite(cmjHeight) ||
    !Number.isFinite(sjHeight) ||
    cmjHeight <= 0 ||
    sjHeight <= 0
  ) {
    return 0;
  }
  return cmjHeight / sjHeight;
}

/**
 * Calcola il Reactive Strength Index (RSI) in unità SI esplicite: altezza salto (m) / tempo contatto (s).
 * Restituisce 0 se uno degli input non è finito o è <= 0.
 *
 * @param jumpHeightM - Altezza del salto in metri (m).
 * @param contactTimeSec - Tempo di contatto a terra in secondi (s).
 * @returns Indice RSI in m/s (0 se input non validi).
 */
export function calculateRSISi(jumpHeightM: number, contactTimeSec: number): number {
  if (
    typeof jumpHeightM !== 'number' ||
    typeof contactTimeSec !== 'number' ||
    !Number.isFinite(jumpHeightM) ||
    !Number.isFinite(contactTimeSec) ||
    jumpHeightM <= 0 ||
    contactTimeSec <= 0
  ) {
    return 0;
  }
  return jumpHeightM / contactTimeSec;
}

/**
 * Calcola il Reactive Strength Index (RSI) = altezza salto (m) / tempo contatto (s).
 * Riconosce automaticamente altezze in cm (se > JUMP_HEIGHT_UNIT_CONVERSION_THRESHOLD) e le converte in metri.
 * Per chiamate con contratto SI rigoroso preferire {@link calculateRSISi}.
 *
 * @param jumpHeight - Altezza salto (cm se > 3.0, altrimenti m).
 * @param contactTime - Tempo di contatto (secondi).
 * @returns Indice RSI in m/s (0 se input non validi).
 */
export function calculateRSI(jumpHeight: number, contactTime: number): number {
  if (
    typeof jumpHeight !== 'number' ||
    typeof contactTime !== 'number' ||
    !Number.isFinite(jumpHeight) ||
    !Number.isFinite(contactTime) ||
    jumpHeight <= 0 ||
    contactTime <= 0
  ) {
    return 0;
  }
  const heightM =
    jumpHeight > JUMP_HEIGHT_UNIT_CONVERSION_THRESHOLD
      ? jumpHeight / CM_PER_METER
      : jumpHeight;
  return calculateRSISi(heightM, contactTime);
}

/**
 * Valuta il profilo del salto integrando EUR e RSI secondo i cut-off di letteratura (Bosco, Young).
 *
 * @param eur - Indice EUR (CMJ/SJ).
 * @param rsi - Indice RSI (m/s).
 * @returns Interpretazione clinico-biomeccanica strutturata.
 */
export function evaluateJumpPerformance(eur: number, rsi: number): string {
  let eurEval = '';
  if (!Number.isFinite(eur) || eur <= 0) {
    eurEval = 'N/A (Dato EUR mancante)';
  } else if (eur < EUR_LOWER_THRESHOLD) {
    eurEval = `Dominanza Concentrica (EUR = ${eur.toFixed(4)}). L'atleta dipende principalmente dalla produzione di forza concentrica e non sfrutta adeguatamente il ciclo di allungamento-accorciamento (SSC). Suggerisce allenamento reattivo e pliometrico per migliorare lo stoccaggio di energia elastica.`;
  } else if (eur <= EUR_UPPER_THRESHOLD) {
    eurEval = `Profilo Bilanciato (EUR = ${eur.toFixed(4)}). Trasferimento ottimale di energia attraverso il ciclo SSC. Incremento tipico del 5-15% di performance con il contromovimento.`;
  } else {
    eurEval = `Dominanza SSC / Deficit Concentrico (EUR = ${eur.toFixed(4)}). L'atleta ha un eccellente utilizzo dell'elasticità ma può presentare un deficit nella produzione assoluta di forza concentrica. Suggerisce lavoro con squat isometrici o con pausa.`;
  }

  let rsiEval = '';
  if (!Number.isFinite(rsi) || rsi <= 0) {
    rsiEval = 'N/A (Dato RSI mancante)';
  } else if (rsi < RSI_LOW_THRESHOLD) {
    rsiEval = `Basso (RSI = ${rsi.toFixed(4)}). Capacità reattiva e rigidità muscolo-tendinea scarse. Focus su meccanica di atterraggio, pliometria a bassa intensità (pogo hops) e forza generale.`;
  } else if (rsi < RSI_MODERATE_THRESHOLD) {
    rsiEval = `Moderato (RSI = ${rsi.toFixed(4)}). Capacità reattiva media. L'atleta può beneficiare di salti a ostacoli progressivi e drop jump moderato.`;
  } else if (rsi <= RSI_HIGH_THRESHOLD) {
    rsiEval = `Alto (RSI = ${rsi.toFixed(4)}). Buona capacità reattiva e rigidità tendinea. Mantenere e ottimizzare all'altezza di caduta attuale.`;
  } else {
    rsiEval = `Elite (RSI = ${rsi.toFixed(4)}). Eccezionale rigidità tendinea e capacità di rimbalzo reattivo. Implementare shock training avanzato o pliometria appesantita.`;
  }

  return `Profilo EUR: ${eurEval}\n\nProfilo RSI: ${rsiEval}`;
}
