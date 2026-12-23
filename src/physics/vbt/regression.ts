/**
 * Scopo: Regressione lineare e quadratica del profilo Carico-Velocità (F-V), stima 1RM con IC 95% e analisi unificata VBT.
 * Usato da: src/physics/physics-engine.ts, src/services/api/local-simulation-adapter.ts.
 * Dipende da: src/types/physics.ts, src/physics/vbt/constants.ts, src/physics/vbt/outliers.ts.
 */

import type {
  HybridRegressionResult,
  LinearRegressionResult,
  LoadVelocityPoint,
  OneRMResult,
  QuadraticRegressionResult,
  ResidualPoint,
  VBTAnalysisResult
} from '../../types/physics';
import {
  COLLINEAR_EPSILON,
  CRAMER_DET_EPSILON,
  DEFAULT_MEAN_V_FALLBACK,
  DEFAULT_MVT,
  DEFAULT_N_FALLBACK,
  DEFAULT_SEE_FALLBACK,
  DEFAULT_SSVV_FALLBACK,
  LARGE_DF_THRESHOLD,
  MIN_EFFECTIVE_SLOPE,
  MIN_POINTS_LINEAR,
  MIN_POINTS_MAD,
  MIN_POINTS_OUTLIER_LINEAR,
  MIN_POINTS_QUAD,
  PMAX_SCAN_MIN_STEP_KG,
  PMAX_SCAN_STEPS,
  QUAD_C2_EPSILON,
  QUAD_PHYSICAL_C2_MAX,
  QUAD_R2_GAIN_THRESHOLD,
  QUADRATIC_FALLBACK_MAX_LOAD_KG,
  QUALITY_LABEL_ACCEPTABLE,
  QUALITY_LABEL_EXCELLENT,
  QUALITY_LABEL_GOOD,
  QUALITY_LABEL_POOR,
  R2_ACCEPTABLE,
  R2_EXCELLENT,
  R2_GOOD,
  SFVP_THRESHOLD,
  STANDARD_GRAVITY_MPS2,
  STUDENT_T_APPROX_BASE,
  STUDENT_T_TABLE_95,
  TOTAL_SS_EPSILON,
  Z_SCORE_95_LARGE_DF,
  ZERO_SLOPE_EPSILON,
  ZERO_TOLERANCE
} from './constants';
import {
  filterValidLoadVelocityPoints,
  removeOutliersIQR,
  removeOutliersMAD
} from './outliers';

const QUAD_PREDICTOR_COUNT = 2;

/**
 * Risolve un sistema lineare 3x3 per la regressione polinomiale tramite la Regola di Cramer.
 *
 * @param A - Matrice dei coefficienti 3x3.
 * @param B - Vettore dei termini noti 3x1.
 * @returns Vettore soluzione [c0, c1, c2] oppure null se la matrice è degenere.
 */
function solve3x3(A: number[][], B: number[]): [number, number, number] | null {
  const det3 = (M: number[][]): number =>
    M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) -
    M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) +
    M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);

  const d = det3(A);
  if (Math.abs(d) < CRAMER_DET_EPSILON) return null;

  const replaceCol = (M: number[][], col: number, V: number[]): number[][] =>
    M.map((row, i) => row.map((val, j) => (j === col ? V[i] : val)));

  const c0 = det3(replaceCol(A, 0, B)) / d;
  const c1 = det3(replaceCol(A, 1, B)) / d;
  const c2 = det3(replaceCol(A, 2, B)) / d;

  return [c0, c1, c2];
}

/**
 * Trova il carico empirico alla massima potenza esplorando l'intervallo di dati con scansione lineare.
 *
 * @param data - Punti carico-velocità.
 * @param slope - Pendenza della retta OLS.
 * @param intercept - Intercetta della retta OLS.
 * @returns Carico in kg corrispondente alla potenza meccanica di picco.
 */
