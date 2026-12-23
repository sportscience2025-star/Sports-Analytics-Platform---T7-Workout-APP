/**
 * src/services/api/communications/types.ts
 *
 * Scopo:
 * Contratti DTO e interfaccia unificata per il Centro Notifiche, le Approvazioni
 * Human-in-the-Loop a doppia firma e la Chat privata cifrata (TASK-015).
 *
 * Usato da:
 * - `src/services/api/communications/mockAndGuards.ts`
 * - `src/services/api/communications-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/communications/constants.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import type { DataSiloPartition, TierLevel, UserRole } from '../../../types/tier';
import type { EngineApiResponse, EngineExecutionSource } from '../contracts';
import type { AuthTokenProvider, FetchLike } from '../http-engine-adapter';
import type { ENCRYPTION_BADGE_LABEL } from './constants';

export type NotificationCategory =
  | 'video_review'
  | 'pvt_completed'
  | 'hrv_anomaly'
  | 'clinical_red_flag'
  | 'approval_pending';

export type NotificationPriority = 'normal' | 'high' | 'critical';

/** Notifica operativa o clinica nella Inbox staff/coach */
export interface NotificationItem {
  readonly id: string;
  readonly category: NotificationCategory;
  readonly title: string;
  readonly summary: string;
  readonly athleteId?: string;
  readonly athleteName?: string;
  readonly createdAtUtc: string;
  readonly read: boolean;
  readonly priority: NotificationPriority;
  readonly siloPartition: DataSiloPartition;
  readonly isClinicalRestricted: boolean;
}

export type ApprovalRequestType = 'secret_vault_exercise' | 'rtp_progression';
export type ApprovalSignatureSlot = 'doctor' | 'coach';
export type ApprovalStatus = 'pending' | 'partially_signed' | 'approved' | 'rejected';

/** Singola firma digitale crittografica apposta su una richiesta Human-in-the-Loop */
export interface ApprovalSignature {
  readonly accountId: string;
  readonly signerLabel: string;
  readonly signerRole: UserRole;
  readonly signedAtUtc: string;
  readonly signatureHashSha256: string;
}

/** Richiesta di approvazione a doppia firma (Medico/Sanitario + Coach/S&C) */
export interface ApprovalRequest {
  readonly id: string;
  readonly type: ApprovalRequestType;
  readonly title: string;
  readonly description: string;
  readonly athleteId?: string;
  readonly athleteName?: string;
  readonly requestedByAccountId: string;
  readonly requestedAtUtc: string;
  readonly status: ApprovalStatus;
  readonly doctorSignature: ApprovalSignature | null;
  readonly coachSignature: ApprovalSignature | null;
  readonly siloPartition: DataSiloPartition;
  readonly wormAuditSealSha256?: string;
}

export type ChatChannelType = 'direct_1to1' | 'staff_group';

/** Canale privato cifrato isolato da feed social */
export interface ChatChannel {
  readonly id: string;
  readonly type: ChatChannelType;
  readonly title: string;
  readonly participantLabels: readonly string[];
  readonly tierRequired: 'tier2' | 'tier3';
  readonly siloPartition: DataSiloPartition;
  readonly encryptionBadge: typeof ENCRYPTION_BADGE_LABEL;
  readonly isolatedFromSocial: true;
}

/** Messaggio privato cifrato TLS + KMS con sigillo WORM SHA-256 */
export interface PrivateChatMessage {
  readonly id: string;
  readonly channelId: string;
  readonly senderAccountId: string;
  readonly senderLabel: string;
  readonly senderRole: UserRole;
  readonly body: string;
  readonly sentAtUtc: string;
  readonly encryptedAtRest: true;
  readonly wormAuditSealSha256: string;
  readonly queuedOffline?: boolean;
}

/** Richiesta firma digitale su slot `doctor` oppure `coach` */
export interface DualSignActionRequest {
  readonly approvalId: string;
  readonly slot: ApprovalSignatureSlot;
  readonly signerAccountId: string;
  readonly signerLabel: string;
  readonly signerRole: UserRole;
  readonly signerHasClinicalLicense: boolean;
  readonly siloPartition: DataSiloPartition;
}

/** Richiesta invio messaggio privato in chat 1:1 oppure staff_group (solo Tier 3) */
export interface SendChatMessageRequest {
  readonly channelId: string;
  readonly channelType: ChatChannelType;
  readonly senderAccountId: string;
  readonly senderLabel: string;
  readonly senderRole: UserRole;
  readonly callerTier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly body: string;
}

/** Opzioni di configurazione per `createCommunicationsClient` */
export interface CommunicationsClientOptions {
  readonly useCloudBackend?: boolean | string;
  readonly apiBaseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/** Contratto asincrono unificato del client Comunicazioni & Approvazioni */
export interface CommunicationsClient {
  readonly executionSource: EngineExecutionSource;
  getSeededNotifications(siloPartition: DataSiloPartition): readonly NotificationItem[];
  getSeededApprovals(siloPartition: DataSiloPartition): readonly ApprovalRequest[];
  getAvailableChannels(tier: TierLevel, siloPartition: DataSiloPartition): readonly ChatChannel[];
  getSeededMessages(channelId: string): readonly PrivateChatMessage[];
  signApprovalRequest(
    currentApproval: ApprovalRequest,
    request: DualSignActionRequest
  ): Promise<EngineApiResponse<ApprovalRequest>>;
  sendChatMessage(
    request: SendChatMessageRequest
  ): Promise<EngineApiResponse<PrivateChatMessage>>;
}
