/**
 * src/features/sources/ScientificCommissionSubmissionModal.tsx
 * Modale accessibile per segnalare studi mancanti (DOI / PMID) o inviare tesi/ricerche inedite
 * alla Commissione Scientifica T7 (TASK-031 / FLOW-5B #11).
 *
 * Vincoli:
 * - Usa `useModalDialog` + listener `Escape` con guardia `!event.defaultPrevented`.
 * - ZERO fetch diretti dal browser verso Crossref/PubMed (tutto passa da `proSourcesClient` / coda offline).
 * - Quota giornaliera 10 invii/24h e limite file 25 MB.
 * - Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti in MAIUSCOLO), Regola 11.
 */

import React, { useState, useCallback } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import {
  MAX_COMMISSION_FILE_SIZE_BYTES,
  MAX_DAILY_COMMISSION_SUBMISSIONS,
  proSourcesClient,
  type CommissionSubmissionReceipt,
} from '../../services/api/pro-sources-client';
import { ApiGatewayError } from '../../services/api/contracts';

const MIN_TOUCH_TARGET_PX = 44;

type SubmissionTab = 'doi_pmid' | 'unpublished';

export interface ScientificCommissionSubmissionModalProps {
  /** Controlla la visibilità della modale. */
  readonly isOpen: boolean;
  /** Callback invocata alla chiusura della modale. */
  readonly onClose: () => void;
  /** Callback opzionale notificata dopo un invio riuscito. */
  readonly onSubmitted?: (receipt: CommissionSubmissionReceipt) => void;
}

/**
 * Modale di contribuzione verso la Commissione Scientifica T7.
 *
 * @param props - Stato apertura, handler chiusura e callback ricevuta
 * @returns Dialog accessibile WAI-ARIA per segnalazioni DOI/PMID e invio tesi/ricerche inedite
 */
export const ScientificCommissionSubmissionModal: React.FC<
  ScientificCommissionSubmissionModalProps
