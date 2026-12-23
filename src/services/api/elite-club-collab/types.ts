/**
 * src/services/api/elite-club-collab/types.ts
 *
 * Scopo:
 * Definizioni TypeScript strict di DTO, gruppi di lavoro Silo 2, job di batch multi-upload
 * e documenti telestrator vettoriali separati dai fotogrammi video.
 *
 * Usato da:
 * - `src/services/api/elite-club-collab/constants.ts`
 * - `src/services/api/elite-club-collab/rbacAndBatch.ts`
 * - `src/services/api/elite-club-collab/telestratorSync.ts`
 * - `src/services/api/elite-club-collab-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/hooks/useVideoFrameStepper.ts`
 * - `src/services/storage/sync-queue.ts`
 * - `src/services/api/http-engine-adapter.ts`
 */

import type { DataSiloPartition, TierLevel, UserRole } from '../../../types/tier';
import type { NormalizedPoint2D } from '../../../hooks/useVideoFrameStepper';
import type { SyncQueueService } from '../../storage/sync-queue';
import type { AuthTokenProvider, FetchLike } from '../http-engine-adapter';

// ============================================================================
// TIPI STRICT DOMINIO WORKGROUPS, BATCH MULTI-UPLOAD & VECTOR TELESTRATOR
// ============================================================================

export type ClubDepartment =
  | 'prima_squadra'
  | 'primavera'
  | 'riabilitazione'
  | 'portieri'
  | 'performance_lab';

/** Gruppo di lavoro tecnico-sanitario isolato su Silo 2 Bunker. */
export interface ClubWorkgroup {
  readonly id: string;
  readonly name: string;
  readonly department: ClubDepartment;
  readonly clubId: string;
  readonly siloPartition: 'silo2_club_bunker';
  readonly memberAthleteIds: readonly string[];
  readonly staffRoles: readonly UserRole[];
  readonly sharedExerciseIds: readonly string[];
  readonly technicalNotes: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export type BatchClipStatus =
  | 'queued'
  | 'uploading'
  | 'analyzing_ai'
  | 'completed'
  | 'failed'
  | 'consent_blocked';

/** Singolo elemento atleta/clip all'interno di un job batch multi-upload. */
export interface BatchAthleteClipItem {
  readonly clipId: string;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly fileName: string;
  readonly gdprArt9Consent: boolean;
  readonly status: BatchClipStatus;
  readonly progressPct: number;
  readonly aiCorrectionSummary: string | null;
  readonly retryCount: number;
  readonly errorMessage?: string;
}

/** Job di caricamento batch multi-atleta per singolo esercizio su Silo 2. */
export interface BatchUploadJob {
  readonly jobId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly clubId: string;
  readonly siloPartition: 'silo2_club_bunker';
  readonly items: readonly BatchAthleteClipItem[];
  readonly queuedOffline: boolean;
  readonly createdAtIso: string;
}

export type TelestratorToolType = 'line' | 'arrow' | 'angle' | 'focus_zone';

/** Singola annotazione vettoriale ancorata a timestamp video. */
export interface TelestratorAnnotationItem {
  readonly id: string;
  readonly tool: TelestratorToolType;
  readonly timestampSec: number;
  readonly points: readonly NormalizedPoint2D[];
  readonly color: string;
  readonly widthPx: number;
  readonly label?: string;
  readonly measuredAngleDeg?: number;
  readonly authorRole: UserRole;
  readonly createdAtIso: string;
}

/** Documento telestrator vettoriale persistito separatamente dai fotogrammi video. */
export interface TelestratorAnnotationDocument {
  readonly documentId: string;
  readonly exerciseId: string;
  readonly streamId: string;
  readonly clubId: string;
  readonly siloPartition: 'silo2_club_bunker';
  readonly separateFromVideoFrames: true;
  readonly schemaVersion: 1;
  readonly annotations: readonly TelestratorAnnotationItem[];
  readonly updatedAtIso: string;
}

export interface ListWorkgroupsRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly department?: ClubDepartment;
}

export interface CreateWorkgroupRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly name: string;
  readonly department: ClubDepartment;
  readonly memberAthleteIds: readonly string[];
  readonly staffRoles: readonly UserRole[];
  readonly technicalNotes?: string;
  readonly userId?: string;
}

export interface ShareExerciseToWorkgroupRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly workgroupId: string;
  readonly exerciseId: string;
  readonly technicalNotes: string;
  readonly userId?: string;
}

export interface BatchClipInputItem {
  readonly clipId?: string;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly fileName: string;
  readonly gdprArt9Consent: boolean;
}

export interface SubmitBatchUploadRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly userId?: string;
  readonly simulateOffline?: boolean;
  readonly items: readonly BatchClipInputItem[];
}

export interface RetryBatchClipRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly job: BatchUploadJob;
  readonly clipId: string;
  readonly gdprArt9ConsentOverride?: boolean;
  readonly userId?: string;
}

export interface SaveTelestratorDocumentRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly document: TelestratorAnnotationDocument;
  readonly userId?: string;
  readonly simulateOffline?: boolean;
}

export interface SaveTelestratorDocumentResult {
  readonly document: TelestratorAnnotationDocument;
  readonly queuedOffline: boolean;
  readonly queueTransactionId?: string;
}

export interface LoadTelestratorDocumentRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly exerciseId: string;
  readonly streamId: string;
}

export interface EliteClubCollabClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
  readonly syncQueue?: SyncQueueService;
}
