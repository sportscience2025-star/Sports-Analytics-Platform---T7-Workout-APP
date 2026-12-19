/**
 * src/features/programming/CertifiedT7CardModal.tsx
 * Modale accessibile WAI-ARIA (`useModalDialog`) per la presentazione della Card Certificata T7
 * a fine sessione con bivio esplicito:
 * 1) Salvataggio privato nello storico (`AthleteScopedStorage`)
 * 2) Esportazione sicura verso Together Social tramite allowlist anti-leak `buildShareableT7Summary`
 * 3) Esportazione PDF statico riepilogativo
 *
 * Conforme a:
 * - FLOW-3A / Glossario: Card Certificata T7 e sanitizzazione privacy (zero EMR/PII).
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 03: Grandezze SI rigorose (`kg`, `min`, `s`).
 */

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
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
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import {
  buildShareableT7Summary,
  formatSessionDurationMin,
  formatSessionTonnageKg,
  type CertifiedT7Card,
  type ShareableT7Summary,
} from '../home/home-mock-data';
import type { CompletedWorkoutSession } from './PersonalRecordDetector';
import { exportSessionSummaryReadOnlyPdf } from './ReadOnlyPdfExport';
import { formatNumericValue, NARROW_NO_BREAK_SPACE } from '../../utils/number-format';

// ============================================================================
// COSTANTI MODALE CARD CERTIFICATA T7 (REGOLA 02)
// ============================================================================

export const MODAL_Z_INDEX = 75;
export const PRIVACY_ALLOWLIST_NOTICE =
  'Allowlist Together Social attiva: vengono esportati solo titolo allenamento, durata (min), tonnellaggio (kg), conteggio PR e codice certificazione. Nessun dato clinico, anagrafico o EMR viene esposto.';

export interface CertifiedT7CardModalProps {
  /** Stato di apertura della modale WAI-ARIA. */
  readonly isOpen: boolean;
  /** Card Certificata T7 generata a fine sessione. */
  readonly card: CertifiedT7Card | null;
  /** Sessione completata associata alla card. */
  readonly session: CompletedWorkoutSession | null;
  /** Callback di chiusura modale. */
  readonly onClose: () => void;
  /** Callback invocata quando l utente salva privatamente la card nello storico. */
  readonly onSavePrivate: (card: CertifiedT7Card) => Promise<void> | void;
  /** Callback invocata quando l utente condivide il summary sanitizzato su Together Social. */
  readonly onShareToTogether: (summary: ShareableT7Summary, card: CertifiedT7Card) => Promise<void> | void;
}

/**
 * Modale accessibile di fine sessione con anteprima della Card Certificata T7
 * e scelta tra salvataggio privato nello storico o condivisione sanitizzata su Together Social.
 *
 * @param props Stato modale, card certificata, sessione e callback bivio privato/social
 * @returns Dialogo modale accessibile WAI-ARIA
 */
