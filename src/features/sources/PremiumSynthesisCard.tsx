/**
 * src/features/sources/PremiumSynthesisCard.tsx
 * Visualizzatore strutturato delle Schede Tecniche di Sintesi copyright-safe (TASK-031 / FLOW-5B #11).
 * Presenta 5 sezioni standardizzate (Obiettivo, Campione e metodologia, Risultati chiave,
 * Applicazioni pratiche, Riferimenti e DOI) per professionisti e club.
 *
 * Conforme a Regola 01 (zero any, zero emoji), Regola 02 (costanti in MAIUSCOLO),
 * Regola 04 (rigore scientifico e tutela copyright) e Regola 11 (italiano pulito).
 */

import React, { useMemo, useState } from 'react';
import type { ScientificSourceRecord } from '../../types/sources';
import {
  buildCopyrightSafeSynthesis,
  type PremiumSynthesisRecord,
} from '../../services/api/pro-sources-client';

const MIN_TOUCH_TARGET_PX = 44;

type SynthesisTabId =
  | 'objective'
  | 'methodology'
  | 'findings'
  | 'takeaways'
  | 'references';

interface SynthesisTabDef {
  readonly id: SynthesisTabId;
  readonly label: string;
}

const SYNTHESIS_TABS: readonly SynthesisTabDef[] = Object.freeze([
  { id: 'objective', label: 'Obiettivo' },
  { id: 'methodology', label: 'Metodologia' },
  { id: 'findings', label: 'Risultati chiave' },
  { id: 'takeaways', label: 'Applicazioni pratiche' },
  { id: 'references', label: 'Riferimenti e DOI' },
]);

export interface PremiumSynthesisCardProps {
  /** Record scientifico sorgente usato per derivare la scheda di sintesi. */
  readonly source: ScientificSourceRecord;
  /** Eventuale scheda di sintesi già restituita dal server. */
  readonly synthesisOverride?: PremiumSynthesisRecord | null;
  /** Callback opzionale per aprire la pubblicazione nell'Area Studio locale. */
  readonly onOpenInStudyArea?: (source: ScientificSourceRecord) => void;
}

/**
 * Scheda di sintesi tecnica a 5 sezioni conforme al diritto d'autore.
 *
 * @param props - Studio scientifico, eventuale payload server e azione apertura Area Studio
 * @returns Componente React accessibile con tab navigabili e link DOI ufficiale
 */
export const PremiumSynthesisCard: React.FC<PremiumSynthesisCardProps> = ({
  source,
  synthesisOverride = null,
  onOpenInStudyArea,
}) => {
  const [activeTab, setActiveTab] = useState<SynthesisTabId>('objective');

  const synthesis = useMemo<PremiumSynthesisRecord>(
    () => synthesisOverride ?? buildCopyrightSafeSynthesis(source),
    [source, synthesisOverride]
  );

  const { structuredContent } = synthesis;

  return (
    <section
      aria-label="Scheda tecnica di sintesi"
      data-testid="premium-synthesis-card"
      style={{
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        borderRadius: '0.75rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione sintesi */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.6rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              padding: '0.22rem 0.6rem',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.16)',
              color: '#38bdf8',
              border: '1px solid rgba(56, 189, 248, 0.35)',
            }}
          >
            Scheda di sintesi
          </span>
          {structuredContent.verifiedByCommittee && (
            <span
              style={{
                fontSize: '0.72rem',
                color: '#34d399',
                fontWeight: 600,
              }}
            >
              Verificata dal comitato ({structuredContent.reviewDate})
            </span>
          )}
        </div>

        {onOpenInStudyArea && (
          <button
            type="button"
            onClick={() => onOpenInStudyArea(source)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(99, 102, 241, 0.45)',
              background: 'rgba(99, 102, 241, 0.16)',
              color: '#c7d2fe',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Apri nell&apos;Area Studio
          </button>
        )}
      </div>

      {/* Tab navigabili 5 sezioni */}
      <div
        role="tablist"
        aria-label="Sezioni scheda tecnica di sintesi"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.4rem',
        }}
      >
        {SYNTHESIS_TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '0.45rem',
                border: isSelected
                  ? '1px solid rgba(56, 189, 248, 0.6)'
                  : '1px solid rgba(148, 163, 184, 0.25)',
                background: isSelected
                  ? 'rgba(56, 189, 248, 0.18)'
                  : 'rgba(15, 23, 42, 0.6)',
                color: isSelected ? '#e0f2fe' : '#cbd5e1',
                fontSize: '0.8rem',
                fontWeight: isSelected ? 700 : 500,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Pannello attivo */}
      <div
        role="tabpanel"
        style={{
          background: '#080c16',
          border: '1px solid #1f293d',
          borderRadius: '0.5rem',
          padding: '0.9rem 1rem',
          color: '#cbd5e1',
          fontSize: '0.85rem',
          lineHeight: 1.6,
          overflowWrap: 'anywhere',
        }}
      >
        {activeTab === 'objective' && (
          <div>
            <h4 style={{ margin: '0 0 0.4rem', color: '#e2e8f0', fontSize: '0.88rem' }}>
              Obiettivo dello studio
            </h4>
            <p style={{ margin: 0 }}>{structuredContent.studyObjective}</p>
          </div>
        )}

        {activeTab === 'methodology' && (
          <div>
            <h4 style={{ margin: '0 0 0.4rem', color: '#e2e8f0', fontSize: '0.88rem' }}>
              Campione e metodologia
            </h4>
            <p style={{ margin: 0 }}>{structuredContent.sampleAndMethodology}</p>
          </div>
        )}

        {activeTab === 'findings' && (
          <div>
            <h4 style={{ margin: '0 0 0.4rem', color: '#38bdf8', fontSize: '0.88rem' }}>
              Risultati chiave
            </h4>
            <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
              {structuredContent.keyFindings.map((finding) => (
                <li key={finding} style={{ marginBottom: '0.3rem' }}>
                  {finding}
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeTab === 'takeaways' && (
          <div>
            <h4 style={{ margin: '0 0 0.4rem', color: '#34d399', fontSize: '0.88rem' }}>
              Applicazioni pratiche sul campo
            </h4>
            <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
              {structuredContent.practicalTakeaways.map((takeaway) => (
                <li key={takeaway} style={{ marginBottom: '0.3rem' }}>
                  {takeaway}
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeTab === 'references' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <h4 style={{ margin: 0, color: '#e2e8f0', fontSize: '0.88rem' }}>
              Riferimenti bibliografici e diritto d&apos;autore
            </h4>
            <p style={{ margin: 0 }}>
              <strong>{synthesis.authors}</strong> ({synthesis.publicationYear}).{' '}
              <em>{synthesis.journal}</em>.
            </p>
            {synthesis.pmid && (
              <p style={{ margin: 0, color: '#94a3b8' }}>PMID: {synthesis.pmid}</p>
            )}
            {synthesis.officialDoi && (
              <p style={{ margin: 0, color: '#94a3b8' }}>DOI: {synthesis.officialDoi}</p>
            )}
            {synthesis.officialDoiUrl && (
              <div>
                <a
                  href={synthesis.officialDoiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.4rem 0.85rem',
                    borderRadius: '0.45rem',
                    background: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    color: '#38bdf8',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    textDecoration: 'none',
                    boxSizing: 'border-box',
                  }}
                >
                  Apri pubblicazione ufficiale
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Nota tutela copyright */}
      <p style={{ margin: 0, fontSize: '0.75rem', color: '#94a3b8', lineHeight: 1.45 }}>
        {synthesis.copyrightNotice}
      </p>
    </section>
  );
};
