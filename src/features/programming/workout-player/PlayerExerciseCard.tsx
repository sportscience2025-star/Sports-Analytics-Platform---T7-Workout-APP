/**
 * src/features/programming/workout-player/PlayerExerciseCard.tsx
 * Scopo: Card di tracciamento serie di un singolo esercizio nel Workout Player con input numerici e spunta completamento.
 * Usato da: WorkoutPlayerView.tsx.
 * Dipende da: React, ../../../utils/number-format, ui-state-utils, ../PersonalRecordDetector.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  sanitizeDisplayText,
} from '../../../components/common/ui-state-utils';
import { formatLoad, NARROW_NO_BREAK_SPACE } from '../../../utils/number-format';
import {
  MAX_ISOMETRIC_SEC,
  MAX_SET_LOAD_KG,
  MAX_SET_REPS,
  computeSetTonnageKg,
  type PlayerExerciseEntry,
} from '../PersonalRecordDetector';

export interface PlayerExerciseCardProps {
  /** Dati dell'esercizio e delle sue serie. */
  readonly exercise: PlayerExerciseEntry;
  /** Indice dell'esercizio nella lista di sessione. */
  readonly exerciseIndex: number;
  /** Callback variazione carico, ripetizioni o secondi isometrici di una serie. */
  readonly onSetNumericChange: (
    exerciseIndex: number,
    setIndex: number,
    field: 'loadKg' | 'actualReps' | 'isometricSec',
    rawValue: string
  ) => void;
  /** Callback spunta completamento di una serie. */
  readonly onToggleSetCompleted: (exerciseIndex: number, setIndex: number) => void;
  /** Callback aggiunta di una nuova serie in coda all'esercizio. */
  readonly onAddSet: (exerciseIndex: number) => void;
}

/**
 * Renderizza la card interattiva di un esercizio con subtotale tonnellaggio, righe serie e pulsante aggiungi serie.
 *
 * @param props - Esercizio, indice e callback di interazione sulle serie
 * @returns Elemento `<article>` JSX dell'esercizio
 */
export const PlayerExerciseCard: React.FC<PlayerExerciseCardProps> = ({
  exercise,
  exerciseIndex,
  onSetNumericChange,
  onToggleSetCompleted,
  onAddSet,
}) => {
  const exerciseTonnage = exercise.sets.reduce(
    (sum, set) => sum + computeSetTonnageKg(set),
    0
  );

  return (
    <article
      style={{
        padding: '1.1rem',
        borderRadius: '16px',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div>
          <h3
            style={{
              margin: 0,
              fontSize: '1.02rem',
              fontWeight: 800,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {sanitizeDisplayText(exercise.exerciseName, 'Esercizio')}
          </h3>
          <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            {exercise.primaryMuscle} • {exercise.equipment} • Recupero {exercise.restSec}
            {NARROW_NO_BREAK_SPACE}s
          </span>
        </div>

        <span
          style={{
            fontSize: '0.84rem',
            fontWeight: 700,
            color: ACCENT_CYAN,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          Subtotale: {formatLoad(exerciseTonnage)}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {exercise.sets.map((set, setIdx) => {
          const isIso = set.mode === 'isometric';
          const setCheckboxId = `set-check-${exerciseIndex}-${setIdx}`;
          const loadInputId = `set-load-${exerciseIndex}-${setIdx}`;
          const repInputId = `set-reps-${exerciseIndex}-${setIdx}`;

          return (
            <div
              key={`${exercise.exerciseId}-set-${set.setNumber}`}
              className="t7-player-set-row"
              style={{
                padding: '0.6rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: set.completed
                  ? 'rgba(16, 185, 129, 0.1)'
                  : SURFACE_SUBTLE_BG,
                border: set.completed
                  ? '1px solid rgba(16, 185, 129, 0.35)'
                  : `1px solid ${SURFACE_BORDER_SUBTLE}`,
              }}
            >
              <span
                className="t7-player-set-label"
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                Serie {set.setNumber}
              </span>

              <div className="t7-player-set-field" style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 }}>
                <label
                  htmlFor={loadInputId}
                  style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}
                >
                  {isIso ? 'Zavorra (kg)' : 'Carico (kg)'}
                </label>
                <input
                  id={loadInputId}
                  type="number"
                  min={0}
                  max={MAX_SET_LOAD_KG}
                  step={0.5}
                  disabled={isIso}
                  value={isIso ? 0 : set.loadKg}
                  onChange={(e) =>
                    onSetNumericChange(exerciseIndex, setIdx, 'loadKg', e.target.value)
                  }
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.35rem 0.55rem',
                    borderRadius: '8px',
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: SURFACE_DARK_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.86rem',
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div className="t7-player-set-field" style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 }}>
                <label
                  htmlFor={repInputId}
                  style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}
                >
                  {isIso ? 'Tenuta (s)' : `Reps (${set.targetRepsLabel})`}
                </label>
                <input
                  id={repInputId}
                  type="number"
                  min={0}
                  max={isIso ? MAX_ISOMETRIC_SEC : MAX_SET_REPS}
                  step={1}
                  value={isIso ? set.isometricSec : set.actualReps}
                  onChange={(e) =>
                    onSetNumericChange(
                      exerciseIndex,
                      setIdx,
                      isIso ? 'isometricSec' : 'actualReps',
                      e.target.value
                    )
                  }
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.35rem 0.55rem',
                    borderRadius: '8px',
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: SURFACE_DARK_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.86rem',
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <label
                htmlFor={setCheckboxId}
                className="t7-player-set-check"
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 0.7rem',
                  borderRadius: '8px',
                  border: set.completed
                    ? '1px solid rgba(52, 211, 153, 0.7)'
                    : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: set.completed
                    ? 'rgba(52, 211, 153, 0.2)'
                    : SURFACE_DARK_BG,
                  color: set.completed ? '#6ee7b7' : TEXT_PRIMARY_CONTRAST,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <input
                  id={setCheckboxId}
                  type="checkbox"
                  checked={set.completed}
                  onChange={() => onToggleSetCompleted(exerciseIndex, setIdx)}
                  style={{ width: '18px', height: '18px', accentColor: '#34d399' }}
                />
                <span>{set.completed ? 'Fatta' : 'Spunta'}</span>
              </label>
            </div>
          );
        })}
      </div>

      <div>
        <button
          type="button"
          onClick={() => onAddSet(exerciseIndex)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.4rem 0.85rem',
            borderRadius: '8px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_SUBTLE_BG,
            color: TEXT_SECONDARY_CONTRAST,
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          + Aggiungi Serie
        </button>
      </div>
    </article>
  );
};
