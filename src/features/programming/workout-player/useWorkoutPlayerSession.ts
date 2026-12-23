/**
 * src/features/programming/workout-player/useWorkoutPlayerSession.ts
 * Scopo: Hook di stato offline-first per gestione sessione, idratazione/salvataggio bozza, orologio, PR live e completamento.
 * Usato da: ../WorkoutPlayerView.tsx.
 * Dipende da: React, useAthleteContext, useTier, useDismissiblePopover, allExercises, searchExercises, metrology-guard, PersonalRecordDetector, ./playerBuilders.
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { isKeyboardFocusTarget } from '../../../hooks/useDismissiblePopover';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import { useTier } from '../../../hooks/useTier';
import { allExercises, searchExercises } from '../../../data/exercises';
import { clampToRange, sanitizeNumeric } from '../../../utils/metrology-guard';
import { sanitizeDisplayText } from '../../../components/common/ui-state-utils';
import type { CertifiedT7Card, ShareableT7Summary } from '../../home/home-mock-data';
import type { PrebuiltProgramPreset } from '../PrebuiltProgramsCatalog';
import { athleteScopedStorage, type AthleteStorageScope } from '../../../services/storage/athlete-scoped-storage';
import {
  DEFAULT_PRESCRIBED_ISOMETRIC_SEC,
  DEFAULT_PRESCRIBED_REPS,
  DEFAULT_REST_SECONDS,
  MAX_ISOMETRIC_SEC,
  MAX_SET_LOAD_KG,
  MAX_SET_REPS,
  STORAGE_KEY_ACTIVE_DRAFT,
  buildCertifiedT7CardFromSession,
  computeSessionMetrics,
  detectPersonalRecords,
  loadAthletePrMap,
  saveAthletePrMap,
  saveCertifiedT7Card,
  saveCompletedWorkoutSession,
  type ActiveWorkoutDraft,
  type CompletedWorkoutSession,
  type ExerciseSetMode,
  type PersonalRecordMap,
  type PlayerExerciseEntry,
  type PlayerSetEntry,
} from '../PersonalRecordDetector';
import {
  DEFAULT_FREE_WORKOUT_SETS,
  FREE_WORKOUT_DEFAULT_TITLE,
  FREE_WORKOUT_PROGRAM_ID,
  MAX_EXERCISE_SEARCH_RESULTS,
  SESSION_CLOCK_INTERVAL_MS,
  buildDefaultFreeWorkoutExercises,
  buildInitialExercisesFromPreset,
} from './playerBuilders';

export const FREE_WORKOUT_SESSION_KEY = 'free-workout';

/**
 * Costruisce la chiave storage isolata per la bozza del player associata a una specifica sessione.
 * @param sessionKey Identificativo univoco della sessione (`workoutId` o `'free-workout'`)
 * @returns Chiave scoped per `AthleteScopedStorage`
 */
export function buildIsolatedDraftStorageKey(sessionKey: string): string {
  const normalized = sessionKey.trim() || FREE_WORKOUT_SESSION_KEY;
  return `${STORAGE_KEY_ACTIVE_DRAFT}::${normalized}`;
}

/**
 * Carica la bozza isolata per la coppia atleta/silo/sessionKey corrente.
 * @param scope Scope atleta e partizione Silo
 * @param draftStorageKey Chiave isolata della bozza
 * @returns Bozza salvata valida oppure `null`
 */
async function loadIsolatedWorkoutDraft(
  scope: AthleteStorageScope,
  draftStorageKey: string
): Promise<ActiveWorkoutDraft | null> {
  const saved = await athleteScopedStorage.getScopedValue<ActiveWorkoutDraft>(scope, draftStorageKey);
  if (!saved || !Array.isArray(saved.exercises)) {
    return null;
  }
  return saved;
}

/**
 * Salva in locale la bozza isolata della sessione attiva senza sovrascrivere altre sessioni.
 * @param scope Scope atleta e partizione Silo
 * @param draftStorageKey Chiave isolata della bozza
 * @param draft Payload della sessione corrente
 */