> = ({ isOpen, onClose, onSubmitted }) => {
  const { tier, dataSilo } = useTier();
  const { selectedAthlete } = useAthleteContext();
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });

  const userId = selectedAthlete?.id ?? 'pro_coach_default';

  const [activeTab, setActiveTab] = useState<SubmissionTab>('doi_pmid');
  const [doiOrPmid, setDoiOrPmid] = useState<string>('');
  const [rationaleNote, setRationaleNote] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [authors, setAuthors] = useState<string>('');
  const [abstractText, setAbstractText] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [authorshipConfirmed, setAuthorshipConfirmed] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CommissionSubmissionReceipt | null>(null);
  const [remainingQuota, setRemainingQuota] = useState<number>(() =>
    proSourcesClient.getRemainingDailyQuota(userId)
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    },
    [onClose]
  );

  const handleSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      setErrorMessage(null);
      setReceipt(null);
      setIsSubmitting(true);

      try {
        const response =
          activeTab === 'doi_pmid'
            ? await proSourcesClient.submitToScientificCommission({
                kind: 'doi_pmid_lookup',
                tier,
                siloPartition: dataSilo,
                userId,
                identifier: doiOrPmid,
                rationaleNote,
              })
            : await proSourcesClient.submitToScientificCommission({
                kind: 'unpublished_research',
                tier,
                siloPartition: dataSilo,
                userId,
                title,
                authors,
                abstract: abstractText,
                fileName: selectedFile?.name,
                fileSizeBytes: selectedFile?.size,
                authorshipConfirmed,
              });

        setReceipt(response.data);
        setRemainingQuota(response.data.remainingDailyQuota);
        onSubmitted?.(response.data);
        if (activeTab === 'doi_pmid') {
          setDoiOrPmid('');
          setRationaleNote('');
        } else {
          setTitle('');
          setAuthors('');
          setAbstractText('');
          setSelectedFile(null);
          setAuthorshipConfirmed(false);
        }
      } catch (err) {
        if (err instanceof ApiGatewayError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage('Invio alla Commissione Scientifica non riuscito. Riprova tra qualche istante.');
        }
        setRemainingQuota(proSourcesClient.getRemainingDailyQuota(userId));
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      abstractText,
      activeTab,
      authors,
      authorshipConfirmed,
      dataSilo,
      doiOrPmid,
      onSubmitted,
      rationaleNote,
      selectedFile,
      tier,
      title,
      userId,
    ]
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={handleKeyDown}
        data-testid="scientific-commission-modal"
        style={{
          width: '100%',
          maxWidth: '620px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#0f172a',
          border: '1px solid #334155',
          borderRadius: '0.85rem',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          color: '#f1f5f9',
          boxSizing: 'border-box',
        }}
      >
        {/* Header modale */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '0.75rem',
          }}
        >
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.2rem', color: '#f8fafc' }}>
              Commissione Scientifica T7
            </h2>
            <p
              id={descriptionId}
              style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#94a3b8' }}
            >
              Segnala uno studio mancante tramite DOI o PMID oppure invia una tesi inedita per revisione.
              Invii disponibili oggi: {remainingQuota} su {MAX_DAILY_COMMISSION_SUBMISSIONS}.
            </p>
          </div>
          <button
            type="button"
            aria-label="Chiudi finestra Commissione Scientifica"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#e2e8f0',
              fontSize: '0.9rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            X
          </button>
        </div>

        {/* Selettore tab */}
        <div role="tablist" aria-label="Tipologia contributo scientifico" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'doi_pmid'}
            onClick={() => {
              setActiveTab('doi_pmid');
              setErrorMessage(null);
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '0.5rem',
              border:
                activeTab === 'doi_pmid'
                  ? '1px solid rgba(56, 189, 248, 0.6)'
                  : '1px solid #334155',
              background:
                activeTab === 'doi_pmid'
                  ? 'rgba(56, 189, 248, 0.16)'
                  : '#1e293b',
              color: activeTab === 'doi_pmid' ? '#e0f2fe' : '#cbd5e1',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Segnala DOI / PMID
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'unpublished'}
            onClick={() => {
              setActiveTab('unpublished');
              setErrorMessage(null);
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '0.5rem',
              border:
                activeTab === 'unpublished'
                  ? '1px solid rgba(56, 189, 248, 0.6)'
                  : '1px solid #334155',
              background:
                activeTab === 'unpublished'
                  ? 'rgba(56, 189, 248, 0.16)'
                  : '#1e293b',
              color: activeTab === 'unpublished' ? '#e0f2fe' : '#cbd5e1',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Invia tesi o ricerca inedita
          </button>
        </div>

        {/* Form invio */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {activeTab === 'doi_pmid' ? (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
                Codice DOI o PMID
                <input
                  type="text"
                  value={doiOrPmid}
                  onChange={(e) => setDoiOrPmid(e.target.value)}
                  required
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.75rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#080c16',
                    color: '#f1f5f9',
                    fontSize: '0.86rem',
                    boxSizing: 'border-box',
                    width: '100%',
                  }}
                />
                <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                  Esempio: 10.1519/JSC.0000000000004512 oppure PMID numerico (la verifica viene elaborata dal server).
                </span>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
                Nota facoltativa sulla rilevanza pratica
                <textarea
                  rows={3}
                  value={rationaleNote}
                  onChange={(e) => setRationaleNote(e.target.value)}
                  style={{
                    minHeight: '84px',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#080c16',
                    color: '#f1f5f9',
                    fontSize: '0.85rem',
                    boxSizing: 'border-box',
                    width: '100%',
                  }}
                />
              </label>
            </>
          ) : (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
                Titolo della ricerca o tesi
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.75rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#080c16',
                    color: '#f1f5f9',
                    fontSize: '0.86rem',
                    boxSizing: 'border-box',
                    width: '100%',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
                Autori
                <input
                  type="text"
                  value={authors}
                  onChange={(e) => setAuthors(e.target.value)}
                  required
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.75rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#080c16',
                    color: '#f1f5f9',
                    fontSize: '0.86rem',
                    boxSizing: 'border-box',
                    width: '100%',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
                Abstract sintetico (almeno 30 caratteri)
                <textarea
                  rows={4}
                  value={abstractText}
                  onChange={(e) => setAbstractText(e.target.value)}
                  required
                  style={{
                    minHeight: '96px',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#080c16',
                    color: '#f1f5f9',
                    fontSize: '0.85rem',
                    boxSizing: 'border-box',
                    width: '100%',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
                Documento PDF allegato (facoltativo, massimo {Math.round(MAX_COMMISSION_FILE_SIZE_BYTES / (1024 * 1024))} MB)
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.6rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#080c16',
                    color: '#cbd5e1',
                    fontSize: '0.82rem',
                    boxSizing: 'border-box',
                    width: '100%',
                  }}
                />
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  fontSize: '0.82rem',
                  color: '#cbd5e1',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={authorshipConfirmed}
                  onChange={(e) => setAuthorshipConfirmed(e.target.checked)}
                  style={{ width: '18px', height: '18px', flexShrink: 0, cursor: 'pointer' }}
                />
                <span>Confermo la paternità intellettuale o l&apos;autorizzazione alla segnalazione del contributo.</span>
              </label>
            </>
          )}

          {errorMessage && (
            <div
              role="alert"
              style={{
                padding: '0.65rem 0.85rem',
                borderRadius: '0.45rem',
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                color: '#fecaca',
                fontSize: '0.82rem',
              }}
            >
              {errorMessage}
            </div>
          )}

          {receipt && (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: '0.65rem 0.85rem',
                borderRadius: '0.45rem',
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                color: '#a7f3d0',
                fontSize: '0.82rem',
              }}
            >
              {receipt.message}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.6rem' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 1rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                background: '#1e293b',
                color: '#e2e8f0',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Chiudi
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 1.1rem',
                borderRadius: '0.5rem',
                border: 'none',
                background: '#6366f1',
                color: '#ffffff',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: isSubmitting ? 'wait' : 'pointer',
                boxSizing: 'border-box',
              }}
            >
              {isSubmitting ? 'Invio in corso...' : 'Invia alla Commissione'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
