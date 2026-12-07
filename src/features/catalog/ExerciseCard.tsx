/**
 * src/features/catalog/ExerciseCard.tsx
 * Card reattiva per il catalogo esercizi (Cockpit Dark Theme).
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari).
 * - Regola 02: Costanti descrittive, nessun numero magico.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React from 'react';
import type { Exercise } from '../../types/exercise';

const MAX_SECONDARY_MUSCLES_PREVIEW = 3;

export interface ExerciseCautionIndicator {
  readonly flagged: boolean;
  readonly severity: 'high' | 'moderate' | 'medium';
  readonly reason: string;
}

export interface ExerciseCardProps {
  exercise: Exercise;
  isFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
  onOpenDetailModal?: (exercise: Exercise) => void;
  caution?: ExerciseCautionIndicator;
}

/**
 * Restituisce lo stile calibrato per l'unico badge semantico della card (qualita neuromuscolare).
 * Quando la card ha un'allerta clinica attiva, restituisce uno stile monocromatico neutro
 * per rispettare il vincolo di massimo un badge semantico per card.
 *
 * @param quality - Qualita neuromuscolare dell'esercizio
 * @param isMutedByAlert - True se la card espone gia un banner/stato di allerta prioritario
 * @returns Oggetto stile CSS React
 */
function getQualitySemanticStyle(quality?: string, isMutedByAlert: boolean = false): React.CSSProperties {
  if (isMutedByAlert) {
    return {
      background: 'var(--t7-bg-surface-2, #171B23)',
      color: 'var(--t7-text-secondary, #A3ADBD)',
      border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
    };
  }
  const q = (quality || '').toLowerCase().trim();
  switch (q) {
    case 'forza':
      return {
        background: 'rgba(240, 180, 41, 0.10)',
        color: '#F0B429',
        border: '1px solid rgba(240, 180, 41, 0.28)',
      };
    case 'ipertrofia':
      return {
        background: 'rgba(94, 106, 210, 0.14)',
        color: '#9BA5F5',
        border: '1px solid rgba(94, 106, 210, 0.30)',
      };
    case 'potenza':
      return {
        background: 'rgba(56, 189, 248, 0.12)',
        color: '#38BDF8',
        border: '1px solid rgba(56, 189, 248, 0.28)',
      };
    case 'stabilita':
    case 'stabilità':
    case 'resistenza':
      return {
        background: 'rgba(22, 199, 132, 0.12)',
        color: '#16C784',
        border: '1px solid rgba(22, 199, 132, 0.28)',
      };
    default:
      return {
        background: 'var(--t7-bg-surface-2, #171B23)',
        color: 'var(--t7-text-secondary, #A3ADBD)',
        border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
      };
  }
}

/**
 * Card esercizio per la griglia responsive del catalogo (Linear + WHOOP Dark-First).
 */
