/**
 * src/features/programming/MacrocyclePeriodizationView.tsx
 * Vista interattiva Tier 2 del Macrociclo 4-24 settimane (DUP / BLOCK, FLOW-3B #09)
 * con timeline delle fasi, evidenziazione settimane di scarico (-40% volume, DELOAD_VOLUME_FACTOR = 0.6),
 * editor manuale inline su esercizi/serie/reps/kg/note e sostituzione vincolata al pool sicuro
 * (`AVAILABLE` / `ADAPTED`), pannello AI 70% deterministica ancorato alle fonti reali (`ragUsed: false`),
 * barra export 4 formati (PDF, Excel .xlsx sbloccato, Word .docx, Notes .txt) e lancio nel Workout Player.
 *
 * Conforme a:
 * - ADR-01: Thin-Client API Boundary (nessun import da src/logic/, src/physics/, src/rag/).
 * - GDPR Art. 9: ZERO TierGatedAdBanner.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 05: Excel .xlsx sempre sbloccato (`protected: false`).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormattedExercise, PhaseBlueprint, WorkoutProgram, WorkoutSession } from '../../types/program';
import type { Exercise } from '../../types/exercise';
import { TIER_LEVEL_CONSUMER } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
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
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import type { MacrocycleTier2Response } from '../../services/api/contracts';
import {
  DELOAD_VOLUME_FACTOR,
  DELOAD_VOLUME_REDUCTION_PCT,
  TIER2_AI_QUOTA_PCT,
  computeProgramVolumeMetrics,
  isDeloadPhase,
} from '../../services/api/anamnestic-periodization-client';
import {
  unifiedExportService,
  type ExportFormat,
} from '../../services/export/UnifiedExportService';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE E STILE DARK COCKPIT (REGOLA 02)
// ============================================================================

const MACROCYCLE_VIEW_RADIUS_PX = 16;
const MIN_SETS_ALLOWED = 1;
const MAX_SETS_ALLOWED = 12;
const MIN_LOAD_KG = 0;
const MAX_LOAD_KG = 500;
const DEFAULT_EXERCISE_SETS = 3;
const SUCCESS_TEXT_SAFE = '#34D399';
const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';
const DELOAD_BADGE_BG = 'rgba(56, 189, 248, 0.12)';
const DELOAD_BADGE_BORDER = 'rgba(56, 189, 248, 0.42)';

const EXPORT_BUTTON_CONFIGS: ReadonlyArray<{
  readonly format: ExportFormat;
  readonly label: string;
  readonly detail: string;
}> = Object.freeze([
  { format: 'pdf', label: 'Esporta PDF', detail: 'PDF statico di sola lettura' },
  { format: 'xlsx', label: 'Esporta Excel (.xlsx)', detail: 'Foglio di calcolo modificabile' },
  { format: 'docx', label: 'Esporta Word (.docx)', detail: 'Documento modificabile' },
  { format: 'notes', label: 'Esporta Notes (.txt)', detail: 'Testo UTF-8 Apple Notes' },
]);

const RISK_LEVEL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  high: 'Alto',
  medium: 'Medio',
  low: 'Basso',
});

export interface SafePoolOption {
  readonly exercise: Exercise;
  readonly status: 'AVAILABLE' | 'ADAPTED';
  readonly modification?: string;
}

export interface TimelineWeekSlot {
  readonly weekNumber: number;
  readonly phaseIndex: number;
  readonly phaseName: string;
  readonly isDeload: boolean;
  readonly rpeCap: number;
  readonly intensityPctRange: readonly [number, number];
}

export interface MacrocyclePeriodizationViewProps {
  /** Risposta completa del macrociclo generato da `generateTier2Macrocycle` */
  readonly macrocycle: MacrocycleTier2Response;
  /** Callback opzionale notificata dopo modifiche manuali inline su esercizi/serie/kg/note */
  readonly onMacrocycleChange?: (updated: MacrocycleTier2Response) => void;
  /** Callback per lanciare una seduta direttamente nel `WorkoutPlayerView` */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[]
  ) => void;
  /** Callback opzionale per tornare allo step di Triage Anamnestico 119 */
  readonly onBackToWizard?: () => void;
}

/**
 * Costruisce l'elenco lineare delle settimane (4..24) con riferimenti a fase e flag scarico -40%.
 *
 * @param phases - Fasi `PhaseBlueprint` del programma
 * @returns Array ordinato di `TimelineWeekSlot`
 */
