/**
 * src/features/programming/macrocycle/useMacrocycleController.ts
 * Scopo: Hook di stato e handler operativi (modifica inline, sostituzione sicura, export 4 formati, player) per il macrociclo.
 * Usato da: ../MacrocyclePeriodizationView.tsx.
 * Dipende da: React, useTier, useDismissiblePopover, anamnestic-periodization-client, UnifiedExportService, ./macrocycleConstants.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormattedExercise, PhaseBlueprint, WorkoutProgram, WorkoutSession } from '../../../types/program';
import { TIER_LEVEL_CONSUMER } from '../../../types/tier';
import { useTier } from '../../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../../hooks/useDismissiblePopover';
import { sanitizeDisplayText } from '../../../components/common/ui-state-utils';
import type { MacrocycleTier2Response } from '../../../services/api/contracts';
import {
  DELOAD_VOLUME_REDUCTION_PCT,
  computeProgramVolumeMetrics,
} from '../../../services/api/anamnestic-periodization-client';
import {
  unifiedExportService,
  type ExportFormat,
} from '../../../services/export/UnifiedExportService';
import {
  DEFAULT_EXERCISE_SETS,
  MAX_LOAD_KG,
  MAX_SETS_ALLOWED,
  MIN_LOAD_KG,
  MIN_SETS_ALLOWED,
  RISK_LEVEL_LABELS,
  buildTimelineWeeks,
  updateExerciseInProgram,
  type SafePoolOption,
} from './macrocycleConstants';

export interface UseMacrocycleControllerParams {
  /** Risposta macrociclo ricevuta dal componente padre. */
  readonly macrocycle: MacrocycleTier2Response;
  /** Callback notificata dopo modifiche manuali inline. */
  readonly onMacrocycleChange?: (updated: MacrocycleTier2Response) => void;
  /** Callback avvio seduta nel Workout Player. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[]
  ) => void;
}

/**
 * Gestisce stato locale, validazioni, sostituzioni dal pool sicuro, esportazione nei 4 formati e focus tastiera.
 *
 * @param params - Macrociclo iniziale e callback esterne
 * @returns Stato derivato e handler per la vista macrociclo
 */
