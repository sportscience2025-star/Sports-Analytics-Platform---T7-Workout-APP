/**
 * src/features/programming/prebuilt/prebuiltTypes.ts
 * Scopo: Costanti di configurazione e tipi pubblici del catalogo offline di schede pre-confezionate.
 * Usato da: PrebuiltProgramsCatalog.tsx, prebuiltFixtures.ts, prebuiltFilters.ts, PrebuiltProgramCard.tsx.
 * Dipende da: ../../../types/tier.
 */

import type { DataSiloPartition, TierLevel } from '../../../types/tier';

export const SEARCH_DEBOUNCE_MS = 250;
export const ALL_FILTER_OPTION = 'Tutte';

export const PREBUILT_CATEGORIES: readonly (PrebuiltProgramCategory | 'Tutte')[] = Object.freeze([
  'Tutte',
  'Ipertrofia',
  'Forza Base',
  'Tonificazione',
  'Sport',
  'Riabilitazione Generica',
]);

export const TIER1_GATING_NOTICE =
  'Modalità Piano Base: parametri standardizzati offline, razionali didattici statici e nessuna connessione a Data Analysis.';

/** Categorie ufficiali del catalogo schede standardizzate. */
export type PrebuiltProgramCategory =
  | 'Ipertrofia'
  | 'Forza Base'
  | 'Tonificazione'
  | 'Sport'
  | 'Riabilitazione Generica';

/** Singolo esercizio prescritto all'interno di una scheda pre-confezionata offline. */
export interface PrebuiltExercisePreset {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly equipment: string;
  readonly sets: number;
  readonly repsOrDuration: string;
  readonly indicativeLoadLabel: string;
  readonly defaultLoadKg: number;
  readonly restSec: number;
  readonly technicalNote: string;
}

/** Scheda pre-confezionata completa con razionale didattico statico pre-redatto. */
export interface PrebuiltProgramPreset {
  readonly id: string;
  readonly title: string;
  readonly category: PrebuiltProgramCategory;
  readonly sport: string;
  readonly levelLabel: 'Principiante' | 'Intermedio';
  readonly frequencyPerWeek: number;
  readonly estimatedDurationMin: number;
  readonly summary: string;
  readonly staticRationale: string;
  readonly exercises: readonly PrebuiltExercisePreset[];
}

/** Filtri di ricerca del catalogo pre-confezionato. */
export interface PrebuiltCatalogFilters {
  readonly query: string;
  readonly category: PrebuiltProgramCategory | 'Tutte';
  readonly sport: string;
}

export interface PrebuiltProgramsCatalogProps {
  /** Callback invocata al click su "Avvia Sessione" di una scheda pre-confezionata. */
  readonly onStartProgram: (program: PrebuiltProgramPreset) => void;
  /** Callback invocata al click su "Avvia Workout Libero". */
  readonly onStartFreeWorkout: () => void;
  /** Piano attivo per enforcement export PDF Read-Only. */
  readonly tier?: TierLevel;
  /** Partizione dati attiva. */
  readonly siloPartition?: DataSiloPartition;
  /** Elenco opzionale di preset per test o override. */
  readonly programs?: readonly PrebuiltProgramPreset[];
}