function findEmpiricalPmaxLoad(data: LoadVelocityPoint[], slope: number, intercept: number): number {
  const loads = data.map((d) => d.load);
  const minLoad = loads.reduce((a, b) => Math.min(a, b), Infinity);
  const maxLoad = loads.reduce((a, b) => Math.max(a, b), -Infinity);
  if (!Number.isFinite(minLoad) || !Number.isFinite(maxLoad)) return 0;
  let maxP = 0;
  let bestLoad = (minLoad + maxLoad) / 2;
  const step = Math.max(PMAX_SCAN_MIN_STEP_KG, (maxLoad - minLoad) / PMAX_SCAN_STEPS);

  for (let L = minLoad; L <= maxLoad; L += step) {
    const V = slope * L + intercept;
    if (V <= 0) break;
    const P = L * STANDARD_GRAVITY_MPS2 * V;
    if (P > maxP) {
      maxP = P;
      bestLoad = L;
    }
  }

  return bestLoad;
}

/**
 * Trova il carico empirico alla massima potenza per il modello quadratico.
 *
 * @param data - Punti carico-velocità.
 * @param c2 - Coefficiente quadratico.
 * @param c1 - Coefficiente lineare.
 * @param c0 - Termine noto.
 * @returns Carico in kg corrispondente alla massima potenza.
 */
function findEmpiricalPmaxLoadQuad(
  data: LoadVelocityPoint[],
  c2: number,
  c1: number,
  c0: number
): number {
  const loads = data.map((d) => d.load);
  const minLoad = loads.reduce((a, b) => Math.min(a, b), Infinity);
  const maxLoad = loads.reduce((a, b) => Math.max(a, b), -Infinity);
  if (!Number.isFinite(minLoad) || !Number.isFinite(maxLoad)) return 0;
  let maxP = 0;
  let bestLoad = (minLoad + maxLoad) / 2;
  const step = Math.max(PMAX_SCAN_MIN_STEP_KG, (maxLoad - minLoad) / PMAX_SCAN_STEPS);

  for (let L = minLoad; L <= maxLoad; L += step) {
    const V = c2 * L * L + c1 * L + c0;
    if (V <= 0) break;
    const P = L * STANDARD_GRAVITY_MPS2 * V;
    if (P > maxP) {
      maxP = P;
      bestLoad = L;
    }
  }

  return bestLoad;
}

/**
 * Classifica la bontà di adattamento (R² o R² corretto) con etichette italiane in maiuscolo prive di emoji.
 *
 * @param r2Metric - Valore di R² o R² corretto compreso in [0, 1].
 * @returns Etichetta qualitativa ('ECCELLENTE' | 'BUONO' | 'ACCETTABILE' | 'SCARSO').
 */
function classifyRegressionQuality(r2Metric: number): string {
  if (!Number.isFinite(r2Metric)) return QUALITY_LABEL_POOR;
  if (r2Metric >= R2_EXCELLENT) return QUALITY_LABEL_EXCELLENT;
  if (r2Metric >= R2_GOOD) return QUALITY_LABEL_GOOD;
  if (r2Metric >= R2_ACCEPTABLE) return QUALITY_LABEL_ACCEPTABLE;
  return QUALITY_LABEL_POOR;
}

/**
 * Formatta l'indicazione di sbilanciamento Forza-Velocità (SFVP%) senza frecce o simboli decorativi.
 *
 * @param sfvp - Scostamento percentuale del profilo Forza-Velocità.
 * @returns Stringa descrittiva dell'orientamento biomeccanico.
 */
function formatForceVelocityBias(sfvp: number): string {
  const safeSfvp = Number.isFinite(sfvp) ? sfvp : 0;
  if (safeSfvp > SFVP_THRESHOLD) {
    return `Orientato alla Forza (+${safeSfvp.toFixed(0)}%) - Lavorare sulla velocità/potenza`;
  }
  if (safeSfvp < -SFVP_THRESHOLD) {
    return `Orientato alla Velocità (${safeSfvp.toFixed(0)}%) - Lavorare sulla forza massimale`;
  }
  return `Profilo Bilanciato (${safeSfvp.toFixed(0)}%) - Ottimale per la potenza`;
}