export const CertifiedT7CardModal: React.FC<CertifiedT7CardModalProps> = ({
  isOpen,
  card,
  session,
  onClose,
  onSavePrivate,
  onShareToTogether,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });

  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [focusedBtn, setFocusedBtn] = useState<string | null>(null);

  useEffect(() => {
    setActionStatus(null);
    setActionError(null);
    setIsBusy(false);
  }, [isOpen, card?.id]);

  const shareableSummary = useMemo<ShareableT7Summary | null>(
    () => (card ? buildShareableT7Summary(card) : null),
    [card]
  );

  const handleSavePrivateClick = useCallback(async (): Promise<void> => {
    if (!card || isBusy) {
      return;
    }
    setIsBusy(true);
    setActionError(null);
    try {
      await onSavePrivate(card);
      setActionStatus(`Card "${card.certificationCode}" salvata nello storico privato T7.`);
    } catch (err: unknown) {
      setActionStatus(null);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Errore durante il salvataggio della card nello storico privato.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [card, isBusy, onSavePrivate]);

  const handleShareTogetherClick = useCallback(async (): Promise<void> => {
    if (!card || !shareableSummary || isBusy) {
      return;
    }
    setIsBusy(true);
    setActionError(null);
    try {
      await onShareToTogether(shareableSummary, card);
      setActionStatus(
        `Card "${shareableSummary.workoutTitle}" condivisa su Together Social con dati sanitizzati.`
      );
    } catch (err: unknown) {
      setActionStatus(null);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Errore durante la condivisione su Together Social.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [card, shareableSummary, isBusy, onShareToTogether]);

  const handleExportPdfClick = useCallback(async (): Promise<void> => {
    if (!card || !session || isBusy) {
      return;
    }
    setIsBusy(true);
    setActionError(null);
    try {
      const res = await exportSessionSummaryReadOnlyPdf(card, session, { autoDownload: true });
      if (res.ok) {
        setActionStatus(`PDF riepilogativo "${res.filename}" generato.`);
      } else {
        setActionStatus(null);
        setActionError(res.message);
      }
    } catch (err: unknown) {
      setActionStatus(null);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Errore durante la generazione del riepilogo PDF.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [card, session, isBusy]);

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setFocusedBtn(id);
    }
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedBtn(null);
  }, []);

  if (!isOpen || !card || !shareableSummary) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: MODAL_Z_INDEX,
        backgroundColor: 'rgba(5, 7, 11, 0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        boxSizing: 'border-box',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
        style={{
          width: '100%',
          maxWidth: '580px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '1.35rem',
          borderRadius: '18px',
          backgroundColor: SURFACE_CARD_BG,
          border: '1px solid rgba(56, 189, 248, 0.35)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxSizing: 'border-box',
        }}
      >
        {/* Header Modale */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
          <div>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                color: '#34d399',
              }}
            >
              Sessione Completata • {sanitizeDisplayText(card.certificationCode, 'T7-CERT')}
            </span>
            <h2
              id={titleId}
              style={{ margin: '0.2rem 0 0', fontSize: '1.2rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}
            >
              Card Certificata T7
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            onFocus={(e) => handleFocus('modal-close', e)}
            onBlur={handleBlur}
            aria-label="Chiudi modale Card Certificata T7"
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.85rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'modal-close'),
            }}
          >
            Chiudi
          </button>
        </div>

        <p id={descriptionId} style={{ margin: 0, fontSize: '0.84rem', color: TEXT_SECONDARY_CONTRAST }}>
          Scegli se archiviare questa sessione esclusivamente nello storico privato dell&apos;atleta
          oppure pubblicare il riepilogo certificato e privo di dati clinici su Together Social.
        </p>

        {/* Anteprima Visuale Card Certificata T7 */}
        <div
          style={{
            padding: '1.1rem',
            borderRadius: '14px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.8rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '1rem', color: TEXT_PRIMARY_CONTRAST }}>
              {shareableSummary.workoutTitle}
            </strong>
            <span style={{ fontSize: '0.76rem', color: ACCENT_CYAN, fontWeight: 700 }}>
              {shareableSummary.certificationBadge}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 120px), 1fr))',
              gap: '0.65rem',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <div style={{ padding: '0.6rem', borderRadius: '10px', backgroundColor: SURFACE_SUBTLE_BG }}>
              <div style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}>Tonnellaggio</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
                {formatSessionTonnageKg(card.totalVolumeKg)}
              </div>
            </div>

            <div style={{ padding: '0.6rem', borderRadius: '10px', backgroundColor: SURFACE_SUBTLE_BG }}>
              <div style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}>Durata</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
                {formatSessionDurationMin(card.durationMin)}
              </div>
            </div>

            <div style={{ padding: '0.6rem', borderRadius: '10px', backgroundColor: SURFACE_SUBTLE_BG }}>
              <div style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}>PR Battuti</div>
              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#34d399' }}>
                {shareableSummary.prCount}
              </div>
            </div>

            {session && session.metrics.isometricSecondsTotal > 0 && (
              <div style={{ padding: '0.6rem', borderRadius: '10px', backgroundColor: SURFACE_SUBTLE_BG }}>
                <div style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}>Tenuta Isometrica</div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: ACCENT_CYAN }}>
                  {formatNumericValue(session.metrics.isometricSecondsTotal, 0)}
                  {NARROW_NO_BREAK_SPACE}s
                </div>
              </div>
            )}
          </div>

          {shareableSummary.prHighlights.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#34d399' }}>
                Record Personali Rilevati:
              </span>
              <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', color: TEXT_PRIMARY_CONTRAST }}>
                {shareableSummary.prHighlights.map((item, idx) => (
                  <li key={`${item.exerciseName}-${idx}`}>
                    {item.exerciseName}: <strong>{item.metricText}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Box Garanzia Privacy Allowlist */}
        <div
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            fontSize: '0.78rem',
            color: TEXT_SECONDARY_CONTRAST,
            lineHeight: 1.4,
          }}
        >
          {PRIVACY_ALLOWLIST_NOTICE}
        </div>

        {actionError && (
          <div
            role="alert"
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.82rem',
              fontWeight: 600,
            }}
          >
            {actionError}
          </div>
        )}

        {actionStatus && (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              color: '#6ee7b7',
              fontSize: '0.82rem',
              fontWeight: 600,
            }}
          >
            {actionStatus}
          </div>
        )}

        {/* Bivio Azioni Finale */}
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              void handleSavePrivateClick();
            }}
            onFocus={(e) => handleFocus('save-private', e)}
            onBlur={handleBlur}
            style={{
              flex: 1,
              minWidth: '170px',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.6rem 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: isBusy ? 'wait' : 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'save-private'),
            }}
          >
            Salva in Privato
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              void handleShareTogetherClick();
            }}
            onFocus={(e) => handleFocus('share-together', e)}
            onBlur={handleBlur}
            style={{
              flex: 1,
              minWidth: '190px',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.6rem 0.9rem',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.5)',
              backgroundColor: ACCENT_INDIGO,
              color: '#FFFFFF',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: isBusy ? 'wait' : 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'share-together'),
            }}
          >
            Condividi su Together Social
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              void handleExportPdfClick();
            }}
            onFocus={(e) => handleFocus('export-pdf', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.6rem 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: ACCENT_CYAN,
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: isBusy ? 'wait' : 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'export-pdf'),
            }}
          >
            Esporta PDF
          </button>
        </div>
      </div>
    </div>
  );
};

export default CertifiedT7CardModal;
