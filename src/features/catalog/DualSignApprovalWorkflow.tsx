/**
 * src/features/catalog/DualSignApprovalWorkflow.tsx
 * Workflow e modale Human-in-the-Loop a doppia firma digitale congiunta FIDO2
 * (Medico Sociale + Head S&C) su due account distinti per sbloccare l'esercizio nella
 * Secret Vault del club su Silo 2 Bunker KMS + WORM (`silo2_club_bunker`).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e ADR-02.
 */

import React, { useState } from 'react';
import { isClinicalStaff, SILO2_CLUB_BUNKER, TIER_LEVEL_ELITE, type UserRole } from '../../types/tier';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  eliteVideoFeaClient,
  isApiGatewayError,
  type VaultDualSignRecord,
  type VaultDualSignSlot,
} from '../../services/api';

const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;

export interface DualSignApprovalWorkflowProps {
  readonly record: VaultDualSignRecord;
  readonly currentAccountId: string;
  readonly currentSignerName: string;
  readonly currentRole: UserRole;
  readonly currentHasClinicalLicense: boolean;
  readonly onRecordUpdated?: (next: VaultDualSignRecord) => void;
  readonly asModal?: boolean;
  readonly isOpen?: boolean;
  readonly onClose?: () => void;
}

/**
 * Flusso di approvazione Secret Vault con doppia firma FIDO2 Medico Sociale + Head S&C.
 * Puo essere renderizzato sia inline sia come Dialog WAI-ARIA (`asModal: true`).
 *
 * @param props - Record Vault corrente, identita del firmatario attivo e modalita modale opzionale
 * @returns Pannello o dialog WAI-ARIA di firma congiunta
 */
