/**
 * src/features/nutrition/RedFlagsHumanInTheLoopModal.tsx
 * Modale accessibile (`useModalDialog`) per la gestione Human-in-the-Loop delle Red Flags cliniche
 * su disponibilità energetica (EA/REDs), cali ponderali o disidratazione severa.
 *
 * Sicurezza GDPR Art. 9:
 * - Maschera integralmente `amenorrhea_flag` e note ematiche ai ruoli non sanitari.
 * - Consente lo sblocco autenticato solo al personale sanitario abilitato (`isClinicalStaff(role)`).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 e Regola 11.
 */

import React, { useState, useCallback } from 'react';
import {
  ClinicalRedFlagAlert,
  type ClinicalRedFlagPayload,
} from '../../components/common/ClinicalRedFlagAlert';
import { useModalDialog } from '../../hooks/useModalDialog';
import { useTier } from '../../hooks/useTier';
import { isClinicalStaff, type UserRole } from '../../types/tier';

const MIN_TOUCH_TARGET_PX = 44;
const MIN_OVERRIDE_RATIONALE_LENGTH = 10;
const MODAL_Z_INDEX = 9999;

export interface RedFlagsHumanInTheLoopModalProps {
  /** Controlla l'apertura della modale. */
  readonly isOpen: boolean;
  /** Payload alert clinico di base. */
  readonly payload: ClinicalRedFlagPayload;
  /** Trigger sanitari riservati (visibili SOLO a medici/nutrizionisti/dietisti). */
  readonly sensitiveClinicalTriggers?: readonly string[];
  /** Override opzionale ruolo per collaudo isolato. */
  readonly roleOverride?: UserRole;
  /** Callback di chiusura. */
  readonly onClose: () => void;
  /** Callback di sblocco autenticato eseguito dallo staff sanitario. */
  readonly onConfirmClinicalOverride: (rationale: string) => void;
}

/**
 * Modale Human-in-the-Loop per blocco/sblocco clinico degli adattamenti nutrizionali d'élite.
 */
export const RedFlagsHumanInTheLoopModal: React.FC<RedFlagsHumanInTheLoopModalProps> = ({
  isOpen,
  payload,
  sensitiveClinicalTriggers = [],
  roleOverride,
  onClose,
  onConfirmClinicalOverride,
}) => {
  const { role } = useTier();
  const effectiveRole = roleOverride ?? role;
  const canViewClinicalAndOverride = isClinicalStaff(effectiveRole);

  const [rationale, setRationale] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });

  const handleConfirm = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      if (!canViewClinicalAndOverride) return;
      const cleaned = rationale.trim();
      if (cleaned.length < MIN_OVERRIDE_RATIONALE_LENGTH) {
        setErrorMessage(
          `Inserire una motivazione clinica di almeno ${MIN_OVERRIDE_RATIONALE_LENGTH} caratteri.`
        );
        return;
      }
      setErrorMessage(null);
      onConfirmClinicalOverride(cleaned);
      setRationale('');
      onClose();
    },
    [canViewClinicalAndOverride, onClose, onConfirmClinicalOverride, rationale]
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(8, 12, 22, 0.86)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        zIndex: MODAL_Z_INDEX,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        boxSizing: 'border-box',
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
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
          background: '#111827',
          border: '1px solid #334155',
          borderRadius: '0.75rem',
          width: '100%',
          maxWidth: '580px',
          maxHeight: '88vh',
          overflowY: 'auto',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxSizing: 'border-box',
        }}
      >
        <div>
          <h3 id={titleId} style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#f8fafc' }}>
            Verifica clinica su allerta nutrizionale
          </h3>
          <p id={descriptionId} style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
            Gli adattamenti automatici sono sospesi fino a revisione dello staff sanitario abilitato.
          </p>
        </div>

        <ClinicalRedFlagAlert
          payload={payload}
          variant="banner"
          roleOverride={effectiveRole}
        />

        {canViewClinicalAndOverride ? (
          <form onSubmit={handleConfirm} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {sensitiveClinicalTriggers.length > 0 && (
              <div
                style={{
                  background: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  borderRadius: '0.5rem',
                  padding: '0.75rem',
                  fontSize: '0.78rem',
                  color: '#fef3c7',
                }}
              >
                <strong style={{ display: 'block', marginBottom: '0.25rem', color: '#fcd34d' }}>
                  Indicatori clinici riservati (staff sanitario):
                </strong>
                <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                  {sensitiveClinicalTriggers.map((trigger) => (
                    <li key={trigger}>{trigger}</li>
                  ))}
                </ul>
              </div>
            )}

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              <span>Motivazione clinica dello sblocco</span>
              <textarea
                rows={3}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                placeholder="Documenta la valutazione medica effettuata prima di sbloccare il piano..."
                style={{
                  padding: '0.6rem 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #334155',
                  background: '#080c16',
                  color: '#f1f5f9',
                  fontSize: '0.84rem',
                  resize: 'vertical',
                  boxSizing: 'border-box',
                }}
              />
            </label>

            {errorMessage && (
              <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
                {errorMessage}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.95rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #334155',
                  background: 'transparent',
                  color: '#cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                Annulla
              </button>
              <button
                type="submit"
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 1.05rem',
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(16, 185, 129, 0.55)',
                  background: 'rgba(16, 185, 129, 0.18)',
                  color: '#6ee7b7',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                Conferma sblocco clinico
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
              I dettagli diagnostici sensibili sono protetti e lo sblocco operativo richiede l’intervento del Medico Sociale o del Nutrizionista abilitato.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.95rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #334155',
                  background: '#1e293b',
                  color: '#f1f5f9',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                Chiudi
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
