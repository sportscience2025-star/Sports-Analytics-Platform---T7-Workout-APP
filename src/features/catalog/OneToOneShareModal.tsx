/**
 * src/features/catalog/OneToOneShareModal.tsx
 * Finestra modale WAI-ARIA per l'assegnazione esclusiva 1:1 di un esercizio video 1080p
 * su Silo 1 Pro (silo1_pro) con consenso esplicito GDPR Art. 9 e blocco broadcast HTTP 403.
 *
 * Conforme a Regola 01 (zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e ADR-02.
 */

import React, { useEffect, useMemo, useState } from 'react';
import type { Athlete } from '../../types/athlete';
import { SILO1_PRO, TIER_LEVEL_PRO, type TierLevel } from '../../types/tier';
import { useModalDialog } from '../../hooks/useModalDialog';
import { formatTacticalRoleLabel } from '../roster/role-labels';
import {
  proVideoClient,
  isApiGatewayError,
  type ProOneToOneShareReceipt,
} from '../../services/api';

const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;
const MIN_TOUCH_TARGET_PX = 44;

export interface OneToOneShareModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly athletes: readonly Athlete[];
  readonly tier?: TierLevel;
  readonly onShared?: (receipt: ProOneToOneShareReceipt) => void;
}

/**
 * Modale per condividere in modalita rigorosa 1:1 un video personalizzato Pro (Silo 1 Pro).
 * Vieta la selezione multipla broadcast e richiede consenso GDPR Art. 9 esplicito.
 *
 * @param props - Stato apertura, esercizio target, lista atleti autorizzati e callback ricevuta
 * @returns Dialog WAI-ARIA o null quando chiuso
 */
export const OneToOneShareModal: React.FC<OneToOneShareModalProps> = ({
  isOpen,
  onClose,
  exerciseId,
  exerciseName,
  athletes,
  tier = TIER_LEVEL_PRO,
  onShared,
}) => {
  const [selectedAthleteId, setSelectedAthleteId] = useState<string>(
    athletes[0]?.id ?? ''
  );
  const [gdprAccepted, setGdprAccepted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ProOneToOneShareReceipt | null>(null);

  useEffect(() => {
    if (athletes.length === 0) {
      setSelectedAthleteId('');
      return;
    }
    setSelectedAthleteId((prev) =>
      prev && athletes.some((ath) => ath.id === prev) ? prev : athletes[0].id
    );
  }, [athletes]);

  const receiptAthleteLabel = useMemo(() => {
    if (!receipt) {
      return '';
    }
    const ath = athletes.find((item) => item.id === receipt.assignedAthleteId);
    return ath ? `${ath.name} ${ath.surname}` : 'Atleta selezionato';
  }, [athletes, receipt]);

  const { dialogRef, titleId } = useModalDialog({
    isOpen,
    onClose,
  });

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      return;
    }
    const handleEscapeKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscapeKey);
    return () => {
      window.removeEventListener('keydown', handleEscapeKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setErrorMessage(null);
    setReceipt(null);
    setIsSubmitting(true);

    try {
      const response = await proVideoClient.shareVideoOneToOne({
        tier,
        siloPartition: SILO1_PRO,
        exerciseId,
        exerciseName,
        recipientAthleteIds: selectedAthleteId ? [selectedAthleteId] : [],
        gdprArt9ConsentAccepted: gdprAccepted,
      });
      setReceipt(response.data);
      if (onShared) {
        onShared(response.data);
      }
    } catch (err) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore durante la condivisione 1:1.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: MODAL_BACKDROP_BG,
        zIndex: MODAL_Z_INDEX,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{
          background: '#0b1329',
          border: '1px solid #1e293b',
          borderRadius: '0.75rem',
          maxWidth: '520px',
          width: '100%',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <h2 id={titleId} style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#f8fafc' }}>
            Assegnazione Esclusiva 1:1 ({exerciseName})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra condivisione 1:1"
            style={{
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              background: '#1e293b',
              color: '#cbd5e1',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              cursor: 'pointer',
            }}
          >
            X
          </button>
        </div>

        <div
          role="note"
          style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            borderRadius: '0.5rem',
            padding: '0.75rem',
            fontSize: '0.8rem',
            color: '#fde68a',
            lineHeight: 1.45,
          }}
        >
          <strong>Condivisione privata 1:1:</strong> la condivisione di gruppo multi-atleta è riservata al piano Elite Club. Seleziona esattamente un singolo atleta destinatario.
        </div>

        {athletes.length === 0 ? (
          <div
            role="status"
            style={{
              background: '#080c16',
              border: '1px solid #334155',
              borderRadius: '0.5rem',
              padding: '1rem',
              fontSize: '0.84rem',
              color: '#cbd5e1',
              lineHeight: 1.5,
            }}
          >
            Nessun atleta presente nella squadra selezionata. Aggiungi almeno un atleta nella sezione
            Atleti e cartella clinica prima di assegnare un video 1:1.
          </div>
        ) : (
        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.84rem', color: '#e2e8f0' }}>
            <span>Seleziona Singolo Atleta Destinatario (1:1)</span>
            <select
              value={selectedAthleteId}
              onChange={(e) => setSelectedAthleteId(e.target.value)}
              style={{
                minHeight: '44px',
                background: '#080c16',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                padding: '0.45rem 0.65rem',
              }}
            >
              <option value="">-- Seleziona un atleta --</option>
              {athletes.map((ath) => (
                <option key={ath.id} value={ath.id}>
                  {ath.name} {ath.surname} ({formatTacticalRoleLabel(ath.tacticalRole)})
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', fontSize: '0.82rem', color: '#cbd5e1', cursor: 'pointer', minHeight: `${MIN_TOUCH_TARGET_PX}px` }}>
            <input
              type="checkbox"
              checked={gdprAccepted}
              onChange={(e) => setGdprAccepted(e.target.checked)}
              style={{ marginTop: '0.2rem', width: 18, height: 18 }}
            />
            <span>
              Confermo il consenso informato esplicito GDPR Art. 9 per l&apos;archiviazione riservata del video biometrico 1080p dell&apos;atleta.
            </span>
          </label>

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

          {receipt && (
            <div
              role="status"
              style={{
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#a7f3d0',
                borderRadius: '0.375rem',
                padding: '0.7rem',
                fontSize: '0.8rem',
              }}
            >
              <div>
                Assegnazione privata 1:1 completata per <strong>{receiptAthleteLabel}</strong>.
              </div>
              <div style={{ fontFamily: 'monospace', fontSize: '0.72rem', marginTop: '0.25rem' }}>
                Sigillo integrità: {receipt.auditHashSha256.slice(0, 24)}...
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: '44px',
                padding: '0.45rem 0.9rem',
                background: '#1e293b',
                color: '#cbd5e1',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                cursor: 'pointer',
              }}
            >
              Chiudi
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedAthleteId}
              style={{
                minHeight: '44px',
                padding: '0.45rem 1rem',
                background: '#6366f1',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.375rem',
                fontWeight: 700,
                cursor: isSubmitting || !selectedAthleteId ? 'not-allowed' : 'pointer',
              }}
            >
              {isSubmitting ? 'Salvataggio 1:1...' : 'Conferma Assegnazione 1:1'}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
};