async function saveIsolatedWorkoutDraft(
  scope: AthleteStorageScope,
  draftStorageKey: string,
  draft: ActiveWorkoutDraft
): Promise<void> {
  await athleteScopedStorage.setScopedValue(scope, draftStorageKey, draft);
}

/**
 * Rimuove esclusivamente la bozza isolata della sessione completata.
 * @param scope Scope atleta e partizione Silo
 * @param draftStorageKey Chiave isolata della bozza
 */
async function clearIsolatedWorkoutDraft(
  scope: AthleteStorageScope,
  draftStorageKey: string
): Promise<void> {
  await athleteScopedStorage.removeScopedValue(scope, draftStorageKey);
}

export interface UseWorkoutPlayerSessionParams {
  /** Scheda pre-confezionata opzionale. */
  readonly initialProgram: PrebuiltProgramPreset | null;
  /** Titolo operativo opzionale. */
  readonly titleOverride?: string;
  /** True in modalità Workout Libero. */
  readonly isFreeWorkout: boolean;
  /** Chiave di isolamento bozza derivata da `workoutId` oppure `'free-workout'`. */
  readonly sessionKey?: string;
  /** Callback notificata al salvataggio o condivisione della Card T7. */
  readonly onCardCompleted?: (card: CertifiedT7Card, sharedSummary?: ShareableT7Summary) => void;
}

/**
 * Centralizza ciclo di vita offline della sessione di allenamento nel Workout Player.
 *
 * @param params - Scheda iniziale, titolo, flag libero, chiave bozza e callback di completamento
 * @returns Stato live e handler operativi per WorkoutPlayerView
 */
