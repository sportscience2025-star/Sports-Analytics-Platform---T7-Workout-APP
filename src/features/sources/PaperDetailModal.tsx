/**
 * src/features/sources/PaperDetailModal.tsx
 * Modale "Leggi evidenza" per i dettagli completi del paper scientifico.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari).
 * - Regola 02: Zero numeri magici.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React from 'react';
import type { ScientificSourceRecord } from '../../types/sources';
import { buildDoiUrl } from '../../data/sources';
import { useModalDialog } from '../../hooks/useModalDialog';
import { PremiumSynthesisCard } from './PremiumSynthesisCard';
import { CebmQualityBadges } from './CebmQualityBadges';
import { OneClickRagSyncButton } from './OneClickRagSyncButton';
import { StudyChatbotPanel } from './StudyChatbotPanel';

export interface PaperDetailModalProps {
  paper: ScientificSourceRecord | null;
  isOpen: boolean;
  onClose: () => void;
  /** Flag Tier 1 per forzare sola lettura ed escludere schede sintesi premium / CEBM (default true). */
  isTier1?: boolean;
  /** Flag Piano Club per attivare badge JCR certificati, AI Studio, chatbot documentale e sync RAG. */
  isTier3?: boolean;
  /** Callback opzionale per aprire la pubblicazione nell'Area Studio digitale offline (Piano Pro+). */
  onOpenInStudyArea?: (paper: ScientificSourceRecord) => void;
}

const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;
const MIN_TOUCH_TARGET_PX = 44;

/**
 * Modale di dettaglio e consultazione dello studio scientifico peer-reviewed.
 * Implementa WAI-ARIA Dialog con focus trap, Escape e chiusura su backdrop.
 * @param props Dati studio scientifico, stato apertura e handler chiusura
 * @returns Dialog accessibile o null quando chiuso
 */
