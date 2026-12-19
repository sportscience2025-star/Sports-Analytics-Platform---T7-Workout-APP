/**
 * src/features/programming/WorkoutPlayerView.tsx
 * Interfaccia da palestra a schermo intero offline-first ("Avvia Sessione" / Workout Libero)
 * con spunta serie, inserimento carichi reali (`kg`) e ripetizioni o tenuta isometrica (`30s`),
 * cronometro recuperi resiliente iOS (`WorkoutRestTimer`), rilevamento PR live (`detectPersonalRecords`),
 * auto-salvataggio bozza su `AthleteScopedStorage` e modale finale `CertifiedT7CardModal`.
 *
 * Conforme a:
 * - ADR-01 / FLOW-3A: Zero AI, Zero RAG, Zero chiamate Data Analisi, funzionamento 100% offline.
 * - ADR-02: Isolamento dati per `{ athleteId, siloPartition }` su `AthleteScopedStorage`.
 * - ADR-03 / Regola 03: Grandezze SI (`kg`, `s`, `min`), zero `NaN` o `undefined`.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { allExercises, searchExercises } from '../../data/exercises';
import { clampToRange, sanitizeNumeric } from '../../utils/metrology-guard';
import { formatLoad, formatNumericValue, NARROW_NO_BREAK_SPACE } from '../../utils/number-format';
import type { ShareableT7Summary, CertifiedT7Card } from '../home/home-mock-data';
import type { PrebuiltProgramPreset } from './PrebuiltProgramsCatalog';
import { WorkoutRestTimer } from './WorkoutRestTimer';
import { CertifiedT7CardModal } from './CertifiedT7CardModal';
import {
  DEFAULT_PRESCRIBED_ISOMETRIC_SEC,
  DEFAULT_PRESCRIBED_REPS,
  DEFAULT_REST_SECONDS,
  MAX_ISOMETRIC_SEC,
  MAX_SET_LOAD_KG,
  MAX_SET_REPS,
  buildCertifiedT7CardFromSession,
  clearActiveWorkoutDraft,
  computeSessionMetrics,
  computeSetTonnageKg,
  detectPersonalRecords,
  loadActiveWorkoutDraft,
  loadAthletePrMap,
  parsePrescribedRepsOrDuration,
  saveActiveWorkoutDraft,
  saveAthletePrMap,
  saveCertifiedT7Card,
  saveCompletedWorkoutSession,
  type CompletedWorkoutSession,
  type ExerciseSetMode,
  type PersonalRecordMap,
  type PlayerExerciseEntry,
  type PlayerSetEntry,
} from './PersonalRecordDetector';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE DEL WORKOUT PLAYER (REGOLA 02)
// ============================================================================

export const FREE_WORKOUT_PROGRAM_ID = 'free_workout_session';
export const FREE_WORKOUT_DEFAULT_TITLE = 'Workout Libero T7';
export const DEFAULT_FREE_WORKOUT_SETS = 3;
export const MAX_EXERCISE_SEARCH_RESULTS = 8;
export const SESSION_CLOCK_INTERVAL_MS = 1000;

const DEFAULT_FREE_EXERCISE_IDS: readonly string[] = Object.freeze([
  'ch_b01',
  'bk_b01',
  'cli_03',
]);

// ============================================================================
// BUILDER PURI DI STATO SESSIONE (TESTABILI ANCHE IN SSR)
// ============================================================================

/**
 * Converte una scheda pre-confezionata offline nella lista esercizi modificabile del Workout Player.
 *
 * @param program Scheda pre-confezionata selezionata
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
 * Crea la selezione iniziale di esercizi per la modalita Workout Libero attingendo al catalogo locale.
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
      targetRepsLabel: mode === 'isometric' ? `${DEFAULT_PRESCRIBED_ISOMETRIC_SEC} s` : String(DEFAULT_PRESCRIBED_REPS),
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
 * Formatta i secondi trascorsi dall avvio della sessione nel formato `HH:MM:SS` o `MM:SS`.
 *
 * @param elapsedSec Secondi trascorsi
 * @returns Stringa temporale finita e leggibile
 */
