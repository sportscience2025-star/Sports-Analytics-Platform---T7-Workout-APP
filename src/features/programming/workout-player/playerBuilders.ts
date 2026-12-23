/**
 * src/features/programming/workout-player/playerBuilders.ts
 * Scopo: Costanti, tipi props e builder puri per inizializzare sessioni preset o libere del Workout Player.
 * Usato da: WorkoutPlayerView.tsx e sotto-componenti in workout-player/.
 * Dipende da: ../../../data/exercises, ../../../utils/metrology-guard, ../../home/home-mock-data, ../PrebuiltProgramsCatalog, ../PersonalRecordDetector.
 */

import { allExercises } from '../../../data/exercises';
import { sanitizeNumeric } from '../../../utils/metrology-guard';
import type { CertifiedT7Card, ShareableT7Summary } from '../../home/home-mock-data';
import type { PrebuiltProgramPreset } from '../PrebuiltProgramsCatalog';
import {
  DEFAULT_PRESCRIBED_ISOMETRIC_SEC,
  DEFAULT_PRESCRIBED_REPS,
  DEFAULT_REST_SECONDS,
  parsePrescribedRepsOrDuration,
  type ExerciseSetMode,
  type PlayerExerciseEntry,
  type PlayerSetEntry,
} from '../PersonalRecordDetector';

export const FREE_WORKOUT_PROGRAM_ID = 'free_workout_session';
export const FREE_WORKOUT_DEFAULT_TITLE = 'Workout Libero T7';
export const DEFAULT_FREE_WORKOUT_SETS = 3;
export const MAX_EXERCISE_SEARCH_RESULTS = 8;
export const SESSION_CLOCK_INTERVAL_MS = 1000;

export const DEFAULT_FREE_EXERCISE_IDS: readonly string[] = Object.freeze([
  'ch_b01',
  'bk_b01',
  'cli_03',
]);

export interface WorkoutPlayerViewProps {
  /** Scheda pre-confezionata opzionale da eseguire; se assente avvia Workout Libero. */
  readonly initialProgram?: PrebuiltProgramPreset | null;
  /** Titolo operativo opzionale (es. da scheda giornaliera o calendario). */
  readonly titleOverride?: string;
  /** True quando la sessione viene avviata in modalità Workout Libero. */
  readonly isFreeWorkout?: boolean;
  /** Etichetta contestuale per il pulsante di uscita dal Player. */
  readonly backButtonLabel?: string;
  /** Callback per uscire dal Workout Player verso la vista di origine. */
  readonly onExitPlayer: () => void;
  /** Callback opzionale notificata quando viene generata/salvata o condivisa una Card T7. */
  readonly onCardCompleted?: (card: CertifiedT7Card, sharedSummary?: ShareableT7Summary) => void;
}

/**
 * Converte una scheda pre-confezionata offline nella lista esercizi modificabile del Workout Player.
 *
 * @param program - Scheda pre-confezionata selezionata
 * @returns Array di `PlayerExerciseEntry` pronto per il tracking live
 */
export function buildInitialExercisesFromPreset(
  program: PrebuiltProgramPreset
): PlayerExerciseEntry[] {
  return program.exercises.map((presetEx) => {
    const parsed = parsePrescribedRepsOrDuration(presetEx.repsOrDuration, presetEx.equipment);
    const setCount = Math.max(1, Math.floor(sanitizeNumeric(presetEx.sets, 3)));
    const sets: PlayerSetEntry[] = Array.from({ length: setCount }, (_, idx) => ({
      setNumber: idx + 1,
      targetRepsLabel: parsed.displayLabel,
      actualReps: parsed.targetReps,
      isometricSec: parsed.targetIsometricSec,
      loadKg: parsed.mode === 'isometric' ? 0 : Math.max(0, sanitizeNumeric(presetEx.defaultLoadKg, 0)),
      completed: false,
      mode: parsed.mode,
    }));

    return {
      exerciseId: presetEx.exerciseId,
      exerciseName: presetEx.exerciseName,
      primaryMuscle: presetEx.primaryMuscle,
      equipment: presetEx.equipment,
      restSec: Math.max(15, Math.round(sanitizeNumeric(presetEx.restSec, DEFAULT_REST_SECONDS))),
      mode: parsed.mode,
      sets,
    };
  });
}

/**
 * Crea la selezione iniziale di esercizi per la modalità Workout Libero attingendo al catalogo locale.
 *
 * @returns Array iniziale di esercizi pronti per la sessione libera
 */
export function buildDefaultFreeWorkoutExercises(): PlayerExerciseEntry[] {
  const chosen = DEFAULT_FREE_EXERCISE_IDS.map((id) =>
    allExercises.find((ex) => ex.id === id)
  ).filter((ex): ex is NonNullable<typeof ex> => ex !== undefined);

  const fallbackPool = chosen.length > 0 ? chosen : allExercises.slice(0, 3);

  return fallbackPool.map((ex) => {
    const isCore = ex.primaryMuscle.toLowerCase().includes('addom') || ex.id === 'cli_03';
    const isBodyweight = ex.equipment.trim().toLowerCase() === 'corpo libero';
    const mode: ExerciseSetMode = isCore ? 'isometric' : isBodyweight ? 'bodyweight' : 'weighted';
    const sets: PlayerSetEntry[] = Array.from({ length: DEFAULT_FREE_WORKOUT_SETS }, (_, idx) => ({
      setNumber: idx + 1,
      targetRepsLabel:
        mode === 'isometric'
          ? `${DEFAULT_PRESCRIBED_ISOMETRIC_SEC} s`
          : String(DEFAULT_PRESCRIBED_REPS),
      actualReps: mode === 'isometric' ? 0 : DEFAULT_PRESCRIBED_REPS,
      isometricSec: mode === 'isometric' ? DEFAULT_PRESCRIBED_ISOMETRIC_SEC : 0,
      loadKg: mode === 'weighted' ? 20 : 0,
      completed: false,
      mode,
    }));

    return {
      exerciseId: ex.id,
      exerciseName: ex.name,
      primaryMuscle: ex.primaryMuscle,
      equipment: ex.equipment,
      restSec: DEFAULT_REST_SECONDS,
      mode,
      sets,
    };
  });
}

/**
 * Formatta i secondi trascorsi dall'avvio della sessione nel formato `HH:MM:SS` o `MM:SS`.
 *
 * @param elapsedSec - Secondi trascorsi
 * @returns Stringa temporale finita e leggibile
 */
export function formatElapsedClock(elapsedSec: number): string {
  const safe = Math.max(0, Math.floor(sanitizeNumeric(elapsedSec, 0)));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
