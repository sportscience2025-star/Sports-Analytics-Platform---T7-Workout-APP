/**
 * src/features/analysis/OneToOneAnalysisShareModal.tsx
 * Modale accessibile WAI-ARIA APG per la condivisione strettamente 1:1 delle sessioni
 * Live Camera AI 70% con il singolo atleta assistito (FLOW-4B #10 - Tier 2 Pro).
 * Applica consenso esplicito GDPR Art. 9 e blocco HTTP 403 `ERR_BROADCAST_FORBIDDEN`
 * senza mai auto-selezionare un atleta di ripiego.
 *
 * Conforme ad ADR-01, ADR-02 (Silo 1 Pro), ADR-04 e Regole 01/02/03.
 */

import React, { useEffect, useState } from 'react';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useModalDialog } from '../../hooks/useModalDialog';
import { useTier } from '../../hooks/useTier';
import { ApiGatewayError } from '../../services/api/contracts';
import {
  proAnalysisClient,
  type ProAnalysisShare1To1Response,
} from '../../services/api/pro-analysis-client';

// ============================================================================
// COSTANTI MODALE & POLICY 1:1 (REGOLA 02)
// ============================================================================

const MIN_TOUCH_TARGET_PX = 44;
const MAX_ALLOWED_RECIPIENTS = 1;
const MODAL_Z_INDEX = 1200;

export interface OneToOneAnalysisShareModalProps {
  /** Controlla l'apertura della modale */
  readonly isOpen: boolean;
  /** Identificativo della sessione salvata in `pro_analysis_sessions` */
  readonly analysisSessionId: string;
  /** Titolo esercizio o sessione condivisa */
  readonly exerciseName: string;
  /** Callback di chiusura modale */
  readonly onClose: () => void;
  /** Callback opzionale alla conferma della condivisione 1:1 */
  readonly onShared?: (receipt: ProAnalysisShare1To1Response) => void;
}

/**
 * Icona SVG lineare di chiusura modale.
 */
function CloseIcon(): React.ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

/**
 * Modale di condivisione 1:1 Tier 2 Pro Data Analisi con guardia GDPR Art. 9 e anti-broadcast.
 *
 * @param props Proprieta di apertura, sessione sorgente e callback di chiusura/esito
 * @returns Elemento React dialog oppure null se chiusa
 */