export const DualSignApprovalWorkflow: React.FC<DualSignApprovalWorkflowProps> = ({
  record,
  currentAccountId,
  currentSignerName,
  currentRole,
  currentHasClinicalLicense,
  onRecordUpdated,
  asModal = false,
  isOpen = true,
  onClose,
}) => {
  const [fido2Token, setFido2Token] = useState<string>('fido2-webauthn-assertion-v1');
  const [isSigning, setIsSigning] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isDialogActive = Boolean(asModal && isOpen);
  const { dialogRef, titleId } = useModalDialog({
    isOpen: isDialogActive,
    onClose: onClose ?? (() => {}),
  });

  if (asModal && !isOpen) {
    return null;
  }

  const canSignDoctor =
    isClinicalStaff(currentRole) &&
    currentHasClinicalLicense &&
    record.doctorSignature === null &&
    record.coachSignature?.accountId !== currentAccountId;

  const canSignCoach =
    (currentRole === 'head_coach' || currentRole === 'sc_coach') &&
    record.coachSignature === null &&
    record.doctorSignature?.accountId !== currentAccountId;

  const isUnlocked = record.status === 'unlocked_in_secret_vault';

  const handleSignSlot = async (slot: VaultDualSignSlot): Promise<void> => {
    setIsSigning(true);
    setErrorMessage(null);
    try {
      const response = await eliteVideoFeaClient.signSecretVaultExercise({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        currentRecord: record,
        slot,
        signerAccountId: currentAccountId,
        signerName: currentSignerName,
        signerRole: currentRole,
        signerHasClinicalLicense: currentHasClinicalLicense,
        fido2AssertionToken: fido2Token,
      });
      if (onRecordUpdated) {
        onRecordUpdated(response.data);
      }
    } catch (err) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore durante l apposizione della firma FIDO2.'
      );
    } finally {
      setIsSigning(false);
    }
  };

  const content = (
    <section
      aria-label="Workflow Doppia Firma FIDO2 Secret Vault"
      style={{
        background: '#0b0e14',
        border: isUnlocked ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid #1f293d',
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 id={asModal ? titleId : undefined} style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#f8fafc', textTransform: 'uppercase' }}>
            Secret Vault Club — Doppia Firma Congiunta FIDO2
          </h3>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
            Silo: <code>{record.siloPartition}</code> | KMS: <code>{record.kmsKeyId}</code>
          </p>
        </div>

        <span
          style={{
            fontSize: '0.74rem',
            fontWeight: 700,
            padding: '0.24rem 0.6rem',
            borderRadius: '4px',
            background: isUnlocked ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
            color: isUnlocked ? '#34d399' : '#fcd34d',
            border: isUnlocked ? '1px solid rgba(16, 185, 129, 0.38)' : '1px solid rgba(245, 158, 11, 0.38)',
          }}
        >
          {isUnlocked
            ? 'Secret Vault Sbloccato (KMS + WORM)'
            : record.status === 'partially_signed'
            ? 'In Attesa Seconda Firma FIDO2'
            : 'Bloccato (2 Firme Richieste)'}
        </span>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.78rem', color: '#cbd5e1' }}>
        <span>Asserzione Hardware FIDO2 / WebAuthn</span>
        <input
          type="text"
          value={fido2Token}
          onChange={(e) => setFido2Token(e.target.value)}
          style={{
            minHeight: '38px',
            background: '#080c16',
            color: '#f8fafc',
            border: '1px solid #334155',
            borderRadius: '0.375rem',
            padding: '0.35rem 0.6rem',
            fontFamily: 'monospace',
          }}
        />
      </label>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
          gap: '0.75rem',
        }}
      >
        {/* Slot 1: Medico Sociale */}
        <div
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.5rem',
            padding: '0.8rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>1. Firma Medico Sociale</strong>
          {record.doctorSignature ? (
            <div style={{ fontSize: '0.78rem', color: '#4ade80' }}>
              Firmato da {record.doctorSignature.signerName} ({record.doctorSignature.accountId})
            </div>
          ) : (
            <>
              <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>In attesa firma sanitaria abilitata</div>
              <button
                type="button"
                disabled={!canSignDoctor || isSigning}
                onClick={() => void handleSignSlot('team_doctor')}
                style={{
                  minHeight: '40px',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: 'none',
                  background: canSignDoctor ? '#6366f1' : '#334155',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: canSignDoctor ? 'pointer' : 'not-allowed',
                }}
              >
                Firma Slot Medico Sociale
              </button>
            </>
          )}
        </div>

        {/* Slot 2: Head S&C */}
        <div
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.5rem',
            padding: '0.8rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>2. Firma Head S&amp;C / Coach</strong>
          {record.coachSignature ? (
            <div style={{ fontSize: '0.78rem', color: '#4ade80' }}>
              Firmato da {record.coachSignature.signerName} ({record.coachSignature.accountId})
            </div>
          ) : (
            <>
              <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>In attesa firma Head S&amp;C su account distinto</div>
              <button
                type="button"
                disabled={!canSignCoach || isSigning}
                onClick={() => void handleSignSlot('head_sc')}
                style={{
                  minHeight: '40px',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: 'none',
                  background: canSignCoach ? '#0ea5e9' : '#334155',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: canSignCoach ? 'pointer' : 'not-allowed',
                }}
              >
                Firma Slot Head S&amp;C
              </button>
            </>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            borderRadius: '0.375rem',
            padding: '0.65rem',
            fontSize: '0.8rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#64748b' }}>
        Audit SHA-256 WORM: {record.auditHashSha256}
      </div>

      {asModal && onClose && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: '40px',
              padding: '0.4rem 0.9rem',
              background: '#1e293b',
              color: '#cbd5e1',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              cursor: 'pointer',
            }}
          >
            Chiudi
          </button>
        </div>
      )}
    </section>
  );

  if (!asModal) {
    return content;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: MODAL_BACKDROP_BG,
        zIndex: MODAL_Z_INDEX,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{ maxWidth: '680px', width: '100%' }}
      >
        {content}
      </div>
    </div>
  );
};
