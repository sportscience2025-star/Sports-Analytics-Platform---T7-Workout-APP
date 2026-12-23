/**
 * src/services/api/readiness/types.ts
 *
 * Scopo:
 * Definizioni TypeScript strict di DTO, input/output dei 6 pilastri Readiness,
 * Z-Score MAD, Red Flag, modulazione selettiva dei carichi e configurazione client BFF.
 *
 * Usato da:
 * - `src/services/api/readiness/pvtbAnalytics.ts`
 * - `src/services/api/readiness/riskAndZScore.ts`
 * - `src/services/api/readiness-client.ts`
 *
 * Dipende da:
 * - `src/types/athlete.ts`
 * - `src/types/readiness.ts`
 * - `src/types/tier.ts`
 * - `src/components/common/ClinicalRedFlagAlert.tsx`
 * - `src/services/storage/sync-queue.ts`
 * - `src/services/api/http-engine-adapter.ts`
 */

import type { AthleticAvailabilityStatus } from '../../../types/athlete';
import type {
  DecoupledSubScores,
  InjuryAlertLevel,
  InjuryRiskEvaluation,
  PvtBMetrics,
  RobustZScoreWindow,
  TestingContext,
  TrainingReadinessComposite,
} from '../../../types/readiness';
import type { DataSiloPartition, TierLevel, UserRole } from '../../../types/tier';
import type { ClinicalRedFlagPayload } from '../../../components/common/ClinicalRedFlagAlert';
import type { SyncQueueService } from '../../storage/sync-queue';
import type { AuthTokenProvider, FetchLike } from '../http-engine-adapter';

// ============================================================================
// TIPI E CONTRATTI STRICT DEL MODULO READINESS
// ============================================================================

export type BaselineCalibrationStatus = 'CALIBRATING_BASELINE' | 'CALIBRATED';

export type LoadModulationAction = 'BLOCKED' | 'REDUCED' | 'MAINTAINED' | 'PRIORITIZED';

export type RedFlagCode =
  | 'ASYMMETRY_RED_FLAG'
  | 'ACWR_RED_FLAG'
  | 'NEURAL_PVT_DEFICIT'
  | 'CLINICAL_AVAILABILITY_LOCK';

export interface PvtBTrialInput {
  readonly rtMs: number;
  readonly isiMs?: number;
  readonly stimulusIndex?: number;
}

export interface ReadinessFourDomainsView {
  readonly physiologicalScore: number;
  readonly neurocognitiveScore: number;
  readonly neuromuscularScore: number;
  readonly workloadToleranceScore: number;
  readonly subjectiveWellnessScore: number;
}

export type ZScoreDirection = 'higher_is_better' | 'lower_is_better';

export interface RobustZScoreResult extends RobustZScoreWindow {
  readonly baselineStatus: BaselineCalibrationStatus;
  readonly sampleCount: number;
  readonly minRequiredSamples: number;
  readonly usedMeanAdFallback: boolean;
  readonly direction?: ZScoreDirection;
}

export interface DualTestingComparison {
  readonly morningMetrics: PvtBMetrics;
  readonly preSessionMetrics: PvtBMetrics;
  readonly deltaMedianRtMs: number;
  readonly deltaMeanSpeedInvRt: number;
  readonly deltaLapsesCount: number;
  readonly deltaVariabilityMs: number;
  readonly acuteNeuralDropDetected: boolean;
  readonly interpretationSummary: string;
}

export interface RedFlagTrigger {
  readonly code: RedFlagCode;
  readonly severity: 'caution' | 'hard_stop';
  readonly title: string;
  readonly measuredLabel: string;
  readonly thresholdLabel: string;
  readonly operationalNote: string;
}

export interface LoadModulationRecommendation {
  readonly id: string;
  readonly stimulusDomain: string;
  readonly action: LoadModulationAction;
  readonly intensityModifierPct: number;
  readonly volumeModifierPct: number;
  readonly rationale: string;
}

export interface ReadinessEvaluationInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly role: UserRole;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly clubId?: string;
  readonly userId?: string;
  readonly subScores: DecoupledSubScores;
  readonly asymmetryPct?: number;
  readonly acwrValue?: number;
  readonly pvtMorning?: PvtBMetrics;
  readonly pvtPreSession?: PvtBMetrics;
  readonly zScores?: readonly RobustZScoreResult[];
  readonly availabilityStatus?: AthleticAvailabilityStatus;
  readonly restrictedClinicalDetail?: string;
  readonly simulateOffline?: boolean;
}

export interface ReadinessEvaluationResponse {
  readonly composite: TrainingReadinessComposite;
  readonly fourDomains: ReadinessFourDomainsView;
  readonly zScores: readonly RobustZScoreResult[];
  readonly riskEvaluation: InjuryRiskEvaluation;
  readonly redFlagTriggers: readonly RedFlagTrigger[];
  readonly loadModulationRecommendations: readonly LoadModulationRecommendation[];
  readonly clinicalRedFlagPayload: ClinicalRedFlagPayload | null;
  readonly dualComparison: DualTestingComparison | null;
  readonly baselineStatus: BaselineCalibrationStatus;
}

export interface PvtBSubmissionInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly role: UserRole;
  readonly athleteId: string;
  readonly clubId?: string;
  readonly userId?: string;
  readonly context: TestingContext;
  readonly trials: readonly (number | PvtBTrialInput)[];
  readonly wasTabHidden: boolean;
  readonly testTimestamp?: string;
  readonly simulateOffline?: boolean;
}

export interface PvtBSubmissionResponse {
  readonly metrics: PvtBMetrics;
  readonly acceptedForBaseline: boolean;
  readonly validationMessage: string;
}

export interface ReadinessClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
  readonly syncQueue?: SyncQueueService;
}

export interface TeamReadinessOverviewItem {
  readonly athleteId: string;
  readonly athleteName: string;
  readonly alertLevel: InjuryAlertLevel;
  readonly fourDomains: ReadinessFourDomainsView;
  readonly baselineStatus: BaselineCalibrationStatus;
  readonly acwrValue: number;
  readonly asymmetryPct: number;
  readonly hasRedFlags: boolean;
}
