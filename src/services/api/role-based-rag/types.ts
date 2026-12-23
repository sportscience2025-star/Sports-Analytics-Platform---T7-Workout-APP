/**
 * src/services/api/role-based-rag/types.ts
 *
 * Scopo:
 * Definizioni TypeScript strict di DTO e contratti richiesta/risposta per Cloud Run Engine 4
 * (upload universale, query/verify RAG `RLS-Before-LLM`, verifica scheda, baseline bridge e vault).
 *
 * Usato da:
 * - `src/services/api/role-based-rag/constants.ts`
 * - `src/services/api/role-based-rag/validatorsAndMasking.ts`
 * - `src/services/api/role-based-rag/conflictEvaluator.ts`
 * - `src/services/api/role-based-rag-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/role-based-rag/constants.ts`
 */

import type { DataSiloPartition, TierLevel, UserRole } from '../../../types/tier';
import type {
  AuthTokenProvider,
  ClubTenantIdProvider,
  FetchLike,
} from '../http-engine-adapter';
import type {
  RAG_EMBEDDING_DIMENSIONS,
  RAG_PRIVACY_LEVEL_KMS,
  RAG_RLS_POLICY_LABEL,
} from './constants';

// ============================================================================
// TIPI & INTERFACCE DTO PER ENGINE 4, BRIDGE & VAULT
// ============================================================================

export type UniversalDocumentType =
  | 'MEDICAL_REPORT'
  | 'VOICE_NOTE'
  | 'GPS_CSV'
  | 'VBT_RAW'
  | 'WORKOUT_DOC';

export type ConfidentialityLevel =
  | 'RESTRICTED_MEDICAL'
  | 'STAFF_OPERATIONAL'
  | 'ATHLETE_VISIBLE';

export type RagTargetLanguage = 'it' | 'en' | 'es' | 'fr';

export type RagConflictSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type SeasonalBaselineScope = 'SEASONAL_BASELINE' | 'ACUTE_READINESS';

export type SeasonalBaselineMetricKey =
  | 'vbt_mean_velocity_mps'
  | 'f0_relative_n_kg'
  | 'pmax_w_kg'
  | 'hrv_ln_rmssd'
  | 'hsr_distance_m'
  | 'gait_symmetry_pct';

export interface ClubConflictRule {
  readonly ruleId: string;
  readonly targetAthleteId: string;
  readonly jointConstraint: string;
  readonly exercisePattern: string;
  readonly maxEccentricLoadKg: number;
  readonly validatedByClinician: boolean;
  readonly originDocumentId: string;
  readonly isActive: boolean;
}

export interface RagSourceCitationRaw {
  readonly documentId: string;
  readonly sourceName: string;
  readonly clinicianLabel: string;
  readonly date: string;
}

export interface RagSourceCitation extends RagSourceCitationRaw {
  readonly isAnonymized: boolean;
}

export interface RagConflictAlert {
  readonly alertId: string;
  readonly hasConflict: boolean;
  readonly severity: RagConflictSeverity;
  readonly ruleId: string;
  readonly validatedByClinician: boolean;
  readonly summary: string;
  readonly motorLimitations: readonly string[];
  readonly sourceCitation: RagSourceCitation;
  readonly suggestedModification: string;
  readonly restrictedClinicalDetail?: string;
  readonly isRoleMasked: boolean;
}

export interface UniversalUploadRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly uploaderRole: UserRole;
  readonly documentType: UniversalDocumentType;
  readonly confidentialityLevel: ConfidentialityLevel;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly fileBlob?: Blob;
}

export interface UniversalUploadResponse {
  readonly status: 'success';
  readonly documentId: string;
  readonly privacyLevel: typeof RAG_PRIVACY_LEVEL_KMS;
  readonly chunksCreated: number;
  readonly embeddingDimensions: typeof RAG_EMBEDDING_DIMENSIONS;
  readonly roleAccessGranted: readonly UserRole[];
  readonly conflictRulesExtracted: readonly ClubConflictRule[];
  readonly processingEngine: 'ENGINE_4_SERVER_SIDE';
}

export interface RagQueryVerifyRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly hasClinicalLicense?: boolean;
  readonly query: string;
  readonly proposedExerciseName?: string;
  readonly proposedEccentricLoadKg?: number;
  readonly enableCoachStyleCloning: boolean;
  readonly targetLanguage: RagTargetLanguage;
  readonly customRules?: readonly ClubConflictRule[];
}

export interface RagQueryVerifyResponse {
  readonly status: 'ok' | 'conflict_detected';
  readonly answer: string;
  readonly rlsEnforced: true;
  readonly rlsPolicy: typeof RAG_RLS_POLICY_LABEL;
  readonly embeddingDimensions: typeof RAG_EMBEDDING_DIMENSIONS;
  readonly isRoleMasked: boolean;
  readonly coachStyleToneApplied: boolean;
  readonly targetLanguage: RagTargetLanguage;
  readonly citations: readonly RagSourceCitation[];
  readonly conflictAlert: RagConflictAlert | null;
}

export interface VerifyWorkoutPlanRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly hasClinicalLicense?: boolean;
  readonly exerciseName: string;
  readonly proposedEccentricLoadKg: number;
  readonly customRules?: readonly ClubConflictRule[];
}

export interface VerifyWorkoutPlanResponse {
  readonly status: 'validated' | 'conflict_detected';
  readonly rlsEnforced: true;
  readonly conflictAlert: RagConflictAlert | null;
  readonly checkedRulesCount: number;
  readonly isRoleMasked: boolean;
}

export interface SeasonalBaselineSyncRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly scope: SeasonalBaselineScope;
  readonly metricKey: SeasonalBaselineMetricKey;
  readonly metricValue: number;
  readonly unit: string;
  readonly sourceModule: 'analysis';
}

export interface SeasonalBaselineSyncResponse {
  readonly status: 'accepted' | 'outlier_rejected';
  readonly baselineVersion: number;
  readonly athleteId: string;
  readonly metricKey: SeasonalBaselineMetricKey;
  readonly acceptedValue: number;
  readonly unit: string;
  readonly outlierFilterMode: 'MAD_IQR_SERVER_SIDE';
  readonly filteredOutlierCount: number;
  readonly propagatedModules: readonly ['programming', 'readiness'];
  readonly syncedAtIso: string;
}

export interface ClubVaultCorrectionItem {
  readonly timestampSec: number;
  readonly jointLabel: string;
  readonly note: string;
}

export interface ClubVaultSaveRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly title: string;
  readonly videoUri: string;
  readonly exerciseCategory: string;
  readonly corrections: readonly ClubVaultCorrectionItem[];
}

export interface ClubVaultSaveResponse {
  readonly status: 'saved';
  readonly vaultExerciseId: string;
  readonly clubId: string;
  readonly watermarkToken: string;
  readonly catalogModule: 'FLOW_2C_CATALOG';
  readonly correctionsCount: number;
  readonly savedAtIso: string;
}

export interface RoleBasedRagClientOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly getAuthToken?: AuthTokenProvider;
  readonly getClubTenantId?: ClubTenantIdProvider;
  readonly cloudEnabled?: boolean;
}

export interface AudioMimeResolverOptions {
  readonly isIosSafari?: boolean;
  readonly isTypeSupported?: (mime: string) => boolean;
}

export interface FileValidationResult {
  readonly valid: boolean;
  readonly errorCode?: string;
  readonly message?: string;
}