/**
 * Calcola la somma dei quadrati degli scarti del carico (SS_LL) a partire dai residui della regressione.
 *
 * @param residuals - Punti residui contenenti i carichi effettivamente utilizzati nel fitting.
 * @returns Somma dei quadrati SS_LL oppure 0 se insufficienti.
 */
function computeLoadSumOfSquares(residuals: ResidualPoint[] | undefined): number {
  if (!Array.isArray(residuals) || residuals.length < MIN_POINTS_LINEAR) return 0;
  const loads = residuals
    .map((pt) => pt.load)
    .filter((load) => typeof load === 'number' && Number.isFinite(load));
  if (loads.length < MIN_POINTS_LINEAR) return 0;
  const meanLoad = loads.reduce((acc, load) => acc + load, 0) / loads.length;
  return loads.reduce((acc, load) => acc + Math.pow(load - meanLoad, 2), 0);
}

/**
 * Esegue il fitting OLS lineare su un insieme di punti già validati e filtrati dagli outlier.
 *
 * @param cleanData - Punti Carico-Velocità puliti (almeno MIN_POINTS_LINEAR).
 * @param outlierCount - Numero esatto di outlier rimossi a monte.
 * @returns Risultato LinearRegressionResult.
 */
function fitLinearOLS(cleanData: LoadVelocityPoint[], outlierCount: number): LinearRegressionResult {
  const n = cleanData.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (const pt of cleanData) {
    sumX += pt.load;
    sumY += pt.velocity;
    sumXY += pt.load * pt.velocity;
    sumXX += pt.load * pt.load;
  }

  const denominator = n * sumXX - sumX * sumX;
  if (Math.abs(denominator) < COLLINEAR_EPSILON) {
    return {
      modelType: 'linear',
      coefficients: { c0: 0, c1: 0, c2: 0 },
      slope: 0,
      intercept: 0,
      rSquared: 0,
      rSquaredAdj: 0,
      see: 0,
      v0: 0,
      f0: 0,
      f0_N: 0,
      pmax: 0,
      pmaxLoad: 0,
      pmaxVelocity: 0,
      sfvp: 0,
      n,
      outlierCount,
      meanV: 0,
      ssVV: 0,
      equation: 'Dati insufficienti (carichi identici)',
      qualityLabel: QUALITY_LABEL_POOR,
      fvBias: 'Non valutabile',
      residuals: [],
      predictVelocity: () => 0,
      predictLoad: () => 0
    };
  }

  let slope = (n * sumXY - sumX * sumY) / denominator;
  if (Math.abs(slope) < ZERO_SLOPE_EPSILON) {
    slope = 0;
  }
  const intercept = (sumY - slope * sumX) / n;

  // Calcolo R-squared e residui
  const yMean = sumY / n;
  let totalSS = 0;
  let residualSS = 0;
  const residuals: ResidualPoint[] = [];

  for (const pt of cleanData) {
    const yPred = slope * pt.load + intercept;
    const res = pt.velocity - yPred;
    residuals.push({ load: pt.load, velocity: pt.velocity, predicted: yPred, residual: res });
    totalSS += Math.pow(pt.velocity - yMean, 2);
    residualSS += Math.pow(res, 2);
  }

  const rSquared = totalSS < TOTAL_SS_EPSILON ? 0 : Math.max(0, Math.min(1, 1 - residualSS / totalSS));
  const see = n > MIN_POINTS_LINEAR ? Math.sqrt(Math.max(0, residualSS / (n - MIN_POINTS_LINEAR))) : 0;

  // Parametri biomeccanici SI (Forza F0_N in Newton, Carico f0 in kg, Potenza Pmax in Watt)
  const v0 = intercept;
  const f0 = slope < -ZERO_TOLERANCE && intercept > ZERO_TOLERANCE ? -intercept / slope : 0;
  const f0_N = f0 * STANDARD_GRAVITY_MPS2;
  const pmax = f0_N > 0 && v0 > 0 ? (f0_N * v0) / 4 : 0;
  const pmaxLoad = f0 / 2;
  const pmaxVelocity = v0 / 2;

  const loadAtMaxPower = findEmpiricalPmaxLoad(cleanData, slope, intercept);
  let sfvp = pmaxLoad > ZERO_TOLERANCE ? ((loadAtMaxPower - pmaxLoad) / pmaxLoad) * 100 : 0;
  if (!Number.isFinite(sfvp)) sfvp = 0;

  const qualityLabel = classifyRegressionQuality(rSquared);
  const fvBias = formatForceVelocityBias(sfvp);
  const rSquaredAdj =
    n > MIN_POINTS_LINEAR ? Math.max(0, 1 - ((1 - rSquared) * (n - 1)) / (n - MIN_POINTS_LINEAR)) : rSquared;

  return {
    modelType: 'linear',
    coefficients: { c0: intercept, c1: slope, c2: 0 },
    slope,
    intercept,
    rSquared,
    rSquaredAdj,
    see,
    v0,
    f0,
    f0_N,
    pmax,
    pmaxLoad,
    pmaxVelocity,
    sfvp,
    n,
    outlierCount,
    meanV: yMean,
    ssVV: totalSS,
    equation: `V = ${slope.toFixed(4)}*L + ${intercept.toFixed(4)}`,
    qualityLabel,
    fvBias,
    residuals,
    predictVelocity: (load: number): number => (Number.isFinite(load) ? slope * load + intercept : 0),
    predictLoad: (vel: number): number =>
      !Number.isFinite(vel) || Math.abs(slope) < COLLINEAR_EPSILON ? 0 : (vel - intercept) / slope
  };
}

