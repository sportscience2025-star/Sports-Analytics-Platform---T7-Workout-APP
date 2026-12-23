/**
 * Scopo: Statistica descrittiva e inferenziale per protocolli PAP (CV%, p-value Student, OLS, Pearson + Fisher-z, Cohen's d, Hedges' g, t-test).
 * Usato da: src/physics/pap/potentiation.ts, src/physics/pap-stats-engine.ts.
 * Dipende da: src/types/pap.ts, src/physics/pap/constants.ts, src/physics/pap/specialFunctions.ts.
 */

import type {
  CVResult,
  HedgesGResult,
  LinearRegressionSimpleResult,
  PairedTTestResult,
  PearsonCorrelationResult,
  StudentTTestResult,
  TwoSampleTTestResult
} from '../../types/pap';
import {
  COHEN_D_MEDIUM,
  COHEN_D_SMALL,
  COHEN_D_TRIVIAL,
  FISHER_Z_CLAMP_MAX,
  MIN_PEARSON_CI_SAMPLES,
  MIN_PEARSON_SAMPLES,
  NUMERIC_EPSILON,
  PEARSON_R_CLAMP_MAX,
  SIGNIFICANCE_ALPHA,
  SMALL_SAMPLE_HEDGES_OFFSET,
  SQRT_TWO,
  VARIANCE_EPSILON,
  Z_SCORE_95
} from './constants';
import { filterFinitePairs, incompleteBeta } from './specialFunctions';

const PERCENT_SCALE = 100;

/**
 * Calcola la media aritmetica, deviazione standard campionaria (N-1) e Coefficiente di Variazione (CV%).
 *
 * @param values - Vettore numerico di campioni.
 * @returns Oggetto CVResult con media, sd, cvPercent e n.
 */
export function calculateCV(values: number[]): CVResult {
  if (!Array.isArray(values) || values.length === 0) {
    return { mean: 0, sd: 0, cvPercent: 0, n: 0 };
  }

  const validValues = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const n = validValues.length;
  if (n === 0) {
    return { mean: 0, sd: 0, cvPercent: 0, n: 0 };
  }

  const sum = validValues.reduce((acc, val) => acc + val, 0);
  const mean = sum / n;

  if (n === 1) {
    return { mean: parseFloat(mean.toFixed(4)), sd: 0, cvPercent: 0, n: 1 };
  }

  const varianceSum = validValues.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0);
  const sd = Math.sqrt(Math.max(0, varianceSum / (n - 1)));
  const cvPercent = mean !== 0 ? (sd / Math.abs(mean)) * PERCENT_SCALE : 0;

  return {
    mean: parseFloat(mean.toFixed(4)),
    sd: parseFloat(sd.toFixed(4)),
    cvPercent: parseFloat(cvPercent.toFixed(2)),
    n
  };
}

/**
 * Calcola il p-value a due code della distribuzione t di Student dato il valore t e i gradi di libertà (df).
 *
 * @param tStat - Statistica test t di Student.
 * @param df - Gradi di libertà (deve essere > 0).
 * @returns P-value a due code compreso tra 0 e 1.
 */
export function calculateStudentPValue(tStat: number, df: number): number {
  if (
    typeof tStat !== 'number' ||
    !Number.isFinite(tStat) ||
    typeof df !== 'number' ||
    !Number.isFinite(df) ||
    df <= 0
  ) {
    return 1.0;
  }
  const absT = Math.abs(tStat);
  const x = df / (df + absT * absT);
  const p = incompleteBeta(df / 2.0, 0.5, x);
  if (!Number.isFinite(p)) return 1.0;
  return Math.max(0.0, Math.min(1.0, parseFloat(p.toFixed(5))));
}

/**
 * Calcola la regressione lineare ordinaria (OLS) y = slope * x + intercept.
 * Filtra preliminarmente eventuali coppie non finite e include t-stat e p-value della pendenza.
 *
 * @param xValues - Vettore indipendente X.
 * @param yValues - Vettore dipendente Y.
 * @returns Risultato di regressione LinearRegressionSimpleResult.
 */
