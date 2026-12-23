/**
 * src/features/communications/PrivateStaffChatView.tsx
 * Vista principale Centro Notifiche, Approvazioni & Chat Privata Staff/Atleta (TASK-015):
 * - Cifratura TLS-in-transit + KMS-at-rest + Audit WORM, isolata da qualsiasi feed social
 * - Tier 2 Pro: esclusivamente chat 1:1 coach-atleta (divieto assoluto canali di gruppo)
 * - Tier 3 Elite Bunker: chat 1:1 + chat di gruppo riservata allo staff tecnico-sanitario
 * - Fallback polling in-app su iOS Safari non standalone e accodamento offline `SyncQueueService`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (zero emoji, strict TS) e Regola 02.
 */

import React, { useMemo, useState } from 'react';
import { TIER_LEVEL_PRO, type UserRole } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useOptionalAuth } from '../../hooks/useAuth';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer, type ViewStateStatus } from '../../components/common/ViewStateContainer';
import type { CommunicationsClient } from '../../services/api/communications-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
} from '../../components/common/ui-state-utils';
import { useCommunications } from './useCommunications';
import { InboxApprovalsPanel } from './InboxApprovalsPanel';
import { formatItalianDateTime, formatUserRoleLabel } from '../roster/role-labels';

export const COMMUNICATIONS_MAX_WIDTH_PX = 1280;
export const COMMUNICATIONS_PADDING_CSS = '1.25rem';
const COMMUNICATIONS_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);
const DISABLED_SEND_BUTTON_OPACITY = 0.5;
const DISABLED_SEND_BUTTON_BG = SURFACE_SUBTLE_BG;

export interface PrivateStaffChatViewProps {
  /** Override stato 4-stati UI per test deterministici. */
  readonly viewStateOverride?: ViewStateStatus;
  /** Override offline PWA per test accodamento SyncQueueService. */
  readonly isOfflineOverride?: boolean;
  /** Client comunicazioni opzionale per test. */
  readonly clientOverride?: CommunicationsClient;
  /** Apertura iniziale del drawer Inbox/Approvazioni. */
  readonly defaultInboxOpen?: boolean;
}

/**
 * Vista Dark Cockpit protetta da `FeatureGate` (`tier2`/`tier3`) per chat privata cifrata e Inbox.
 */