/**
 * Calcola la regressione lineare per il profilo Carico-Velocità (F-V).
 * Modello: V = slope * L + intercept.
 *
 * @param data - Array di { load: kg, velocity: m/s }.
 * @returns Oggetto LinearRegressionResult o null se dati insufficienti.
 */
export function linearRegressionVBT(data: LoadVelocityPoint[]): LinearRegressionResult | null {
  if (!Array.isArray(data) || data.length < MIN_POINTS_LINEAR) return null;

  const validData = filterValidLoadVelocityPoints(data);
  if (validData.length < MIN_POINTS_LINEAR) return null;

  // Rimozione singola outlier IQR sui residui preliminari OLS per N >= 5
  let cleanData = validData;
  if (validData.length >= MIN_POINTS_OUTLIER_LINEAR) {
    const filtered = removeOutliersIQR(validData);
    if (filtered.length >= MIN_POINTS_QUAD) {
      cleanData = filtered;
    }
  }

  const outlierCount = validData.length - cleanData.length;
  return fitLinearOLS(cleanData, outlierCount);
}

/**
 * Esegue il fitting polinomiale di 2° grado su punti già validati e filtrati dagli outlier.
 *
 * @param cleanData - Punti Carico-Velocità puliti (almeno MIN_POINTS_QUAD).
 * @param outlierCount - Numero esatto di outlier rimossi a monte.
 * @returns Oggetto QuadraticRegressionResult o null se la matrice è singolare.
 */