export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  exercise,
  isFavorite = false,
  onToggleFavorite,
  onOpenDetailModal,
  caution,
}) => {
  const quality = exercise.quality || 'N/A';
  const qualityClass = quality ? `quality-${quality.toLowerCase()}` : 'secondary';
  const hasCaution = Boolean(caution?.flagged);
  const cautionClass = hasCaution
    ? caution?.severity === 'high'
      ? ' exercise-card--caution-high'
      : ' exercise-card--caution-medium'
    : '';
  const secMuscles = Array.isArray(exercise.secondaryMuscles)
    ? exercise.secondaryMuscles.slice(0, MAX_SECONDARY_MUSCLES_PREVIEW)
    : [];

  const qualityStyle = getQualitySemanticStyle(quality, hasCaution);

  return (
    <article
      className={`exercise-card animate-fade-in-up${cautionClass}`}
      onClick={() => onOpenDetailModal?.(exercise)}
      style={{ cursor: 'pointer' }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', minWidth: 0 }}>
        {/* Slot strutturale integrato per eventuale allerta clinica (mantiene allineamento griglia) */}
        {hasCaution && caution && (
          <div
            role="note"
            className={`t7-card-caution-strip ${
              caution.severity === 'high' ? 't7-card-caution-strip--high' : 't7-card-caution-strip--medium'
            }`}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flexShrink: 0, marginTop: '1px' }}
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span>{caution.reason}</span>
          </div>
        )}

        {/* Header Card: Max 1 badge semantico (Qualita) + pulsante Preferiti */}
        <div
          className="card-header"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: 0,
            paddingRight: 0,
          }}
        >
          <span
            className={`tag ${qualityClass}`}
            style={{
              fontSize: '0.68rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              padding: '0.2rem 0.55rem',
              borderRadius: 'var(--t7-radius-sm, 6px)',
              lineHeight: 1.2,
              ...qualityStyle,
            }}
          >
            {quality}
          </span>

          <button
            type="button"
            className={`favorite-btn ${isFavorite ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite?.(exercise.id);
            }}
            aria-label={isFavorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
            title={isFavorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              minWidth: '36px',
              minHeight: '36px',
              padding: '0.35rem',
              borderRadius: 'var(--t7-radius-sm, 6px)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isFavorite ? 'var(--t7-status-critical, #F04438)' : 'var(--t7-text-muted, #7A8599)',
              transition: 'color 0.15s ease, background 0.15s ease',
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill={isFavorite ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          </button>
        </div>

        {/* Body Card: Titolo, Distretto primario + Metadati tipografici neutri separati da · */}
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', minWidth: 0 }}>
          <h3
            style={{
              fontSize: '1.05rem',
              fontWeight: 600,
              color: 'var(--t7-text-primary, #F3F5F7)',
              margin: 0,
              lineHeight: 1.3,
            }}
          >
            {exercise.name}
          </h3>
          <p
            className="muscle-target"
            style={{
              fontSize: '0.82rem',
              fontWeight: 600,
              color: 'var(--t7-text-secondary, #A3ADBD)',
              margin: 0,
            }}
          >
            {exercise.primaryMuscle}
          </p>
          <p
            style={{
              fontSize: '0.75rem',
              fontWeight: 500,
              color: 'var(--t7-text-muted, #7A8599)',
              margin: 0,
              lineHeight: 1.35,
            }}
          >
            {exercise.type} &middot; {exercise.level}
          </p>

          {secMuscles.length > 0 && (
            <div className="sec-muscles-wrap" style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
              {secMuscles.map((m) => (
                <span
                  key={m}
                  className="sec-muscle-pill"
                  style={{
                    fontSize: '0.7rem',
                    background: 'var(--t7-bg-surface-2, #171B23)',
                    color: 'var(--t7-text-muted, #7A8599)',
                    border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                    padding: '0.12rem 0.45rem',
                    borderRadius: '4px',
                    lineHeight: 1.25,
                  }}
                >
                  {m}
                </span>
              ))}
            </div>
          )}

          <p
            className="description"
            style={{
              fontSize: '0.82rem',
              color: 'var(--t7-text-secondary, #A3ADBD)',
              lineHeight: '1.45',
              margin: '0.35rem 0 0 0',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {exercise.description}
          </p>
        </div>
      </div>

      {/* Actions Footer: Attrezzatura tipografica neutra e Pulsante Scheda lineare */}
      <div
        className="card-actions"
        style={{
          marginTop: 'auto',
          paddingTop: '0.75rem',
          borderTop: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
        }}
      >
        <span
          style={{
            fontSize: '0.76rem',
            color: 'var(--t7-text-muted, #7A8599)',
            fontWeight: 500,
          }}
        >
          {exercise.equipment}
        </span>

        <button
          type="button"
          className="t7-card-action-btn"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetailModal?.(exercise);
          }}
          title="Vedi dettagli esercizio"
        >
          <span>Scheda</span>
          <svg
            className="action-arrow"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </button>
      </div>
    </article>
  );
};
