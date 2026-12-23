/**
 * src/services/api/readiness/constants.ts
 *
 * Scopo:
 * Costanti metodologiche, soglie Red Flag, endpoint API Gateway e codici di errore per la
 * sezione Readiness a 6 Pilastri (Tier 3 Elite / Silo 2 Club Bunker, TASK-023).
 *
 * Usato da:
 * - `src/services/api/readiness/pvtbAnalytics.ts`
 * - `src/services/api/readiness/riskAndZScore.ts`
 * - `src/services/api/readiness-client.ts`
 *
 * Dipende da:
 * - `src/types/readiness.ts`
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 */

import {
  BASELINE_ROLLING_WINDOW_DAYS,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_MAX_VALID_RT_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
} from '../../../types/readiness';
import type { UserRole } from '../../../types/tier';
import { API_BASE_PATH } from '../contracts';

// ============================================================================
// COSTANTI PUBBLICHE METODOLOGICHE E CONTRATTI ENDPOINT READINESS (REGOLA 02)
// ============================================================================

export const MIN_BASELINE_SAMPLES = 7;
export const MEAN_AD_CONSISTENCY_CONSTANT = 1.2533;
export const ASYMMETRY_RED_FLAG_PCT = 15;
export const ACWR_RED_FLAG_THRESHOLD = 1.5;
export const PVTB_MIN_ISI_MS = 1000;
export const PVTB_MAX_ISI_MS = 4000;
export const NEURAL_ZSCORE_RED_FLAG = -1.5;

export const ENDPOINT_READINESS_EVALUATE = `${API_BASE_PATH}/club/readiness/evaluate`;
export const ENDPOINT_READINESS_PVTB_SUBMIT = `${API_BASE_PATH}/club/readiness/pvtb-submit`;

export const ERR_READINESS_TIER3_ONLY = 'ERR_READINESS_TIER3_ONLY';
export const ERR_READINESS_SILO2_REQUIRED = 'ERR_READINESS_SILO2_REQUIRED';
export const ERR_READINESS_ROLE_DENIED = 'ERR_READINESS_ROLE_DENIED';

export const READINESS_BLOCKED_ROLES: readonly UserRole[] = Object.freeze([
  'athlete',
  'researcher',
]);

export const PVTB_LAPSES_RED_FLAG_COUNT = 5;
export const ASYMMETRY_HARD_STOP_PCT = 20;
export const ACWR_HARD_STOP_THRESHOLD = 1.75;
export const TWO_PHASE_RATIONALE_MAX_PCT = 70;

export {
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_MAX_VALID_RT_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  BASELINE_ROLLING_WINDOW_DAYS,
};

// ============================================================================
// COSTANTI NUMERICHE INTERNE (CONDIVISE NEL SOTTO-MODULO READINESS)
// ============================================================================

export const MS_PER_SECOND_INV = 1000;
export const TOP_DECILE_FRACTION = 0.1;
export const MIN_DECILE_COUNT = 1;
export const SCORE_MIN = 0;
export const SCORE_MAX = 100;
export const DOMAIN_CAUTION_THRESHOLD = 75;
export const DOMAIN_OVERLOAD_THRESHOLD = 55;
export const PVTB_OPTIMAL_INV_SPEED = 4.2;
export const PVTB_MIN_INV_SPEED = 2.0;
export const PVTB_LAPSE_PENALTY_POINTS = 6;
export const ROUND_1_DEC_FACTOR = 10;
export const ROUND_3_DEC_FACTOR = 1000;
export const DELTA_RT_SIGNIFICANT_MS = 25;
export const DELTA_INV_RT_SIGNIFICANT = 0.25;
export const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
export const DEFAULT_USER_ID = 'staff_elite_01';
export const MIN_SPEED_SPAN = 0.1;
export const COMPOSITE_DOMAIN_WEIGHT = 0.25;
export const DUAL_DROP_MIN_LAPSES_DELTA = 2;
export const RED_FLAG_MIN_MULTI_TRIGGER = 2;