function fitQuadraticOLS(
  cleanData: LoadVelocityPoint[],
  outlierCount: number
): QuadraticRegressionResult | null {
  const n = cleanData.length;
  const sL0 = n;
  let sL1 = 0;
  let sL2 = 0;
  let sL3 = 0;
  let sL4 = 0;
  let sV0 = 0;
  let sLV = 0;
  let sL2V = 0;

  for (const pt of cleanData) {
    const l = pt.load;
    const v = pt.velocity;
    const l2 = l * l;
    sL1 += l;
    sL2 += l2;
    sL3 += l2 * l;
    sL4 += l2 * l2;
    sV0 += v;
    sLV += l * v;
    sL2V += l2 * v;
  }

  const A = [
    [sL0, sL1, sL2],
    [sL1, sL2, sL3],
    [sL2, sL3, sL4]
  ];
  const B = [sV0, sLV, sL2V];

  const coeffs = solve3x3(A, B);
  if (!coeffs) return null;

  const [c0, c1, c2] = coeffs;
  const yMean = sV0 / n;
  let totalSS = 0;
  let residualSS = 0;
  const residuals: ResidualPoint[] = [];

  for (const pt of cleanData) {
    const yPred = c2 * pt.load * pt.load + c1 * pt.load + c0;
    const res = pt.velocity - yPred;
    residuals.push({ load: pt.load, velocity: pt.velocity, predicted: yPred, residual: res });
    totalSS += Math.pow(pt.velocity - yMean, 2);
    residualSS += Math.pow(res, 2);
  }

  const rSquared = totalSS < TOTAL_SS_EPSILON ? 0 : Math.max(0, Math.min(1, 1 - residualSS / totalSS));
  const rSquaredAdj =
    n > QUAD_PREDICTOR_COUNT + 1
      ? Math.max(0, 1 - ((1 - rSquared) * (n - 1)) / (n - QUAD_PREDICTOR_COUNT - 1))
      : rSquared;
  const see =
    n > QUAD_PREDICTOR_COUNT + 1
      ? Math.sqrt(Math.max(0, residualSS / (n - QUAD_PREDICTOR_COUNT - 1)))
      : 0;
  const v0 = c0;

  let f0 = 0;
  if (Math.abs(c2) < QUAD_C2_EPSILON) {
    f0 = c1 < -ZERO_TOLERANCE && c0 > ZERO_TOLERANCE ? -c0 / c1 : 0;
  } else {
    const disc = c1 * c1 - 4 * c2 * c0;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(Math.max(0, disc));
      const root1 = (-c1 - sqrtDisc) / (2 * c2);
      const root2 = (-c1 + sqrtDisc) / (2 * c2);
      const validRoots = [root1, root2].filter((r) => Number.isFinite(r) && r > 0);
      f0 = validRoots.length > 0 ? Math.min(...validRoots) : 0;
    }
  }
  const f0_N = f0 * STANDARD_GRAVITY_MPS2;

  let pmaxLoad = f0 > 0 ? f0 / 2 : 0;
  const pDisc = 4 * c1 * c1 - 12 * c2 * c0;
  if (Math.abs(c2) > QUAD_C2_EPSILON && pDisc >= 0) {
    const sqrtPDisc = Math.sqrt(Math.max(0, pDisc));
    const pr1 = (-2 * c1 - sqrtPDisc) / (6 * c2);
    const pr2 = (-2 * c1 + sqrtPDisc) / (6 * c2);
    // Verifica derivata seconda P''(L) = 6*c2*L + 2*c1 < 0 per selezionare il massimo locale reale
    const validLocalMaxima = [pr1, pr2].filter(
      (r) =>
        Number.isFinite(r) &&
        r > 0 &&
        r < (f0 || QUADRATIC_FALLBACK_MAX_LOAD_KG) &&
        6 * c2 * r + 2 * c1 < 0
    );
    if (validLocalMaxima.length > 0) {
      pmaxLoad = validLocalMaxima[0];
    }
  }
  const pmaxVel = c2 * pmaxLoad * pmaxLoad + c1 * pmaxLoad + c0;
  const pmax = f0_N > 0 && pmaxVel > 0 ? pmaxLoad * STANDARD_GRAVITY_MPS2 * pmaxVel : 0;

  const loadAtMaxPower = findEmpiricalPmaxLoadQuad(cleanData, c2, c1, c0);
  let sfvp = pmaxLoad > ZERO_TOLERANCE ? ((loadAtMaxPower - pmaxLoad) / pmaxLoad) * 100 : 0;
  if (!Number.isFinite(sfvp)) sfvp = 0;

  const qualityLabel = classifyRegressionQuality(rSquaredAdj);
  const fvBias = formatForceVelocityBias(sfvp);
  const isPhysical = c2 <= QUAD_PHYSICAL_C2_MAX && f0 > 0 && v0 > 0;

  return {
    modelType: 'quadratic',
    coefficients: { c0, c1, c2 },
    slope: c1,
    intercept: c0,
    rSquared,
    rSquaredAdj,
    see,
    v0,
    f0,
    f0_N,
    pmax,
    pmaxLoad,
    pmaxVelocity: pmaxVel,
    sfvp,
    n,
    outlierCount,
    meanV: yMean,
    ssVV: totalSS,
    equation: `V = ${c2 >= 0 ? '+' : ''}${c2.toFixed(5)}*L^2 ${c1 >= 0 ? '+' : ''}${c1.toFixed(4)}*L + ${c0.toFixed(4)}`,
    qualityLabel,
    fvBias,
    residuals,
    isPhysical,
    predictVelocity: (load: number): number =>
      Number.isFinite(load) ? c2 * load * load + c1 * load + c0 : 0,
    predictLoad: (vel: number): number => {
      if (!Number.isFinite(vel)) return 0;
      if (Math.abs(c2) < QUAD_C2_EPSILON) {
        return Math.abs(c1) < COLLINEAR_EPSILON ? 0 : (vel - c0) / c1;
      }
      const d = c1 * c1 - 4 * c2 * (c0 - vel);
      if (d < 0) return 0;
      const sqrtD = Math.sqrt(Math.max(0, d));
      const r1 = (-c1 - sqrtD) / (2 * c2);
      const r2 = (-c1 + sqrtD) / (2 * c2);
      const valid = [r1, r2].filter((r) => Number.isFinite(r) && r >= 0);
      return valid.length > 0 ? Math.min(...valid) : 0;
    }
  };
}

