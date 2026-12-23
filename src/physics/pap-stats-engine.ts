/**
 * Scopo: Facade pubblica del motore biomeccanico e statistico per protocolli PAP (Post-Activation Potentiation) e analisi salti.
 * Usato da: src/physics/index.ts, src/physics/pap-coach-engine.ts, src/hooks/usePAPAnalysis.ts, src/services/api/local-simulation-adapter.ts, tests/*.test.ts.
 * Dipende da: src/physics/pap/constants.ts, src/physics/pap/inferentialStats.ts, src/physics/pap/potentiation.ts.
 */

export {
  MDC_SJ_PERCENT,
  MDC_CMJ_PERCENT,
  MDC_ABK_PERCENT,
  MDC_EUR_PP_THRESHOLD,
  MDC_ARMS_DELTA_CM,
  EUR_HIGH_ELASTIC_THRESHOLD,
  EUR_BALANCED_LOW_THRESHOLD,
  CONCENTRIC_DEFICIT_SJ_CUTOFF_CM,
  CV_METRONOMIC_LIMIT_PERCENT,
  CV_DISPERSIVE_LIMIT_PERCENT,
  COUPLING_PUSH_R_THRESHOLD,
  SIGNIFICANCE_ALPHA,
  LATE_ACTIVATION_P_LIMIT,
  Z_SCORE_95,
  SQRT_TWO,
  BETACF_MAX_ITER,
  BETACF_EPSILON,
  BETACF_FPMIN,
  SMALL_SAMPLE_HEDGES_OFFSET,
  SAYERS_SJ_HEIGHT_COEFF,
  SAYERS_SJ_MASS_COEFF,
  SAYERS_SJ_CONSTANT,
  HIGH_POWER_WKG_THRESHOLD,
  LOW_POWER_WKG_THRESHOLD,
  LOW_RSI_THRESHOLD,
  HEAVY_BODY_MASS_CUTOFF_KG,
  POTENTIATION_THRESHOLD_PERCENT,
  COHEN_D_TRIVIAL,
  COHEN_D_SMALL,
  COHEN_D_MEDIUM,
  MIN_PEARSON_SAMPLES,
  MIN_PEARSON_CI_SAMPLES,
  PEARSON_R_CLAMP_MAX,
  FISHER_Z_CLAMP_MAX,
  DEFAULT_REFERENCE_BODY_MASS_KG,
  NUMERIC_EPSILON,
  VARIANCE_EPSILON
} from './pap/constants';

import {
  calculateCV,
  calculateCohensD,
  calculateHedgesG,
  calculatePairedTTest,
  calculatePearsonCorrelation,
  calculateStudentPValue,
  calculateTwoSampleTTest,
  linearRegression,
  runInferentialStats
} from './pap/inferentialStats';

import {
  analyzeIntraSetDynamics,
  calculatePotentiationPercent,
  calculatePotentiationResponse,
  classifyPotentiationResponse,
  computeNeuromuscularProfile,
  computeRelativePowerWkg,
  correlateBodyMassWithRsi,
  decomposeRSI,
  evaluatePowerVsRsiMatrix,
  evaluateSingleJumpMDC,
  type AthleteMassRsiInput,
  type PotentiationOptions,
  type ReboundMeasure
} from './pap/potentiation';

export {
  calculateCV,
  calculateStudentPValue,
  linearRegression,
  calculatePearsonCorrelation,
  calculateCohensD,
  calculateHedgesG,
  calculateTwoSampleTTest,
  calculatePairedTTest,
  runInferentialStats,
  calculatePotentiationPercent,
  classifyPotentiationResponse,
  calculatePotentiationResponse,
  evaluateSingleJumpMDC,
  decomposeRSI,
  analyzeIntraSetDynamics,
  computeNeuromuscularProfile,
  correlateBodyMassWithRsi,
  computeRelativePowerWkg,
  evaluatePowerVsRsiMatrix,
  type PotentiationOptions,
  type ReboundMeasure,
  type AthleteMassRsiInput
};

/**
 * Classe che raggruppa tutti i metodi statici del motore PAP e analisi salti.
 */
export class PAPStatsEngine {
  static calculateCV = calculateCV;
  static calculateStudentPValue = calculateStudentPValue;
  static linearRegression = linearRegression;
  static calculatePearsonCorrelation = calculatePearsonCorrelation;
  static calculateCohensD = calculateCohensD;
  static calculateHedgesG = calculateHedgesG;
  static calculateTwoSampleTTest = calculateTwoSampleTTest;
  static calculatePairedTTest = calculatePairedTTest;
  static runInferentialStats = runInferentialStats;
  static calculatePotentiationPercent = calculatePotentiationPercent;
  static classifyPotentiationResponse = classifyPotentiationResponse;
  static calculatePotentiationResponse = calculatePotentiationResponse;
  static evaluateSingleJumpMDC = evaluateSingleJumpMDC;
  static decomposeRSI = decomposeRSI;
  static analyzeIntraSetDynamics = analyzeIntraSetDynamics;
  static computeNeuromuscularProfile = computeNeuromuscularProfile;
  static correlateBodyMassWithRsi = correlateBodyMassWithRsi;
  static computeRelativePowerWkg = computeRelativePowerWkg;
  static evaluatePowerVsRsiMatrix = evaluatePowerVsRsiMatrix;
}