export const PaperDetailModal: React.FC<PaperDetailModalProps> = ({
  paper,
  isOpen,
  onClose,
  isTier1 = true,
  isTier3 = false,
  onOpenInStudyArea,
}) => {
  const isDialogActive = Boolean(isOpen && paper);
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen: isDialogActive,
    onClose,
  });

  if (!isDialogActive || !paper) return null;

  const doiHref = buildDoiUrl(paper.doi);
  const hasMuscleTargets = Array.isArray(paper.muscleTargets) && paper.muscleTargets.length > 0;
  const hasKeyFindings = !isTier1 && Array.isArray(paper.keyFindings) && paper.keyFindings.length > 0;
  const hasPracticalTakeaways =
    !isTier1 && Array.isArray(paper.practicalTakeaways) && paper.practicalTakeaways.length > 0;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: MODAL_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        zIndex: MODAL_Z_INDEX,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
        boxSizing: 'border-box',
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
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{
          background: 'var(--bg-surface, #111827)',
          border: '1px solid var(--border, #1f293d)',
          borderRadius: '0.75rem',
          maxWidth: '720px',
          width: '100%',
          minWidth: 0,
          maxHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {/* Header modale */}
        <div
          style={{
            padding: '1.15rem 1.25rem',
            borderBottom: '1px solid #1f293d',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '0.75rem',
            background: '#080c16',
          }}
        >
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.5rem',
                  borderRadius: '4px',
                  background: 'rgba(99, 102, 241, 0.15)',
                  color: '#818cf8',
                }}
              >
                {paper.area || 'Articolo Scientifico'}
              </span>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                Anno {paper.year}
              </span>
              {paper.studyType && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    background: 'rgba(16, 185, 129, 0.15)',
                    color: '#34d399',
                  }}
                >
                  {paper.studyType}
                </span>
              )}
              {paper.isOpenAccess ? (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    background: 'rgba(16, 185, 129, 0.16)',
                    color: '#34d399',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                  }}
                >
                  Open Access
                </span>
              ) : (
                !isTier1 && (
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '0.2rem 0.5rem',
                      borderRadius: '4px',
                      background: 'rgba(251, 191, 36, 0.14)',
                      color: '#fbbf24',
                      border: '1px solid rgba(251, 191, 36, 0.35)',
                    }}
                  >
                    Sintesi Premium
                  </span>
                )
              )}
              {paper.trainingCategory && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#38bdf8',
                  }}
                >
                  {paper.trainingCategory}
                </span>
              )}
              {!isTier1 && isTier3 ? (
                <CebmQualityBadges
                  cebmLevel={paper.cebmLevel}
                  jcrQuartile={paper.jcrQuartile}
                />
              ) : !isTier1 && paper.cebmLevel ? (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    background: 'rgba(99, 102, 241, 0.18)',
                    color: '#a5b4fc',
                    border: '1px solid rgba(99, 102, 241, 0.35)',
                  }}
                >
                  CEBM {paper.cebmLevel}
                </span>
              ) : null}
            </div>
            <h3
              id={titleId}
              style={{
                fontSize: '1.2rem',
                fontWeight: 700,
                color: '#f8fafc',
                margin: 0,
                lineHeight: 1.35,
                overflowWrap: 'anywhere',
              }}
            >
              {paper.title}
            </h3>
            <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.85rem', color: '#94a3b8', overflowWrap: 'anywhere' }}>
              {paper.authors}
            </p>
          </div>

          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Chiudi finestra"
            style={{
              background: '#1e293b',
              border: '1px solid #334155',
              color: '#cbd5e1',
              borderRadius: '0.375rem',
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              width: `${MIN_TOUCH_TARGET_PX}px`,
              height: `${MIN_TOUCH_TARGET_PX}px`,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Contenuto modale */}
        <div style={{ padding: '1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Rivista e Link */}
          <div
            style={{
              background: '#080c16',
              border: '1px solid #1f293d',
              borderRadius: '0.5rem',
              padding: '0.85rem 1rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div style={{ minWidth: 0, flex: '1 1 180px' }}>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Rivista Scientifica</span>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#38bdf8', marginTop: '0.15rem', overflowWrap: 'anywhere' }}>
                {paper.journal}
              </div>
              {paper.pmid && (
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                  PMID: {paper.pmid}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              {paper.url && (
                <a
                  href={paper.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: '#6366f1',
                    color: '#ffffff',
                    padding: '0.55rem 0.95rem',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    borderRadius: '0.375rem',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    boxSizing: 'border-box',
                  }}
                >
                  <span>Consulta su PubMed</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </a>
              )}

              {doiHref && (
                <a
                  href={doiHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    color: '#38bdf8',
                    padding: '0.55rem 0.95rem',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    borderRadius: '0.375rem',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    boxSizing: 'border-box',
                  }}
                >
                  <span>Apri DOI</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </a>
              )}
            </div>
          </div>

          {/* Distretti Muscolari Target */}
          {hasMuscleTargets && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: 600 }}>
                Distretti target:
              </span>
              {paper.muscleTargets?.map((target) => (
                <span
                  key={target}
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.2rem 0.55rem',
                    borderRadius: '999px',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    color: '#cbd5e1',
                  }}
                >
                  {target}
                </span>
              ))}
            </div>
          )}

          {/* Abstract Completo */}
          <div id={descriptionId}>
            <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#cbd5e1', margin: '0 0 0.5rem 0', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Abstract dello Studio
            </h4>
            <div
              style={{
                background: '#080c16',
                border: '1px solid #1f293d',
                borderRadius: '0.5rem',
                padding: '1rem',
                fontSize: '0.875rem',
                color: '#cbd5e1',
                lineHeight: 1.65,
                overflowWrap: 'anywhere',
              }}
            >
              {paper.abstract}
            </div>
          </div>

          {/* Avviso Sola Lettura Tier 1 vs Sintesi Premium Tier 2+ */}
          {isTier1 ? (
            <div
              role="note"
              style={{
                background: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                borderRadius: '0.5rem',
                padding: '0.85rem 1rem',
                fontSize: '0.8rem',
                color: '#cbd5e1',
              }}
            >
              Modalità sola lettura (Piano Base) — Nessun download, modifica, scheda di sintesi avanzata o funzione AI.
            </div>
          ) : (
            <>
              <PremiumSynthesisCard
                source={paper}
                onOpenInStudyArea={onOpenInStudyArea}
              />

              {isTier3 && (
                <section
                  aria-label="Strumenti AI del club e sincronizzazione RAG"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.85rem',
                    background: 'rgba(15, 23, 42, 0.65)',
                    border: '1px solid rgba(99, 102, 241, 0.35)',
                    borderRadius: '0.65rem',
                    padding: '1rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.65rem',
                    }}
                  >
                    <h4
                      style={{
                        margin: 0,
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        color: '#c7d2fe',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      Strumenti AI del club e sincronizzazione RAG
                    </h4>
                    <OneClickRagSyncButton source={paper} />
                  </div>
                  <StudyChatbotPanel source={paper} />
                </section>
              )}

              {hasKeyFindings && (
                <div>
                  <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#38bdf8', margin: '0 0 0.45rem 0', textTransform: 'uppercase' }}>
                    Risultati Chiave (Sintesi)
                  </h4>
                  <ul style={{ margin: 0, paddingLeft: '1.2rem', color: '#cbd5e1', fontSize: '0.85rem', lineHeight: 1.55 }}>
                    {paper.keyFindings?.map((finding) => (
                      <li key={finding}>{finding}</li>
                    ))}
                  </ul>
                </div>
              )}

              {hasPracticalTakeaways && (
                <div>
                  <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#34d399', margin: '0 0 0.45rem 0', textTransform: 'uppercase' }}>
                    Applicazioni Pratiche
                  </h4>
                  <ul style={{ margin: 0, paddingLeft: '1.2rem', color: '#cbd5e1', fontSize: '0.85rem', lineHeight: 1.55 }}>
                    {paper.practicalTakeaways?.map((takeaway) => (
                      <li key={takeaway}>{takeaway}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
