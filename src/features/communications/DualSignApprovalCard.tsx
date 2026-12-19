/**
 * src/features/communications/DualSignApprovalCard.tsx
 * Scheda approvazione Human-in-the-Loop con doppia firma digitale server-side su 2 account distinti
 * (Medico/Fisioterapista abilitato + Head Coach/S&C) per Secret Vault e progressioni Return to Play.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import { isClinicalStaff, type UserRole } from '../../types/tier';
import {
  isCoachSignerRole,
  type ApprovalRequest,
  type ApprovalSignatureSlot,
  type ApprovalStatus,
} from '../../services/api/communications-client';
import { formatUserRoleLabel } from '../roster/role-labels';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_TEXT_SAFE,
} from '../../components/common/ui-state-utils';

export const DUAL_SIGN_RULE_TEXT =
  'Controllo a doppia convalida: richiede due firme digitali su account distinti (Sanitario abilitato + Allenatore / Preparatore Atletico).';

const APPROVAL_STATUS_LABELS: Readonly<Record<ApprovalStatus, string>> = Object.freeze({
  pending: 'IN ATTESA',
  partially_signed: 'FIRMA PARZIALE',
  approved: 'APPROVATO',
  rejected: 'RIFIUTATO',
});

export interface DualSignApprovalCardProps {
  readonly approval: ApprovalRequest;
  readonly currentAccountId: string;
  readonly currentRole: UserRole;
  readonly currentHasClinicalLicense: boolean;
  readonly isSubmitting?: boolean;
  readonly onSign: (approvalId: string, slot: ApprovalSignatureSlot) => void | Promise<unknown>;
}

/**
 * Card di approvazione a doppia firma con visualizzazione separata slot Medico/Fisio e slot Coach/S&C.
 */
export const DualSignApprovalCard: React.FC<DualSignApprovalCardProps> = ({
  approval,
  currentAccountId,
  currentRole,
  currentHasClinicalLicense,
  isSubmitting = false,
  onSign,
}) => {
  const canSignDoctor =
    isClinicalStaff(currentRole) &&
    currentHasClinicalLicense &&
    approval.doctorSignature === null &&
    approval.coachSignature?.accountId !== currentAccountId;

  const canSignCoach =
    isCoachSignerRole(currentRole) &&
    approval.coachSignature === null &&
    approval.doctorSignature?.accountId !== currentAccountId;

  const isApproved = approval.status === 'approved';

  return (
    <article
      aria-label={`Richiesta approvazione ${approval.title}`}
      style={{
        padding: '0.95rem',
        borderRadius: '14px',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${isApproved ? 'rgba(16, 185, 129, 0.4)' : SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
        }}
      >
        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: ACCENT_CYAN }}>
          {approval.type === 'secret_vault_exercise'
            ? 'ARCHIVIO DI SALVATAGGIO A DOPPIA FIRMA'
            : 'PROGRESSIONE RITORNO ALLO SPORT'}
        </span>
        <span
          style={{
            padding: '0.2rem 0.55rem',
            borderRadius: '999px',
            fontSize: '0.72rem',
            fontWeight: 700,
            backgroundColor: SURFACE_SUBTLE_BG,
            color: isApproved ? '#34D399' : WARNING_TEXT_SAFE,
          }}
        >
          {APPROVAL_STATUS_LABELS[approval.status]}
        </span>
      </div>

      <div>
        <h3 style={{ margin: 0, fontSize: '0.95rem', color: TEXT_PRIMARY_CONTRAST }}>
          {approval.title}
        </h3>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          {approval.description}
        </p>
      </div>

      <div style={{ fontSize: '0.74rem', color: TEXT_MUTED_SAFE }}>{DUAL_SIGN_RULE_TEXT}</div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.6rem',
        }}
      >
        {/* Slot 1: Firma Sanitaria */}
        <div
          style={{
            padding: '0.7rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: ACCENT_CYAN }}>
            1. Firma Sanitaria (Medico / Fisio)
          </span>
          {approval.doctorSignature ? (
            <div style={{ fontSize: '0.75rem', color: '#34D399' }}>
              Firmato da {approval.doctorSignature.signerLabel} ({formatUserRoleLabel(approval.doctorSignature.signerRole)})
            </div>
          ) : (
            <button
              type="button"
              disabled={!canSignDoctor || isSubmitting}
              onClick={() => {
                void onSign(approval.id, 'doctor');
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.75rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: canSignDoctor ? ACCENT_INDIGO : SURFACE_SUBTLE_BG,
                color: canSignDoctor ? TEXT_PRIMARY_CONTRAST : TEXT_MUTED_SAFE,
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: canSignDoctor ? 'pointer' : 'not-allowed',
              }}
            >
              Firma come Sanitario
            </button>
          )}
        </div>

        {/* Slot 2: Firma Tecnica */}
        <div
          style={{
            padding: '0.7rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: ACCENT_CYAN }}>
            2. Firma Tecnica (Allenatore / Preparatore)
          </span>
          {approval.coachSignature ? (
            <div style={{ fontSize: '0.75rem', color: '#34D399' }}>
              Firmato da {approval.coachSignature.signerLabel} ({formatUserRoleLabel(approval.coachSignature.signerRole)})
            </div>
          ) : (
            <button
              type="button"
              disabled={!canSignCoach || isSubmitting}
              onClick={() => {
                void onSign(approval.id, 'coach');
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.75rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: canSignCoach ? ACCENT_INDIGO : SURFACE_SUBTLE_BG,
                color: canSignCoach ? TEXT_PRIMARY_CONTRAST : TEXT_MUTED_SAFE,
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: canSignCoach ? 'pointer' : 'not-allowed',
              }}
            >
              Firma come Allenatore / Preparatore
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
