/**
 * src/features/catalog/DualSignApprovalWorkflow.tsx
 * Workflow e modale Human-in-the-Loop a doppia firma digitale congiunta FIDO2
 * (Medico Sociale / Fisioterapista + Head S&C) su due account distinti per sbloccare l'esercizio nella
 * Secret Vault del club su Silo 2 Bunker KMS + WORM (`silo2_club_bunker`).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e ADR-02.
 */

import React, { useState } from 'react';
import {
  TIER_LEVEL_ELITE,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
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
import {
  eliteVideoFeaClient,
  isApiGatewayError,
  type VaultDualSignRecord,
  type VaultDualSignSlot,
} from '../../services/api';

const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;

const ORTHOPEDIC_REHAB_CLINICIAN_ROLES: ReadonlySet<UserRole> = new Set([
  'team_doctor',
  'sports_doctor',
  'physiotherapist',
]);

/**
 * Verifica che il ruolo appartenga al personale sanitario ortopedico/riabilitativo
 * abilitato alla firma clinica sullo slot Medico Sociale (`team_doctor`, `sports_doctor`, `physiotherapist`).
 *
 * @param role - Ruolo RBAC attivo
 * @returns true se il ruolo appartiene ai profili ortopedico/riabilitativi abilitati
 */
export function isOrthopedicRehabRole(role: UserRole): boolean {
  return ORTHOPEDIC_REHAB_CLINICIAN_ROLES.has(role);
}

export interface DualSignApprovalWorkflowProps {
  readonly record: VaultDualSignRecord;
  readonly currentAccountId: string;
  readonly currentSignerName: string;
  readonly currentRole: UserRole;
  readonly currentHasClinicalLicense: boolean;
  readonly tier?: TierLevel;
  readonly siloPartition?: DataSiloPartition;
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
  tier = TIER_LEVEL_ELITE,
  siloPartition,
  onRecordUpdated,
  asModal = false,
  isOpen = true,
  onClose,
}) => {
  const [fido2Token, setFido2Token] = useState<string>('fido2-webauthn-assertion-v1');
  const [isSigning, setIsSigning] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const effectiveSilo = siloPartition ?? record.siloPartition;

  const isDialogActive = Boolean(asModal && isOpen);
  const { dialogRef, titleId } = useModalDialog({
    isOpen: isDialogActive,
    onClose: onClose ?? (() => {}),
  });

  if (asModal && !isOpen) {
    return null;
  }

  const canSignDoctor =
    isOrthopedicRehabRole(currentRole) &&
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
    setStatusMessage(null);
    try {
      const response = await eliteVideoFeaClient.signSecretVaultExercise({
        tier,
        siloPartition: effectiveSilo,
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
      setStatusMessage(
        response.data.status === 'unlocked_in_secret_vault'
          ? 'Doppia firma FIDO2 completata: esercizio sbloccato nell\'archivio protetto.'
          : `Firma FIDO2 registrata per lo slot ${slot === 'team_doctor' ? 'Medico Sociale' : 'Preparatore Atletico'}.`
      );
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore durante l\'apposizione della firma FIDO2.'
      );
    } finally {
      setIsSigning(false);
    }
  };

  const content = (
    <section
      aria-label="Archivio di salvataggio a doppia firma"
      style={{
        background: SURFACE_DARK_BG,
        border: isUnlocked ? `1px solid ${SUCCESS_BORDER_COLOR}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 id={asModal ? titleId : undefined} style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST, textTransform: 'uppercase' }}>
            Archivio di salvataggio a doppia firma
          </h3>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            Richiede la doppia convalida disgiunta tra staff sanitario e staff tecnico.
          </p>
        </div>

        <span
          style={{
            fontSize: '0.74rem',
            fontWeight: 700,
            padding: '0.24rem 0.6rem',
            borderRadius: '4px',
            background: isUnlocked ? SUCCESS_SURFACE_BG : WARNING_SURFACE_BG,
            color: isUnlocked ? SUCCESS_TEXT_SAFE : WARNING_TEXT_SAFE,
            border: isUnlocked ? `1px solid ${SUCCESS_BORDER_COLOR}` : `1px solid ${WARNING_BORDER_COLOR}`,
          }}
        >
          {isUnlocked
            ? 'Archivio Sbloccato'
            : record.status === 'partially_signed'
            ? 'In Attesa Seconda Firma di Sicurezza'
            : 'Bloccato (2 Firme Richieste)'}
        </span>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
        <span>Codice chiave di sicurezza hardware</span>
        <input
          type="text"
          value={fido2Token}
          onChange={(e) => setFido2Token(e.target.value)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            background: SURFACE_CARD_BG,
            color: TEXT_PRIMARY_CONTRAST,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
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
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            padding: '0.8rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <strong style={{ fontSize: '0.84rem', color: TEXT_PRIMARY_CONTRAST }}>1. Firma Medico Sociale</strong>
          {record.doctorSignature ? (
            <div role="status" style={{ fontSize: '0.78rem', color: SUCCESS_TEXT_SAFE }}>
              Firmato da {record.doctorSignature.signerName}
            </div>
          ) : (
            <>
              <div style={{ fontSize: '0.76rem', color: TEXT_SECONDARY_CONTRAST }}>
                In attesa firma ortopedica/sanitaria abilitata (Medico Sociale / Medico Sport / Fisioterapista)
              </div>
              <button
                type="button"
                disabled={!canSignDoctor || isSigning}
                onClick={() => void handleSignSlot('team_doctor')}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.4rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: 'none',
                  background: canSignDoctor ? ACCENT_INDIGO : SURFACE_SUBTLE_BG,
                  color: canSignDoctor ? TEXT_PRIMARY_CONTRAST : TEXT_MUTED_SAFE,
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
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            padding: '0.8rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <strong style={{ fontSize: '0.84rem', color: TEXT_PRIMARY_CONTRAST }}>2. Firma Preparatore Atletico / Allenatore</strong>
          {record.coachSignature ? (
            <div role="status" style={{ fontSize: '0.78rem', color: SUCCESS_TEXT_SAFE }}>
              Firmato da {record.coachSignature.signerName}
            </div>
          ) : (
            <>
              <div style={{ fontSize: '0.76rem', color: TEXT_SECONDARY_CONTRAST }}>In attesa firma Preparatore Atletico su account distinto</div>
              <button
                type="button"
                disabled={!canSignCoach || isSigning}
                onClick={() => void handleSignSlot('head_sc')}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.4rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: 'none',
                  background: canSignCoach ? ACCENT_CYAN : SURFACE_SUBTLE_BG,
                  color: canSignCoach ? SURFACE_DARK_BG : TEXT_MUTED_SAFE,
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: canSignCoach ? 'pointer' : 'not-allowed',
                }}
              >
                Firma Slot Preparatore / Allenatore
              </button>
            </>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          style={{
            background: SUCCESS_SURFACE_BG,
            border: `1px solid ${SUCCESS_BORDER_COLOR}`,
            color: SUCCESS_TEXT_SAFE,
            borderRadius: '0.375rem',
            padding: '0.65rem',
            fontSize: '0.8rem',
          }}
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          style={{
            background: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            borderRadius: '0.375rem',
            padding: '0.65rem',
            fontSize: '0.8rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: TEXT_MUTED_SAFE }}>
        Registro di verifica:{' '}
        {record.auditHashSha256 === 'pending-dual-fido2-signature'
          ? 'in attesa della doppia firma certificata'
          : record.auditHashSha256}
      </div>

      {asModal && onClose && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.4rem 0.9rem',
              background: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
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