export function linearRegression(xValues: number[], yValues: number[]): LinearRegressionSimpleResult {
  const validPairs = filterFinitePairs(xValues, yValues);
  const n = validPairs.length;
  if (n < 2) {
    return { slope: 0, intercept: 0, rSquared: 0, pValue: 1.0, tStat: 0, n: 0 };
  }

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (const [x, y] of validPairs) {
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }

  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < NUMERIC_EPSILON) {
    return { slope: 0, intercept: parseFloat((sumY / n).toFixed(5)), rSquared: 0, pValue: 1.0, tStat: 0, n };
  }

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const yMean = sumY / n;
  let ssTot = 0;
  let ssRes = 0;
  for (const [x, y] of validPairs) {
    const yPred = slope * x + intercept;
    ssTot += Math.pow(y - yMean, 2);
    ssRes += Math.pow(y - yPred, 2);
  }

  const rSquared = ssTot > NUMERIC_EPSILON ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
  const df = n - 2;
  let tStat = 0;
  let pValue = 1.0;

  if (df > 0 && ssTot > NUMERIC_EPSILON) {
    const sResidual = Math.sqrt(Math.max(0, ssRes / df));
    const sxx = Math.max(0, sumXX - (sumX * sumX) / n);
    const sSlope = sxx > NUMERIC_EPSILON ? sResidual / Math.sqrt(sxx) : 0;
    if (sSlope > NUMERIC_EPSILON) {
      tStat = slope / sSlope;
      pValue = calculateStudentPValue(tStat, df);
    }
  }

  return {
    slope: parseFloat(slope.toFixed(5)),
    intercept: parseFloat(intercept.toFixed(5)),
    rSquared: parseFloat(rSquared.toFixed(4)),
    tStat: parseFloat(tStat.toFixed(4)),
    pValue,
    n
  };
}

/**
 * Calcola il coefficiente di correlazione di Pearson (r), R^2, p-value e Intervallo di Confidenza al 95% (Fisher z).
 * Richiede almeno MIN_PEARSON_CI_SAMPLES (4) campioni finiti per il calcolo dell'IC95 via Fisher-z;
 * per n === 3 restituisce l'intervallo limitato [-1, 1].
 *
 * @param xValues - Vettore X.
 * @param yValues - Vettore Y.
 * @returns Oggetto PearsonCorrelationResult privo di NaN/Infinity.
 */
export function calculatePearsonCorrelation(
  xValues: number[],
  yValues: number[]
): PearsonCorrelationResult {
  const validPairs = filterFinitePairs(xValues, yValues);
  const n = validPairs.length;
  if (n < MIN_PEARSON_SAMPLES) {
    return { r: 0, rSquared: 0, pValue: 1.0, tStat: 0, ci95: [0, 0], isSignificant: false, n };
  }

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  let sumYY = 0;

  for (const [x, y] of validPairs) {
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
    sumYY += y * y;
  }

  const numerator = n * sumXY - sumX * sumY;
  const denomX = n * sumXX - sumX * sumX;
  const denomY = n * sumYY - sumY * sumY;

  if (denomX <= NUMERIC_EPSILON || denomY <= NUMERIC_EPSILON) {
    return { r: 0, rSquared: 0, pValue: 1.0, tStat: 0, ci95: [0, 0], isSignificant: false, n };
  }

  const denomSqrt = Math.sqrt(Math.max(0, denomX * denomY));
  if (denomSqrt <= NUMERIC_EPSILON) {
    return { r: 0, rSquared: 0, pValue: 1.0, tStat: 0, ci95: [0, 0], isSignificant: false, n };
  }

  const r = numerator / denomSqrt;
  const clampedR = Math.max(-PEARSON_R_CLAMP_MAX, Math.min(PEARSON_R_CLAMP_MAX, r));
  const rSquared = clampedR * clampedR;

  const df = n - 2;
  const tDenom = Math.sqrt(Math.max(NUMERIC_EPSILON, 1 - clampedR * clampedR));
  const tStat = (clampedR * Math.sqrt(Math.max(0, df))) / tDenom;
  const pValue = calculateStudentPValue(tStat, df);

  // Trasformazione di Fisher z valida esclusivamente per n >= MIN_PEARSON_CI_SAMPLES (4)
  let ci95: [number, number] = [-1, 1];
  let isSignificant = false;

  if (n >= MIN_PEARSON_CI_SAMPLES) {
    const z = 0.5 * Math.log((1 + clampedR) / (1 - clampedR));
    const seZ = 1.0 / Math.sqrt(Math.max(1, n - 3));
    const zLower = Math.max(-FISHER_Z_CLAMP_MAX, Math.min(FISHER_Z_CLAMP_MAX, z - Z_SCORE_95 * seZ));
    const zUpper = Math.max(-FISHER_Z_CLAMP_MAX, Math.min(FISHER_Z_CLAMP_MAX, z + Z_SCORE_95 * seZ));
    const rLower = Math.tanh(zLower);
    const rUpper = Math.tanh(zUpper);
    ci95 = [parseFloat(rLower.toFixed(3)), parseFloat(rUpper.toFixed(3))];
    isSignificant = pValue < SIGNIFICANCE_ALPHA && !(rLower < 0 && rUpper > 0);
  }

  return {
    r: parseFloat(clampedR.toFixed(4)),
    rSquared: parseFloat(rSquared.toFixed(4)),
    pValue,
    tStat: parseFloat(tStat.toFixed(4)),
    ci95,
    isSignificant,
    n
  };
}