export function useMacrocycleController({
  macrocycle,
  onMacrocycleChange,
  onLaunchSessionInPlayer,
}: UseMacrocycleControllerParams) {
  const { tier, role, dataSilo } = useTier();
  const [localMacrocycle, setLocalMacrocycle] = useState<MacrocycleTier2Response>(macrocycle);
  const [selectedPhaseIndex, setSelectedPhaseIndex] = useState<number>(
    () => macrocycle.program.phases[0]?.phaseIndex ?? 1
  );
  const [selectedSessionIndex, setSelectedSessionIndex] = useState<number>(0);
  const [exportStatusMessage, setExportStatusMessage] = useState<string | null>(null);
  const [exportErrorMessage, setExportErrorMessage] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [substitutionError, setSubstitutionError] = useState<string | null>(null);
  const [repsDrafts, setRepsDrafts] = useState<Record<string, string>>({});
  const [focusedControlId, setFocusedControlId] = useState<string | null>(null);
  const lastEmittedMacrocycleRef = useRef<MacrocycleTier2Response | null>(null);

  useEffect(() => {
    // Salta il reset di fase/seduta/bozze quando il prop riflette una nostra modifica inline
    if (macrocycle === lastEmittedMacrocycleRef.current) {
      return;
    }
    lastEmittedMacrocycleRef.current = null;
    setLocalMacrocycle(macrocycle);
    setSelectedPhaseIndex(macrocycle.program.phases[0]?.phaseIndex ?? 1);
    setSelectedSessionIndex(0);
    setRepsDrafts({});
    setSubstitutionError(null);
  }, [macrocycle]);

  useEffect(() => {
    setRepsDrafts({});
  }, [selectedPhaseIndex, selectedSessionIndex]);

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) setFocusedControlId(id);
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedControlId(null);
  }, []);

  const { program, triage, groundedSources, aiQuotaPct, ragUsed } = localMacrocycle;
  const volumeMetrics = useMemo(() => computeProgramVolumeMetrics(program), [program]);
  const timelineWeeks = useMemo(() => buildTimelineWeeks(program.phases), [program.phases]);

  const activePhase = useMemo<PhaseBlueprint | undefined>(
    () => program.phases.find((phase) => phase.phaseIndex === selectedPhaseIndex) ?? program.phases[0],
    [program.phases, selectedPhaseIndex]
  );

  const activeSession = useMemo<WorkoutSession | undefined>(
    () => (activePhase ? activePhase.sessions[selectedSessionIndex] ?? activePhase.sessions[0] : undefined),
    [activePhase, selectedSessionIndex]
  );

  const excludedExerciseIds = useMemo<ReadonlySet<string>>(
    () => new Set(triage.classifiedExercises.excluded.map((ex) => ex.id.trim().toLowerCase())),
    [triage.classifiedExercises.excluded]
  );

  // Pool sicuro rigorosamente limitato a AVAILABLE + ADAPTED (zero EXCLUDED)
  const safePoolOptions = useMemo<readonly SafePoolOption[]>(() => {
    const options: SafePoolOption[] = [];
    for (const ex of triage.classifiedExercises.available) {
      if (!excludedExerciseIds.has(ex.id.trim().toLowerCase())) {
        options.push({ exercise: ex, status: 'AVAILABLE' });
      }
    }
    for (const ex of triage.classifiedExercises.adapted) {
      if (!excludedExerciseIds.has(ex.id.trim().toLowerCase())) {
        options.push({ exercise: ex, status: 'ADAPTED', modification: ex.modification });
      }
    }
    return options;
  }, [triage.classifiedExercises.available, triage.classifiedExercises.adapted, excludedExerciseIds]);

  const commitUpdatedProgram = useCallback(
    (updatedProgram: WorkoutProgram): void => {
      const nextMacrocycle: MacrocycleTier2Response = {
        ...localMacrocycle,
        program: updatedProgram,
        deloadWeekNumbers: computeProgramVolumeMetrics(updatedProgram).deloadWeekNumbers,
      };
      lastEmittedMacrocycleRef.current = nextMacrocycle;
      setLocalMacrocycle(nextMacrocycle);
      onMacrocycleChange?.(nextMacrocycle);
    },
    [localMacrocycle, onMacrocycleChange]
  );

  const handleEditSets = useCallback(
    (exerciseIndex: number, rawValue: string): void => {
      if (!activePhase) return;
      const parsed = parseInt(rawValue, 10);
      const nextSets = Number.isFinite(parsed)
        ? Math.min(MAX_SETS_ALLOWED, Math.max(MIN_SETS_ALLOWED, parsed))
        : DEFAULT_EXERCISE_SETS;
      commitUpdatedProgram(
        updateExerciseInProgram(program, activePhase.phaseIndex, selectedSessionIndex, exerciseIndex, (ex) => ({
          ...ex,
          sets: nextSets,
        }))
      );
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleEditReps = useCallback(
    (exerciseIndex: number, rawValue: string): void => {
      if (!activePhase) return;
      const cleanReps = rawValue.trim().length > 0 ? rawValue.trim() : '8';
      commitUpdatedProgram(
        updateExerciseInProgram(program, activePhase.phaseIndex, selectedSessionIndex, exerciseIndex, (ex) => ({
          ...ex,
          reps: cleanReps,
        }))
      );
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleRepsDraftChange = useCallback(
    (draftKey: string, exerciseIndex: number, rawValue: string): void => {
      setRepsDrafts((prev) => ({ ...prev, [draftKey]: rawValue }));
      if (rawValue.trim().length > 0) handleEditReps(exerciseIndex, rawValue);
    },
    [handleEditReps]
  );

  const handleRepsBlur = useCallback(
    (draftKey: string, exerciseIndex: number, fallbackReps: string | number): void => {
      const currentDraft = repsDrafts[draftKey];
      if (currentDraft !== undefined) {
        const normalized = currentDraft.trim().length > 0 ? currentDraft.trim() : '8';
        if (normalized !== String(fallbackReps) || currentDraft.trim().length === 0) {
          handleEditReps(exerciseIndex, normalized);
        }
        setRepsDrafts((prev) => {
          const next = { ...prev };
          delete next[draftKey];
          return next;
        });
      }
    },
    [repsDrafts, handleEditReps]
  );

  const handleEditLoadKg = useCallback(
    (exerciseIndex: number, rawValue: string): void => {
      if (!activePhase) return;
      if (rawValue.trim() === '') {
        commitUpdatedProgram(
          updateExerciseInProgram(program, activePhase.phaseIndex, selectedSessionIndex, exerciseIndex, (ex) => ({
            ...ex,
            loadKg: undefined,
          }))
        );
        return;
      }
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed)) return;
      const clampedKg = Math.min(MAX_LOAD_KG, Math.max(MIN_LOAD_KG, Math.round(parsed * 10) / 10));
      commitUpdatedProgram(
        updateExerciseInProgram(program, activePhase.phaseIndex, selectedSessionIndex, exerciseIndex, (ex) => ({
          ...ex,
          loadKg: clampedKg,
        }))
      );
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleEditNotes = useCallback(
    (exerciseIndex: number, nextNotes: string): void => {
      if (!activePhase) return;
      commitUpdatedProgram(
        updateExerciseInProgram(program, activePhase.phaseIndex, selectedSessionIndex, exerciseIndex, (ex) => ({
          ...ex,
          notes: nextNotes,
        }))
      );
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleSubstituteExercise = useCallback(
    (exerciseIndex: number, candidateId: string): void => {
      if (!activePhase) return;
      const normalizedId = candidateId.trim().toLowerCase();
      if (excludedExerciseIds.has(normalizedId)) {
        setSubstitutionError('Operazione bloccata: esercizio classificato Escluso dalla valutazione clinica.');
        return;
      }
      const chosen = safePoolOptions.find((opt) => opt.exercise.id.trim().toLowerCase() === normalizedId);
      if (!chosen) {
        setSubstitutionError('Esercizio non presente nel pool sicuro Idoneo / Adattato.');
        return;
      }
      setSubstitutionError(null);
      commitUpdatedProgram(
        updateExerciseInProgram(program, activePhase.phaseIndex, selectedSessionIndex, exerciseIndex, (current) => ({
          ...current,
          id: chosen.exercise.id,
          name: chosen.exercise.name,
          exerciseRef: chosen.exercise,
          notes: chosen.modification
            ? `Adattamento clinico: ${chosen.modification}`
            : current.notes ?? chosen.exercise.execution?.cues?.[0] ?? 'Esecuzione controllata.',
        }))
      );
    },
    [activePhase, excludedExerciseIds, safePoolOptions, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleExport = useCallback(
    async (format: ExportFormat): Promise<void> => {
      setExportingFormat(format);
      setExportErrorMessage(null);
      setExportStatusMessage(null);
      try {
        if (tier === TIER_LEVEL_CONSUMER && format !== 'pdf') {
          setExportErrorMessage(
            `Esportazione ${format.toUpperCase()} riservata a Piano Pro e Piano Elite: in Piano Base è disponibile solo il formato PDF statico.`
          );
          return;
        }
        const safeAthleteSlug = sanitizeDisplayText(program.athleteName, 'atleta')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_');
        const result = await unifiedExportService.export({
          format,
          filename: `t7_macrociclo_${safeAthleteSlug}_${program.durationWeeks}w`,
          tier,
          role,
          siloPartition: dataSilo,
          title: `Programmazione Clinica ${program.periodizationMethod} (${program.durationWeeks} Settimane) - ${program.athleteName}`,
          subtitle: `${program.sport} | Obiettivo: ${program.goal} | Rischio Clinico: ${RISK_LEVEL_LABELS[program.riskProfile.level] ?? 'Basso'} | Scarico -${DELOAD_VOLUME_REDUCTION_PCT}%`,
          program,
          autoDownload: true,
        });
        setExportStatusMessage(`${result.filename} pronto — ${result.message}`);
      } catch (err: unknown) {
        setExportErrorMessage(err instanceof Error ? err.message : 'Errore durante esportazione documento.');
      } finally {
        setExportingFormat(null);
      }
    },
    [tier, role, dataSilo, program]
  );

  const handleLaunchPlayer = useCallback((): void => {
    if (!activePhase || !activeSession) return;
    const sessionTitle = `${program.athleteName} | ${activePhase.name} - ${activeSession.dayName}`;
    const allSessionExercises: readonly FormattedExercise[] = [
      ...activeSession.warmup,
      ...activeSession.exercises,
      ...activeSession.cooldown,
    ];
    onLaunchSessionInPlayer?.(sessionTitle, allSessionExercises);
  }, [activePhase, activeSession, program.athleteName, onLaunchSessionInPlayer]);

  const handleSelectPhase = useCallback((phaseIndex: number): void => {
    setSelectedPhaseIndex(phaseIndex);
    setSelectedSessionIndex(0);
  }, []);

  return {
    program,
    triage,
    groundedSources,
    aiQuotaPct,
    ragUsed,
    volumeMetrics,
    timelineWeeks,
    activePhase,
    activeSession,
    selectedSessionIndex,
    safePoolOptions,
    substitutionError,
    repsDrafts,
    exportingFormat,
    exportStatusMessage,
    exportErrorMessage,
    focusedControlId,
    setSelectedSessionIndex,
    handleFocus,
    handleBlur,
    handleSelectPhase,
    handleEditSets,
    handleRepsDraftChange,
    handleRepsBlur,
    handleEditLoadKg,
    handleEditNotes,
    handleSubstituteExercise,
    handleExport,
    handleLaunchPlayer,
  };
}
