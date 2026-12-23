/**
 * src/services/api/team-microcycle/constants.ts
 *
 * Scopo:
 * Costanti canoniche del dominio Team Microcycle MD-X, stagione virtualizzata fino a 52 settimane,
 * Coach Style Cloning su Silo 2 KMS e protocolli RTP clinici a 6 fasi (TASK-022 / FLOW-3C #15).
 *
 * Usato da:
 * - `src/services/api/team-microcycle/types.ts`
 * - `src/services/api/team-microcycle/builders.ts`
 * - `src/services/api/team-microcycle/rtpStateMachine.ts`
 * - `src/services/api/team-microcycle-client.ts`
 *
 * Dipende da:
 * - `src/services/api/contracts.ts`
 */

import { API_BASE_PATH } from '../contracts';

// ============================================================================
// COSTANTI PUBBLICHE DOMINIO MD-X, STAGIONE 52 SETTIMANE & RTP 6 FASI
// ============================================================================

export const MINUTES_STARTER_THRESHOLD = 60;
export const MAX_SEASON_WEEKS = 52;
export const DEFAULT_SEASON_WEEKS = 42;
export const CONGESTED_TWO_MATCH_WEEK = 2;
export const CONGESTED_THREE_MATCH_WEEK = 3;
export const RTP_TOTAL_PHASES = 6;
export const COACH_EMBEDDINGS_COLLECTION = 'coach_methodology_embeddings' as const;

export const ENDPOINT_TEAM_MICROCYCLE_MDX = `${API_BASE_PATH}/club/microcycle/mdx`;
export const ENDPOINT_COACH_STYLE_EMBEDDINGS = `${API_BASE_PATH}/club/style-cloning/embeddings`;
export const ENDPOINT_RTP_ADVANCE_PHASE = `${API_BASE_PATH}/club/rtp/advance-phase`;

export const ERR_MDX_TIER3_ONLY = 'ERR_MDX_TIER3_ONLY';
export const ERR_MDX_SILO2_REQUIRED = 'ERR_MDX_SILO2_REQUIRED';
export const ERR_RTP_CLINICAL_ROLE_REQUIRED = 'ERR_RTP_CLINICAL_ROLE_REQUIRED';
export const ERR_RTP_CRITERIA_INCOMPLETE = 'ERR_RTP_CRITERIA_INCOMPLETE';

// ============================================================================
// COSTANTI OPERATIVE INTERNE (CONDIVISE NEL SOTTO-MODULO TEAM-MICROCYCLE)
// ============================================================================

export const MIN_SEASON_WEEKS = 1;
export const STANDARD_MATCH_COUNT = 1;
export const ZERO_MATCH_COUNT = 0;
export const MIN_MATCH_MINUTES = 0;
export const MAX_MATCH_MINUTES = 130;
export const ID_SLICE_LENGTH = 8;
export const DEFAULT_WEEK_NUMBER = 1;
export const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
export const DEFAULT_TEAM_ID = 'team_bunker_01';
export const DEFAULT_USER_ID = 'staff_elite_01';

export const VOLUME_STARTER_STANDARD = 1.0;
export const VOLUME_RESERVE_COMPENSATION = 1.15;
export const VOLUME_REHAB_MODIFIED = 0.55;
export const VOLUME_INJURED_ZERO = 0.0;
export const DELOAD_VOLUME_FACTOR = 0.6;
export const MIN_DELOAD_SETS = 1;
export const FULL_PERCENT_SCALE = 100;
export const MIN_SCALED_VOLUME_PCT = 10;

export const PRE_SEASON_SHARE = 0.14;
export const TAPERING_MIN_SEASON_WEEKS = 12;
export const TAPERING_FINAL_WEEKS_COUNT = 4;
export const DELOAD_CYCLE_INTERVAL = 4;
export const CONGESTED_THREE_MATCH_CADENCE = 3;

export const LOAD_PCT_PRE_SEASON = 92;
export const LOAD_PCT_STANDARD = 84;
export const LOAD_PCT_CONGESTED_TWO = 72;
export const LOAD_PCT_CONGESTED_THREE = 64;
export const LOAD_PCT_INTL_BREAK = 68;
export const LOAD_PCT_TAPERING = 60;
export const LOAD_PCT_DELOAD = 58;

export const DEFAULT_CONGESTED_WEEK_SET: ReadonlySet<number> = new Set([
  8, 9, 12, 13, 16, 20, 24, 25, 31, 32, 36, 40, 44,
]);
export const DEFAULT_INTL_BREAK_WEEK_SET: ReadonlySet<number> = new Set([10, 21, 34]);

export const PCT_FULL = 100;
export const PCT_HIGH = 95;
export const PCT_MODERATE_HIGH = 85;
export const PCT_MODERATE = 75;
export const PCT_LOW_MODERATE = 60;
export const PCT_LOW = 45;
export const PCT_RECOVERY = 35;
export const PCT_MATCH_ONLY = 30;

export const RPE_HIGH = 8;
export const RPE_MOD_HIGH = 7.5;
export const RPE_MODERATE = 7;
export const RPE_LOW = 5;
export const RPE_RECOVERY = 3.5;

export const REST_POWER_SEC = 150;
export const REST_STRENGTH_SEC = 180;
export const REST_METABOLIC_SEC = 60;
export const REST_RECOVERY_SEC = 45;

export const DEFAULT_FALLBACK_VIDEO_ID = 'frc_sq01';