export function useWorkoutPlayerSession({
  initialProgram,
  titleOverride,
  isFreeWorkout,
  sessionKey,
  onCardCompleted,
}: UseWorkoutPlayerSessionParams) {
  const { selectedAthlete, selectedAthleteId, athleteFullName } = useAthleteContext();
  const { dataSilo } = useTier();

  const resolvedAthleteId = selectedAthleteId ?? 'default';
  const resolvedAthleteName = athleteFullName.trim() || 'Atleta T7';
  const resolvedTeamId = selectedAthlete?.teamId ?? 'team_personal';

  const resolvedSessionKey = useMemo(() => {
    const explicitKey = sessionKey?.trim();
    if (explicitKey) {
      return explicitKey;
    }
    if (initialProgram?.id?.trim()) {
      return initialProgram.id.trim();
    }
    return FREE_WORKOUT_SESSION_KEY;
  }, [initialProgram?.id, sessionKey]);

  const draftStorageKey = useMemo(
    () => buildIsolatedDraftStorageKey(resolvedSessionKey),
    [resolvedSessionKey]
  );

  const storageScope = useMemo(
    () => ({ athleteId: resolvedAthleteId, siloPartition: dataSilo }),
    [resolvedAthleteId, dataSilo]
  );
  const scopeKey = `${storageScope.siloPartition}::${storageScope.athleteId}::${resolvedSessionKey}`;

  const [programTitle, setProgramTitle] = useState<string>(() =>
    titleOverride && titleOverride.trim().length > 0
      ? sanitizeDisplayText(titleOverride, FREE_WORKOUT_DEFAULT_TITLE)
      : initialProgram
      ? sanitizeDisplayText(initialProgram.title, FREE_WORKOUT_DEFAULT_TITLE)
      : FREE_WORKOUT_DEFAULT_TITLE
  );
  const [programId, setProgramId] = useState<string>(() =>
    initialProgram ? initialProgram.id : FREE_WORKOUT_PROGRAM_ID
  );
  const [exercises, setExercises] = useState<PlayerExerciseEntry[]>(() =>
    initialProgram ? buildInitialExercisesFromPreset(initialProgram) : buildDefaultFreeWorkoutExercises()
  );
  const [prHistory, setPrHistory] = useState<PersonalRecordMap>({});
  const [startedAtEpochMs, setStartedAtEpochMs] = useState<number>(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [timerSignal, setTimerSignal] = useState<{ id: number; durationSec: number } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [exerciseSearchQuery, setExerciseSearchQuery] = useState<string>('');
  const [completedSession, setCompletedSession] = useState<CompletedWorkoutSession | null>(null);
  const [certifiedCard, setCertifiedCard] = useState<CertifiedT7Card | null>(null);
  const [isCardModalOpen, setIsCardModalOpen] = useState<boolean>(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const timerTriggerSeqRef = useRef<number>(0);
  const draftHydratedRef = useRef<boolean>(false);
  const hydratedScopeKeyRef = useRef<string | null>(null);
  const lastScopeKeyRef = useRef<string>(scopeKey);
  const exercisesRef = useRef<PlayerExerciseEntry[]>(exercises);
  exercisesRef.current = exercises;

  // Reset immediato stato sessione al cambio storageScope per prevenire overwrite cross-atleta
  useEffect(() => {
    if (scopeKey === lastScopeKeyRef.current) return;
    lastScopeKeyRef.current = scopeKey;
    draftHydratedRef.current = false;
    hydratedScopeKeyRef.current = null;
    setExercises(
      initialProgram
        ? buildInitialExercisesFromPreset(initialProgram)
        : buildDefaultFreeWorkoutExercises()
    );
    setProgramTitle(
      titleOverride && titleOverride.trim().length > 0
        ? sanitizeDisplayText(titleOverride, FREE_WORKOUT_DEFAULT_TITLE)
        : initialProgram
        ? sanitizeDisplayText(initialProgram.title, FREE_WORKOUT_DEFAULT_TITLE)
        : FREE_WORKOUT_DEFAULT_TITLE
    );
    setProgramId(initialProgram ? initialProgram.id : FREE_WORKOUT_PROGRAM_ID);
    setStartedAtEpochMs(Date.now());
    setCompletedSession(null);
    setCertifiedCard(null);
    setIsCardModalOpen(false);
    setValidationError(null);
    setTimerSignal(null);
  }, [scopeKey, initialProgram, titleOverride]);

  // Caricamento iniziale PR storici ed eventuale bozza isolata per `sessionKey` salvata in locale
  useEffect(() => {
    let cancelled = false;
    const targetScopeKey = scopeKey;
    draftHydratedRef.current = false;

    const hydrate = async (): Promise<void> => {
      const [loadedPrs, existingDraft] = await Promise.all([
        loadAthletePrMap(storageScope),
        loadIsolatedWorkoutDraft(storageScope, draftStorageKey),
      ]);
      if (cancelled) return;
      setPrHistory(loadedPrs);
      if (existingDraft && existingDraft.programId === programId && existingDraft.exercises.length > 0) {
        setExercises([...existingDraft.exercises]);
        setStartedAtEpochMs(existingDraft.startedAtEpochMs);
      }
      hydratedScopeKeyRef.current = targetScopeKey;
      draftHydratedRef.current = true;
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [storageScope, scopeKey, draftStorageKey, programId]);

  // Auto-salvataggio bozza sessione attiva in chiave isolata per `sessionKey` (offline-first)
  useEffect(() => {
    if (!draftHydratedRef.current || hydratedScopeKeyRef.current !== scopeKey) {
      return;
    }
    void saveIsolatedWorkoutDraft(storageScope, draftStorageKey, {
      programId,
      programTitle,
      isFreeWorkout,
      startedAtEpochMs,
      exercises,
    });
  }, [storageScope, scopeKey, draftStorageKey, programId, programTitle, isFreeWorkout, startedAtEpochMs, exercises]);

  // Orologio sessione basato su timestamp assoluto di inizio
  useEffect(() => {
    const updateElapsed = (): void => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAtEpochMs) / 1000)));
    };
    updateElapsed();
    const interval = setInterval(updateElapsed, SESSION_CLOCK_INTERVAL_MS);
    return () => {
      clearInterval(interval);
    };
  }, [startedAtEpochMs]);

  const liveMetrics = useMemo(() => computeSessionMetrics(exercises, elapsedSec), [exercises, elapsedSec]);
  const livePrDetection = useMemo(() => detectPersonalRecords(exercises, prHistory), [exercises, prHistory]);
  const freeSearchCandidates = useMemo(
    () =>
      !exerciseSearchQuery.trim()
        ? allExercises.slice(0, MAX_EXERCISE_SEARCH_RESULTS)
        : searchExercises(exerciseSearchQuery).slice(0, MAX_EXERCISE_SEARCH_RESULTS),
    [exerciseSearchQuery]
  );

  const handleToggleSetCompleted = useCallback((exerciseIndex: number, setIndex: number): void => {
    setValidationError(null);
    const currentEx = exercisesRef.current[exerciseIndex];
    const currentSet = currentEx?.sets[setIndex];
    const willComplete = currentSet ? !currentSet.completed : false;
    const restSecToTrigger = willComplete && currentEx ? currentEx.restSec : null;

    setExercises((prev) =>
      prev.map((ex, eIdx) => {
        if (eIdx !== exerciseIndex) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, sIdx) => {
            if (sIdx !== setIndex) return s;
            const nextCompleted = !s.completed;
            return {
              ...s,
              completed: nextCompleted,
              completedAt: nextCompleted ? new Date().toISOString() : undefined,
            };
          }),
        };
      })
    );

    if (restSecToTrigger !== null) {
      timerTriggerSeqRef.current += 1;
      setTimerSignal({ id: timerTriggerSeqRef.current, durationSec: restSecToTrigger });
    }
  }, []);

  const handleSetNumericChange = useCallback(
    (
      exerciseIndex: number,
      setIndex: number,
      field: 'loadKg' | 'actualReps' | 'isometricSec',
      rawValue: string
    ): void => {
      const parsed = Number(rawValue);
      if (rawValue.trim() !== '' && (!Number.isFinite(parsed) || parsed < 0)) {
        setValidationError('Inserisci un valore numerico valido maggiore o uguale a zero.');
        return;
      }
      setValidationError(null);
      setExercises((prev) =>
        prev.map((ex, eIdx) => {
          if (eIdx !== exerciseIndex) return ex;
          return {
            ...ex,
            sets: ex.sets.map((s, sIdx) => {
              if (sIdx !== setIndex) return s;
              if (field === 'loadKg') {
                return { ...s, loadKg: clampToRange(sanitizeNumeric(rawValue, 0), 0, MAX_SET_LOAD_KG) };
              }
              if (field === 'actualReps') {
                return { ...s, actualReps: clampToRange(Math.floor(sanitizeNumeric(rawValue, 0)), 0, MAX_SET_REPS) };
              }
              return { ...s, isometricSec: clampToRange(Math.floor(sanitizeNumeric(rawValue, 0)), 0, MAX_ISOMETRIC_SEC) };
            }),
          };
        })
      );
    },
    []
  );

  const handleAddSetToExercise = useCallback((exerciseIndex: number): void => {
    setExercises((prev) =>
      prev.map((ex, eIdx) => {
        if (eIdx !== exerciseIndex) return ex;
        const lastSet = ex.sets[ex.sets.length - 1];
        const nextSetNumber = ex.sets.length + 1;
        const newSet: PlayerSetEntry = lastSet
          ? { ...lastSet, setNumber: nextSetNumber, completed: false, completedAt: undefined }
          : {
              setNumber: nextSetNumber,
              targetRepsLabel:
                ex.mode === 'isometric'
                  ? `${DEFAULT_PRESCRIBED_ISOMETRIC_SEC} s`
                  : String(DEFAULT_PRESCRIBED_REPS),
              actualReps: ex.mode === 'isometric' ? 0 : DEFAULT_PRESCRIBED_REPS,
              isometricSec: ex.mode === 'isometric' ? DEFAULT_PRESCRIBED_ISOMETRIC_SEC : 0,
              loadKg: ex.mode === 'weighted' ? 20 : 0,
              completed: false,
              mode: ex.mode,
            };
        return { ...ex, sets: [...ex.sets, newSet] };
      })
    );
  }, []);

  const handleAddFreeExercise = useCallback((catalogId: string): void => {
    const target = allExercises.find((ex) => ex.id === catalogId);
    if (!target) return;
    const isIsometric =
      target.id === 'cli_01' ||
      target.id === 'cli_03' ||
      target.name.toLowerCase().includes('isometric') ||
      target.name.toLowerCase().includes('plank');
    const isBodyweight = target.equipment.trim().toLowerCase() === 'corpo libero';
    const mode: ExerciseSetMode = isIsometric ? 'isometric' : isBodyweight ? 'bodyweight' : 'weighted';
    const entry: PlayerExerciseEntry = {
      exerciseId: target.id,
      exerciseName: target.name,
      primaryMuscle: target.primaryMuscle,
      equipment: target.equipment,
      restSec: DEFAULT_REST_SECONDS,
      mode,
      sets: Array.from({ length: DEFAULT_FREE_WORKOUT_SETS }, (_, idx) => ({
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
      })),
    };
    setExercises((prev) => [...prev, entry]);
    setExerciseSearchQuery('');
  }, []);

  const handleFinishSession = useCallback(async (): Promise<void> => {
    if (liveMetrics.completedSetsCount === 0) {
      setValidationError('Spunta almeno una serie completata prima di generare la Card Certificata T7.');
      return;
    }
    setValidationError(null);
    const nowIso = new Date().toISOString();
    const prResult = detectPersonalRecords(exercises, prHistory, nowIso);
    const sessionRecord: CompletedWorkoutSession = {
      sessionId: `sess_${Date.now()}_${resolvedAthleteId}`,
      athleteId: resolvedAthleteId,
      programId,
      programTitle,
      isFreeWorkout,
      startedAt: new Date(startedAtEpochMs).toISOString(),
      completedAt: nowIso,
      durationSec: elapsedSec,
      metrics: liveMetrics,
      exercises,
      detectedPrs: prResult.detectedPrs,
      siloPartition: dataSilo,
    };
    const card = buildCertifiedT7CardFromSession({
      session: sessionRecord,
      athleteName: resolvedAthleteName,
      teamId: resolvedTeamId,
      prHighlights: prResult.prHighlights,
    });
    await Promise.all([
      saveCompletedWorkoutSession(storageScope, sessionRecord),
      saveAthletePrMap(storageScope, prResult.updatedHistory),
      clearIsolatedWorkoutDraft(storageScope, draftStorageKey),
    ]);
    setPrHistory(prResult.updatedHistory);
    setCompletedSession(sessionRecord);
    setCertifiedCard(card);
    setIsCardModalOpen(true);
  }, [
    liveMetrics,
    resolvedAthleteId,
    exercises,
    prHistory,
    programId,
    programTitle,
    isFreeWorkout,
    startedAtEpochMs,
    elapsedSec,
    dataSilo,
    resolvedAthleteName,
    resolvedTeamId,
    storageScope,
    draftStorageKey,
  ]);

  const handleSaveCardPrivate = useCallback(
    async (card: CertifiedT7Card): Promise<void> => {
      await saveCertifiedT7Card(storageScope, card);
      onCardCompleted?.(card);
    },
    [storageScope, onCardCompleted]
  );

  const handleShareCardToTogether = useCallback(
    async (summary: ShareableT7Summary, card: CertifiedT7Card): Promise<void> => {
      await saveCertifiedT7Card(storageScope, card);
      onCardCompleted?.(card, summary);
    },
    [storageScope, onCardCompleted]
  );

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) setFocusedId(id);
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  return {
    resolvedAthleteName,
    programTitle,
    exercises,
    elapsedSec,
    timerSignal,
    validationError,
    exerciseSearchQuery,
    setExerciseSearchQuery,
    completedSession,
    certifiedCard,
    isCardModalOpen,
    setIsCardModalOpen,
    focusedId,
    liveMetrics,
    livePrDetection,
    freeSearchCandidates,
    handleToggleSetCompleted,
    handleSetNumericChange,
    handleAddSetToExercise,
    handleAddFreeExercise,
    handleFinishSession,
    handleSaveCardPrivate,
    handleShareCardToTogether,
    handleFocus,
    handleBlur,
  };
}
