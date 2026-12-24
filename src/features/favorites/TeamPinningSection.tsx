/**
 * src/features/favorites/TeamPinningSection.tsx
 * Bacheca prioritaria "In evidenza per squadra e staff" (Team Pinning).
 * Renderizza esclusivamente gli elementi restituiti dal server già filtrati per ruolo.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React from 'react';
import type {
  EnterpriseFavoriteDomain,
  EnterpriseFavoriteItem,
} from '../../services/api/enterprise-favorites-client';
import { SENSITIVITY_CLINICAL } from '../../types/tier';

const MIN_TOUCH_TARGET_PX = 44;

const DOMAIN_LABELS: Readonly<Record<EnterpriseFavoriteDomain, string>> = Object.freeze({
  video_4k: 'Video 4K',
  seasonal_program: 'Programma stagionale',
  data_analysis_readiness: 'Data Analisi e Readiness',
  scientific_source: 'Fonte scientifica',
  staff_rag_doc: 'Documento RAG',
  clinical_report: 'Referto sanitario',
});

export interface TeamPinningSectionProps {
  /** Elementi fissati in evidenza già filtrati a monte per ruolo. */
  readonly pinnedItems: readonly EnterpriseFavoriteItem[];
  /** Se il ruolo attivo può gestire il fissaggio. */
  readonly canManagePins: boolean;
  /** Callback apertura risorsa sorgente. */
  readonly onOpenItem: (item: EnterpriseFavoriteItem) => void;
  /** Callback rimozione fissaggio. */
  readonly onTogglePin: (item: EnterpriseFavoriteItem) => void;
}

/**
 * Sezione superiore della bacheca Team/Staff con gli elementi fissati come prioritari.
 */
export const TeamPinningSection: React.FC<TeamPinningSectionProps> = ({
  pinnedItems,
  canManagePins,
  onOpenItem,
  onTogglePin,
}) => {
  if (pinnedItems.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="In evidenza per squadra e staff"
      style={{
        background: 'rgba(99, 102, 241, 0.08)',
        border: '1px solid rgba(99, 102, 241, 0.34)',
        borderRadius: '0.75rem',
        padding: '1rem 1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.8rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#e0e7ff' }}>
          In evidenza per squadra e staff
        </h3>
        <span style={{ fontSize: '0.75rem', color: '#a5b4fc' }}>
          {pinnedItems.length} {pinnedItems.length === 1 ? 'elemento fissato' : 'elementi fissati'}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))',
          gap: '0.85rem',
        }}
      >
        {pinnedItems.map((item) => {
          const isClinical = item.sensitivityClass === SENSITIVITY_CLINICAL;
          return (
            <article
              key={item.bookmarkId}
              style={{
                background: '#0f172a',
                border: isClinical
                  ? '1px solid rgba(245, 158, 11, 0.45)'
                  : '1px solid rgba(148, 163, 184, 0.25)',
                borderRadius: '0.6rem',
                padding: '0.9rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: '#38bdf8' }}>
                    {DOMAIN_LABELS[item.domain]}
                  </span>
                  {isClinical && (
                    <span
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        padding: '0.1rem 0.45rem',
                        borderRadius: '999px',
                        background: 'rgba(245, 158, 11, 0.16)',
                        color: '#fbbf24',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                      }}
                    >
                      Area sanitaria
                    </span>
                  )}
                </div>
                <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#f8fafc', lineHeight: 1.35 }}>
                  {item.title}
                </h4>
                {item.subtitle && (
                  <p style={{ margin: 0, fontSize: '0.77rem', color: '#94a3b8', lineHeight: 1.4 }}>
                    {item.subtitle}
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                <button
                  type="button"
                  onClick={() => onOpenItem(item)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.4rem 0.85rem',
                    borderRadius: '0.45rem',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#e0f2fe',
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  Apri
                </button>
                {canManagePins && (
                  <button
                    type="button"
                    onClick={() => onTogglePin(item)}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.4rem 0.85rem',
                      borderRadius: '0.45rem',
                      border: '1px solid #334155',
                      background: 'transparent',
                      color: '#cbd5e1',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      boxSizing: 'border-box',
                    }}
                  >
                    Rimuovi fissaggio
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
