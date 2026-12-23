/**
 * src/services/api/communications-client.ts
 *
 * Scopo:
 * Facade Thin-Client per TASK-015 (Centro Notifiche, Approvazioni Human-in-the-Loop & Chat Privata):
 * riesporta costanti, tipi, guardie e fixture dai moduli in `src/services/api/communications/`,
 * implementa `LocalCommunicationsSimulationClient`, `HttpCommunicationsClient` su `BaseBffClient`
 * e la factory `createCommunicationsClient`.
 *
 * Usato da:
 * - `src/services/api/index.ts`, `src/features/communications/*`,
 *   `tests/communications.test.ts`, `tests/team-microcycle-mdx.test.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`, `src/services/api/api-client.ts`, `src/services/api/base-bff-client.ts`,
 *   `src/services/api/contracts.ts`, `src/services/api/engine-adapter.ts`,
 *   `src/services/api/http-engine-adapter.ts`, `src/services/api/onboarding-client.ts`,
 *   `src/services/api/communications/*`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import type { DataSiloPartition, TierLevel } from '../../types/tier';
import { readApiEnvironment } from './api-client';
import { BaseBffClient, resolveCloudEnabledFlag } from './base-bff-client';
import {
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  type EngineApiResponse,
  type EngineExecutionSource,
} from './contracts';
import { computeElapsedLatencyMs, generateUuidV4, nowMs } from './engine-adapter';
import type { AuthTokenProvider, FetchLike } from './http-engine-adapter';
import { computeAuditSha256Hex } from './onboarding-client';
import {
  COMMUNICATIONS_NETWORK_ERROR_MESSAGE,
  ENDPOINT_APPROVALS_DUAL_SIGN,
  ENDPOINT_PRIVATE_CHAT_SEND,
  MESSAGE_ID_PREFIX,
  MESSAGE_ID_SLICE,
} from './communications/constants';
import {
  SEEDED_CHAT_MESSAGES,
  applyDualSignTransition,
  assertChatChannelTierAllowed,
  assertNonEmptyChatBody,
  buildChannelsForTier,
  buildSeededApprovals,
  buildSeededNotifications,
} from './communications/mockAndGuards';
import type {
  ApprovalRequest,
  ChatChannel,
  CommunicationsClient,
  CommunicationsClientOptions,
  DualSignActionRequest,
  NotificationItem,
  PrivateChatMessage,
  SendChatMessageRequest,
} from './communications/types';

export {
  COACH_SIGNER_ROLES,
  COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH,
  COMM_ERROR_DUAL_SIGN_SAME_ACCOUNT,
  COMM_ERROR_EMPTY_MESSAGE,
  COMM_ERROR_GROUP_CHAT_TIER3_ONLY,
  ENCRYPTION_BADGE_LABEL,
  ENDPOINT_APPROVALS_DUAL_SIGN,
  ENDPOINT_INBOX_NOTIFICATIONS,
  ENDPOINT_PRIVATE_CHAT_SEND,
  IN_APP_POLLING_INTERVAL_MS,
} from './communications/constants';

export type {
  ApprovalRequest,
  ApprovalRequestType,
  ApprovalSignature,
  ApprovalSignatureSlot,
  ApprovalStatus,
  ChatChannel,
  ChatChannelType,
  CommunicationsClient,
  CommunicationsClientOptions,
  DualSignActionRequest,
  NotificationCategory,
  NotificationItem,
  NotificationPriority,
  PrivateChatMessage,
  SendChatMessageRequest,
} from './communications/types';

export {
  applyDualSignTransition,
  assertChatChannelTierAllowed,
  computeInboxBadgeCount,
  detectIosNonStandalonePollingFallback,
  isCoachSignerRole,
} from './communications/mockAndGuards';

/** Simulazione locale dev conforme ad ADR-01 / ADR-02 per notifiche, doppia firma e chat cifrata. */
export class LocalCommunicationsSimulationClient implements CommunicationsClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_LOCAL;

  /** Restituisce le notifiche seed per il Silo attivo. */
  public getSeededNotifications(siloPartition: DataSiloPartition): readonly NotificationItem[] {
    return buildSeededNotifications(siloPartition);
  }

  /** Restituisce le approvazioni a doppia firma seed per il Silo attivo. */
  public getSeededApprovals(siloPartition: DataSiloPartition): readonly ApprovalRequest[] {
    return buildSeededApprovals(siloPartition);
  }

  /** Restituisce i canali chat privati accessibili in base al Tier e al Silo. */
  public getAvailableChannels(
    tier: TierLevel,
    siloPartition: DataSiloPartition
  ): readonly ChatChannel[] {
    return buildChannelsForTier(tier, siloPartition);
  }

  /** Restituisce i messaggi seed cifrati per un canale specifico. */
  public getSeededMessages(channelId: string): readonly PrivateChatMessage[] {
    return SEEDED_CHAT_MESSAGES[channelId] ?? [];
  }

  /** Applica in simulazione locale una firma digitale su slot `doctor` o `coach`. */
  public async signApprovalRequest(
    currentApproval: ApprovalRequest,
    request: DualSignActionRequest
  ): Promise<EngineApiResponse<ApprovalRequest>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const signedAtUtc = new Date().toISOString();
    const seal = await computeAuditSha256Hex(
      JSON.stringify({
        approvalId: currentApproval.id,
        slot: request.slot,
        signerAccountId: request.signerAccountId,
        signerRole: request.signerRole,
        signedAtUtc,
        siloPartition: request.siloPartition,
      })
    );
    const updated = applyDualSignTransition(currentApproval, request, seal, signedAtUtc);
    return {
      data: updated,
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  /** Invia in simulazione locale un messaggio privato cifrato nel canale indicato. */
  public async sendChatMessage(
    request: SendChatMessageRequest
  ): Promise<EngineApiResponse<PrivateChatMessage>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    assertChatChannelTierAllowed(request.channelType, request.callerTier);
    const cleanBody = assertNonEmptyChatBody(request.body, requestId);

    const sentAtUtc = new Date().toISOString();
    const wormAuditSealSha256 = await computeAuditSha256Hex(
      JSON.stringify({
        channelId: request.channelId,
        senderAccountId: request.senderAccountId,
        sentAtUtc,
        siloPartition: request.siloPartition,
      })
    );

    return {
      data: {
        id: `${MESSAGE_ID_PREFIX}${generateUuidV4().slice(0, MESSAGE_ID_SLICE)}`,
        channelId: request.channelId,
        senderAccountId: request.senderAccountId,
        senderLabel: request.senderLabel,
        senderRole: request.senderRole,
        body: cleanBody,
        sentAtUtc,
        encryptedAtRest: true,
        wormAuditSealSha256,
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }
}

/** Implementazione HTTP di produzione verso Cloud Run Gateway basata su `BaseBffClient`. */
export class HttpCommunicationsClient extends BaseBffClient implements CommunicationsClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_CLOUD;

  /** Inizializza il client HTTP per comunicazioni e approvazioni Human-in-the-Loop. */
  constructor(options: {
    readonly baseUrl: string;
    readonly getAuthToken?: AuthTokenProvider;
    readonly timeoutMs?: number;
    readonly fetchFn?: FetchLike;
  }) {
    super({
      baseUrl: options.baseUrl,
      cloudEnabled: true,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  /** Restituisce le notifiche seed per il Silo attivo. */
  public getSeededNotifications(siloPartition: DataSiloPartition): readonly NotificationItem[] {
    return buildSeededNotifications(siloPartition);
  }

  /** Restituisce le approvazioni a doppia firma seed per il Silo attivo. */
  public getSeededApprovals(siloPartition: DataSiloPartition): readonly ApprovalRequest[] {
    return buildSeededApprovals(siloPartition);
  }

  /** Restituisce i canali chat privati accessibili in base al Tier e al Silo. */
  public getAvailableChannels(
    tier: TierLevel,
    siloPartition: DataSiloPartition
  ): readonly ChatChannel[] {
    return buildChannelsForTier(tier, siloPartition);
  }

  /** Restituisce i messaggi seed cifrati per un canale specifico. */
  public getSeededMessages(channelId: string): readonly PrivateChatMessage[] {
    return SEEDED_CHAT_MESSAGES[channelId] ?? [];
  }

  /** Pre-valida localmente la doppia firma e inoltra la richiesta al gateway API. */
  public async signApprovalRequest(
    currentApproval: ApprovalRequest,
    request: DualSignActionRequest
  ): Promise<EngineApiResponse<ApprovalRequest>> {
    applyDualSignTransition(currentApproval, request, 'precheck', new Date().toISOString());
    return this.postJson<DualSignActionRequest, ApprovalRequest>(
      ENDPOINT_APPROVALS_DUAL_SIGN,
      request,
      {
        siloPartition: request.siloPartition,
        idempotencyKey: generateUuidV4(),
        networkErrorMessage: COMMUNICATIONS_NETWORK_ERROR_MESSAGE,
      }
    );
  }

  /** Verifica il Tier del canale e inoltra il messaggio privato cifrato al gateway API. */
  public async sendChatMessage(
    request: SendChatMessageRequest
  ): Promise<EngineApiResponse<PrivateChatMessage>> {
    assertChatChannelTierAllowed(request.channelType, request.callerTier);
    return this.postJson<SendChatMessageRequest, PrivateChatMessage>(
      ENDPOINT_PRIVATE_CHAT_SEND,
      request,
      {
        siloPartition: request.siloPartition,
        idempotencyKey: generateUuidV4(),
        networkErrorMessage: COMMUNICATIONS_NETWORK_ERROR_MESSAGE,
      }
    );
  }
}

/**
 * Factory deterministica del client Comunicazioni & Approvazioni (TASK-015).
 *
 * @param options - Override opzionali per trasporto HTTP o simulazione dev
 * @returns Istanza conforme a `CommunicationsClient`
 */
export function createCommunicationsClient(
  options: CommunicationsClientOptions = {}
): CommunicationsClient {
  const env = readApiEnvironment();
  const useCloud = resolveCloudEnabledFlag(options.useCloudBackend, env.useCloudBackend);
  const resolvedBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();

  if (useCloud && resolvedBaseUrl.length > 0) {
    return new HttpCommunicationsClient({
      baseUrl: resolvedBaseUrl,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new LocalCommunicationsSimulationClient();
}
