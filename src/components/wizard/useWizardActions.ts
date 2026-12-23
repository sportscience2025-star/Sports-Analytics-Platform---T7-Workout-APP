/**
 * src/components/wizard/useWizardActions.ts
 * Scopo: Hook dedicato alle azioni di modifica, rimozione con annullamento temporizzato e sostituzione sicura degli esercizi.
 * Usato da: WorkoutWizardView.tsx.
 * Dipende da: React, ../../types/exercise, ../../types/program, ./wizardConstants.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import type { Exercise } from '../../types/exercise';
import type { FormattedExercise, WorkoutProgram } from '../../types/program';
import {
  TOAST_TIMEOUT_MS,
  type DeletedItem,
  type SwapTargetState,
} from './wizardConstants';

export interface UseWizardActionsParams {
  /** Programma corrente generato dal wizard. */
  readonly program: WorkoutProgram | null;
  /** Insieme normalizzato degli ID esercizio esclusi dalla valutazione clinica. */
  readonly excludedExerciseIds: ReadonlySet<string>;
  /** Funzione di aggiornamento immutabile dello stato programma. */
  readonly updateProgram: (
    updater: (prev: WorkoutProgram | null) => WorkoutProgram | null
  ) => void;
}

/**
 * Gestisce eliminazione con Undo Toast (con cleanup del timer allo smontaggio),
 * modifica parametri e sostituzione esercizi con blocco per elementi esclusi.
 *
 * @param params - Programma corrente, esclusioni cliniche e updater
 * @returns Stato e handler per le operazioni sugli esercizi della scheda
 */
export function useWizardActions({
  program,
  excludedExerciseIds,
  updateProgram,
}: UseWizardActionsParams) {
  const [swapTarget, setSwapTarget] = useState<SwapTargetState | null>(null);
  const [swapBlockedError, setSwapBlockedError] = useState<string | null>(null);
  const [deletedItem, setDeletedItem] = useState<DeletedItem | null>(null);
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rilascia il timer del toast di annullamento allo smontaggio del componente
  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current !== null) {
        clearTimeout(undoTimeoutRef.current);
        undoTimeoutRef.current = null;
      }
    };
  }, []);

  /**
   * Rimuove un esercizio dalla seduta e avvia il toast di annullamento con scadenza.
   */
  const handleDeleteExercise = useCallback(
    (
      phaseIndex: number,
      sessionDay: string,
      exerciseIndex: number,
      exercise: FormattedExercise
    ) => {
      if (!program) return;
      if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);

      setDeletedItem({ phaseIndex, sessionDay, exerciseIndex, exercise });

      updateProgram((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          phases: prev.phases.map((p) => {
            if (p.phaseIndex !== phaseIndex) return p;
            return {
              ...p,
              sessions: p.sessions.map((s) => {
                if (s.dayName !== sessionDay) return s;
                return {
                  ...s,
                  exercises: s.exercises.filter((_, idx) => idx !== exerciseIndex),
                };
              }),
            };
          }),
        };
      });

      undoTimeoutRef.current = setTimeout(() => {
        undoTimeoutRef.current = null;
        setDeletedItem(null);
      }, TOAST_TIMEOUT_MS);
    },
    [program, updateProgram]
  );

  /**
   * Ripristina l'ultimo esercizio rimosso nella sua posizione originale.
   */
  const handleUndoDelete = useCallback(() => {
    if (!deletedItem || !program) return;
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);

    const { phaseIndex, sessionDay, exerciseIndex, exercise } = deletedItem;

    updateProgram((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        phases: prev.phases.map((p) => {
          if (p.phaseIndex !== phaseIndex) return p;
          return {
            ...p,
            sessions: p.sessions.map((s) => {
              if (s.dayName !== sessionDay) return s;
              const newExs = [...s.exercises];
              newExs.splice(exerciseIndex, 0, exercise);
              return { ...s, exercises: newExs };
            }),
          };
        }),
      };
    });

    setDeletedItem(null);
  }, [deletedItem, program, updateProgram]);

  /**
   * Aggiorna i parametri di un singolo esercizio all'interno della seduta indicata.
   */
  const handleEditExercise = useCallback(
    (
      phaseIndex: number,
      sessionDay: string,
      exerciseIndex: number,
      updated: Partial<FormattedExercise>
    ) => {
      updateProgram((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          phases: prev.phases.map((p) => {
            if (p.phaseIndex !== phaseIndex) return p;
            return {
              ...p,
              sessions: p.sessions.map((s) => {
                if (s.dayName !== sessionDay) return s;
                return {
                  ...s,
                  exercises: s.exercises.map((ex, idx) =>
                    idx !== exerciseIndex ? ex : { ...ex, ...updated }
                  ),
                };
              }),
            };
          }),
        };
      });
    },
    [updateProgram]
  );

  /**
   * Sostituisce un esercizio bloccando eventuali candidati esclusi dalla valutazione clinica.
   */
  const handleSelectReplacement = useCallback(
    (replacement: Exercise) => {
      if (!swapTarget || !program) return;
      if (excludedExerciseIds.has(replacement.id.trim().toLowerCase())) {
        setSwapBlockedError(
          `Sostituzione bloccata per sicurezza clinica: "${replacement.name}" è classificato Escluso dalla valutazione attiva.`
        );
        setSwapTarget(null);
        return;
      }

      setSwapBlockedError(null);
      const { phaseIndex, sessionDay, exerciseIndex } = swapTarget;

      updateProgram((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          phases: prev.phases.map((p) => {
            if (p.phaseIndex !== phaseIndex) return p;
            return {
              ...p,
              sessions: p.sessions.map((s) => {
                if (s.dayName !== sessionDay) return s;
                return {
                  ...s,
                  exercises: s.exercises.map((ex, idx) => {
                    if (idx !== exerciseIndex) return ex;
                    return {
                      ...ex,
                      id: replacement.id,
                      name: replacement.name,
                      exerciseRef: replacement,
                    };
                  }),
                };
              }),
            };
          }),
        };
      });

      setSwapTarget(null);
    },
    [swapTarget, program, excludedExerciseIds, updateProgram]
  );

  /**
   * Apre la modale di sostituzione azzerando eventuali errori precedenti.
   */
  const handleRequestSwap = useCallback((target: SwapTargetState) => {
    setSwapBlockedError(null);
    setSwapTarget(target);
  }, []);

  /**
   * Chiude la modale di sostituzione esercizio.
   */
  const handleCloseSwapModal = useCallback(() => {
    setSwapTarget(null);
  }, []);

  return {
    swapTarget,
    swapBlockedError,
    deletedItem,
    handleDeleteExercise,
    handleUndoDelete,
    handleEditExercise,
    handleSelectReplacement,
    handleRequestSwap,
    handleCloseSwapModal,
  };
}