export function OneToOneAnalysisShareModal(
  props: OneToOneAnalysisShareModalProps
): React.ReactElement | null {
  const { isOpen, analysisSessionId, exerciseName, onClose, onShared } = props;
  const { tier } = useTier();
  const { allAthletes, selectedAthlete } = useAthleteContext();

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });

  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>(() =>
    selectedAthlete ? [selectedAthlete.id] : []
  );
  const [gdprConsentConfirmed, setGdprConsentConfirmed] = useState<boolean>(false);
  const [coachNote, setCoachNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ProAnalysisShare1To1Response | null>(null);

  useEffect(() => {
    if (isOpen) {
      setErrorBanner(null);
      setReceipt(null);
      setGdprConsentConfirmed(false);
      setSelectedRecipientIds(selectedAthlete ? [selectedAthlete.id] : []);
    }
  }, [isOpen, selectedAthlete]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  /**
   * Gestisce la selezione dei destinatari bloccando il multi-invio senza auto-selezioni silenti.
   *
   * @param athleteId ID dell'atleta su cui l'utente ha cliccato
   */
  const handleToggleRecipient = (athleteId: string): void => {
    setErrorBanner(null);
    setReceipt(null);

    if (selectedRecipientIds.includes(athleteId)) {
      setSelectedRecipientIds((prev) => prev.filter((id) => id !== athleteId));
      return;
    }

    if (selectedRecipientIds.length >= MAX_ALLOWED_RECIPIENTS) {
      setErrorBanner(
        'Nel Piano Pro la condivisione è consentita verso un solo atleta alla volta. Deseleziona il destinatario corrente prima di sceglierne un altro.'
      );
      return;
    }

    setSelectedRecipientIds([athleteId]);
  };

  /**
   * Invia la richiesta di condivisione 1:1 al gateway `POST /api/v1/pro/analysis/share-1to1`.
   */
  const handleConfirmShare = async (): Promise<void> => {
    setErrorBanner(null);

    if (selectedRecipientIds.length !== MAX_ALLOWED_RECIPIENTS) {
      setErrorBanner(
        selectedRecipientIds.length > MAX_ALLOWED_RECIPIENTS
          ? 'Invio multiplo non consentito nel Piano Pro.'
          : 'Seleziona esattamente 1 atleta destinatario per procedere.'
      );
      return;
    }

    if (!gdprConsentConfirmed) {
      setErrorBanner('Conferma il consenso esplicito GDPR Art. 9 per dati biometrici.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await proAnalysisClient.shareProAnalysisOneToOne({
        tier,
        analysisSessionId,
        coachId: 'coa_active_pro',
        recipientAthleteIds: selectedRecipientIds,
        gdprConsentConfirmed,
        note: coachNote.trim() || undefined,
      });
      setReceipt(response.data);
      onShared?.(response.data);
    } catch (err: unknown) {
      if (err instanceof ApiGatewayError) {
        setErrorBanner(`${err.status ?? 403}: ${err.message}`);
      } else {
        setErrorBanner('Errore imprevisto durante la condivisione 1:1.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: MODAL_Z_INDEX,
        backgroundColor: 'rgba(2, 4, 8, 0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        style={{
          width: '100%',
          maxWidth: '520px',
          backgroundColor: '#111827',
          border: '1px solid #334155',
          borderRadius: '0.9rem',
          padding: '1.25rem',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
          <div>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: '#38bdf8',
              }}
            >
              CONDIVISIONE 1:1 · DATA ANALYSIS
            </span>
            <h3 id={titleId} style={{ margin: '0.2rem 0 0', fontSize: '1.1rem', color: '#f8fafc' }}>
              Invia sessione e correzioni ({exerciseName})
            </h3>
          </div>

          <button
            type="button"
            aria-label="Chiudi modale condivisione 1:1"
            onClick={onClose}
            style={{
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              borderRadius: '0.55rem',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <CloseIcon />
          </button>
        </div>

        <p id={descriptionId} style={{ margin: 0, fontSize: '0.82rem', color: '#94a3b8', lineHeight: 1.45 }}>
          La condivisione nel Piano Pro è vincolata al rapporto individuale 1:1 con un singolo atleta.
          La sessione resta riservata nella sezione Data Analysis e non viene pubblicata nel catalogo esercizi.
        </p>

        {/* Selettore Singolo Atleta (anti-broadcast senza auto-selezione di ripiego) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#cbd5e1', textTransform: 'uppercase' }}>
            Destinatario Singolo (1:1)
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '180px', overflowY: 'auto' }}>
            {allAthletes.map((athlete) => {
              const isSelected = selectedRecipientIds.includes(athlete.id);
              return (
                <button
                  key={athlete.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleToggleRecipient(athlete.id)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.55rem 0.85rem',
                    borderRadius: '0.6rem',
                    border: isSelected ? '1.5px solid #38bdf8' : '1px solid #1e293b',
                    backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.12)' : '#0b0e14',
                    color: '#f8fafc',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                    {`${athlete.name} ${athlete.surname}`}
                  </span>
                  <span style={{ fontSize: '0.74rem', color: isSelected ? '#38bdf8' : '#64748b', fontWeight: 700 }}>
                    {isSelected ? 'SELEZIONATO (1:1)' : 'Seleziona'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Nota Tecnica Coach */}
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#cbd5e1', textTransform: 'uppercase' }}>
            Nota Tecnica per l&apos;Atleta (opzionale)
          </span>
          <textarea
            rows={2}
            value={coachNote}
            onChange={(event) => setCoachNote(event.target.value)}
            placeholder="Es. Controlla l'allineamento del ginocchio destro nella fase di spinta."
            style={{
              width: '100%',
              boxSizing: 'border-box',
              borderRadius: '0.55rem',
              border: '1px solid #334155',
              backgroundColor: '#0b0e14',
              color: '#f8fafc',
              padding: '0.6rem 0.75rem',
              fontSize: '0.84rem',
              resize: 'vertical',
            }}
          />
        </label>

        {/* Consenso Esplicito GDPR Art. 9 */}
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.6rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            backgroundColor: '#0b0e14',
            border: '1px solid #1e293b',
            borderRadius: '0.6rem',
            padding: '0.7rem 0.85rem',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={gdprConsentConfirmed}
            onChange={(event) => setGdprConsentConfirmed(event.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', flexShrink: 0 }}
          />
          <span style={{ fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.4 }}>
            Confermo il consenso GDPR Art. 9 dell&apos;atleta al trattamento e all&apos;invio individuale 1:1 dei dati
            biomeccanici e video della sessione.
          </span>
        </label>

        {errorBanner ? (
          <div
            role="alert"
            style={{
              backgroundColor: 'rgba(244, 63, 94, 0.14)',
              border: '1px solid rgba(244, 63, 94, 0.45)',
              borderRadius: '0.6rem',
              padding: '0.7rem 0.85rem',
              fontSize: '0.82rem',
              color: '#fda4af',
            }}
          >
            {errorBanner}
          </div>
        ) : null}

        {receipt ? (
          <div
            role="status"
            style={{
              backgroundColor: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              borderRadius: '0.6rem',
              padding: '0.75rem 0.9rem',
              fontSize: '0.82rem',
              color: '#6ee7b7',
            }}
          >
            Condivisione individuale 1:1 completata e archiviata in Data Analysis.
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1rem',
              borderRadius: '0.6rem',
              border: '1px solid #334155',
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chiudi
          </button>

          <button
            type="button"
            disabled={isSubmitting || Boolean(receipt)}
            onClick={() => {
              void handleConfirmShare();
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1.15rem',
              borderRadius: '0.6rem',
              border: 'none',
              backgroundColor: isSubmitting || receipt ? '#1e293b' : '#38bdf8',
              color: isSubmitting || receipt ? '#64748b' : '#0b0e14',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: isSubmitting || receipt ? 'not-allowed' : 'pointer',
            }}
          >
            {isSubmitting ? 'Invio 1:1 in corso...' : 'Invia Analisi 1:1'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default OneToOneAnalysisShareModal;
