/**
 * src/services/api/team-microcycle/types.ts
 *
 * Scopo:
 * Definizioni TypeScript strict di DTO, contratti richiesta/risposta e tipi di dominio per
 * microcicli MD-X, stagione 52 settimane, Coach Style Cloning e protocolli RTP clinici a 6 fasi.
 *
 * Usato da:
 * - `src/services/api/team-microcycle/builders.ts`
 * - `src/services/api/team-microcycle/rtpStateMachine.ts`
 * - `src/services/api/team-microcycle-client.ts`
 *
 * Dipende da:
 * - `src/types/athlete.ts`
 * - `src/types/program.ts`
 * - `src/types/tier.ts`
 * - `src/services/storage/sync-queue.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/team-microcycle/constants.ts`
 */

import type { AthleticAvailabilityStatus, TacticalRole } from '../../../types/athlete';
import type { FormattedExercise } from '../../../types/program';
import type { DataSiloPartition, TierLevel, UserRole } from '../../../types/tier';
import type { SyncQueueService } from '../../storage/sync-queue';
import type { AuthTokenProvider, FetchLike } from '../http-engine-adapter';
import type { COACH_EMBEDDINGS_COLLECTION } from './constants';

// ============================================================================
// TIPI STRICT DOMINIO MD-X, STAGIONE 52 SETTIMANE, COACH CLONING & RTP 6 FASI
// ============================================================================

export type MatchCongestionMode =
  | 'standard_1_match'
  | 'congested_2_matches'
  | 'congested_3_matches';

export type PlayerLoadCohort = 'starter' | 'substitute_reserve';

export type MdxDayCode = 'MD+1' | 'MD+2' | 'MD-4' | 'MD-3' | 'MD-2' | 'MD-1' | 'MD';

export type SeasonMacroPhase =
  | 'pre_season'
  | 'in_season_standard'
  | 'in_season_congested'
  | 'international_break'
  | 'tapering_finals';

export type RtpStageNumber = 1 | 2 | 3 | 4 | 5 | 6;

export interface MdxAthleteInput {
  readonly athleteId: string;
  readonly athleteName: string;
  readonly tacticalRole: TacticalRole;
  readonly minutesPlayedLastMatch: number;
  readonly availabilityStatus: AthleticAvailabilityStatus;
}

export interface MdxAthleteSplitEntry {
  readonly athleteId: string;
  readonly athleteName: string;
  readonly tacticalRole: TacticalRole;
  readonly minutesPlayedLastMatch: number;
  readonly cohort: PlayerLoadCohort;
  readonly availabilityStatus: AthleticAvailabilityStatus;
  readonly targetVolumeMultiplier: number;
  readonly recommendedFocus: string;
}

export interface MdxDayPrescription {
  readonly dayCode: MdxDayCode;
  readonly dayLabel: string;
  readonly starterFocus: string;
  readonly reserveFocus: string;
  readonly starterExercises: readonly FormattedExercise[];
  readonly reserveExercises: readonly FormattedExercise[];
  readonly starterVolumePct: number;
  readonly reserveVolumePct: number;
  readonly rpeTarget: number;
  readonly video4kExerciseId: string;
}

export interface TeamMicrocyclePlan {
  readonly planId: string;
  readonly teamId: string;
  readonly clubId: string;
  readonly seasonWeekNumber: number;
  readonly congestionMode: MatchCongestionMode;
  readonly matchCount: number;
  readonly isDeloadWeek?: boolean;
  readonly targetWeeklyLoadPct?: number;
  readonly siloPartition: 'silo2_club_bunker';
  readonly athleteSplits: readonly MdxAthleteSplitEntry[];
  readonly days: readonly MdxDayPrescription[];
  readonly generatedAtIso: string;
}

export interface SeasonWeekPlan {
  readonly weekNumber: number;
  readonly phase: SeasonMacroPhase;
  readonly congestionMode: MatchCongestionMode;
  readonly matchCount: number;
  readonly targetWeeklyLoadPct: number;
  readonly isDeloadWeek: boolean;
  readonly notes: string;
}

export interface CoachStyleProfile {
  readonly profileId: string;
  readonly clubId: string;
  readonly coachName: string;
  readonly lexiconTags: readonly string[];
  readonly methodologyPrinciples: readonly string[];
  readonly preferredFormations: readonly string[];
  readonly embeddingTarget: typeof COACH_EMBEDDINGS_COLLECTION;
  readonly siloPartition: 'silo2_club_bunker';
  readonly localVectorStoreUsed: false;
  readonly syncedAtIso: string;
}

export interface RtpStageCriterion {
  readonly id: string;
  readonly label: string;
  readonly met: boolean;
}

export interface RtpPhaseRecord {
  readonly stage: RtpStageNumber;
  readonly title: string;
  readonly objective: string;
  readonly criteria: readonly RtpStageCriterion[];
  readonly approvedByRole?: UserRole;
  readonly approvedByName?: string;
  readonly approvedAtIso?: string;
}

export interface RtpRehabProtocol {
  readonly protocolId: string;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly currentStage: RtpStageNumber;
  readonly siloPartition: 'silo2_club_bunker';
  readonly phases: readonly RtpPhaseRecord[];
  readonly updatedAtIso: string;
}

export interface BuildTeamMicrocyclePlanParams {
  readonly teamId: string;
  readonly clubId: string;
  readonly seasonWeekNumber?: number;
  readonly congestionMode: MatchCongestionMode;
  readonly isDeloadWeek?: boolean;
  readonly targetWeeklyLoadPct?: number;
  readonly athletes: readonly MdxAthleteInput[];
  readonly coachStyleProfile?: CoachStyleProfile;
}

export interface GenerateTeamMicrocycleRequest extends BuildTeamMicrocyclePlanParams {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
}

export interface BuildSeasonRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly totalWeeks?: number;
  readonly congestedWeekNumbers?: readonly number[];
}

export interface SyncCoachStyleCloningInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly coachName: string;
  readonly lexiconTags: readonly string[];
  readonly methodologyPrinciples: readonly string[];
  readonly preferredFormations: readonly string[];
  readonly userId?: string;
  readonly simulateOffline?: boolean;
}

export interface AdvanceRtpPhaseInput {
  readonly protocol: RtpRehabProtocol;
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly approverName?: string;
  readonly tier?: TierLevel;
  readonly siloPartition?: DataSiloPartition;
}

export interface AdvanceRtpPhaseClientInput extends AdvanceRtpPhaseInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly userId?: string;
  readonly simulateOffline?: boolean;
}

export interface TeamMicrocycleClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
  readonly syncQueue?: SyncQueueService;
}