export const PrivateStaffChatView: React.FC<PrivateStaffChatViewProps> = ({
  viewStateOverride,
  isOfflineOverride,
  clientOverride,
  defaultInboxOpen = false,
}) => {
  const { tier, role, hasClinicalLicense, dataSilo } = useTier();
  const auth = useOptionalAuth();

  const accountId = auth?.claims?.sub ?? `acc_${role}_local`;
  const accountLabel = auth?.claims?.displayName ?? `Operatore (${formatUserRoleLabel(role)})`;
  const clubId = auth?.claims?.tenantId;

  const comm = useCommunications({
    tier,
    role,
    hasClinicalLicense,
    siloPartition: dataSilo,
    accountId,
    accountLabel,
    clubId,
    isOffline: isOfflineOverride,
    client: clientOverride,
  });

  const [isInboxOpen, setIsInboxOpen] = useState<boolean>(defaultInboxOpen);
  const [composerBody, setComposerBody] = useState<string>('');

  const isSendDisabled = comm.isSubmitting || composerBody.trim().length === 0;

  const resolvedState: ViewStateStatus =
    viewStateOverride ?? (comm.channels.length === 0 ? 'empty' : 'populated');

  const channelTypeSummary = useMemo(
    () =>
      tier === TIER_LEVEL_PRO
        ? 'Piano Pro: messaggistica privata diretta 1:1 tra staff e atleta'
        : 'Piano Elite Club: canali diretti 1:1 e sala privata staff tecnico-sanitario',
    [tier]
  );

  const handleSend = async (): Promise<void> => {
    const sent = await comm.sendMessage(composerBody);
    if (sent) {
      setComposerBody('');
    }
  };

  const handleComposerSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void handleSend();
  };

  return (
    <FeatureGate
      moduleId="inbox"
      requiredTier="tier2"
      blockedRoles={COMMUNICATIONS_BLOCKED_ROLES}
      title="Chat e notifiche"
      description="Canali privati cifrati separati dai feed social e richieste di approvazione a doppia firma."
    >
      <div
        style={{
          width: '100%',
          maxWidth: `${COMMUNICATIONS_MAX_WIDTH_PX}px`,
          margin: '0 auto',
          padding: COMMUNICATIONS_PADDING_CSS,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        {/* Header Sicurezza & Pulsante Inbox Unificato */}
        <header
          style={{
            padding: '1rem 1.15rem',
            borderRadius: '16px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.85rem',
          }}
        >
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: ACCENT_CYAN }}>
              CANALE PRIVATO CIFRATO | ISOLATO DAI FEED SOCIAL
            </span>
            <h1 style={{ margin: '0.2rem 0 0', fontSize: '1.25rem', color: TEXT_PRIMARY_CONTRAST }}>
              Chat e notifiche
            </h1>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: TEXT_SECONDARY_CONTRAST }}>
              {channelTypeSummary}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsInboxOpen(true)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1rem',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              backgroundColor: 'rgba(56, 189, 248, 0.14)',
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>Apri Inbox & Approvazioni</span>
            <span
              aria-label={`Notifiche e approvazioni aperte: ${comm.unreadBadgeCount}`}
              style={{
                padding: '0.15rem 0.5rem',
                borderRadius: '999px',
                backgroundColor: ACCENT_INDIGO,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.75rem',
              }}
            >
              {comm.unreadBadgeCount}
            </span>
          </button>
        </header>

        {comm.isIosPollingFallback && (
          <div
            role="status"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '12px',
              backgroundColor: WARNING_SURFACE_BG,
              border: `1px solid ${WARNING_BORDER_COLOR}`,
              color: WARNING_TEXT_SAFE,
              fontSize: '0.82rem',
            }}
          >
            Modalità iOS non standalone rilevata: aggiornamento notifiche e chat gestito tramite
            polling sicuro in-app ogni 15 secondi.
          </div>
        )}

        <ViewStateContainer
          state={resolvedState}
          emptyProps={{
            title: 'Nessun canale chat privato attivo',
            description: 'I canali di messaggistica cifrata sono disponibili per i profili Pro e Enterprise.',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '1rem',
              alignItems: 'start',
            }}
          >
            {/* Elenco Canali */}
            <aside
              aria-label="Canali privati disponibili"
              style={{
                padding: '0.9rem',
                borderRadius: '14px',
                backgroundColor: SURFACE_CARD_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <strong style={{ fontSize: '0.88rem', color: TEXT_PRIMARY_CONTRAST }}>
                Canali Cifrati ({comm.channels.length})
              </strong>
              {comm.channels.map((channel) => {
                const selected = comm.activeChannel?.id === channel.id;
                return (
                  <button
                    key={channel.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => comm.selectChannel(channel.id)}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.65rem 0.75rem',
                      borderRadius: '10px',
                      textAlign: 'left',
                      border: `1px solid ${selected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                      backgroundColor: selected ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                      color: TEXT_PRIMARY_CONTRAST,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.2rem',
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>{channel.title}</span>
                    <span style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>
                      {channel.type === 'staff_group' ? 'GRUPPO STAFF' : 'DIRETTO 1:1'} |{' '}
                      Canale protetto
                    </span>
                  </button>
                );
              })}
            </aside>

            {/* Conversazione & Compositore */}
            <section
              aria-label="Thread messaggi privati"
              style={{
                padding: '1rem',
                borderRadius: '14px',
                backgroundColor: SURFACE_CARD_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem',
              }}
            >
              {comm.activeChannel && (
                <div
                  style={{
                    borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    paddingBottom: '0.65rem',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                    {comm.activeChannel.title}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>
                    Partecipanti: {comm.activeChannel.participantLabels.join(', ')}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {comm.activeMessages.map((msg) => (
                  <div
                    key={msg.id}
                    style={{
                      padding: '0.7rem 0.85rem',
                      borderRadius: '10px',
                      backgroundColor: SURFACE_DARK_BG,
                      border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.25rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.74rem' }}>
                      <strong style={{ color: ACCENT_CYAN }}>
                        {msg.senderLabel} ({formatUserRoleLabel(msg.senderRole)})
                      </strong>
                      <span style={{ color: TEXT_MUTED_SAFE }}>
                        {msg.queuedOffline ? 'In coda offline (sincronizzazione automatica)' : formatItalianDateTime(msg.sentAtUtc)}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: TEXT_PRIMARY_CONTRAST }}>{msg.body}</div>
                  </div>
                ))}
              </div>

              {comm.errorMessage && (
                <div
                  role="alert"
                  style={{
                    padding: '0.7rem 0.85rem',
                    borderRadius: '10px',
                    backgroundColor: ERROR_SURFACE_BG,
                    border: `1px solid ${ERROR_BORDER_COLOR}`,
                    color: ERROR_TEXT_SAFE,
                    fontSize: '0.825rem',
                  }}
                >
                  {comm.errorMessage}
                </div>
              )}

              <form
                onSubmit={handleComposerSubmit}
                style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}
              >
                <input
                  type="text"
                  value={composerBody}
                  placeholder="Scrivi un messaggio cifrato..."
                  aria-label="Testo messaggio privato"
                  onChange={(event) => setComposerBody(event.target.value)}
                  style={{
                    flex: '1 1 220px',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_DARK_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                />
                <button
                  type="submit"
                  disabled={isSendDisabled}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0 1.15rem',
                    borderRadius: '10px',
                    border: isSendDisabled ? `1px solid ${SURFACE_BORDER_SUBTLE}` : 'none',
                    backgroundColor: isSendDisabled ? DISABLED_SEND_BUTTON_BG : ACCENT_INDIGO,
                    color: isSendDisabled ? TEXT_MUTED_SAFE : TEXT_PRIMARY_CONTRAST,
                    fontWeight: 700,
                    opacity: isSendDisabled ? DISABLED_SEND_BUTTON_OPACITY : 1,
                    boxShadow: 'none',
                    cursor: isSendDisabled ? 'not-allowed' : 'pointer',
                    transition: 'background-color 0.15s ease, opacity 0.15s ease',
                  }}
                >
                  {comm.isSubmitting ? 'Invio...' : 'Invia Messaggio Cifrato'}
                </button>
              </form>
            </section>
          </div>
        </ViewStateContainer>

        <InboxApprovalsPanel
          isOpen={isInboxOpen}
          notifications={comm.notifications}
          approvals={comm.approvals}
          unreadBadgeCount={comm.unreadBadgeCount}
          currentAccountId={accountId}
          currentRole={role}
          currentHasClinicalLicense={hasClinicalLicense}
          isSubmitting={comm.isSubmitting}
          errorMessage={comm.errorMessage}
          onMarkNotificationRead={comm.markNotificationRead}
          onMarkAllRead={comm.markAllNotificationsRead}
          onSignApproval={comm.signApproval}
          onClose={() => setIsInboxOpen(false)}
        />
      </div>
    </FeatureGate>
  );
};
