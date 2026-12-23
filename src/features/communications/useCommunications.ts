/**
 * src/features/communications/useCommunications.ts
 * Hook React orchestratore per TASK-015 (Inbox Notifiche, Approvazioni Human-in-the-Loop & Chat Privata):
 * - Gestisce notifiche reattive (`NotificationItem`), contatore badge unificato (`computeInboxBadgeCount`)
 * - Gestisce approvazioni a doppia firma server-side (`ApprovalRequest`)
 * - Gestisce canali chat privati (1:1 in Tier 2/3, gruppo staff solo Tier 3)
 * - Integra `SyncQueueService` per accodamento offline resiliente (con `clubId` obbligatorio in Silo 2)
 * - Attiva fallback polling in-app (`IN_APP_POLLING_INTERVAL_MS`) su iOS Safari non standalone
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SILO2_CLUB_BUNKER,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { syncQueueService, type SyncQueueService } from '../../services/storage/sync-queue';
import { computeAuditSha256Hex } from '../../services/api/onboarding-client';
import { generateUuidV4 } from '../../services/api/engine-adapter';
import {
  computeInboxBadgeCount,
  createCommunicationsClient,
  detectIosNonStandalonePollingFallback,
  ENDPOINT_PRIVATE_CHAT_SEND,
  IN_APP_POLLING_INTERVAL_MS,
  type ApprovalRequest,
  type ApprovalSignatureSlot,
  type ChatChannel,
  type CommunicationsClient,
  type NotificationItem,
  type PrivateChatMessage,
} from '../../services/api/communications-client';
import { extractSafeErrorMessage } from '../../components/common/ui-state-utils';

export const DEFAULT_BUNKER_CLUB_ID = 'club_bunker_default';
const ATHLETE_DIRECT_ONLY_ERROR_MESSAGE =
  'Il ruolo Atleta è autorizzato esclusivamente ai canali diretti 1:1.';

/**
 * Costruisce la mappa iniziale dei messaggi per ciascun canale visibile nel piano e silo correnti.
 *
 * @param client - Client comunicazioni attivo
 * @param channels - Canali disponibili nel contesto corrente
 * @returns Mappa immutabile channelId -> messaggi iniziali
 */
function buildInitialMessagesByChannel(
  client: CommunicationsClient,
  channels: readonly ChatChannel[]
): Readonly<Record<string, readonly PrivateChatMessage[]>> {
  const initial: Record<string, readonly PrivateChatMessage[]> = {};
  for (const ch of channels) {
    initial[ch.id] = client.getSeededMessages(ch.id);
  }
  return initial;
}

export interface UseCommunicationsOptions {
  readonly tier: TierLevel;
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly siloPartition: DataSiloPartition;
  readonly accountId: string;
  readonly accountLabel: string;
  readonly clubId?: string;
  readonly isOffline?: boolean;
  readonly client?: CommunicationsClient;
  readonly syncQueue?: SyncQueueService;
}

export interface UseCommunicationsReturn {
  readonly notifications: readonly NotificationItem[];
  readonly approvals: readonly ApprovalRequest[];
  readonly channels: readonly ChatChannel[];
  readonly activeChannel: ChatChannel | null;
  readonly activeMessages: readonly PrivateChatMessage[];
  readonly unreadBadgeCount: number;
  readonly isIosPollingFallback: boolean;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly selectChannel: (channelId: string) => void;
  readonly markNotificationRead: (notificationId: string) => void;
  readonly markAllNotificationsRead: () => void;
  readonly signApproval: (
    approvalId: string,
    slot: ApprovalSignatureSlot
  ) => Promise<ApprovalRequest | null>;
  readonly sendMessage: (body: string) => Promise<PrivateChatMessage | null>;
  readonly clearError: () => void;
}

/**
 * Hook React per notifiche reattive, doppia firma Human-in-the-Loop e messaggistica privata cifrata.
 */