/**
 * Calcola la regressione polinomiale di 2° grado per il profilo Carico-Velocità.
 * Modello: V = c2 * L^2 + c1 * L + c0.
 *
 * @param data - Array di punti { load: kg, velocity: m/s }.
 * @returns Oggetto QuadraticRegressionResult o null se dati insufficienti.
 */
export function quadraticRegressionVBT(data: LoadVelocityPoint[]): QuadraticRegressionResult | null {
  if (!Array.isArray(data) || data.length < MIN_POINTS_QUAD) return null;

  const validData = filterValidLoadVelocityPoints(data);
  if (validData.length < MIN_POINTS_QUAD) return null;

  let cleanData = validData;
  if (validData.length >= MIN_POINTS_MAD) {
    const filtered = removeOutliersMAD(validData);
    if (filtered.length >= MIN_POINTS_QUAD) {
      cleanData = filtered;
    }
  }

  const outlierCount = validData.length - cleanData.length;
  return fitQuadraticOLS(cleanData, outlierCount);
}

/**
 * Seleziona automaticamente il modello di regressione ottimale (Lineare vs Quadratico)
 * in base al guadagno di R² corretto e alla plausibilità biomeccanica (Samozino 2014).
 *
 * @param data - Array di punti { load, velocity }.
 * @returns Modello selezionato (LinearRegressionResult o QuadraticRegressionResult) o null.
 */
export function autoSelectRegressionVBT(data: LoadVelocityPoint[]): HybridRegressionResult | null {
  if (!Array.isArray(data) || data.length < MIN_POINTS_LINEAR) return null;

  const validData = filterValidLoadVelocityPoints(data);
  if (validData.length < MIN_POINTS_LINEAR) return null;

  // Filtraggio outlier eseguito una sola volta sui punti validi
  let cleanData = validData;
  if (validData.length >= MIN_POINTS_MAD) {
    const filtered = removeOutliersMAD(validData);
    if (filtered.length >= MIN_POINTS_QUAD) {
      cleanData = filtered;
    }
  }

  const outlierCount = validData.length - cleanData.length;
  const n = cleanData.length;
  const linReg = fitLinearOLS(cleanData, outlierCount);

  if (n < MIN_POINTS_MAD) {
    return linReg;
  }

  const quadReg = fitQuadraticOLS(cleanData, outlierCount);
  if (!quadReg) return linReg;

  const r2Gain = quadReg.rSquaredAdj - linReg.rSquaredAdj;
  const isPhysical = quadReg.coefficients.c2 <= QUAD_PHYSICAL_C2_MAX && quadReg.f0 > 0 && quadReg.v0 > 0;

  if (r2Gain > QUAD_R2_GAIN_THRESHOLD && isPhysical) {
    return quadReg;
  }

  return linReg;
}