export function buildTimelineWeeks(phases: readonly PhaseBlueprint[]): TimelineWeekSlot[] {
  const slots: TimelineWeekSlot[] = [];
  let currentWeek = 1;
  for (const phase of phases) {
    const duration = Math.max(1, Math.round(phase.durationWeeks));
    const deload = isDeloadPhase(phase);
    for (let i = 0; i < duration; i++) {
      slots.push({
        weekNumber: currentWeek,
        phaseIndex: phase.phaseIndex,
        phaseName: phase.name,
        isDeload: deload,
        rpeCap: phase.rpeCap,
        intensityPctRange: phase.intensityPctRange,
      });
      currentWeek += 1;
    }
  }
  return slots;
}

/**
 * Sostituisce o aggiorna un singolo esercizio all'interno di una seduta specifica del `WorkoutProgram`,
 * mantenendo immutabili tutte le altre fasi e sedute.
 *
 * @param program - Programma sorgente
 * @param phaseIndex - Indice fase (1-based)
 * @param sessionIndex - Indice seduta (0-based)
 * @param exerciseIndex - Indice esercizio nella seduta (0-based)
 * @param updater - Funzione trasformatrice dell'esercizio selezionato
 * @returns Nuova istanza `WorkoutProgram` aggiornata
 */
function updateExerciseInProgram(
  program: WorkoutProgram,
  phaseIndex: number,
  sessionIndex: number,
  exerciseIndex: number,
  updater: (current: FormattedExercise) => FormattedExercise
): WorkoutProgram {
  return {
    ...program,
    updatedAt: new Date().toISOString(),
    phases: program.phases.map((phase) => {
      if (phase.phaseIndex !== phaseIndex) {
        return phase;
      }
      return {
        ...phase,
        sessions: phase.sessions.map((session, sIdx): WorkoutSession => {
          if (sIdx !== sessionIndex) {
            return session;
          }
          return {
            ...session,
            exercises: session.exercises.map((ex, eIdx) =>
              eIdx === exerciseIndex ? updater(ex) : ex
            ),
          };
        }),
      };
    }),
  };
}

/**
 * Vista interattiva del Macrociclo 4-24 settimane Tier 2 (modelli DUP e BLOCK) con timeline
 * delle fasi e settimane di scarico (-40%), editor manuale inline vincolato al pool sicuro,
 * spiegazioni AI 70% deterministiche (`ragUsed: false`), export 4 formati e collegamento al Player.
 *
 * @param props - Risposta `MacrocycleTier2Response` e callback opzionali di modifica/export/player
 * @returns Interfaccia Dark Cockpit del macrociclo periodizzato Tier 2
 */
