/**
 * src/features/programming/macrocycle/macrocycleConstants.ts
 * Scopo: Costanti, tipi pubblici e funzioni pure per la timeline e la modifica immutabile del macrociclo.
 * Usato da: MacrocyclePeriodizationView.tsx e sotto-componenti in macrocycle/.
 * Dipende da: ../../types/program, ../../types/exercise, ../../services/api/contracts, ../../services/api/anamnestic-periodization-client, ../../services/export/UnifiedExportService.
 */

import type { FormattedExercise, PhaseBlueprint, WorkoutProgram, WorkoutSession } from '../../../types/program';
import type { Exercise } from '../../../types/exercise';
import type { MacrocycleTier2Response } from '../../../services/api/contracts';
import { isDeloadPhase } from '../../../services/api/anamnestic-periodization-client';
import type { ExportFormat } from '../../../services/export/UnifiedExportService';

export const MACROCYCLE_VIEW_RADIUS_PX = 16;
export const MIN_SETS_ALLOWED = 1;
export const MAX_SETS_ALLOWED = 12;
export const MIN_LOAD_KG = 0;
export const MAX_LOAD_KG = 500;
export const DEFAULT_EXERCISE_SETS = 3;
export const SUCCESS_TEXT_SAFE = '#34D399';
export const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
export const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';
export const DELOAD_BADGE_BG = 'rgba(56, 189, 248, 0.12)';
export const DELOAD_BADGE_BORDER = 'rgba(56, 189, 248, 0.42)';

export const EXPORT_BUTTON_CONFIGS: ReadonlyArray<{
  readonly format: ExportFormat;
  readonly label: string;
  readonly detail: string;
}> = Object.freeze([
  { format: 'pdf', label: 'Esporta PDF', detail: 'PDF statico di sola lettura' },
  { format: 'xlsx', label: 'Esporta Excel (.xlsx)', detail: 'Foglio di calcolo modificabile' },
  { format: 'docx', label: 'Esporta Word (.docx)', detail: 'Documento modificabile' },
  { format: 'notes', label: 'Esporta Notes (.txt)', detail: 'Testo UTF-8 Apple Notes' },
]);

export const RISK_LEVEL_LABELS: Readonly<Record<string, string>> = Object.freeze({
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
  /** Risposta completa del macrociclo generato da `generateTier2Macrocycle`. */
  readonly macrocycle: MacrocycleTier2Response;
  /** Callback opzionale notificata dopo modifiche manuali inline su esercizi/serie/kg/note. */
  readonly onMacrocycleChange?: (updated: MacrocycleTier2Response) => void;
  /** Callback per lanciare una seduta direttamente nel `WorkoutPlayerView`. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[]
  ) => void;
  /** Callback opzionale per tornare allo step di Triage Anamnestico 119. */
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
export function updateExerciseInProgram(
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
