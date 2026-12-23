/**
 * src/features/programming/WorkoutPlayerView.tsx
 * Scopo: Facciata snella del Workout Player offline-first con stato, timer, PR live e UI delegati a ./workout-player/.
 * Usato da: ProgrammingView.tsx, index.ts, tests/workout-player-base.test.ts.
 * Dipende da: React, WorkoutRestTimer, CertifiedT7CardModal, ./workout-player/.
 */

import React from 'react';
import type { AppModuleId } from '../../types';
import { resolvePlayerBackLabel } from '../../routing';
import {
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { WorkoutRestTimer } from './WorkoutRestTimer';
import { CertifiedT7CardModal } from './CertifiedT7CardModal';
import {
  DEFAULT_FREE_WORKOUT_SETS,
  FREE_WORKOUT_DEFAULT_TITLE,
  FREE_WORKOUT_PROGRAM_ID,
  FREE_WORKOUT_SESSION_KEY,
  MAX_EXERCISE_SEARCH_RESULTS,
  PlayerExerciseCard,
  PlayerFreeExerciseSearch,
  PlayerKpiStrip,
  SESSION_CLOCK_INTERVAL_MS,
  buildDefaultFreeWorkoutExercises,
  buildInitialExercisesFromPreset,
  formatElapsedClock,
  useWorkoutPlayerSession,
  type WorkoutPlayerViewProps as BaseWorkoutPlayerViewProps,
} from './workout-player';

export interface WorkoutPlayerViewProps extends BaseWorkoutPlayerViewProps {
  /** Chiave di isolamento bozza derivata da `workoutId` quando presente, altrimenti `'free-workout'`. */
  readonly sessionKey?: string;
  /** Modulo di origine per adattare l'etichetta del pulsante Indietro. */
  readonly returnModule?: AppModuleId;
}

export {
  DEFAULT_FREE_WORKOUT_SETS,
  FREE_WORKOUT_DEFAULT_TITLE,
  FREE_WORKOUT_PROGRAM_ID,
  FREE_WORKOUT_SESSION_KEY,
  MAX_EXERCISE_SEARCH_RESULTS,
  SESSION_CLOCK_INTERVAL_MS,
  buildDefaultFreeWorkoutExercises,
  buildInitialExercisesFromPreset,
};

/**
 * Workout Player offline-first per sessioni guidate o libere:
 * spunta serie, input kg/reps/isometria senza NaN, timer recuperi,
 * PR Live Tracking, salvataggio locale e Card Certificata T7.
 *
 * @param props - Scheda iniziale, titolo opzionale, flag Workout Libero, chiave bozza, modulo di origine e callback uscita/completamento
 * @returns Interfaccia player da palestra ad alto contrasto
 */
export const WorkoutPlayerView: React.FC<WorkoutPlayerViewProps> = ({
  initialProgram = null,
  titleOverride,
  isFreeWorkout = initialProgram === null,
  sessionKey,
  returnModule,
  backButtonLabel,
  onExitPlayer,
  onCardCompleted,
}) => {
  const resolvedSessionKey =
    sessionKey?.trim() ||
    initialProgram?.id?.trim() ||
    FREE_WORKOUT_SESSION_KEY;
  const resolvedBackButtonLabel =
    backButtonLabel ?? resolvePlayerBackLabel(returnModule);

  const s = useWorkoutPlayerSession({
    initialProgram,
    titleOverride,
    isFreeWorkout,
    sessionKey: resolvedSessionKey,
    onCardCompleted,
  });

  return (
    <section
      aria-label="Workout Player Offline"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        padding: '1.25rem',
        maxWidth: '1280px',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      <header
        style={{
          padding: '1.15rem',
          borderRadius: '16px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: '#34d399' }}>
            Salvataggio Locale Offline-First Attivo • {s.resolvedAthleteName}
          </span>
          <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            {s.programTitle}
          </h2>
          <span style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST, fontVariantNumeric: 'tabular-nums' }}>
            Tempo trascorso: {formatElapsedClock(s.elapsedSec)}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onExitPlayer}
            onFocus={(e) => s.handleFocus('exit-player', e)}
            onBlur={s.handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 0.95rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              ...getCommonFocusStyle(s.focusedId === 'exit-player'),
            }}
          >
            {resolvedBackButtonLabel}
          </button>

          <button
            type="button"
            onClick={() => {
              void s.handleFinishSession();
            }}
            onFocus={(e) => s.handleFocus('finish-session', e)}
            onBlur={s.handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 1.15rem',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.5)',
              backgroundColor: ACCENT_INDIGO,
              color: '#FFFFFF',
              fontSize: '0.86rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(s.focusedId === 'finish-session'),
            }}
          >
            Termina Sessione &amp; Card T7
          </button>
        </div>
      </header>

      <PlayerKpiStrip
        liveMetrics={s.liveMetrics}
        detectedPrs={s.livePrDetection.detectedPrs}
        validationError={s.validationError}
      />

      <WorkoutRestTimer triggerStartSignal={s.timerSignal} />

      {isFreeWorkout && (
        <PlayerFreeExerciseSearch
          searchQuery={s.exerciseSearchQuery}
          candidates={s.freeSearchCandidates}
          onSearchChange={s.setExerciseSearchQuery}
          onAddExercise={s.handleAddFreeExercise}
        />
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {s.exercises.map((exercise, exIdx) => (
          <PlayerExerciseCard
            key={`${exercise.exerciseId}-${exIdx}`}
            exercise={exercise}
            exerciseIndex={exIdx}
            onSetNumericChange={s.handleSetNumericChange}
            onToggleSetCompleted={s.handleToggleSetCompleted}
            onAddSet={s.handleAddSetToExercise}
          />
        ))}
      </div>

      <CertifiedT7CardModal
        isOpen={s.isCardModalOpen}
        card={s.certifiedCard}
        session={s.completedSession}
        onClose={() => s.setIsCardModalOpen(false)}
        onSavePrivate={s.handleSaveCardPrivate}
        onShareToTogether={s.handleShareCardToTogether}
      />
    </section>
  );
};

export default WorkoutPlayerView;
