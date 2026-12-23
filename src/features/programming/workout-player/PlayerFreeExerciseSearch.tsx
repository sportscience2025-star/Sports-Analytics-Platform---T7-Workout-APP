/**
 * src/features/programming/workout-player/PlayerFreeExerciseSearch.tsx
 * Scopo: Barra di ricerca e aggiunta rapida esercizi dal catalogo locale in modalità Workout Libero.
 * Usato da: WorkoutPlayerView.tsx.
 * Dipende da: React, ../../../types/exercise, ui-state-utils.
 */

import React from 'react';
import type { Exercise } from '../../../types/exercise';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
} from '../../../components/common/ui-state-utils';

export interface PlayerFreeExerciseSearchProps {
  /** Query di ricerca corrente. */
  readonly searchQuery: string;
  /** Candidati filtrati dal catalogo esercizi. */
  readonly candidates: readonly Exercise[];
  /** Callback aggiornamento testo ricerca. */
  readonly onSearchChange: (value: string) => void;
  /** Callback aggiunta esercizio selezionato alla sessione attiva. */
  readonly onAddExercise: (catalogId: string) => void;
}

/**
 * Renderizza il box di ricerca rapida esercizi per aggiungere movimenti durante il Workout Libero.
 *
 * @param props - Query di ricerca, elenco candidati e callback di aggiunta
 * @returns Pannello JSX di ricerca esercizi
 */
export const PlayerFreeExerciseSearch: React.FC<PlayerFreeExerciseSearchProps> = ({
  searchQuery,
  candidates,
  onSearchChange,
  onAddExercise,
}) => {
  return (
    <div
      style={{
        padding: '1rem',
        borderRadius: '14px',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      <label
        htmlFor="t7-free-workout-add-ex"
        style={{ fontSize: '0.8rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}
      >
        Aggiungi esercizio al Workout Libero (dal catalogo locale 328 esercizi)
      </label>
      <input
        id="t7-free-workout-add-ex"
        type="search"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="Cerca esercizio (es. Squat, Panca, Plank)..."
        style={{
          width: '100%',
          boxSizing: 'border-box',
          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
          padding: '0.5rem 0.75rem',
          borderRadius: '8px',
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          backgroundColor: SURFACE_DARK_BG,
          color: TEXT_PRIMARY_CONTRAST,
          fontSize: '0.86rem',
        }}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
        {candidates.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            onClick={() => onAddExercise(candidate.id)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.35rem 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: ACCENT_CYAN,
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            + {candidate.name}
          </button>
        ))}
      </div>
    </div>
  );
};
