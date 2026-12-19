/**
 * tests/communications.test.ts
 * Suite unitaria rigorosa per TASK-015 (Centro Notifiche, Approvazioni Human-in-the-Loop & Chat Privata):
 * - Contatore badge unificato Inbox (`computeInboxBadgeCount`)
 * - Doppia firma server-side Human-in-the-Loop su 2 account distinti Medico/Sanitario + Coach/S&C
 * - Divieto assoluto di canali di gruppo in Tier 2 (solo 1:1) vs staff_group in Tier 3 Bunker
 * - Isolamento assoluto da feed social e fallback polling iOS non standalone
 * - Accodamento offline resiliente tramite `SyncQueueService` su Silo 1 Pro e Silo 2 Bunker (`clubId`)
 * - Smoke test routing `#comunicazioni` / `#inbox` e rendering SSR `renderToStaticMarkup`
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SILO1_PRO, SILO2_CLUB_BUNKER } from '../src/types/tier';
import {
  COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH,
  COMM_ERROR_DUAL_SIGN_SAME_ACCOUNT,
  COMM_ERROR_GROUP_CHAT_TIER3_ONLY,
  computeInboxBadgeCount,
  detectIosNonStandalonePollingFallback,
  ENDPOINT_PRIVATE_CHAT_SEND,
  HEADER_SILO_PARTITION,
  HttpCommunicationsClient,
  isApiGatewayError,
  LocalCommunicationsSimulationClient,
} from '../src/services/api';
import { SyncQueueService } from '../src/services/storage/sync-queue';
import { TierProvider } from '../src/context';
import {
  DualSignApprovalCard,
  InboxApprovalsPanel,
  PrivateStaffChatView,
} from '../src/features/communications';
import { isCommunicationsHash } from '../src/App';

async function main(): Promise<void> {
  const simClient = new LocalCommunicationsSimulationClient();

  // 1. Notifiche reattive & contatore badge unificato
  const notifications = simClient.getSeededNotifications(SILO2_CLUB_BUNKER);
  const approvals = simClient.getSeededApprovals(SILO2_CLUB_BUNKER);
  const initialBadge = computeInboxBadgeCount(notifications, approvals);
  assert.strictEqual(initialBadge, 6); // 4 unread + 2 open approvals

  const afterReadNotifications = notifications.map((n, idx) =>
    idx === 0 ? { ...n, read: true } : n
  );
  assert.strictEqual(computeInboxBadgeCount(afterReadNotifications, approvals), 5);

  // 2. Doppia firma Human-in-the-Loop su 2 account distinti (Medico + Coach)
  const pendingVaultApproval = approvals[0];
  assert.strictEqual(pendingVaultApproval.status, 'pending');

  // Tentativo non clinico sullo slot 'doctor' -> HTTP 403 ERR_DUAL_SIGN_ROLE_MISMATCH
  await assert.rejects(
    async () =>
      simClient.signApprovalRequest(pendingVaultApproval, {
        approvalId: pendingVaultApproval.id,
        slot: 'doctor',
        signerAccountId: 'acc_coach_01',
        signerLabel: 'Coach Marco',
        signerRole: 'head_coach',
        signerHasClinicalLicense: false,
        siloPartition: SILO2_CLUB_BUNKER,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH
  );

  // Firma 1: Medico Sociale con licenza -> partially_signed
  const doctorSignedRes = await simClient.signApprovalRequest(pendingVaultApproval, {
    approvalId: pendingVaultApproval.id,
    slot: 'doctor',
    signerAccountId: 'acc_doc_01',
    signerLabel: 'Dott.ssa Neri',
    signerRole: 'team_doctor',
    signerHasClinicalLicense: true,
    siloPartition: SILO2_CLUB_BUNKER,
  });
  assert.strictEqual(doctorSignedRes.data.status, 'partially_signed');
  assert.strictEqual(doctorSignedRes.data.doctorSignature?.accountId, 'acc_doc_01');

  // Stesso account tenta seconda firma sullo slot 'coach' -> HTTP 403 ERR_DUAL_SIGN_SAME_ACCOUNT
  await assert.rejects(
    async () =>
      simClient.signApprovalRequest(doctorSignedRes.data, {
        approvalId: pendingVaultApproval.id,
        slot: 'coach',
        signerAccountId: 'acc_doc_01',
        signerLabel: 'Dott.ssa Neri (Multi)',
        signerRole: 'sc_coach',
        signerHasClinicalLicense: false,
        siloPartition: SILO2_CLUB_BUNKER,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === COMM_ERROR_DUAL_SIGN_SAME_ACCOUNT
  );

  // Firma 2 su secondo account distinto (Head S&C) -> approved
  const dualSignedRes = await simClient.signApprovalRequest(doctorSignedRes.data, {
    approvalId: pendingVaultApproval.id,
    slot: 'coach',
    signerAccountId: 'acc_sc_02',
    signerLabel: 'Head S&C Bianchi',
    signerRole: 'sc_coach',
    signerHasClinicalLicense: false,
    siloPartition: SILO2_CLUB_BUNKER,
  });
  assert.strictEqual(dualSignedRes.data.status, 'approved');
  assert.ok(/^[0-9a-f]{64}$/.test(dualSignedRes.data.wormAuditSealSha256 ?? ''));

  const updatedApprovals = approvals.map((item) =>
    item.id === pendingVaultApproval.id ? dualSignedRes.data : item
  );
  assert.strictEqual(computeInboxBadgeCount(notifications, updatedApprovals), 5);

  // 3. Isolamento canali chat: Tier 2 solo 1:1 (no gruppi), Tier 3 con staff_group
  const tier2Channels = simClient.getAvailableChannels('tier2', SILO1_PRO);
  assert.ok(tier2Channels.length >= 1);
  assert.ok(tier2Channels.every((ch) => ch.type === 'direct_1to1' && ch.isolatedFromSocial === true));

  const tier3Channels = simClient.getAvailableChannels('tier3', SILO2_CLUB_BUNKER);
  assert.ok(tier3Channels.some((ch) => ch.type === 'staff_group'));
  assert.ok(tier3Channels.every((ch) => ch.isolatedFromSocial === true));

  await assert.rejects(
    async () =>
      simClient.sendChatMessage({
        channelId: 'ch_staff_group_bunker',
        channelType: 'staff_group',
        senderAccountId: 'acc_sc_01',
        senderLabel: 'Pro Coach',
        senderRole: 'sc_coach',
        callerTier: 'tier2',
        siloPartition: SILO1_PRO,
        body: 'Tentativo gruppo in Tier 2',
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === COMM_ERROR_GROUP_CHAT_TIER3_ONLY
  );

  const tier2Msg = await simClient.sendChatMessage({
    channelId: 'ch_1to1_ath01',
    channelType: 'direct_1to1',
    senderAccountId: 'acc_sc_01',
    senderLabel: 'Pro Coach',
    senderRole: 'sc_coach',
    callerTier: 'tier2',
    siloPartition: SILO1_PRO,
    body: 'Feedback post-allenamento disponibile su canale privato 1:1.',
  });
  assert.strictEqual(tier2Msg.data.encryptedAtRest, true);
  assert.ok(/^[0-9a-f]{64}$/.test(tier2Msg.data.wormAuditSealSha256));

  // 4. Fallback polling iOS non standalone & accodamento offline SyncQueueService
  const iosSafariUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  assert.strictEqual(detectIosNonStandalonePollingFallback(iosSafariUa, false), true);
  assert.strictEqual(detectIosNonStandalonePollingFallback(iosSafariUa, true), false);
  assert.strictEqual(detectIosNonStandalonePollingFallback('Mozilla/5.0 (Windows NT 10.0)', false), false);

  const syncQueue = new SyncQueueService();
  const queuedTxId = await syncQueue.enqueue({
    endpoint: ENDPOINT_PRIVATE_CHAT_SEND,
    method: 'POST',
    payload: { channelId: 'ch_staff_group_bunker', body: 'Messaggio offline Bunker' },
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_milano_01',
    userId: 'acc_doc_01',
  });
  assert.ok(typeof queuedTxId === 'string' && queuedTxId.length > 0);
  const pendingItems = await syncQueue.peekPending(5, {
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_milano_01',
  });
  const matchingTx = pendingItems.find((item) => item.transactionId === queuedTxId);
  assert.strictEqual(matchingTx?.siloPartition, SILO2_CLUB_BUNKER);
  assert.strictEqual(matchingTx?.clubId, 'club_milano_01');

  // Header HTTP Silo 2 su HttpCommunicationsClient
  let capturedHeader = '';
  const httpComm = new HttpCommunicationsClient({
    baseUrl: 'https://api.t7workout.local',
    fetchFn: async (_input: string, init?: RequestInit): Promise<Response> => {
      const hdrs = init?.headers as Record<string, string> | undefined;
      capturedHeader = hdrs?.[HEADER_SILO_PARTITION] ?? '';
      return new Response(JSON.stringify(dualSignedRes.data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  await httpComm.signApprovalRequest(pendingVaultApproval, {
    approvalId: pendingVaultApproval.id,
    slot: 'coach',
    signerAccountId: 'acc_sc_02',
    signerLabel: 'Head S&C',
    signerRole: 'sc_coach',
    signerHasClinicalLicense: false,
    siloPartition: SILO2_CLUB_BUNKER,
  });
  assert.strictEqual(capturedHeader, SILO2_CLUB_BUNKER);

  // 5. Hash routing & Smoke test SSR
  assert.strictEqual(isCommunicationsHash('#comunicazioni'), true);
  assert.strictEqual(isCommunicationsHash('#inbox'), true);
  assert.strictEqual(isCommunicationsHash('#roster'), false);

  const cardHtml = renderToStaticMarkup(
    React.createElement(DualSignApprovalCard, {
      approval: dualSignedRes.data,
      currentAccountId: 'acc_sc_02',
      currentRole: 'sc_coach',
      currentHasClinicalLicense: false,
      onSign: async () => null,
    })
  );
  assert.ok(cardHtml.includes('APPROVATO'));
  assert.ok(cardHtml.includes('Dott.ssa Neri'));

  const inboxHtml = renderToStaticMarkup(
    React.createElement(InboxApprovalsPanel, {
      isOpen: true,
      notifications,
      approvals,
      unreadBadgeCount: 6,
      currentAccountId: 'acc_doc_01',
      currentRole: 'team_doctor',
      currentHasClinicalLicense: true,
      onMarkNotificationRead: () => {},
      onMarkAllRead: () => {},
      onSignApproval: async () => null,
      onClose: () => {},
    })
  );
  assert.ok(inboxHtml.includes('role="dialog"'));
  assert.ok(inboxHtml.includes('NON LETTE: 6'));

  const viewTier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        simulatorEnabled: true,
        defaultTier: 'tier2',
        defaultRole: 'sc_coach',
        defaultClinicalLicense: false,
        persistState: false,
      },
      React.createElement(PrivateStaffChatView, { clientOverride: simClient })
    )
  );
  assert.ok(viewTier2Html.includes('CANALE PRIVATO CIFRATO | ISOLATO DAI FEED SOCIAL'));
  assert.ok(viewTier2Html.includes('messaggistica privata diretta 1:1'));
  assert.ok(!viewTier2Html.includes('Sala Staff Tecnico-Sanitaria'));

  const viewTier3Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        simulatorEnabled: true,
        defaultTier: 'tier3',
        defaultRole: 'team_doctor',
        defaultClinicalLicense: true,
        persistState: false,
      },
      React.createElement(PrivateStaffChatView, { clientOverride: simClient })
    )
  );
  assert.ok(viewTier3Html.includes('Sala Staff Tecnico-Sanitaria'));

  console.log('communications.test.ts: ALL ASSERTIONS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
