/**
 * Scopo: Facade pubblica del motore matematico e biomeccanico VBT e Force-Velocity Profiling (Samozino, González-Badillo & Pareja-Blanco).
 * Usato da: src/physics/index.ts, src/physics/pap-benchmark-data.ts, src/hooks/usePAPAnalysis.ts, src/services/api/local-simulation-adapter.ts, tests/*.test.ts.
 * Dipende da: src/physics/vbt/constants.ts, src/physics/vbt/outliers.ts, src/physics/vbt/regression.ts, src/physics/vbt/tables.ts, src/physics/vbt/jumpMetrics.ts.
 */

export {
  STANDARD_GRAVITY_MPS2,
  CM_PER_METER,
  MS_PER_SECOND,
  GRAVITY_MPS2,
  DEFAULT_MVT,
  MIN_POINTS_LINEAR,
  MIN_POINTS_QUAD,
  MIN_POINTS_IQR,
  MIN_POINTS_MAD,
  MIN_POINTS_OUTLIER_LINEAR,
  IQR_MULTIPLIER,
  MAD_MOD_Z_THRESHOLD,
  MAD_NORMAL_SCALE,
  COLLINEAR_EPSILON,
  ZERO_SLOPE_EPSILON,
  ZERO_TOLERANCE,
  QUAD_C2_EPSILON,
  QUAD_PHYSICAL_C2_MAX,
  R2_EXCELLENT,
  R2_GREAT,
  R2_GOOD,
  R2_ACCEPTABLE,
  QUAD_R2_GAIN_THRESHOLD,
  SFVP_THRESHOLD,
  EUR_LOWER_THRESHOLD,
  EUR_UPPER_THRESHOLD,
  RSI_LOW_THRESHOLD,
  RSI_MODERATE_THRESHOLD,
  RSI_HIGH_THRESHOLD,
  JUMP_HEIGHT_UNIT_CONVERSION_THRESHOLD,
  MAX_PROGRESSION_WEEKS,
  DEFAULT_PROGRESSION_WEEKS,
  MIN_CLAMPED_VELOCITY_MPS,
  DEFAULT_SEE_FALLBACK,
  DEFAULT_N_FALLBACK,
  DEFAULT_MEAN_V_FALLBACK,
  DEFAULT_SSVV_FALLBACK,
  MIN_EFFECTIVE_SLOPE,
  LARGE_DF_THRESHOLD,
  Z_SCORE_95_LARGE_DF,
  QUALITY_LABEL_EXCELLENT,
  QUALITY_LABEL_GOOD,
  QUALITY_LABEL_ACCEPTABLE,
  QUALITY_LABEL_POOR
} from './vbt/constants';

import {
  calculateMedian,
  removeOutliersIQR,
  removeOutliersMAD
} from './vbt/outliers';

import {
  analyzeLoadVelocity,
  autoSelectRegressionVBT,
  estimate1RM,
  linearRegressionVBT,
  quadraticRegressionVBT,
  type AnalyzeLoadVelocityOptions
} from './vbt/regression';

import {
  generateBryanMannVBTTable,
  generateLoadVelocityTable,
  generateVBTProgression,
  generateVelocityStepsTable
} from './vbt/tables';

import {
  calculateEUR,
  calculateForce,
  calculatePower,
  calculateRSI,
  calculateRSISi,
  evaluateJumpPerformance
} from './vbt/jumpMetrics';

export {
  calculateMedian,
  removeOutliersIQR,
  removeOutliersMAD,
  linearRegressionVBT,
  quadraticRegressionVBT,
  autoSelectRegressionVBT,
  estimate1RM,
  analyzeLoadVelocity,
  generateLoadVelocityTable,
  generateVelocityStepsTable,
  generateVBTProgression,
  generateBryanMannVBTTable,
  calculateForce,
  calculatePower,
  calculateEUR,
  calculateRSISi,
  calculateRSI,
  evaluateJumpPerformance,
  type AnalyzeLoadVelocityOptions
};

/**
 * Classe che raggruppa tutti i metodi statici del motore biomeccanico e statistico VBT.
 */
export class PhysicsEngine {
  static linearRegressionVBT = linearRegressionVBT;
  static quadraticRegressionVBT = quadraticRegressionVBT;
  static autoSelectRegressionVBT = autoSelectRegressionVBT;
  static estimate1RM = estimate1RM;
  static generateLoadVelocityTable = generateLoadVelocityTable;
  static generateVelocityStepsTable = generateVelocityStepsTable;
  static generateVBTProgression = generateVBTProgression;
  static calculateForce = calculateForce;
  static calculatePower = calculatePower;
  static calculateEUR = calculateEUR;
  static calculateRSI = calculateRSI;
  static calculateRSISi = calculateRSISi;
  static evaluateJumpPerformance = evaluateJumpPerformance;
  static generateBryanMannVBTTable = generateBryanMannVBTTable;
  static analyzeLoadVelocity = analyzeLoadVelocity;
  static removeOutliersIQR = removeOutliersIQR;
  static removeOutliersMAD = removeOutliersMAD;
  static calculateMedian = calculateMedian;
}
