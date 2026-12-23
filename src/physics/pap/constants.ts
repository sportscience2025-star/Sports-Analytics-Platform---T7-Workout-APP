/**
 * Scopo: Costanti metrologiche, soglie clinico-biomeccaniche e parametri numerici per il motore PAP e analisi salti.
 * Usato da: src/physics/pap/*, src/physics/pap-stats-engine.ts, src/physics/pap-coach-engine.ts.
 * Dipende da: nessuna dipendenza interna.
 */

// ============================================================================
// COSTANTI METROLOGICHE E STATISTICHE DI RIFERIMENTO
// ============================================================================

export const MDC_SJ_PERCENT = 5.4;
export const MDC_CMJ_PERCENT = 6.8;
export const MDC_ABK_PERCENT = 8.0;
export const MDC_EUR_PP_THRESHOLD = 10.0;
export const MDC_ARMS_DELTA_CM = 5.50;

export const EUR_HIGH_ELASTIC_THRESHOLD = 1.15;
export const EUR_BALANCED_LOW_THRESHOLD = 1.05;
export const CONCENTRIC_DEFICIT_SJ_CUTOFF_CM = 38.0;

export const CV_METRONOMIC_LIMIT_PERCENT = 6.5;
export const CV_DISPERSIVE_LIMIT_PERCENT = 8.5;
export const COUPLING_PUSH_R_THRESHOLD = 0.60;
export const SIGNIFICANCE_ALPHA = 0.05;
export const LATE_ACTIVATION_P_LIMIT = 0.06;

export const Z_SCORE_95 = 1.96;
export const SQRT_TWO = 1.4142135623730951;
export const BETACF_MAX_ITER = 100;
export const BETACF_EPSILON = 1e-7;
export const BETACF_FPMIN = 1e-30;
export const SMALL_SAMPLE_HEDGES_OFFSET = 9;

export const SAYERS_SJ_HEIGHT_COEFF = 60.7;
export const SAYERS_SJ_MASS_COEFF = 45.3;
export const SAYERS_SJ_CONSTANT = 2055.0;

export const HIGH_POWER_WKG_THRESHOLD = 13.5;
export const LOW_POWER_WKG_THRESHOLD = 12.5;
export const LOW_RSI_THRESHOLD = 1.60;
export const HEAVY_BODY_MASS_CUTOFF_KG = 80.0;

export const POTENTIATION_THRESHOLD_PERCENT = 2.5;
export const COHEN_D_TRIVIAL = 0.2;
export const COHEN_D_SMALL = 0.5;
export const COHEN_D_MEDIUM = 0.8;

export const MIN_PEARSON_SAMPLES = 3;
export const MIN_PEARSON_CI_SAMPLES = 4;
export const PEARSON_R_CLAMP_MAX = 0.9999;
export const FISHER_Z_CLAMP_MAX = 20;
export const DEFAULT_REFERENCE_BODY_MASS_KG = 70;
export const NUMERIC_EPSILON = 1e-12;
export const VARIANCE_EPSILON = 1e-9;

// Soglie percentuali interne per la scomposizione biomeccanica dell'RSI (decomposeRSI)
export const RSI_DECOMP_PERCENT_SCALE = 100;
export const RSI_DECOMP_IMPULSE_DELTA_RSI_MIN_PCT = 3.0;
export const RSI_DECOMP_IMPULSE_DELTA_TC_MAX_PCT = 1.5;
export const RSI_DECOMP_STIFFNESS_DELTA_TC_MIN_PCT = 2.5;
export const RSI_DECOMP_STIFFNESS_DELTA_RSI_MAX_PCT = -2.5;
export const RSI_DECOMP_CONTRACTILE_DELTA_H_MAX_PCT = -3.0;
export const RSI_DECOMP_CONTRACTILE_DELTA_TC_TOLERANCE_PCT = 2.0;
export const RSI_DECOMP_COMBINED_DELTA_RSI_LIMIT_PCT = -2.5;
export const RSI_DECOMP_PUSH_COMPENSATION_DELTA_H_MIN_PCT = 2.0;
export const RSI_DECOMP_PUSH_COMPENSATION_DELTA_TC_MIN_PCT = 2.0;
export const RSI_DECOMP_ROUND_DECIMALS = 2;

// Soglie interne per dinamica intra-serie e transfer coordinativo braccia
export const LATE_ACTIVATION_SLOPE_MIN = 0.015;
export const FATIGUE_DECAY_SLOPE_MAX = -0.02;
export const ARMS_TRANSFER_EXCELLENT_CM = 8.0;
export const ARMS_TRANSFER_GOOD_CM = 5.0;