/**
 * Stima il carico 1RM in base alla Minimum Velocity Threshold (MVT) con intervallo di confidenza al 95%.
 * Utilizza la varianza esatta della predizione inversa (calibrazione OLS):
 * SE(1RM) = (SEE / |slope|) * sqrt(1 + 1/n + (MVT - meanV)^2 / (slope^2 * SS_LL)).
 *
 * @param regression - Modello di regressione lineare o quadratico.
 * @param mvt - Minimum Velocity Threshold in m/s (default 0.30 m/s).
 * @returns Plain object OneRMResult { value, estimated, ci95Min, ci95Max, margin, ci95 }.
 */
export function estimate1RM(
  regression: HybridRegressionResult | null | undefined,
  mvt: number = DEFAULT_MVT
): OneRMResult {
  const emptyResult: OneRMResult = {
    value: 0,
    estimated: 0,
    ci95Min: 0,
    ci95Max: 0,
    margin: 0,
    ci95: [0, 0]
  };

  if (!regression) return emptyResult;

  const slope =
    regression.slope !== undefined
      ? regression.slope
      : regression.coefficients
        ? regression.coefficients.c1
        : 0;
  const v0 = regression.v0 ?? regression.intercept ?? 0;

  if (!Number.isFinite(v0) || !Number.isFinite(mvt) || v0 <= 0 || mvt <= 0 || mvt >= v0) {
    return emptyResult;
  }

  let est = 0;
  if (typeof regression.predictLoad === 'function') {
    est = Math.max(0, regression.predictLoad(mvt));
  } else if (Number.isFinite(slope) && Math.abs(slope) > COLLINEAR_EPSILON) {
    est = Math.max(0, (mvt - v0) / slope);
  }

  if (!Number.isFinite(est) || est <= 0) {
    return emptyResult;
  }

  const see = Number.isFinite(regression.see) && regression.see > 0 ? regression.see : DEFAULT_SEE_FALLBACK;
  const n = Number.isFinite(regression.n) && regression.n > 0 ? regression.n : DEFAULT_N_FALLBACK;
  const meanV =
    regression.meanV !== undefined && Number.isFinite(regression.meanV)
      ? regression.meanV
      : DEFAULT_MEAN_V_FALLBACK;
  const ssVV =
    regression.ssVV !== undefined && Number.isFinite(regression.ssVV) && regression.ssVV > 0
      ? regression.ssVV
      : DEFAULT_SSVV_FALLBACK;

  let effSlope = Number.isFinite(slope) ? Math.abs(slope) : 0;
  if (regression.modelType === 'quadratic' && regression.coefficients) {
    const { c2, c1 } = regression.coefficients;
    const deriv = Math.abs(2 * c2 * est + c1);
    if (Number.isFinite(deriv) && deriv > 0) {
      effSlope = deriv;
    }
  }
  if (effSlope < MIN_EFFECTIVE_SLOPE) effSlope = MIN_EFFECTIVE_SLOPE;

  // Calibrazione inversa OLS: denominatore del termine di leva = slope^2 * SS_LL (= SS_reg = R^2 * SS_VV in OLS lineare)
  const ssLL = computeLoadSumOfSquares(regression.residuals);
  const slopeSqSsLL =
    ssLL > ZERO_TOLERANCE
      ? effSlope * effSlope * ssLL
      : Number.isFinite(regression.rSquared) && regression.rSquared > ZERO_TOLERANCE
        ? regression.rSquared * ssVV
        : ssVV;

  const se1RM =
    (see / effSlope) *
    Math.sqrt(
      Math.max(
        0,
        1 + 1 / n + Math.pow(mvt - meanV, 2) / Math.max(ZERO_TOLERANCE, slopeSqSsLL)
      )
    );

  const df = Math.max(1, n - (regression.modelType === 'quadratic' ? MIN_POINTS_QUAD : MIN_POINTS_LINEAR));
  const tCrit =
    STUDENT_T_TABLE_95[df] ??
    (df > LARGE_DF_THRESHOLD ? Z_SCORE_95_LARGE_DF : STUDENT_T_APPROX_BASE + STUDENT_T_APPROX_BASE / df);

  const margin = Number.isFinite(tCrit * se1RM) ? tCrit * se1RM : 0;
  const ci95Min = Number.isFinite(est - margin) ? Math.max(0, est - margin) : est;
  const ci95Max = Number.isFinite(est + margin) ? est + margin : est;

  return {
    value: est,
    estimated: est,
    ci95Min,
    ci95Max,
    margin,
    ci95: [ci95Min, ci95Max]
  };
}

