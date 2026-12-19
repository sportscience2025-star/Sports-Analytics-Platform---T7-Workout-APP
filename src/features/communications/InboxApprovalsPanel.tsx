/**
 * src/features/communications/InboxApprovalsPanel.tsx
 * Drawer WAI-ARIA per Centro Notifiche e Approvazioni Human-in-the-Loop (TASK-015):
 * - Mostra notifiche reattive (video da revisionare, test PVT, anomalie HRV, Red Flags)
 * - Integra `DualSignApprovalCard` per doppia firma Medico + Coach su Secret Vault / RTP
 * - Gestisce chiusura accessibile via `useModalDialog` (focus trap, Escape)
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import type { UserRole } from '../../types/tier';
import { useModalDialog } from '../../hooks/useModalDialog';
import type {
  ApprovalRequest,
  ApprovalSignatureSlot,
  NotificationCategory,
  NotificationItem,
} from '../../services/api/communications-client';
import { formatItalianDateTime } from '../roster/role-labels';
import {
  ACCENT_CYAN,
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
} from '../../components/common/ui-state-utils';
import { DualSignApprovalCard } from './DualSignApprovalCard';

export const INBOX_DRAWER_MAX_WIDTH_PX = 760;
export const INBOX_DRAWER_Z_INDEX = 1320;
export const INBOX_DRAWER_BACKDROP_BG = 'rgba(5, 7, 10, 0.85)';

const NOTIFICATION_CATEGORY_LABELS: Readonly<Record<NotificationCategory, string>> = Object.freeze({
  video_review: 'REVISIONE VIDEO',
  pvt_completed: 'TEST PVT COMPLETATO',
  hrv_anomaly: 'ANOMALIA HRV',
  clinical_red_flag: 'ALLERTA CLINICA',
  approval_pending: 'APPROVAZIONE IN ATTESA',
});

export interface InboxApprovalsPanelProps {
  readonly isOpen: boolean;
  readonly notifications: readonly NotificationItem[];
  readonly approvals: readonly ApprovalRequest[];
  readonly unreadBadgeCount: number;
  readonly currentAccountId: string;
  readonly currentRole: UserRole;
  readonly currentHasClinicalLicense: boolean;
  readonly isSubmitting?: boolean;
  readonly errorMessage?: string | null;
  readonly onMarkNotificationRead: (notificationId: string) => void;
  readonly onMarkAllRead: () => void;
  readonly onSignApproval: (
    approvalId: string,
    slot: ApprovalSignatureSlot
  ) => void | Promise<unknown>;
  readonly onClose: () => void;
}

/**
 * Drawer accessibile per Inbox notifiche operative/cliniche e approvazioni a doppia firma.
 */
export const InboxApprovalsPanel: React.FC<InboxApprovalsPanelProps> = ({
  isOpen,
  notifications,
  approvals,
  unreadBadgeCount,
  currentAccountId,
  currentRole,
  currentHasClinicalLicense,
  isSubmitting = false,
  errorMessage = null,
  onMarkNotificationRead,
  onMarkAllRead,
  onSignApproval,
  onClose,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: INBOX_DRAWER_Z_INDEX,
        backgroundColor: INBOX_DRAWER_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: `${INBOX_DRAWER_MAX_WIDTH_PX}px`,
          height: '100%',
          overflowY: 'auto',
          backgroundColor: SURFACE_DARK_BG,
          borderLeft: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          padding: '1.25rem',
          boxSizing: 'border-box',
          color: TEXT_PRIMARY_CONTRAST,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: ACCENT_CYAN }}>
              CENTRO NOTIFICHE &amp; APPROVAZIONI | NON LETTE: {unreadBadgeCount}
            </span>
            <h2 id={titleId} style={{ margin: '0.2rem 0 0', fontSize: '1.15rem' }}>
              Notifiche e Approvazioni Doppia Firma
            </h2>
            <p
              id={descriptionId}
              style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}
            >
              Revisione video, esiti test PVT, anomalie HRV, allerte cliniche e convalide a due firmatari.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chiudi Inbox
          </button>
        </header>

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.75rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.85rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        {/* Sezione Notifiche Reattive */}
        <section aria-label="Notifiche staff e atleti" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.9rem' }}>Notifiche ({notifications.length})</strong>
            <button
              type="button"
              onClick={onMarkAllRead}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.75rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_CARD_BG,
                color: TEXT_SECONDARY_CONTRAST,
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              Segna tutte come lette
            </button>
          </div>

          {notifications.map((item) => (
            <div
              key={item.id}
              style={{
                padding: '0.75rem 0.85rem',
                borderRadius: '12px',
                backgroundColor:
                  item.priority === 'critical'
                    ? WARNING_SURFACE_BG
                    : SURFACE_CARD_BG,
                border: `1px solid ${
                  item.priority === 'critical'
                    ? WARNING_BORDER_COLOR
                    : SURFACE_BORDER_SUBTLE
                }`,
                opacity: item.read ? 0.7 : 1,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: ACCENT_CYAN }}>
                  {NOTIFICATION_CATEGORY_LABELS[item.category]}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginTop: '0.15rem' }}>
                  {item.title}
                </div>
                <div style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, marginTop: '0.15rem' }}>
                  {item.summary}
                </div>
                <div style={{ fontSize: '0.7rem', color: TEXT_MUTED_SAFE, marginTop: '0.2rem' }}>
                  {formatItalianDateTime(item.createdAtUtc)}
                </div>
              </div>

              {!item.read && (
                <button
                  type="button"
                  onClick={() => onMarkNotificationRead(item.id)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0 0.65rem',
                    borderRadius: '8px',
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: SURFACE_SUBTLE_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.74rem',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Letta
                </button>
              )}
            </div>
          ))}
        </section>

        {/* Sezione Approvazioni Doppia Firma */}
        <section
          aria-label="Approvazioni Human-in-the-Loop a doppia firma"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
        >
          <strong style={{ fontSize: '0.9rem' }}>
            Richieste Doppia Firma ({approvals.length})
          </strong>
          {approvals.map((approval) => (
            <DualSignApprovalCard
              key={approval.id}
              approval={approval}
              currentAccountId={currentAccountId}
              currentRole={currentRole}
              currentHasClinicalLicense={currentHasClinicalLicense}
              isSubmitting={isSubmitting}
              onSign={onSignApproval}
            />
          ))}
        </section>
      </div>
    </div>
  );
};