export const MacrocyclePeriodizationView: React.FC<MacrocyclePeriodizationViewProps> = ({
  macrocycle,
  onMacrocycleChange,
  onLaunchSessionInPlayer,
  onBackToWizard,
}) => {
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

  useEffect(() => {
    setLocalMacrocycle(macrocycle);
    setSelectedPhaseIndex(macrocycle.program.phases[0]?.phaseIndex ?? 1);
    setSelectedSessionIndex(0);
    setRepsDrafts({});
    setSubstitutionError(null);
  }, [macrocycle]);

  useEffect(() => {
    setRepsDrafts({});
  }, [selectedPhaseIndex, selectedSessionIndex]);

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedControlId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedControlId(null);
  }, []);

  const { program, triage, groundedSources, aiQuotaPct, ragUsed } = localMacrocycle;

  const volumeMetrics = useMemo(() => computeProgramVolumeMetrics(program), [program]);
  const timelineWeeks = useMemo(() => buildTimelineWeeks(program.phases), [program.phases]);

  const activePhase = useMemo<PhaseBlueprint | undefined>(() => {
    return (
      program.phases.find((phase) => phase.phaseIndex === selectedPhaseIndex) ??
      program.phases[0]
    );
  }, [program.phases, selectedPhaseIndex]);

  const activeSession = useMemo<WorkoutSession | undefined>(() => {
    if (!activePhase) {
      return undefined;
    }
    return activePhase.sessions[selectedSessionIndex] ?? activePhase.sessions[0];
  }, [activePhase, selectedSessionIndex]);

  const excludedExerciseIds = useMemo<ReadonlySet<string>>(
    () =>
      new Set(
        triage.classifiedExercises.excluded.map((ex) => ex.id.trim().toLowerCase())
      ),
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
        options.push({
          exercise: ex,
          status: 'ADAPTED',
          modification: ex.modification,
        });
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
      setLocalMacrocycle(nextMacrocycle);
      if (typeof onMacrocycleChange === 'function') {
        onMacrocycleChange(nextMacrocycle);
      }
    },
    [localMacrocycle, onMacrocycleChange]
  );

  const handleEditSets = useCallback(
    (exerciseIndex: number, rawValue: string): void => {
      if (!activePhase) {
        return;
      }
      const parsed = parseInt(rawValue, 10);
      const nextSets = Number.isFinite(parsed)
        ? Math.min(MAX_SETS_ALLOWED, Math.max(MIN_SETS_ALLOWED, parsed))
        : DEFAULT_EXERCISE_SETS;

      const updated = updateExerciseInProgram(
        program,
        activePhase.phaseIndex,
        selectedSessionIndex,
        exerciseIndex,
        (ex) => ({ ...ex, sets: nextSets })
      );
      commitUpdatedProgram(updated);
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleEditReps = useCallback(
    (exerciseIndex: number, rawValue: string): void => {
      if (!activePhase) {
        return;
      }
      const cleanReps = rawValue.trim().length > 0 ? rawValue.trim() : '8';
      const updated = updateExerciseInProgram(
        program,
        activePhase.phaseIndex,
        selectedSessionIndex,
        exerciseIndex,
        (ex) => ({ ...ex, reps: cleanReps })
      );
      commitUpdatedProgram(updated);
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleRepsDraftChange = useCallback(
    (draftKey: string, exerciseIndex: number, rawValue: string): void => {
      setRepsDrafts((prev) => ({ ...prev, [draftKey]: rawValue }));
      if (rawValue.trim().length > 0) {
        handleEditReps(exerciseIndex, rawValue);
      }
    },
    [handleEditReps]
  );

  const handleRepsBlur = useCallback(
    (draftKey: string, exerciseIndex: number, fallbackReps: string | number): void => {
      const currentDraft = repsDrafts[draftKey];
      if (currentDraft !== undefined) {
        const normalized = currentDraft.trim().length > 0 ? currentDraft.trim() : '8';
        if (normalized !== String(fallbackReps)) {
          handleEditReps(exerciseIndex, normalized);
        } else if (currentDraft.trim().length === 0) {
          handleEditReps(exerciseIndex, '8');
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
      if (!activePhase) {
        return;
      }
      if (rawValue.trim() === '') {
        const updated = updateExerciseInProgram(
          program,
          activePhase.phaseIndex,
          selectedSessionIndex,
          exerciseIndex,
          (ex) => ({ ...ex, loadKg: undefined })
        );
        commitUpdatedProgram(updated);
        return;
      }
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed)) {
        return;
      }
      const clampedKg = Math.min(MAX_LOAD_KG, Math.max(MIN_LOAD_KG, Math.round(parsed * 10) / 10));
      const updated = updateExerciseInProgram(
        program,
        activePhase.phaseIndex,
        selectedSessionIndex,
        exerciseIndex,
        (ex) => ({ ...ex, loadKg: clampedKg })
      );
      commitUpdatedProgram(updated);
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleEditNotes = useCallback(
    (exerciseIndex: number, nextNotes: string): void => {
      if (!activePhase) {
        return;
      }
      const updated = updateExerciseInProgram(
        program,
        activePhase.phaseIndex,
        selectedSessionIndex,
        exerciseIndex,
        (ex) => ({ ...ex, notes: nextNotes })
      );
      commitUpdatedProgram(updated);
    },
    [activePhase, program, selectedSessionIndex, commitUpdatedProgram]
  );

  const handleSubstituteExercise = useCallback(
    (exerciseIndex: number, candidateId: string): void => {
      if (!activePhase) {
        return;
      }
      const normalizedId = candidateId.trim().toLowerCase();
      if (excludedExerciseIds.has(normalizedId)) {
        setSubstitutionError(
          'Operazione bloccata: esercizio classificato Escluso dalla valutazione clinica.'
        );
        return;
      }

      const chosen = safePoolOptions.find(
        (opt) => opt.exercise.id.trim().toLowerCase() === normalizedId
      );
      if (!chosen) {
        setSubstitutionError('Esercizio non presente nel pool sicuro Idoneo / Adattato.');
        return;
      }

      setSubstitutionError(null);
      const updated = updateExerciseInProgram(
        program,
        activePhase.phaseIndex,
        selectedSessionIndex,
        exerciseIndex,
        (current) => ({
          ...current,
          id: chosen.exercise.id,
          name: chosen.exercise.name,
          exerciseRef: chosen.exercise,
          notes: chosen.modification
            ? `Adattamento clinico: ${chosen.modification}`
            : current.notes ?? chosen.exercise.execution?.cues?.[0] ?? 'Esecuzione controllata.',
        })
      );
      commitUpdatedProgram(updated);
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
        setExportErrorMessage(
          err instanceof Error ? err.message : 'Errore durante esportazione documento.'
        );
      } finally {
        setExportingFormat(null);
      }
    },
    [tier, role, dataSilo, program]
  );

  const handleLaunchPlayer = useCallback((): void => {
    if (!activePhase || !activeSession) {
      return;
    }
    const sessionTitle = `${program.athleteName} | ${activePhase.name} - ${activeSession.dayName}`;
    const allSessionExercises: readonly FormattedExercise[] = [
      ...activeSession.warmup,
      ...activeSession.exercises,
      ...activeSession.cooldown,
    ];
    if (typeof onLaunchSessionInPlayer === 'function') {
      onLaunchSessionInPlayer(sessionTitle, allSessionExercises);
    }
  }, [activePhase, activeSession, program.athleteName, onLaunchSessionInPlayer]);

  return (
    <section
      aria-label="Periodizzazione Macrociclo Piano Pro"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Testata Riepilogo Macrociclo & Metriche Scarico -40% */}
      <div
        style={{
          padding: '1.25rem',
          borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor: DELOAD_BADGE_BG,
                  border: `1px solid ${DELOAD_BADGE_BORDER}`,
                  color: ACCENT_CYAN,
                }}
              >
                MODELLO {program.periodizationMethod} • {program.durationWeeks} SETTIMANE
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor: SURFACE_SUBTLE_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  color: TEXT_SECONDARY_CONTRAST,
                }}
              >
                SCARICO -{DELOAD_VOLUME_REDUCTION_PCT}% (FATTORE {DELOAD_VOLUME_FACTOR})
              </span>
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: '1.2rem',
                fontWeight: 800,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              Programmazione Clinica (6 Mesi) — {sanitizeDisplayText(program.athleteName, 'Atleta T7')}
            </h2>
            <span style={{ fontSize: '0.82rem', color: TEXT_SECONDARY_CONTRAST }}>
              {program.sport} | Obiettivo: {program.goal} | Frequenza: {program.daysPerWeek ?? 3}{' '}
              sedute/sett. | Rischio Clinico:{' '}
              {RISK_LEVEL_LABELS[program.riskProfile.level] ?? 'Basso'} (Punteggio{' '}
              {program.riskProfile.score})
            </span>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            {typeof onBackToWizard === 'function' && (
              <button
                type="button"
                onClick={onBackToWizard}
                onFocus={(e) => handleFocus('back-wizard', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.55rem 1rem',
                  borderRadius: '10px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedControlId === 'back-wizard'),
                }}
              >
                Modifica Valutazione Clinica
              </button>
            )}

            <button
              type="button"
              onClick={handleLaunchPlayer}
              disabled={!activeSession || typeof onLaunchSessionInPlayer !== 'function'}
              onFocus={(e) => handleFocus('launch-player', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.55rem 1.15rem',
                borderRadius: '10px',
                border: `1px solid ${SUCCESS_BORDER_COLOR}`,
                backgroundColor: SUCCESS_SURFACE_BG,
                color: SUCCESS_TEXT_SAFE,
                fontSize: '0.84rem',
                fontWeight: 800,
                cursor:
                  activeSession && typeof onLaunchSessionInPlayer === 'function'
                    ? 'pointer'
                    : 'not-allowed',
                opacity: activeSession && typeof onLaunchSessionInPlayer === 'function' ? 1 : 0.6,
                ...getCommonFocusStyle(focusedControlId === 'launch-player'),
              }}
            >
              Avvia Seduta nel Workout Player
            </button>
          </div>
        </div>

        {/* KPI Volume Carico vs Scarico (-40%) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              padding: '0.75rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
              SETTIMANE CARICO / SCARICO
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
              {volumeMetrics.loadingWeeks} Carico / {volumeMetrics.deloadWeeks} Scarico
            </div>
          </div>
          <div
            style={{
              padding: '0.75rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
              SERIE MEDIE/SETT. (CARICO vs SCARICO)
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: ACCENT_CYAN }}>
              {volumeMetrics.avgWeeklySetsLoading} vs {volumeMetrics.avgWeeklySetsDeload} (-
              {volumeMetrics.observedDeloadReductionPct}%)
            </div>
          </div>
          <div
            style={{
              padding: '0.75rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
              SETTIMANE DI SCARICO (-40%)
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: WARNING_TEXT_SAFE }}>
              {volumeMetrics.deloadWeekNumbers.length > 0
                ? volumeMetrics.deloadWeekNumbers.map((w) => `S${w}`).join(', ')
                : 'Nessuna'}
            </div>
          </div>
          <div
            style={{
              padding: '0.75rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
              POOL SICURO VALUTAZIONE CLINICA
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: SUCCESS_TEXT_SAFE }}>
              {triage.summary.availableCount + triage.summary.adaptedCount} Idonei (
              {triage.summary.excludedCount} Esclusi)
            </div>
          </div>
        </div>

        {/* Timeline Interattiva 4-24 Settimane */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              color: TEXT_SECONDARY_CONTRAST,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
            }}
          >
            Timeline Interattiva Macrociclo (Settimane 1-{timelineWeeks.length})
          </span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 78px), 1fr))',
              gap: '0.45rem',
            }}
          >
            {timelineWeeks.map((slot) => {
              const isSelected = activePhase?.phaseIndex === slot.phaseIndex;
              return (
                <button
                  key={`week-${slot.weekNumber}`}
                  type="button"
                  onClick={() => {
                    setSelectedPhaseIndex(slot.phaseIndex);
                    setSelectedSessionIndex(0);
                  }}
                  onFocus={(e) => handleFocus(`week-${slot.weekNumber}`, e)}
                  onBlur={handleBlur}
                  aria-pressed={isSelected}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.4rem',
                    borderRadius: '10px',
                    border: `1px solid ${
                      isSelected
                        ? ACCENT_CYAN
                        : slot.isDeload
                          ? WARNING_BORDER_COLOR
                          : SURFACE_BORDER_SUBTLE
                    }`,
                    backgroundColor: isSelected
                      ? DELOAD_BADGE_BG
                      : slot.isDeload
                        ? WARNING_SURFACE_BG
                        : SURFACE_DARK_BG,
                    color: slot.isDeload ? WARNING_TEXT_SAFE : TEXT_PRIMARY_CONTRAST,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.15rem',
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedControlId === `week-${slot.weekNumber}`),
                  }}
                >
                  <span style={{ fontSize: '0.78rem', fontWeight: 800 }}>S{slot.weekNumber}</span>
                  <span style={{ fontSize: '0.66rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {slot.isDeload ? `SCARICO -${DELOAD_VOLUME_REDUCTION_PCT}%` : `RPE <= ${slot.rpeCap}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selettore Fasi e Sedute + Editor Manuale Inline */}
      {activePhase && (
        <div
          style={{
            padding: '1.25rem',
            borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          {/* Tabs Fasi */}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {program.phases.map((phase) => {
              const selected = phase.phaseIndex === activePhase.phaseIndex;
              const deload = isDeloadPhase(phase);
              return (
                <button
                  key={`phase-tab-${phase.phaseIndex}`}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setSelectedPhaseIndex(phase.phaseIndex);
                    setSelectedSessionIndex(0);
                  }}
                  onFocus={(e) => handleFocus(`phase-tab-${phase.phaseIndex}`, e)}
                  onBlur={handleBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.9rem',
                    borderRadius: '10px',
                    border: `1px solid ${
                      selected
                        ? ACCENT_CYAN
                        : deload
                          ? WARNING_BORDER_COLOR
                          : SURFACE_BORDER_SUBTLE
                    }`,
                    backgroundColor: selected ? DELOAD_BADGE_BG : SURFACE_SUBTLE_BG,
                    color: deload ? WARNING_TEXT_SAFE : TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedControlId === `phase-tab-${phase.phaseIndex}`),
                  }}
                >
                  {phase.name} ({phase.durationWeeks}w)
                </button>
              );
            })}
          </div>

          {/* Dettagli Fase Corrente */}
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
              {activePhase.name}{' '}
              {isDeloadPhase(activePhase) ? `— SCARICO -${DELOAD_VOLUME_REDUCTION_PCT}% VOLUME` : ''}
            </div>
            <div style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Intensità: {activePhase.intensityPctRange[0]}-{activePhase.intensityPctRange[1]}% 1RM
              | Volume: {activePhase.volumeTier} | RPE Cap: {activePhase.rpeCap}
              {typeof activePhase.kneeRomLimitDeg === 'number'
                ? ` | Vincolo ROM Ginocchio: ${activePhase.kneeRomLimitDeg} deg`
                : ''}
            </div>
            <div style={{ fontSize: '0.8rem', color: TEXT_MUTED_SAFE }}>
              {activePhase.weeklyFocus}
            </div>
          </div>

          {/* Tabs Giorni della Fase */}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {activePhase.sessions.map((session, sIdx) => {
              const isSelected = sIdx === selectedSessionIndex;
              return (
                <button
                  key={`session-tab-${activePhase.phaseIndex}-${sIdx}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedSessionIndex(sIdx)}
                  onFocus={(e) => handleFocus(`session-tab-${sIdx}`, e)}
                  onBlur={handleBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.85rem',
                    borderRadius: '10px',
                    border: `1px solid ${isSelected ? ACCENT_INDIGO : SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: isSelected ? 'rgba(94, 106, 210, 0.2)' : SURFACE_SUBTLE_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedControlId === `session-tab-${sIdx}`),
                  }}
                >
                  {session.dayName}
                </button>
              );
            })}
          </div>

          {substitutionError && (
            <div
              role="alert"
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '10px',
                backgroundColor: ERROR_SURFACE_BG,
                border: `1px solid ${ERROR_BORDER_COLOR}`,
                color: ERROR_TEXT_SAFE,
                fontSize: '0.82rem',
                fontWeight: 600,
              }}
            >
              {substitutionError}
            </div>
          )}

          {/* Editor Manuale Inline per la Seduta Attiva */}
          {activeSession && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ fontSize: '0.86rem', fontWeight: 700, color: ACCENT_CYAN }}>
                {activeSession.dayName} — {activeSession.focus} (~{activeSession.estimatedDurationMin}{' '}
                min)
              </div>

              {activeSession.exercises.length === 0 ? (
                <div
                  role="alert"
                  style={{
                    padding: '1rem',
                    borderRadius: '12px',
                    backgroundColor: WARNING_SURFACE_BG,
                    border: `1px solid ${WARNING_BORDER_COLOR}`,
                    color: WARNING_TEXT_SAFE,
                    fontSize: '0.84rem',
                  }}
                >
                  Nessun esercizio idoneo disponibile nel pool sicuro rispetto alle esclusioni
                  cliniche attive. Richiesta supervisione diretta dello staff sanitario.
                </div>
              ) : (
                activeSession.exercises.map((ex, exIdx) => (
                  <div
                    key={`${activePhase.phaseIndex}-${selectedSessionIndex}-${ex.id}-${exIdx}`}
                    style={{
                      padding: '0.95rem',
                      borderRadius: '12px',
                      backgroundColor: SURFACE_DARK_BG,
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
                      <span
                        style={{
                          fontSize: '0.92rem',
                          fontWeight: 700,
                          color: TEXT_PRIMARY_CONTRAST,
                        }}
                      >
                        {exIdx + 1}. {ex.name}
                      </span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.55rem',
                          borderRadius: '999px',
                          backgroundColor: SURFACE_SUBTLE_BG,
                          color: TEXT_SECONDARY_CONTRAST,
                        }}
                      >
                        {ex.category} | RPE {ex.rpe} | Rec {ex.restSec}s | Tempo {ex.tempo}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
                        gap: '0.65rem',
                      }}
                    >
                      {/* Sostituzione esclusiva dal pool sicuro AVAILABLE / ADAPTED */}
                      <label
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem',
                          fontSize: '0.74rem',
                          color: TEXT_SECONDARY_CONTRAST,
                          gridColumn: '1 / -1',
                          minWidth: 0,
                        }}
                      >
                        Sostituisci da Pool Sicuro (Idoneo / Adattato)
                        <select
                          value={
                            safePoolOptions.some((o) => o.exercise.id === ex.id) ? ex.id : ''
                          }
                          onChange={(e) => handleSubstituteExercise(exIdx, e.target.value)}
                          style={{
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box',
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.45rem 0.65rem',
                            borderRadius: '8px',
                            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                            backgroundColor: SURFACE_CARD_BG,
                            color: TEXT_PRIMARY_CONTRAST,
                            fontSize: '0.82rem',
                          }}
                        >
                          {!safePoolOptions.some((o) => o.exercise.id === ex.id) && (
                            <option value="">{ex.name} (Corrente)</option>
                          )}
                          {safePoolOptions.map((option) => (
                            <option key={option.exercise.id} value={option.exercise.id}>
                              [{option.status === 'ADAPTED' ? 'Adattato' : 'Idoneo'}]{' '}
                              {option.exercise.name} ({option.exercise.primaryMuscle})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem',
                          fontSize: '0.74rem',
                          color: TEXT_SECONDARY_CONTRAST,
                          minWidth: 0,
                        }}
                      >
                        Serie
                        <input
                          type="number"
                          min={MIN_SETS_ALLOWED}
                          max={MAX_SETS_ALLOWED}
                          value={ex.sets}
                          onChange={(e) => handleEditSets(exIdx, e.target.value)}
                          style={{
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box',
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.45rem 0.65rem',
                            borderRadius: '8px',
                            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                            backgroundColor: SURFACE_CARD_BG,
                            color: TEXT_PRIMARY_CONTRAST,
                            fontSize: '0.85rem',
                          }}
                        />
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem',
                          fontSize: '0.74rem',
                          color: TEXT_SECONDARY_CONTRAST,
                          minWidth: 0,
                        }}
                      >
                        Ripetizioni / Durata
                        <input
                          type="text"
                          value={
                            repsDrafts[
                              `${activePhase.phaseIndex}-${selectedSessionIndex}-${exIdx}`
                            ] ?? String(ex.reps)
                          }
                          onChange={(e) =>
                            handleRepsDraftChange(
                              `${activePhase.phaseIndex}-${selectedSessionIndex}-${exIdx}`,
                              exIdx,
                              e.target.value
                            )
                          }
                          onBlur={() =>
                            handleRepsBlur(
                              `${activePhase.phaseIndex}-${selectedSessionIndex}-${exIdx}`,
                              exIdx,
                              ex.reps
                            )
                          }
                          style={{
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box',
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.45rem 0.65rem',
                            borderRadius: '8px',
                            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                            backgroundColor: SURFACE_CARD_BG,
                            color: TEXT_PRIMARY_CONTRAST,
                            fontSize: '0.85rem',
                          }}
                        />
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem',
                          fontSize: '0.74rem',
                          color: TEXT_SECONDARY_CONTRAST,
                          minWidth: 0,
                        }}
                      >
                        Carico Manuale (kg)
                        <input
                          type="number"
                          min={MIN_LOAD_KG}
                          max={MAX_LOAD_KG}
                          step="0.5"
                          placeholder={
                            typeof ex.loadPct1RM === 'number' ? `${ex.loadPct1RM}% 1RM` : 'kg'
                          }
                          value={ex.loadKg ?? ''}
                          onChange={(e) => handleEditLoadKg(exIdx, e.target.value)}
                          style={{
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box',
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            padding: '0.45rem 0.65rem',
                            borderRadius: '8px',
                            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                            backgroundColor: SURFACE_CARD_BG,
                            color: TEXT_PRIMARY_CONTRAST,
                            fontSize: '0.85rem',
                          }}
                        />
                      </label>
                    </div>

                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                        fontSize: '0.74rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        minWidth: 0,
                      }}
                    >
                      Note Tecniche & Adattamenti Clinici
                      <input
                        type="text"
                        value={ex.notes ?? ''}
                        onChange={(e) => handleEditNotes(exIdx, e.target.value)}
                        style={{
                          width: '100%',
                          minWidth: 0,
                          boxSizing: 'border-box',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0.45rem 0.65rem',
                          borderRadius: '8px',
                          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                          backgroundColor: SURFACE_CARD_BG,
                          color: TEXT_PRIMARY_CONTRAST,
                          fontSize: '0.82rem',
                        }}
                      />
                    </label>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Barra Export 4 Formati Tier 2 (PDF, XLSX Sbloccato, DOCX, Notes) */}
      <div
        style={{
          padding: '1.15rem',
          borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem',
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
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Esportazione Scheda (4 Formati)
          </h3>
          <span style={{ fontSize: '0.74rem', color: TEXT_MUTED_SAFE }}>
            Excel .xlsx sempre modificabile (zero password o blocchi)
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
            gap: '0.65rem',
          }}
        >
          {EXPORT_BUTTON_CONFIGS.map((btn) => {
            const isLoading = exportingFormat === btn.format;
            return (
              <button
                key={btn.format}
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => void handleExport(btn.format)}
                onFocus={(e) => handleFocus(`export-${btn.format}`, e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.6rem 0.9rem',
                  borderRadius: '10px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '0.15rem',
                  cursor: exportingFormat === null ? 'pointer' : 'wait',
                  ...getCommonFocusStyle(focusedControlId === `export-${btn.format}`),
                }}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                  {isLoading ? 'Esportazione in corso...' : btn.label}
                </span>
                <span style={{ fontSize: '0.7rem', color: TEXT_MUTED_SAFE }}>{btn.detail}</span>
              </button>
            );
          })}
        </div>

        {exportStatusMessage && (
          <div
            role="status"
            style={{
              padding: '0.7rem 0.9rem',
              borderRadius: '10px',
              backgroundColor: SUCCESS_SURFACE_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              color: SUCCESS_TEXT_SAFE,
              fontSize: '0.8rem',
            }}
          >
            {exportStatusMessage}
          </div>
        )}

        {exportErrorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.7rem 0.9rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.8rem',
            }}
          >
            {exportErrorMessage}
          </div>
        )}
      </div>

      {/* Pannello Spiegazioni AI 70% Deterministica Ancorata alle Fonti Reali (ragUsed: false) */}
      <div
        data-rag-used={String(ragUsed)}
        data-ai-quota-pct={String(aiQuotaPct)}
        style={{
          padding: '1.25rem',
          borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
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
          <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            Razionale Scientifico & Spiegazioni AI ({aiQuotaPct}%)
          </h3>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              padding: '0.25rem 0.65rem',
              borderRadius: '999px',
              backgroundColor: DELOAD_BADGE_BG,
              border: `1px solid ${DELOAD_BADGE_BORDER}`,
              color: ACCENT_CYAN,
            }}
          >
            Validazione deterministica ({TIER2_AI_QUOTA_PCT}%) ancorata alle fonti scientifiche
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
            gap: '0.75rem',
            fontSize: '0.81rem',
            color: TEXT_SECONDARY_CONTRAST,
            lineHeight: 1.5,
          }}
        >
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Profilo & Anamnesi</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.athleteProfile}</p>
          </div>
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Architettura Periodizzazione</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.periodizationArchitecture}</p>
          </div>
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Prescrizioni Biomeccaniche</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.biomechanicalPrescriptions}</p>
          </div>
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Strategia VBT & Fatica</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.vbtStrategy}</p>
          </div>
        </div>

        {/* Fonti Peer-Reviewed Reali da src/data/sources.ts */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              color: TEXT_MUTED_SAFE,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Fonti Peer-Reviewed Ancorate
          </span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
              gap: '0.65rem',
            }}
          >
            {groundedSources.map((source) => (
              <article
                key={source.id}
                style={{
                  padding: '0.8rem',
                  borderRadius: '10px',
                  backgroundColor: SURFACE_DARK_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.3rem',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {source.title}
                </div>
                <div style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                  {source.authors} — {source.journal} ({source.year})
                </div>
                <div style={{ fontSize: '0.72rem', color: ACCENT_CYAN }}>
                  {source.doi ? `DOI: ${source.doi}` : source.pmid ? `PMID: ${source.pmid}` : `ID: ${source.id}`}
                  {source.cebmLevel ? ` | Oxford CEBM ${source.cebmLevel}` : ''}
                </div>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: '0.74rem',
                    color: ACCENT_CYAN,
                    textDecoration: 'underline',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  Apri Pubblicazione ({source.id})
                </a>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default MacrocyclePeriodizationView;
