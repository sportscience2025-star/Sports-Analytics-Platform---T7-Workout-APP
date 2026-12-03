/**
 * src/physics/power-curve.ts
 * Motore di Modellazione e Ottimizzazione della Curva di Potenza Meccanica (Power-Load Profile).
 * Calcola:
 * - Potenza meccanica istantanea e media (P = F * V, in Watt)
 * - Carico ottimale di potenza (L_opt, in kg)
 * - Velocità ottimale di potenza (V_opt, in m/s)
 * - Potenza massimale di picco teorica (P_max, in Watt)
 * - Forza teorica a velocità zero (F_0, in Newton) e carico teorico a velocità zero (L_0, in kg)
 * - Punti campionati per il rendering ad alta fedeltà su Chart.js
 *
 * Rispetta la Regola 01 (Zero emoji), Regola 02 (Costanti MAIUSCOLE) e Regola R1 (Zero any, TypeScript strict).
 */

import { STANDARD_GRAVITY_MPS2, type LoadVelocityPoint } from '../types/physics';

export const DEFAULT_POWER_CURVE_SAMPLES = 30;
export const FALLBACK_LOAD_MULTIPLIER = 1.3;
export const FALLBACK_VELOCITY_MULTIPLIER = 1.2;
export const DEFAULT_FALLBACK_L0_KG = 100;
export const DEFAULT_FALLBACK_V0_MPS = 1.5;
export const MIN_PLOT_LOAD_KG = 10;
export const PLOT_LOAD_OVERFLOW_RATIO = 1.05;
const ONE_DECIMAL_FACTOR = 10;
const TWO_DECIMALS_FACTOR = 100;

export interface PowerCurvePoint {
  load: number;
  velocity: number;
  power: number;
}

export interface PowerCurveAnalysis {
  /** Potenza meccanica massima teorica in Watt (W). */
  pmax: number;
  /** Carico esterno ottimale per la massima potenza in chilogrammi (kg). */
  optimalLoad: number;
  /** Velocità ottimale alla massima potenza in metri al secondo (m/s). */
  optimalVelocity: number;
  /** Punti campionati della curva teorica Potenza-Carico. */
  curvePoints: PowerCurvePoint[];
  /** Punti sperimentali con potenza calcolata in Watt (W). */
  empiricalPoints: PowerCurvePoint[];
  /** Forza teorica a velocità zero F0 espressa rigorosamente in Newton (N). */
  f0: number;
  /** Carico teorico equivalente a velocità zero L0 = F0 / g espresso in chilogrammi (kg). */
  l0: number;
  /** Velocità teorica a carico zero V0 espressa in metri al secondo (m/s). */
  v0: number;
}

/**
 * Arrotonda un valore numerico finito al fattore decimale richiesto restituendo 0 per valori non finiti.
 *
 * @param value - Valore numerico da arrotondare.
 * @param factor - Fattore di arrotondamento (es. 10 per 1 decimale, 100 per 2 decimali).
 * @returns Valore finito arrotondato.
 */
function roundSafe(value: number, factor: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * factor) / factor;
}

/**
 * Converte un carico in chilogrammi (kg) nella corrispondente forza peso in Newton (N).
 *
 * @param loadKg - Carico in kg.
 * @returns Forza in Newton (0 se input non finito o <= 0).
 */
export function convertLoadKgToForceN(loadKg: number): number {
  if (!Number.isFinite(loadKg) || loadKg <= 0) return 0;
  return loadKg * STANDARD_GRAVITY_MPS2;
}

/**
 * Converte una forza in Newton (N) nel carico equivalente in chilogrammi (kg).
 *
 * @param forceN - Forza in Newton.
 * @returns Carico equivalente in kg (0 se input non finito o <= 0).
 */
export function convertForceNToLoadKg(forceN: number): number {
  if (!Number.isFinite(forceN) || forceN <= 0) return 0;
  return forceN / STANDARD_GRAVITY_MPS2;
}

/**
 * Calcola l'analisi completa della curva di potenza partendo da un profilo Carico-Velocità.
 * Contratto metrologico SI:
 * - `f0Newtons` è la Forza teorica a velocità zero in Newton (N);
 * - `l0` (kg) viene derivato esattamente come `f0Newtons / STANDARD_GRAVITY_MPS2`;
 * - `v0Mps` è la Velocità teorica a carico zero in m/s;
 * - `pmax` è espresso in Watt (W).
 *
 * @param points - Array di punti Carico-Velocità sperimentali ({ load: kg, velocity: m/s }).
 * @param f0Newtons - Forza massimale estrapolata a velocità zero in Newton (N).
 * @param v0Mps - Velocità teorica estrapolata a carico zero in m/s.
 * @param bodyMassKg - Massa corporea dell'atleta in kg (opzionale, default 0 per pesi liberi puri).
 * @returns Oggetto PowerCurveAnalysis con P_max (W), L_opt (kg), V_opt (m/s), F_0 (N), L_0 (kg) e curvePoints.
 */
