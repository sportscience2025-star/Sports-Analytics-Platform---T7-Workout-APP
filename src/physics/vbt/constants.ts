/**
 * Scopo: Costanti biomeccaniche, metrologiche SI e statistiche per il motore VBT e Forza-Velocità.
 * Usato da: src/physics/vbt/*, src/physics/physics-engine.ts, src/services/api/local-simulation-adapter.ts.
 * Dipende da: src/types/physics.ts.
 */

import {
  STANDARD_GRAVITY_MPS2,
  CM_PER_METER,
  MS_PER_SECOND
} from '../../types/physics';

export { STANDARD_GRAVITY_MPS2, CM_PER_METER, MS_PER_SECOND };

// ============================================================================
// COSTANTI BIOMECCANICHE E METROLOGICHE
// ============================================================================

/** @deprecated Utilizzare STANDARD_GRAVITY_MPS2 (9.80665 m/s²) per coerenza SI. */
export const GRAVITY_MPS2 = STANDARD_GRAVITY_MPS2;
export const DEFAULT_MVT = 0.30;
export const MIN_POINTS_LINEAR = 2;
export const MIN_POINTS_QUAD = 3;
export const MIN_POINTS_IQR = 4;
export const MIN_POINTS_MAD = 4;
export const MIN_POINTS_OUTLIER_LINEAR = 5;
export const IQR_MULTIPLIER = 1.5;
export const MAD_MOD_Z_THRESHOLD = 2.5;
export const MAD_NORMAL_SCALE = 0.6745;
export const COLLINEAR_EPSILON = 1e-9;
export const ZERO_SLOPE_EPSILON = 1e-4;
export const ZERO_TOLERANCE = 1e-6;
export const QUAD_C2_EPSILON = 1e-7;
export const QUAD_PHYSICAL_C2_MAX = 0.0001;
export const R2_EXCELLENT = 0.98;
export const R2_GREAT = 0.95;
export const R2_GOOD = 0.90;
export const R2_ACCEPTABLE = 0.80;
export const QUAD_R2_GAIN_THRESHOLD = 0.003;
export const SFVP_THRESHOLD = 15;
export const EUR_LOWER_THRESHOLD = 1.05;
export const EUR_UPPER_THRESHOLD = 1.15;
export const RSI_LOW_THRESHOLD = 1.5;
export const RSI_MODERATE_THRESHOLD = 2.0;
export const RSI_HIGH_THRESHOLD = 2.5;
export const JUMP_HEIGHT_UNIT_CONVERSION_THRESHOLD = 3.0;
export const MAX_PROGRESSION_WEEKS = 52;
export const DEFAULT_PROGRESSION_WEEKS = 4;
export const MIN_CLAMPED_VELOCITY_MPS = 0.05;
export const DEFAULT_SEE_FALLBACK = 0.01;
export const DEFAULT_N_FALLBACK = 5;
export const DEFAULT_MEAN_V_FALLBACK = 0.60;
export const DEFAULT_SSVV_FALLBACK = 0.10;
export const MIN_EFFECTIVE_SLOPE = 1e-5;
export const LARGE_DF_THRESHOLD = 30;
export const Z_SCORE_95_LARGE_DF = 1.96;

export const QUALITY_LABEL_EXCELLENT = 'ECCELLENTE';
export const QUALITY_LABEL_GOOD = 'BUONO';
export const QUALITY_LABEL_ACCEPTABLE = 'ACCETTABILE';
export const QUALITY_LABEL_POOR = 'SCARSO';

// Costanti interne di calcolo numerico e arrotondamento carichi
export const CRAMER_DET_EPSILON = 1e-12;
export const TOTAL_SS_EPSILON = 1e-12;
export const PMAX_SCAN_STEPS = 500;
export const PMAX_SCAN_MIN_STEP_KG = 0.1;
export const MIN_SURVIVING_OUTLIER_POINTS = 3;
export const QUADRATIC_FALLBACK_MAX_LOAD_KG = 1000;
export const LOAD_ROUND_STEP_2_5_KG = 2.5;
export const LOAD_ROUND_STEP_5_KG = 5;
export const STUDENT_T_APPROX_BASE = 2.0;

/** Tabella t-Student critica a due code (alfa = 0.05) per gradi di libertà da 1 a 10. */
export const STUDENT_T_TABLE_95: Readonly<Record<number, number>> = {
  1: 12.706,
  2: 4.303,
  3: 3.182,
  4: 2.776,
  5: 2.571,
  6: 2.447,
  7: 2.365,
  8: 2.306,
  9: 2.262,
  10: 2.228
};
