/**
 * src/components/wizard/WizardSessionCard.tsx
 * Scopo: Card della singola seduta con riscaldamento, esercizi principali (6 box metrici + menu contestuale) e defaticamento.
 * Usato da: WorkoutWizardView.tsx.
 * Dipende da: React, ../../types/program, ./ExerciseContextMenu, ./wizardConstants.
 */

import React from 'react';
import type { FormattedExercise, WorkoutSession } from '../../types/program';
import { ExerciseContextMenu } from './ExerciseContextMenu';
import {
  DEFAULT_ESTIMATED_MIN,
  HIGH_RPE_CAUTION_THRESHOLD,
  type SwapTargetState,
} from './wizardConstants';

const SESSION_ID_SLUG_REGEX = /[^a-z0-9]+/gi;
const MIN_TOUCH_TARGET_PX = 44;

/**
 * Genera un identificativo deterministico della seduta del Wizard per isolare la bozza nel Player.
 *
 * @param phaseIndex Indice fase (1-based)
 * @param dayName Nome del giorno/seduta
 * @returns Chiave sessione sanitizzata (es. `wizard-p1-giorno-a`)
 */
function buildWizardSessionId(phaseIndex: number, dayName: string): string {
  const slug = dayName
    .trim()
    .toLowerCase()
    .replace(SESSION_ID_SLUG_REGEX, '-')
    .replace(/^-+|-+$/g, '');
  return `wizard-p${phaseIndex}-${slug || 'seduta'}`;
}

export interface WizardSessionCardProps {
  /** Indice della fase di appartenenza (1-based). */
  readonly phaseIndex: number;
  /** Seduta di allenamento da renderizzare. */
  readonly session: WorkoutSession;
  /** Callback modifica parametri di un esercizio. */
  readonly onEditExercise: (
    phaseIndex: number,
    sessionDay: string,
    exerciseIndex: number,
    updated: Partial<FormattedExercise>
  ) => void;
  /** Callback apertura modale sostituzione esercizio. */
  readonly onRequestSwap: (target: SwapTargetState) => void;
  /** Callback rimozione esercizio con possibilità di annullamento. */
  readonly onDeleteExercise: (
    phaseIndex: number,
    sessionDay: string,
    exerciseIndex: number,
    exercise: FormattedExercise
  ) => void;
  /** Callback opzionale per avviare la seduta pianificata direttamente nel Workout Player. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[],
    sessionId: string
  ) => void;
  /** Callback opzionale per aprire la scheda tecnica e il modello 3D di un esercizio. */
  readonly onOpenExerciseModal?: (exercise: FormattedExercise) => void;
}

/**
 * Formatta l'etichetta di carico della card esercizio preservando lo zero esplicito (es. 0% o 0kg).
 *
 * @param loadPct1RM - Carico percentuale su 1RM (può essere 0)
 * @param loadKg - Carico assoluto in chilogrammi (può essere 0)
 * @returns Stringa formattata (`0%`, `75%`, `60kg`) oppure `'Auto'` se assente
 */
function formatExerciseLoadLabel(
  loadPct1RM: number | undefined,
  loadKg: number | undefined
): string {
  if (loadPct1RM !== null && loadPct1RM !== undefined && Number.isFinite(loadPct1RM)) {
    return `${loadPct1RM}%`;
  }
  if (loadKg !== null && loadKg !== undefined && Number.isFinite(loadKg)) {
    return `${loadKg}kg`;
  }
  return 'Auto';
}

/**
 * Renderizza una card seduta completa con warm-up, lista esercizi con 6 box metrici e defaticamento.
 *
 * @param props - Fase, dati seduta e callback di modifica/sostituzione/rimozione
 * @returns Card JSX della singola seduta di allenamento
 */