export function useCommunications(
  options: UseCommunicationsOptions
): UseCommunicationsReturn {
  const client = useMemo(
    () => options.client ?? createCommunicationsClient(),
    [options.client]
  );
  const queue = options.syncQueue ?? syncQueueService;

  const [notifications, setNotifications] = useState<readonly NotificationItem[]>(() =>
    client.getSeededNotifications(options.siloPartition)
  );
  const [approvals, setApprovals] = useState<readonly ApprovalRequest[]>(() =>
    client.getSeededApprovals(options.siloPartition)
  );

  const channels = useMemo(() => {
    const available = client.getAvailableChannels(options.tier, options.siloPartition);
    // Il ruolo Atleta può partecipare solo ai canali diretti 1:1, mai ai gruppi riservati allo staff
    if (options.role === 'athlete') {
      return available.filter((ch) => ch.type === 'direct_1to1');
    }
    return available;
  }, [client, options.role, options.siloPartition, options.tier]);

  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    () => channels[0]?.id ?? ''
  );

  const [messagesByChannel, setMessagesByChannel] = useState<
    Readonly<Record<string, readonly PrivateChatMessage[]>>
  >(() => buildInitialMessagesByChannel(client, channels));

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const scopeKeyRef = useRef<string>(`${options.siloPartition}:${options.tier}`);

  const isIosPollingFallback = useMemo(
    () => detectIosNonStandalonePollingFallback(),
    []
  );

  // Azzera e ricarica notifiche, approvazioni e messaggi al cambio di partizione o piano (prevenzione leak cross-silo)
  useEffect(() => {
    const nextScopeKey = `${options.siloPartition}:${options.tier}`;
    if (scopeKeyRef.current === nextScopeKey) {
      return;
    }
    scopeKeyRef.current = nextScopeKey;
    setNotifications(client.getSeededNotifications(options.siloPartition));
    setApprovals(client.getSeededApprovals(options.siloPartition));
    setMessagesByChannel(buildInitialMessagesByChannel(client, channels));
    setSelectedChannelId(channels[0]?.id ?? '');
    setErrorMessage(null);
  }, [channels, client, options.siloPartition, options.tier]);

  // Riallinea il canale selezionato se il downgrade di Tier o cambio ruolo rimuove i canali di gruppo staff
  useEffect(() => {
    const stillValid = channels.some((ch) => ch.id === selectedChannelId);
    if (!stillValid) {
      setSelectedChannelId(channels[0]?.id ?? '');
    }
  }, [channels, selectedChannelId]);

  const activeChannel = useMemo(
    () => channels.find((ch) => ch.id === selectedChannelId) ?? channels[0] ?? null,
    [channels, selectedChannelId]
  );

  // Polling periodico in-app con pulizia su unmount per aggiornamento fallback della chat attiva
  useEffect(() => {
    if (!activeChannel || options.isOffline === true) {
      return undefined;
    }
    const channelId = activeChannel.id;
    const intervalId = globalThis.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      const freshMessages = client.getSeededMessages(channelId);
      if (freshMessages.length === 0) {
        return;
      }
      setMessagesByChannel((prev) => {
        const existing = prev[channelId] ?? [];
        const existingIds = new Set(existing.map((msg) => msg.id));
        const incoming = freshMessages.filter((msg) => !existingIds.has(msg.id));
        if (incoming.length === 0) {
          return prev;
        }
        return {
          ...prev,
          [channelId]: [...existing, ...incoming],
        };
      });
    }, IN_APP_POLLING_INTERVAL_MS);

    return () => {
      globalThis.clearInterval(intervalId);
    };
  }, [activeChannel, client, options.isOffline]);

  const activeMessages = useMemo(
    () => (activeChannel ? messagesByChannel[activeChannel.id] ?? [] : []),
    [activeChannel, messagesByChannel]
  );

  const unreadBadgeCount = useMemo(
    () => computeInboxBadgeCount(notifications, approvals),
    [approvals, notifications]
  );

  const selectChannel = useCallback((channelId: string): void => {
    setSelectedChannelId(channelId);
    setErrorMessage(null);
  }, []);

  const markNotificationRead = useCallback((notificationId: string): void => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === notificationId ? { ...item, read: true } : item))
    );
  }, []);

  const markAllNotificationsRead = useCallback((): void => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const signApproval = useCallback(
    async (
      approvalId: string,
      slot: ApprovalSignatureSlot
    ): Promise<ApprovalRequest | null> => {
      const target = approvals.find((item) => item.id === approvalId);
      if (!target) {
        return null;
      }
      setIsSubmitting(true);
      setErrorMessage(null);
      try {
        const res = await client.signApprovalRequest(target, {
          approvalId,
          slot,
          signerAccountId: options.accountId,
          signerLabel: options.accountLabel,
          signerRole: options.role,
          signerHasClinicalLicense: options.hasClinicalLicense,
          siloPartition: options.siloPartition,
        });
        setApprovals((prev) =>
          prev.map((item) => (item.id === approvalId ? res.data : item))
        );
        return res.data;
      } catch (error) {
        setErrorMessage(extractSafeErrorMessage(error, 'Firma digitale non riuscita.'));
        return null;
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      approvals,
      client,
      options.accountId,
      options.accountLabel,
      options.hasClinicalLicense,
      options.role,
      options.siloPartition,
    ]
  );

  const sendMessage = useCallback(
    async (body: string): Promise<PrivateChatMessage | null> => {
      if (!activeChannel) {
        setErrorMessage('Nessun canale privato disponibile per il piano attivo.');
        return null;
      }
      if (options.role === 'athlete' && activeChannel.type === 'staff_group') {
        setErrorMessage(ATHLETE_DIRECT_ONLY_ERROR_MESSAGE);
        return null;
      }
      const cleanBody = body.trim();
      if (!cleanBody) {
        setErrorMessage('Inserire un testo prima di inviare il messaggio.');
        return null;
      }

      setIsSubmitting(true);
      setErrorMessage(null);

      const isCurrentlyOffline =
        options.isOffline === true ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);

      if (isCurrentlyOffline) {
        const sentAtUtc = new Date().toISOString();
        const offlineSeal = await computeAuditSha256Hex(
          JSON.stringify({
            channelId: activeChannel.id,
            senderAccountId: options.accountId,
            sentAtUtc,
            siloPartition: activeChannel.siloPartition,
          })
        );
        const queuedMessage: PrivateChatMessage = {
          id: `msg_offline_${generateUuidV4().slice(0, 8)}`,
          channelId: activeChannel.id,
          senderAccountId: options.accountId,
          senderLabel: options.accountLabel,
          senderRole: options.role,
          body: cleanBody,
          sentAtUtc,
          encryptedAtRest: true,
          wormAuditSealSha256: offlineSeal,
          queuedOffline: true,
        };

        await queue.enqueue({
          endpoint: ENDPOINT_PRIVATE_CHAT_SEND,
          method: 'POST',
          payload: {
            channelId: activeChannel.id,
            channelType: activeChannel.type,
            body: cleanBody,
          },
          siloPartition: activeChannel.siloPartition,
          ...(activeChannel.siloPartition === SILO2_CLUB_BUNKER
            ? { clubId: options.clubId || DEFAULT_BUNKER_CLUB_ID }
            : {}),
          userId: options.accountId,
        });

        setMessagesByChannel((prev) => ({
          ...prev,
          [activeChannel.id]: [...(prev[activeChannel.id] ?? []), queuedMessage],
        }));
        setIsSubmitting(false);
        return queuedMessage;
      }

      try {
        const res = await client.sendChatMessage({
          channelId: activeChannel.id,
          channelType: activeChannel.type,
          senderAccountId: options.accountId,
          senderLabel: options.accountLabel,
          senderRole: options.role,
          callerTier: options.tier,
          siloPartition: activeChannel.siloPartition,
          body: cleanBody,
        });
        setMessagesByChannel((prev) => ({
          ...prev,
          [activeChannel.id]: [...(prev[activeChannel.id] ?? []), res.data],
        }));
        return res.data;
      } catch (error) {
        setErrorMessage(extractSafeErrorMessage(error, 'Invio messaggio privato fallito.'));
        return null;
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      activeChannel,
      client,
      options.accountId,
      options.accountLabel,
      options.clubId,
      options.isOffline,
      options.role,
      options.tier,
      queue,
    ]
  );

  const clearError = useCallback((): void => {
    setErrorMessage(null);
  }, []);

  return {
    notifications,
    approvals,
    channels,
    activeChannel,
    activeMessages,
    unreadBadgeCount,
    isIosPollingFallback,
    isSubmitting,
    errorMessage,
    selectChannel,
    markNotificationRead,
    markAllNotificationsRead,
    signApproval,
    sendMessage,
    clearError,
  };
}