function formatElapsedClock(elapsedSec: number): string {
  const safe = Math.max(0, Math.floor(sanitizeNumeric(elapsedSec, 0)));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// ============================================================================
// COMPONENTE PRINCIPALE WORKOUT PLAYER VIEW
// ============================================================================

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
 * Workout Player Offline-First per Tier 1 Consumer (FLOW-3A #03):
 * spunta serie, input kg/reps/isometria senza NaN, timer recuperi resiliente iOS,
 * PR Live Tracking, salvataggio su `AthleteScopedStorage` e Card Certificata T7.
 *
 * @param props Scheda iniziale, titolo opzionale, flag Workout Libero e callback uscita/completamento
 * @returns Interfaccia player da palestra ad alto contrasto Dark Cockpit
 */
export const WorkoutPlayerView: React.FC<WorkoutPlayerViewProps> = ({
  initialProgram = null,
  titleOverride,
  isFreeWorkout = initialProgram === null,
  backButtonLabel = 'Torna al Catalogo',
  onExitPlayer,
  onCardCompleted,
}) => {
  const { selectedAthlete, selectedAthleteId, athleteFullName } = useAthleteContext();
  const { dataSilo } = useTier();

  const resolvedAthleteId = selectedAthleteId ?? 'default';
  const resolvedAthleteName = athleteFullName.trim() || 'Atleta T7';
  const resolvedTeamId = selectedAthlete?.teamId ?? 'team_personal';

  const storageScope = useMemo(
    () => ({ athleteId: resolvedAthleteId, siloPartition: dataSilo }),
    [resolvedAthleteId, dataSilo]
  );
  const scopeKey = `${storageScope.siloPartition}::${storageScope.athleteId}`;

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
    if (scopeKey === lastScopeKeyRef.current) {
      return;
    }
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

  // Caricamento iniziale PR storici ed eventuale bozza salvata su AthleteScopedStorage
  useEffect(() => {
    let cancelled = false;
    const targetScopeKey = `${storageScope.siloPartition}::${storageScope.athleteId}`;
    draftHydratedRef.current = false;

    const hydrate = async (): Promise<void> => {
      const [loadedPrs, existingDraft] = await Promise.all([
        loadAthletePrMap(storageScope),
        loadActiveWorkoutDraft(storageScope),
      ]);
      if (cancelled) {
        return;
      }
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
  }, [storageScope, programId]);

  // Auto-salvataggio bozza sessione attiva in locale (offline-first)
  useEffect(() => {
    const currentScopeKey = `${storageScope.siloPartition}::${storageScope.athleteId}`;
    if (!draftHydratedRef.current || hydratedScopeKeyRef.current !== currentScopeKey) {
      return;
    }
    void saveActiveWorkoutDraft(storageScope, {
      programId,
      programTitle,
      isFreeWorkout,
      startedAtEpochMs,
      exercises,
    });
  }, [storageScope, programId, programTitle, isFreeWorkout, startedAtEpochMs, exercises]);

  // Orologio sessione basato su timestamp assoluto di inizio
  useEffect(() => {
    const updateElapsed = (): void => {
      const diffSec = Math.max(0, Math.floor((Date.now() - startedAtEpochMs) / 1000));
      setElapsedSec(diffSec);
    };
    updateElapsed();
    const interval = setInterval(updateElapsed, SESSION_CLOCK_INTERVAL_MS);
    return () => {
      clearInterval(interval);
    };
  }, [startedAtEpochMs]);

  // Calcolo live metriche e PR battuti in tempo reale
  const liveMetrics = useMemo(
    () => computeSessionMetrics(exercises, elapsedSec),
    [exercises, elapsedSec]
  );

  const livePrDetection = useMemo(
    () => detectPersonalRecords(exercises, prHistory),
    [exercises, prHistory]
  );

  const freeSearchCandidates = useMemo(() => {
    if (!exerciseSearchQuery.trim()) {
      return allExercises.slice(0, MAX_EXERCISE_SEARCH_RESULTS);
    }
    return searchExercises(exerciseSearchQuery).slice(0, MAX_EXERCISE_SEARCH_RESULTS);
  }, [exerciseSearchQuery]);

  const handleToggleSetCompleted = useCallback(
    (exerciseIndex: number, setIndex: number): void => {
      setValidationError(null);

      const currentEx = exercisesRef.current[exerciseIndex];
      const currentSet = currentEx?.sets[setIndex];
      const willComplete = currentSet ? !currentSet.completed : false;
      const restSecToTrigger = willComplete && currentEx ? currentEx.restSec : null;

      setExercises((prev) =>
        prev.map((ex, eIdx) => {
          if (eIdx !== exerciseIndex) {
            return ex;
          }
          const nextSets = ex.sets.map((s, sIdx) => {
            if (sIdx !== setIndex) {
              return s;
            }
            const nextCompleted = !s.completed;
            return {
              ...s,
              completed: nextCompleted,
              completedAt: nextCompleted ? new Date().toISOString() : undefined,
            };
          });
          return { ...ex, sets: nextSets };
        })
      );

      if (restSecToTrigger !== null) {
        timerTriggerSeqRef.current += 1;
        setTimerSignal({
          id: timerTriggerSeqRef.current,
          durationSec: restSecToTrigger,
        });
      }
    },
    []
  );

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
          if (eIdx !== exerciseIndex) {
            return ex;
          }
          const nextSets = ex.sets.map((s, sIdx) => {
            if (sIdx !== setIndex) {
              return s;
            }
            if (field === 'loadKg') {
              const safeLoad = clampToRange(sanitizeNumeric(rawValue, 0), 0, MAX_SET_LOAD_KG);
              return { ...s, loadKg: safeLoad };
            }
            if (field === 'actualReps') {
              const safeReps = clampToRange(
                Math.floor(sanitizeNumeric(rawValue, 0)),
                0,
                MAX_SET_REPS
              );
              return { ...s, actualReps: safeReps };
            }
            const safeSec = clampToRange(
              Math.floor(sanitizeNumeric(rawValue, 0)),
              0,
              MAX_ISOMETRIC_SEC
            );
            return { ...s, isometricSec: safeSec };
          });
          return { ...ex, sets: nextSets };
        })
      );
    },
    []
  );

  const handleAddSetToExercise = useCallback((exerciseIndex: number): void => {
    setExercises((prev) =>
      prev.map((ex, eIdx) => {
        if (eIdx !== exerciseIndex) {
          return ex;
        }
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
    if (!target) {
      return;
    }
    const isIsometric =
      target.id === 'cli_01' ||
      target.id === 'cli_03' ||
      target.name.toLowerCase().includes('isometric') ||
      target.name.toLowerCase().includes('plank');
    const isBodyweight = target.equipment.trim().toLowerCase() === 'corpo libero';
    const mode: ExerciseSetMode = isIsometric
      ? 'isometric'
      : isBodyweight
      ? 'bodyweight'
      : 'weighted';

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
    const sessionId = `sess_${Date.now()}_${resolvedAthleteId}`;
    const prResult = detectPersonalRecords(exercises, prHistory, nowIso);

    const sessionRecord: CompletedWorkoutSession = {
      sessionId,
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
      clearActiveWorkoutDraft(storageScope),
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
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setFocusedId(id);
    }
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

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
      {/* Barra Superiore Player */}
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
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              color: '#34d399',
            }}
          >
            Salvataggio Locale Offline-First Attivo • {resolvedAthleteName}
          </span>
          <h2
            style={{
              margin: 0,
              fontSize: '1.25rem',
              fontWeight: 800,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {programTitle}
          </h2>
          <span
            style={{
              fontSize: '0.8rem',
              color: TEXT_SECONDARY_CONTRAST,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            Tempo trascorso: {formatElapsedClock(elapsedSec)}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onExitPlayer}
            onFocus={(e) => handleFocus('exit-player', e)}
            onBlur={handleBlur}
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
              ...getCommonFocusStyle(focusedId === 'exit-player'),
            }}
          >
            {backButtonLabel}
          </button>

          <button
            type="button"
            onClick={() => {
              void handleFinishSession();
            }}
            onFocus={(e) => handleFocus('finish-session', e)}
            onBlur={handleBlur}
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
              ...getCommonFocusStyle(focusedId === 'finish-session'),
            }}
          >
            Termina Sessione &amp; Card T7
          </button>
        </div>
      </header>

      {/* Striscia KPI Live (SI rigoroso) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
          gap: '0.75rem',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>Tonnellaggio Live</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            {formatLoad(liveMetrics.totalVolumeKg)}
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>Serie Completate</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: ACCENT_CYAN }}>
            {liveMetrics.completedSetsCount} / {liveMetrics.totalSetsCount}
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>PR Live Rilevati</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#34d399' }}>
            {livePrDetection.detectedPrs.length}
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>Tenuta Isometrica</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            {formatNumericValue(liveMetrics.isometricSecondsTotal, 0)}
            {NARROW_NO_BREAK_SPACE}s
          </div>
        </div>
      </div>

      {/* Notifica Live Personal Record Battuti */}
      {livePrDetection.detectedPrs.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            color: '#6ee7b7',
            fontSize: '0.84rem',
            fontWeight: 700,
          }}
        >
          Nuovo Record Personale Live:{' '}
          {livePrDetection.detectedPrs
            .map((pr) => `${pr.exerciseName} (${pr.metricText})`)
            .join(' | ')}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          {validationError}
        </div>
      )}

      {/* Timer di Recupero Inter-Serie Epoch-Based */}
      <WorkoutRestTimer triggerStartSignal={timerSignal} />

      {/* Aggiunta Esercizio Rapido in Modalita Workout Libero */}
      {isFreeWorkout && (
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
            value={exerciseSearchQuery}
            onChange={(e) => setExerciseSearchQuery(e.target.value)}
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
            {freeSearchCandidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => handleAddFreeExercise(candidate.id)}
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
      )}

      {/* Schede Esercizi e Serie */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {exercises.map((exercise, exIdx) => {
          const exerciseTonnage = exercise.sets.reduce(
            (sum, set) => sum + computeSetTonnageKg(set),
            0
          );

          return (
            <article
              key={`${exercise.exerciseId}-${exIdx}`}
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

              {/* Elenco Serie */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {exercise.sets.map((set, setIdx) => {
                  const isIso = set.mode === 'isometric';
                  const setCheckboxId = `set-check-${exIdx}-${setIdx}`;
                  const loadInputId = `set-load-${exIdx}-${setIdx}`;
                  const repInputId = `set-reps-${exIdx}-${setIdx}`;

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
                            handleSetNumericChange(exIdx, setIdx, 'loadKg', e.target.value)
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
                            handleSetNumericChange(
                              exIdx,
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
                          onChange={() => handleToggleSetCompleted(exIdx, setIdx)}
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
                  onClick={() => handleAddSetToExercise(exIdx)}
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
        })}
      </div>

      {/* Modale Finale Card Certificata T7 */}
      <CertifiedT7CardModal
        isOpen={isCardModalOpen}
        card={certifiedCard}
        session={completedSession}
        onClose={() => setIsCardModalOpen(false)}
        onSavePrivate={handleSaveCardPrivate}
        onShareToTogether={handleShareCardToTogether}
      />
    </section>
  );
};

export default WorkoutPlayerView;