export const WizardSessionCard: React.FC<WizardSessionCardProps> = ({
  phaseIndex,
  session,
  onEditExercise,
  onRequestSwap,
  onDeleteExercise,
  onLaunchSessionInPlayer,
  onOpenExerciseModal,
}) => {
  const sessionTitle = session.focus
    ? `${session.dayName} — ${session.focus}`
    : session.dayName;
  const sessionId = buildWizardSessionId(phaseIndex, session.dayName);

  return (
    <div
      style={{
        background: 'var(--t7-bg-surface-1, #11141A)',
        border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
        borderRadius: 'var(--t7-radius-md, 10px)',
        padding: '1.1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          borderBottom: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
          paddingBottom: '0.65rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <strong style={{ fontSize: '1rem', color: 'var(--t7-text-primary, #F3F5F7)' }}>
            {session.dayName}
          </strong>
          <span
            style={{
              display: 'block',
              fontSize: '0.75rem',
              color: 'var(--t7-text-secondary, #A3ADBD)',
              textTransform: 'uppercase',
              fontWeight: 600,
              letterSpacing: '0.06em',
              marginTop: '0.15rem',
            }}
          >
            {session.focus}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flexShrink: 0 }}>
          <span
            className="t7-tabular"
            style={{
              fontSize: '0.75rem',
              color: 'var(--t7-text-secondary, #A3ADBD)',
              background: 'var(--t7-bg-surface-2, #171B23)',
              border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
              padding: '0.2rem 0.5rem',
              borderRadius: 'var(--t7-radius-sm, 6px)',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            ~{session.estimatedDurationMin || DEFAULT_ESTIMATED_MIN} min
          </span>
          {onLaunchSessionInPlayer && session.exercises.length > 0 && (
            <button
              type="button"
              onClick={() => onLaunchSessionInPlayer(sessionTitle, session.exercises, sessionId)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '8px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: 'var(--t7-accent-action, #5E6AD2)',
                color: '#FFFFFF',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Avvia nel Player
            </button>
          )}
        </div>
      </div>

      {session.warmup && session.warmup.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
          <h5
            style={{
              fontSize: '0.7rem',
              textTransform: 'uppercase',
              color: 'var(--t7-text-muted, #7A8599)',
              letterSpacing: '0.08em',
              margin: '0 0 0.25rem 0',
              borderLeft: '2px solid var(--t7-status-caution, #F0B429)',
              paddingLeft: '0.45rem',
              fontWeight: 700,
            }}
          >
            Warm-Up (Riscaldamento)
          </h5>
          {session.warmup.map((w, wIdx) => (
            <div
              key={wIdx}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.45rem 0.65rem',
                background: 'var(--t7-bg-surface-2, #171B23)',
                borderRadius: 'var(--t7-radius-sm, 6px)',
                border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                fontSize: '0.8rem',
              }}
            >
              <span style={{ color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 500 }}>{w.name}</span>
              <span className="t7-tabular" style={{ color: 'var(--t7-text-secondary, #A3ADBD)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                {w.sets} x {w.reps}
              </span>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', minWidth: 0 }}>
        <h5
          style={{
            fontSize: '0.7rem',
            textTransform: 'uppercase',
            color: 'var(--t7-text-muted, #7A8599)',
            letterSpacing: '0.08em',
            margin: '0 0 0.15rem 0',
            borderLeft: '2px solid var(--t7-accent-action, #5E6AD2)',
            paddingLeft: '0.45rem',
            fontWeight: 700,
          }}
        >
          Allenamento Principale
        </h5>

        {session.exercises.map((ex, eIdx) => {
          const isClinical =
            ex.category === 'Clinical' ||
            (ex.notes && ex.notes.toLowerCase().includes('adatt'));
          const numericRpe = Number(ex.rpe);
          const isHighRpe =
            Number.isFinite(numericRpe) && numericRpe >= HIGH_RPE_CAUTION_THRESHOLD;

          return (
            <div
              key={`${ex.id}-${eIdx}`}
              className={isClinical ? 't7-workout-card t7-workout-card--clinical' : 't7-workout-card'}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', minWidth: 0 }}>
                  <span className="t7-tabular" style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--t7-text-muted, #7A8599)' }}>
                    #{eIdx + 1}
                  </span>
                  {onOpenExerciseModal ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenExerciseModal(ex)}
                        title="Apri scheda tecnica e modello 3D"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: '0.25rem 0',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          fontSize: '0.94rem',
                          fontWeight: 700,
                          color: 'var(--t7-text-primary, #F3F5F7)',
                          lineHeight: 1.3,
                          textAlign: 'left',
                          textDecoration: 'underline',
                          textDecorationColor: 'rgba(56, 189, 248, 0.45)',
                          textUnderlineOffset: '3px',
                          cursor: 'pointer',
                        }}
                      >
                        {ex.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenExerciseModal(ex)}
                        aria-label={`Apri Scheda 3D per ${ex.name}`}
                        style={{
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0.25rem 0.6rem',
                          borderRadius: '6px',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          background: 'rgba(56, 189, 248, 0.12)',
                          color: '#38bdf8',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                        }}
                      >
                        Scheda 3D
                      </button>
                    </>
                  ) : (
                    <strong style={{ fontSize: '0.94rem', color: 'var(--t7-text-primary, #F3F5F7)', lineHeight: 1.3 }}>
                      {ex.name}
                    </strong>
                  )}
                  {isClinical && (
                    <span
                      style={{
                        background: 'var(--t7-status-caution-bg, rgba(240, 180, 41, 0.12))',
                        border: '1px solid rgba(240, 180, 41, 0.35)',
                        color: 'var(--t7-status-caution, #F0B429)',
                        fontSize: '0.68rem',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontWeight: 600,
                        letterSpacing: '0.03em',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" />
                        <line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                      <span>Clinico / Adattato</span>
                    </span>
                  )}
                </div>

                <ExerciseContextMenu
                  exercise={ex}
                  onEdit={(updated) =>
                    onEditExercise(phaseIndex, session.dayName, eIdx, updated)
                  }
                  onSwap={() =>
                    onRequestSwap({
                      phaseIndex,
                      sessionDay: session.dayName,
                      exerciseIndex: eIdx,
                      exerciseName: ex.name,
                      primaryMuscle: ex.exerciseRef?.primaryMuscle,
                    })
                  }
                  onDelete={() =>
                    onDeleteExercise(phaseIndex, session.dayName, eIdx, ex)
                  }
                />
              </div>

              <div className="t7-workout-metrics-grid">
                <div className="t7-metric-cell">
                  <span className="t7-metric-label">SERIE</span>
                  <span className="t7-metric-value">{ex.sets}</span>
                </div>

                <div className="t7-metric-cell">
                  <span className="t7-metric-label">REPS</span>
                  <span className="t7-metric-value">{ex.reps}</span>
                </div>

                <div className="t7-metric-cell">
                  <span className="t7-metric-label">REST</span>
                  <span className="t7-metric-value">{ex.restSec}s</span>
                </div>

                <div className="t7-metric-cell">
                  <span className="t7-metric-label">RPE</span>
                  <span
                    className="t7-metric-value"
                    style={{
                      color: isHighRpe
                        ? 'var(--t7-status-caution, #F0B429)'
                        : 'var(--t7-text-primary, #F3F5F7)',
                    }}
                  >
                    {ex.rpe}
                  </span>
                </div>

                <div className="t7-metric-cell">
                  <span className="t7-metric-label">TEMPO</span>
                  <span className="t7-metric-value">{ex.tempo}</span>
                </div>

                <div className="t7-metric-cell">
                  <span className="t7-metric-label">CARICO</span>
                  <span
                    className="t7-metric-value"
                    style={{ color: 'var(--t7-status-optimal, #16C784)' }}
                  >
                    {formatExerciseLoadLabel(ex.loadPct1RM, ex.loadKg)}
                  </span>
                </div>
              </div>

              {ex.notes && (
                <div className="t7-coach-note">
                  <strong style={{ color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 600 }}>
                    Note Coach:
                  </strong>{' '}
                  {ex.notes}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {session.cooldown && session.cooldown.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
          <h5
            style={{
              fontSize: '0.7rem',
              textTransform: 'uppercase',
              color: 'var(--t7-text-muted, #7A8599)',
              letterSpacing: '0.08em',
              margin: '0 0 0.25rem 0',
              borderLeft: '2px solid var(--t7-status-optimal, #16C784)',
              paddingLeft: '0.45rem',
              fontWeight: 700,
            }}
          >
            Defaticamento &amp; Cardio
          </h5>
          {session.cooldown.map((c, cIdx) => (
            <div
              key={cIdx}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.45rem 0.65rem',
                background: 'var(--t7-bg-surface-2, #171B23)',
                borderRadius: 'var(--t7-radius-sm, 6px)',
                border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                fontSize: '0.8rem',
              }}
            >
              <span style={{ color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 500 }}>{c.name}</span>
              <span className="t7-tabular" style={{ color: 'var(--t7-status-optimal, #16C784)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                {c.sets} serie · {c.reps}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
