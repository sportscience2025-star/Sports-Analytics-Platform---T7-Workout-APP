/**
 * src/features/catalog/WhyAndFixSection.tsx
 * Pannello dedicato ai Cue Biomeccanici ("Why & Fix") e agli errori esecutivi comuni.
 * Conforme a Regola 01 (zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import type { Exercise } from '../../types/exercise';

export const WHY_FIX_CARD_RADIUS = '0.5rem';

export interface WhyAndFixSectionProps {
  readonly exercise: Exercise;
}

/**
 * Sezione modulare "Why & Fix" con cue propriocettivi, criteri oggettivi di validita
 * e diagnosi strutturata degli errori comuni (Errore, Perche biomeccanico, Correzione).
 *
 * @param props - Oggetto esercizio completo di esecuzione ed errori comuni
 * @returns Sezione React accessibile con guida correttiva biomeccanica
 */
export const WhyAndFixSection: React.FC<WhyAndFixSectionProps> = ({ exercise }) => {
  const { execution, errors } = exercise;
  const cues = execution?.cues ?? [];
  const criteria = execution?.criteria ?? [];
  const contextNote = execution?.context;

  return (
    <section
      aria-label="Sezione Why and Fix e cue biomeccanici"
      style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
    >
      {contextNote && (
        <div
          style={{
            background: '#0f172a',
            border: '1px solid #1f293d',
            borderLeft: '4px solid #38bdf8',
            borderRadius: WHY_FIX_CARD_RADIUS,
            padding: '0.85rem 1rem',
            fontSize: '0.875rem',
            color: '#cbd5e1',
            lineHeight: 1.5,
          }}
        >
          <strong style={{ color: '#7dd3fc' }}>Contesto Esecutivo:</strong> {contextNote}
        </div>
      )}

      {cues.length > 0 && (
        <div
          style={{
            background: 'rgba(99, 102, 241, 0.08)',
            padding: '1rem',
            borderRadius: WHY_FIX_CARD_RADIUS,
            border: '1px solid rgba(99, 102, 241, 0.28)',
          }}
        >
          <h3
            style={{
              fontSize: '0.85rem',
              fontWeight: 700,
              color: '#818cf8',
              margin: '0 0 0.5rem 0',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Cue Tecnici Propriocettivi
          </h3>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#e0e7ff', fontSize: '0.875rem' }}>
            {cues.map((cue, idx) => (
              <li key={idx} style={{ marginBottom: '0.25rem', fontStyle: 'italic' }}>
                &quot;{cue}&quot;
              </li>
            ))}
          </ul>
        </div>
      )}

      {criteria.length > 0 && (
        <div
          style={{
            background: 'rgba(16, 185, 129, 0.08)',
            padding: '1rem',
            borderRadius: WHY_FIX_CARD_RADIUS,
            border: '1px solid rgba(16, 185, 129, 0.28)',
          }}
        >
          <h3
            style={{
              fontSize: '0.85rem',
              fontWeight: 700,
              color: '#34d399',
              margin: '0 0 0.5rem 0',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Criteri Oggettivi di Validita
          </h3>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#d1fae5', fontSize: '0.875rem' }}>
            {criteria.map((crit, idx) => (
              <li key={idx} style={{ marginBottom: '0.25rem' }}>
                {crit}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <h3
          style={{
            fontSize: '0.95rem',
            fontWeight: 700,
            color: '#f8fafc',
            margin: 0,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          Why &amp; Fix - Errori Comuni da Evitare
        </h3>

        {errors && errors.length > 0 ? (
          errors.map((err, idx) => (
            <article
              key={idx}
              style={{
                background: 'rgba(239, 68, 68, 0.06)',
                border: '1px solid rgba(239, 68, 68, 0.28)',
                borderRadius: WHY_FIX_CARD_RADIUS,
                padding: '0.9rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  color: '#f87171',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                <span>Errore Comune: {err.error}</span>
              </div>
              <div style={{ fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.45 }}>
                <strong style={{ color: '#fca5a5' }}>Perche Accade (Why):</strong> {err.why}
              </div>
              <div style={{ fontSize: '0.84rem', color: '#bbf7d0', lineHeight: 1.45 }}>
                <strong style={{ color: '#4ade80' }}>Correzione Tecnica (Fix):</strong> {err.fix}
              </div>
            </article>
          ))
        ) : (
          <div
            style={{
              background: '#0b0e14',
              border: '1px solid #1f293d',
              borderRadius: WHY_FIX_CARD_RADIUS,
              padding: '0.9rem',
              color: '#94a3b8',
              fontSize: '0.85rem',
            }}
          >
            Nessun errore specifico segnalato per questo esercizio; mantenere controllo posturale e ROM completo.
          </div>
        )}
      </div>
    </section>
  );
};