/**
 * Calcola l'Effect Size Cohen's d ed etichetta qualitativa da medie e pooled standard deviation.
 *
 * @param meanPre - Media serie PRE.
 * @param meanPost - Media serie POST.
 * @param pooledSD - Deviazione standard combinata.
 * @returns Oggetto con d e label qualitativa.
 */
export function calculateCohensD(
  meanPre: number,
  meanPost: number,
  pooledSD: number
): { d: number; label: 'Trascurabile' | 'Piccolo' | 'Medio' | 'Grande' } {
  if (
    !Number.isFinite(meanPre) ||
    !Number.isFinite(meanPost) ||
    !Number.isFinite(pooledSD) ||
    pooledSD <= VARIANCE_EPSILON
  ) {
    return { d: 0, label: 'Trascurabile' };
  }
  const d = (meanPost - meanPre) / pooledSD;
  const absD = Math.abs(d);

  let label: 'Trascurabile' | 'Piccolo' | 'Medio' | 'Grande';
  if (absD < COHEN_D_TRIVIAL) label = 'Trascurabile';
  else if (absD < COHEN_D_SMALL) label = 'Piccolo';
  else if (absD < COHEN_D_MEDIUM) label = 'Medio';
  else label = 'Grande';

  return { d: parseFloat(d.toFixed(4)), label };
}

/**
 * Calcola la dimensione dell'effetto Hedges' g tra due serie indipendenti o pre-post,
 * applicando il fattore correttivo per piccoli campioni J.
 *
 * @param samplePre - Serie PRE.
 * @param samplePost - Serie POST.
 * @returns Risultato HedgesGResult con g, d, fattore J e deviazione standard pooled.
 */
export function calculateHedgesG(samplePre: number[], samplePost: number[]): HedgesGResult {
  const preStats = calculateCV(samplePre);
  const postStats = calculateCV(samplePost);

  const n1 = preStats.n;
  const n2 = postStats.n;

  if (n1 < 2 || n2 < 2) {
    return { g: 0, d: 0, correctionJ: 1.0, pooledSD: 0, effectSizeLabel: 'Trascurabile' };
  }

  const df = n1 + n2 - 2;
  const s1Sq = Math.pow(preStats.sd, 2);
  const s2Sq = Math.pow(postStats.sd, 2);
  const pooledVar = ((n1 - 1) * s1Sq + (n2 - 1) * s2Sq) / df;
  const pooledSD = Math.sqrt(Math.max(0, pooledVar));

  if (pooledSD <= VARIANCE_EPSILON) {
    return { g: 0, d: 0, correctionJ: 1.0, pooledSD: 0, effectSizeLabel: 'Trascurabile' };
  }

  const cohenD = (postStats.mean - preStats.mean) / pooledSD;
  const correctionJ = 1.0 - 3.0 / (4.0 * (n1 + n2) - SMALL_SAMPLE_HEDGES_OFFSET);
  const hedgesG = cohenD * correctionJ;
  const absG = Math.abs(hedgesG);

  let effectSizeLabel: 'Trascurabile' | 'Piccolo' | 'Medio' | 'Grande';
  if (absG < COHEN_D_TRIVIAL) effectSizeLabel = 'Trascurabile';
  else if (absG < COHEN_D_SMALL) effectSizeLabel = 'Piccolo';
  else if (absG < COHEN_D_MEDIUM) effectSizeLabel = 'Medio';
  else effectSizeLabel = 'Grande';

  return {
    g: parseFloat(hedgesG.toFixed(4)),
    d: parseFloat(cohenD.toFixed(4)),
    correctionJ: parseFloat(correctionJ.toFixed(4)),
    pooledSD: parseFloat(pooledSD.toFixed(4)),
    effectSizeLabel
  };
}

/**
 * Esegue il test t di Student per due campioni indipendenti.
 *
 * @param samplePre - Serie PRE.
 * @param samplePost - Serie POST.
 * @returns Risultato TwoSampleTTestResult.
 */