export function analyzePowerCurve(
  points: LoadVelocityPoint[],
  f0Newtons: number,
  v0Mps: number,
  bodyMassKg: number = 0
): PowerCurveAnalysis {
  const safeBodyMassKg = Number.isFinite(bodyMassKg) && bodyMassKg > 0 ? bodyMassKg : 0;
  const safeInputPoints = Array.isArray(points)
    ? points.filter(
        (pt) =>
          pt !== null &&
          pt !== undefined &&
          typeof pt.load === 'number' &&
          Number.isFinite(pt.load) &&
          pt.load >= 0 &&
          typeof pt.velocity === 'number' &&
          Number.isFinite(pt.velocity) &&
          pt.velocity >= 0
      )
    : [];

  // Punti empirici con potenza calcolata in SI: P (W) = (m_tot * g) * v
  const empiricalPoints: PowerCurvePoint[] = safeInputPoints.map((pt) => {
    const totalMassKg = pt.load + safeBodyMassKg;
    const forceN = totalMassKg * STANDARD_GRAVITY_MPS2;
    const powerW = Math.max(0, forceN * pt.velocity);
    return {
      load: pt.load,
      velocity: pt.velocity,
      power: roundSafe(powerW, ONE_DECIMAL_FACTOR),
    };
  });

  // Derivazione rigorosa di F0 (N) e L0 (kg) = F0 / g
  let l0Kg: number;
  let f0N: number;
  if (Number.isFinite(f0Newtons) && f0Newtons > 0) {
    f0N = f0Newtons;
    l0Kg = f0Newtons / STANDARD_GRAVITY_MPS2;
  } else {
    const maxEmpiricalLoad = empiricalPoints.reduce((maxVal, p) => Math.max(maxVal, p.load), 0);
    l0Kg = maxEmpiricalLoad > 0 ? maxEmpiricalLoad * FALLBACK_LOAD_MULTIPLIER : DEFAULT_FALLBACK_L0_KG;
    f0N = l0Kg * STANDARD_GRAVITY_MPS2;
  }

  let safeV0Mps: number;
  if (Number.isFinite(v0Mps) && v0Mps > 0) {
    safeV0Mps = v0Mps;
  } else {
    const maxEmpiricalVel = empiricalPoints.reduce((maxVal, p) => Math.max(maxVal, p.velocity), 0);
    safeV0Mps = maxEmpiricalVel > 0 ? maxEmpiricalVel * FALLBACK_VELOCITY_MULTIPLIER : DEFAULT_FALLBACK_V0_MPS;
  }

  // Secondo il modello lineare Carico-Velocità (Samozino / Jaric):
  // V(L) = V_0 * (1 - L / L_0)
  // P(L) = (L + m_b) * g * V_0 * (1 - L / L_0)
  // Per m_b = 0: L_opt = L_0 / 2, V_opt = V_0 / 2, P_max = (F_0 * V_0) / 4
  // Per m_b > 0: dP/dL = 0 => L_opt = max(0, (L_0 - m_b) / 2)
  const rawOptimalLoadKg = Math.max(0, (l0Kg - safeBodyMassKg) / 2);
  const rawOptimalVelocityMps = Math.max(0, safeV0Mps * (1 - rawOptimalLoadKg / l0Kg));
  const rawPmaxW = (rawOptimalLoadKg + safeBodyMassKg) * STANDARD_GRAVITY_MPS2 * rawOptimalVelocityMps;

  const optimalLoad = roundSafe(rawOptimalLoadKg, ONE_DECIMAL_FACTOR);
  const optimalVelocity = roundSafe(rawOptimalVelocityMps, TWO_DECIMALS_FACTOR);
  const pmax = roundSafe(rawPmaxW, ONE_DECIMAL_FACTOR);

  // Campionamento uniforme dei punti della curva continua per Chart.js senza drift floating-point
  const curvePoints: PowerCurvePoint[] = [];
  const maxPlotLoadKg = Math.max(l0Kg * PLOT_LOAD_OVERFLOW_RATIO, MIN_PLOT_LOAD_KG);
  const stepKg = maxPlotLoadKg / DEFAULT_POWER_CURVE_SAMPLES;

  for (let i = 0; i <= DEFAULT_POWER_CURVE_SAMPLES; i++) {
    const currentLoadKg = i * stepKg;
    const velocityMps = Math.max(0, safeV0Mps * (1 - currentLoadKg / l0Kg));
    const forceN = (currentLoadKg + safeBodyMassKg) * STANDARD_GRAVITY_MPS2;
    const powerW = Math.max(0, forceN * velocityMps);

    curvePoints.push({
      load: roundSafe(currentLoadKg, ONE_DECIMAL_FACTOR),
      velocity: roundSafe(velocityMps, TWO_DECIMALS_FACTOR),
      power: roundSafe(powerW, ONE_DECIMAL_FACTOR),
    });
  }

  return {
    pmax,
    optimalLoad,
    optimalVelocity,
    curvePoints,
    empiricalPoints,
    f0: f0N,
    l0: l0Kg,
    v0: safeV0Mps,
  };
}
