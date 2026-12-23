/**
 * Scopo: Validazione dei punti carico-velocità e rimozione statistica degli outlier (IQR e MAD sui residui OLS).
 * Usato da: src/physics/vbt/regression.ts, src/physics/physics-engine.ts.
 * Dipende da: src/types/physics.ts, src/physics/vbt/constants.ts.
 */

import type { LoadVelocityPoint } from '../../types/physics';
import {
  COLLINEAR_EPSILON,
  IQR_MULTIPLIER,
  MAD_MOD_Z_THRESHOLD,
  MAD_NORMAL_SCALE,
  MIN_POINTS_IQR,
  MIN_POINTS_MAD,
  MIN_SURVIVING_OUTLIER_POINTS
} from './constants';

const QUARTILE_1_FRACTION = 0.25;
const QUARTILE_3_FRACTION = 0.75;

/**
 * Filtra un array di punti Carico-Velocità preservando solo i record con numeri finiti.
 *
 * @param data - Array di punti Carico-Velocità grezzi.
 * @returns Array contenente solo punti con load e velocity finiti.
 */
export function filterValidLoadVelocityPoints(data: LoadVelocityPoint[]): LoadVelocityPoint[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (pt) =>
      pt !== null &&
      pt !== undefined &&
      typeof pt.load === 'number' &&
      Number.isFinite(pt.load) &&
      typeof pt.velocity === 'number' &&
      Number.isFinite(pt.velocity)
  );
}

/**
 * Calcola la mediana di un array numerico escludendo valori non finiti.
 *
 * @param arr - Vettore di numeri.
 * @returns Valore mediano dell'array o 0 se vuoto.
 */
export function calculateMedian(arr: number[]): number {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  const finiteValues = arr.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (finiteValues.length === 0) return 0;
  const sorted = [...finiteValues].sort((a, b) => a - b);
  const len = sorted.length;
  const mid = Math.floor(len / 2);
  return len % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Rimuove gli outlier di velocità applicando il metodo dell'Interquartile Range (IQR)
 * sui residui rispetto a una retta di regressione OLS preliminare.
 *
 * @param data - Array di punti carico-velocità.
 * @returns Array privo di outlier residui (preserva almeno MIN_SURVIVING_OUTLIER_POINTS punti).
 */
export function removeOutliersIQR(data: LoadVelocityPoint[]): LoadVelocityPoint[] {
  if (!data || data.length < MIN_POINTS_IQR) return data;

  const n = data.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (const pt of data) {
    sumX += pt.load;
    sumY += pt.velocity;
    sumXY += pt.load * pt.velocity;
    sumXX += pt.load * pt.load;
  }

  const denominator = n * sumXX - sumX * sumX;
  if (Math.abs(denominator) < COLLINEAR_EPSILON) {
    return data;
  }

  const slope = (n * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / n;

  // Calcolo dei residui rispetto al profilo preliminare OLS
  const residuals = data.map((pt) => pt.velocity - (slope * pt.load + intercept));
  const sortedResiduals = [...residuals].sort((a, b) => a - b);

  const q1Index = Math.floor(n * QUARTILE_1_FRACTION);
  const q3Index = Math.floor(n * QUARTILE_3_FRACTION);
  const q1 = sortedResiduals[q1Index];
  const q3 = sortedResiduals[q3Index];
  const iqr = q3 - q1;

  const fenceLower = q1 - IQR_MULTIPLIER * iqr;
  const fenceUpper = q3 + IQR_MULTIPLIER * iqr;

  const filtered = data.filter((_, idx) => {
    const res = residuals[idx];
    return res >= fenceLower && res <= fenceUpper;
  });

  return filtered.length >= MIN_SURVIVING_OUTLIER_POINTS ? filtered : data;
}

/**
 * Rimuove gli outlier di velocità utilizzando la Median Absolute Deviation (MAD)
 * sui residui della regressione lineare preliminare.
 *
 * @param data - Array di punti carico-velocità.
 * @returns Array privo di outlier residui (preserva almeno MIN_SURVIVING_OUTLIER_POINTS punti).
 */
export function removeOutliersMAD(data: LoadVelocityPoint[]): LoadVelocityPoint[] {
  if (!data || data.length < MIN_POINTS_MAD) return data;

  const n = data.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (const pt of data) {
    sumX += pt.load;
    sumY += pt.velocity;
    sumXY += pt.load * pt.velocity;
    sumXX += pt.load * pt.load;
  }

  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < COLLINEAR_EPSILON) return data;

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const residuals = data.map((pt) => pt.velocity - (slope * pt.load + intercept));
  const medianRes = calculateMedian(residuals);

  const absDevs = residuals.map((r) => Math.abs(r - medianRes));
  const mad = calculateMedian(absDevs);

  if (mad < COLLINEAR_EPSILON) return data;

  const filtered = data.filter((_, i) => {
    const modZ = (MAD_NORMAL_SCALE * Math.abs(residuals[i] - medianRes)) / mad;
    return modZ <= MAD_MOD_Z_THRESHOLD;
  });

  return filtered.length >= MIN_SURVIVING_OUTLIER_POINTS ? filtered : data;
}