export function calculateTwoSampleTTest(
  samplePre: number[],
  samplePost: number[]
): TwoSampleTTestResult {
  const preStats = calculateCV(samplePre);
  const postStats = calculateCV(samplePost);
  const n1 = preStats.n;
  const n2 = postStats.n;

  if (n1 < 2 || n2 < 2) {
    return {
      tStat: 0,
      df: 0,
      pValue: 1.0,
      meanPre: preStats.mean,
      meanPost: postStats.mean,
      deltaPercent: 0,
      isSignificant: false
    };
  }

  const df = n1 + n2 - 2;
  const s1Sq = Math.pow(preStats.sd, 2);
  const s2Sq = Math.pow(postStats.sd, 2);
  const pooledSD = Math.sqrt(Math.max(0, ((n1 - 1) * s1Sq + (n2 - 1) * s2Sq) / df));

  const seDiff = pooledSD * Math.sqrt(Math.max(0, 1.0 / n1 + 1.0 / n2));
  const tStat = seDiff > VARIANCE_EPSILON ? (postStats.mean - preStats.mean) / seDiff : 0;
  const pValue = calculateStudentPValue(tStat, df);

  const deltaPercent =
    preStats.mean !== 0 ? ((postStats.mean - preStats.mean) / preStats.mean) * PERCENT_SCALE : 0;
  const isSignificant = pValue < SIGNIFICANCE_ALPHA;

  return {
    tStat: parseFloat(tStat.toFixed(4)),
    df,
    pValue,
    meanPre: preStats.mean,
    meanPost: postStats.mean,
    deltaPercent: parseFloat(deltaPercent.toFixed(2)),
    isSignificant
  };
}

/**
 * Esegue il test t di Student per dati appaiati (paired t-test) sugli stessi soggetti Pre vs Post.
 * Filtra preliminarmente le coppie non finite e calcola t, df, p-value, meanDiff, sdDiff, cohenD e MDC 95%.
 *
 * @param samplePre - Serie PRE.
 * @param samplePost - Serie POST (medesima dimensione di samplePre).
 * @returns Oggetto PairedTTestResult privo di NaN/Infinity.
 */
export function calculatePairedTTest(samplePre: number[], samplePost: number[]): PairedTTestResult {
  const validPairs = filterFinitePairs(samplePre, samplePost);
  const n = validPairs.length;

  if (n < 2) {
    return {
      tStat: 0,
      df: 0,
      pValue: 1.0,
      meanDiff: 0,
      meanDifference: 0,
      sdDiff: 0,
      isSignificant: false,
      cohenD: 0,
      mdc95: 0
    };
  }

  const diffs: number[] = validPairs.map(([pre, post]) => post - pre);

  const sumDiff = diffs.reduce((acc, d) => acc + d, 0);
  const meanDiff = sumDiff / n;

  const varSum = diffs.reduce((acc, d) => acc + Math.pow(d - meanDiff, 2), 0);
  const sdDiff = Math.sqrt(Math.max(0, varSum / (n - 1)));

  const seDiff = sdDiff / Math.sqrt(Math.max(1, n));
  const tStat = seDiff > VARIANCE_EPSILON ? meanDiff / seDiff : 0;
  const df = n - 1;
  const pValue = calculateStudentPValue(tStat, df);

  const cohenD = sdDiff > VARIANCE_EPSILON ? meanDiff / sdDiff : 0;
  const isSignificant = pValue < SIGNIFICANCE_ALPHA;
  const mdc95 = parseFloat((Z_SCORE_95 * SQRT_TWO * seDiff).toFixed(4));

  return {
    tStat: parseFloat(tStat.toFixed(4)),
    df,
    pValue,
    meanDiff: parseFloat(meanDiff.toFixed(4)),
    meanDifference: parseFloat(meanDiff.toFixed(4)),
    sdDiff: parseFloat(sdDiff.toFixed(4)),
    isSignificant,
    cohenD: parseFloat(cohenD.toFixed(4)),
    mdc95
  };
}

/**
 * Wrapper compatibile per StudentTTestResult tipizzato in `src/types/pap.ts`.
 *
 * @param samplePre - Serie PRE.
 * @param samplePost - Serie POST.
 * @returns Oggetto conforme all'interfaccia StudentTTestResult.
 */
export function runInferentialStats(
  samplePre: number[],
  samplePost: number[]
): StudentTTestResult {
  const paired = calculatePairedTTest(samplePre, samplePost);
  const hedges = calculateHedgesG(samplePre, samplePost);

  return {
    tValue: paired.tStat,
    pValue: paired.pValue,
    degreesOfFreedom: paired.df,
    isSignificant: paired.isSignificant,
    hedgesG: hedges.g,
    effectSizeLabel: hedges.effectSizeLabel ?? 'Trascurabile'
  };
}