/**
 * Opzioni per il wrapper di analisi unificato VBT.
 */
export interface AnalyzeLoadVelocityOptions {
  mvt?: number;
  regressionModel?: 'auto_linear' | 'linear' | 'polynomial';
  bodyMassKg?: number;
}

/**
 * Esegue in un'unica chiamata la selezione della regressione (auto, lineare o polinomiale),
 * eventuale inclusione della massa corporea di sistema e la stima del 1RM.
 *
 * @param data - Array di punti { load, velocity }.
 * @param options - Opzioni di configurazione opzionali (mvt, regressionModel, bodyMassKg).
 * @returns Risultato unificato VBTAnalysisResult o null se il test non è valido.
 */
export function analyzeLoadVelocity(
  data: LoadVelocityPoint[],
  options: AnalyzeLoadVelocityOptions = {}
): VBTAnalysisResult | null {
  const mvt =
    typeof options.mvt === 'number' && Number.isFinite(options.mvt) ? options.mvt : DEFAULT_MVT;

  const extraMassKg =
    typeof options.bodyMassKg === 'number' && Number.isFinite(options.bodyMassKg) && options.bodyMassKg > 0
      ? options.bodyMassKg
      : 0;
  const effectiveData =
    extraMassKg > 0
      ? data.map((pt) => ({ ...pt, load: pt.load + extraMassKg }))
      : data;

  let regression: HybridRegressionResult | null = null;
  if (options.regressionModel === 'linear') {
    regression = linearRegressionVBT(effectiveData);
  } else if (options.regressionModel === 'polynomial') {
    const quad = quadraticRegressionVBT(effectiveData);
    regression = quad && quad.isPhysical ? quad : linearRegressionVBT(effectiveData);
  } else {
    regression = autoSelectRegressionVBT(effectiveData);
  }

  if (!regression) return null;

  const rm1 = estimate1RM(regression, mvt);

  return {
    modelType: regression.modelType,
    slope:
      regression.slope ??
      (regression.coefficients ? regression.coefficients.c1 : 0),
    intercept:
      regression.intercept ??
      (regression.coefficients ? regression.coefficients.c0 : 0),
    r2: regression.rSquared,
    rSquared: regression.rSquared,
    r2Adj: regression.rSquaredAdj,
    f0: regression.f0,
    f0_N: regression.f0_N,
    v0: regression.v0,
    pmax: regression.pmax,
    pmaxLoad: regression.pmaxLoad,
    pmaxVelocity: regression.pmaxVelocity,
    outlierCount: regression.outlierCount || 0,
    see: regression.see,
    equation: regression.equation,
    qualityLabel: regression.qualityLabel,
    regression,
    rm1
  };
}
