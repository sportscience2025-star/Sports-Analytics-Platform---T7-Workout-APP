/**
 * src/features/analysis/team-load/team-load-constants.ts
 * Scopo: Costanti di configurazione, soglie di simulazione, vendor GPS e stili badge per Team Load Fusion (Tier 3).
 * Usato da: `useTeamLoadFusion.ts`, `MicrocycleMetricsForm.tsx`, `FusionResultsPanel.tsx`, `TeamReportExportBar.tsx`, `TeamLoadFusionView.tsx`.
 * Dipende da: `team-load-fusion-client`.
 */

import type {
  GpsVendorId,
  TeamZScoreMicrocycleResponse,
} from '../../../services/api/team-load-fusion-client';

export const MIN_TOUCH_TARGET_PX = 44;
export const DEFAULT_CLUB_ID = 'CLUB_ELITE_01';
export const DEFAULT_ATHLETE_ID = 'ath_01';
export const DEFAULT_ATHLETE_HISTORY_DAYS = 14;
export const DEFAULT_CLUB_COHORT_SIZE = 5;
export const DEFAULT_PRIMARY_MINUTES = 75;
export const DEFAULT_SECONDARY_MINUTES = 15;
export const DEFAULT_HRV_RMSSD_MS = 48.5;
export const DEFAULT_PVT_REACTION_TIME_MS = 245;
export const DEFAULT_TOTAL_GPS_DISTANCE_M = 28400;
export const DEFAULT_HSR_DISTANCE_M = 3200;
export const DEFAULT_SPRINT_DISTANCE_M = 850;
export const DEFAULT_ACCELERATIONS_COUNT = 64;

export const SIM_LONG_HISTORY_DAYS = 45;
export const SIM_LONG_COHORT_SIZE = 6;
export const SIM_COHORT_HISTORY_DAYS = 12;
export const SIM_COHORT_SIZE = 5;
export const SIM_COLD_START_HISTORY_DAYS = 2;
export const SIM_COLD_START_COHORT_SIZE = 1;

export const GPS_VENDORS: readonly GpsVendorId[] = Object.freeze([
  'Catapult',
  'STATSports',
  'WIMU',
  'GPEXE',
  'T7 GPS',
]);

export interface AlertBadgeStyle {
  readonly bg: string;
  readonly border: string;
  readonly text: string;
  readonly label: string;
}

export const ALERT_BADGE_MAP: Readonly<
  Record<TeamZScoreMicrocycleResponse['alertFlag'], AlertBadgeStyle>
> = Object.freeze({
  OPTIMAL: {
    bg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.38)',
    text: '#34d399',
    label: 'OTTIMALE',
  },
  MODERATE_FATIGUE: {
    bg: 'rgba(251, 191, 36, 0.12)',
    border: 'rgba(251, 191, 36, 0.42)',
    text: '#fbbf24',
    label: 'FATICA MODERATA',
  },
  HIGH_FATIGUE_RISK: {
    bg: 'rgba(244, 63, 94, 0.14)',
    border: 'rgba(244, 63, 94, 0.45)',
    text: '#fda4af',
    label: 'RISCHIO SOVRACCARICO',
  },
});

export interface MicrocycleMetricsState {
  readonly hrvRmssdMs: number;
  readonly pvtReactionTimeMs: number;
  readonly totalGpsDistanceM: number;
  readonly hsrDistanceM: number;
  readonly sprintDistanceM: number;
  readonly accelerationsCount: number;
}
