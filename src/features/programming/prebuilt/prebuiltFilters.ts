/**
 * src/features/programming/prebuilt/prebuiltFilters.ts
 * Scopo: Funzioni pure di filtraggio del catalogo schede e risoluzione dei preset dalle sessioni giornaliere.
 * Usato da: PrebuiltProgramsCatalog.tsx e suite di test.
 * Dipende da: ./prebuiltTypes, ./prebuiltFixtures.
 */

import {
  ALL_FILTER_OPTION,
  type PrebuiltCatalogFilters,
  type PrebuiltProgramPreset,
} from './prebuiltTypes';
import { DAILY_WORKOUT_PRESET_MAP, PREBUILT_PROGRAMS } from './prebuiltFixtures';

/**
 * Filtra in modo puro l'archivio delle schede pre-confezionate per testo, categoria e sport.
 *
 * @param programs - Elenco schede pre-confezionate disponibili
 * @param filters - Filtri attivi (`query`, `category`, `sport`)
 * @returns Sottoinsieme filtrato delle schede corrispondenti
 */
export function filterPrebuiltPrograms(
  programs: readonly PrebuiltProgramPreset[],
  filters: PrebuiltCatalogFilters
): readonly PrebuiltProgramPreset[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const normalizedSport = filters.sport.trim().toLowerCase();

  return programs.filter((program) => {
    if (filters.category !== ALL_FILTER_OPTION && program.category !== filters.category) {
      return false;
    }

    if (
      normalizedSport.length > 0 &&
      normalizedSport !== ALL_FILTER_OPTION.toLowerCase() &&
      program.sport.toLowerCase() !== normalizedSport
    ) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      program.title,
      program.category,
      program.sport,
      program.summary,
      program.staticRationale,
      ...program.exercises.map((ex) => `${ex.exerciseName} ${ex.primaryMuscle} ${ex.equipment}`),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

/**
 * Risolve in modo puro il preset pre-confezionato e il titolo operativo corrispondente
 * a una sessione giornaliera avviata dalla Dashboard (es. `wkt_today_01`).
 *
 * @param workoutId - Identificativo della scheda giornaliera o preset
 * @returns Oggetto con preset risolto (`null` per Workout Libero) e titolo opzionale
 */
export function resolvePresetForDailyWorkout(
  workoutId: string | null | undefined
): { readonly preset: PrebuiltProgramPreset | null; readonly titleOverride?: string } {
  const cleanId = typeof workoutId === 'string' ? workoutId.trim() : '';
  if (!cleanId) {
    return { preset: null };
  }

  const mapped = DAILY_WORKOUT_PRESET_MAP[cleanId];
  if (mapped) {
    const preset = PREBUILT_PROGRAMS.find((p) => p.id === mapped.presetId) ?? null;
    return {
      preset,
      titleOverride: mapped.titleOverride,
    };
  }

  const directPreset = PREBUILT_PROGRAMS.find((p) => p.id === cleanId) ?? null;
  if (directPreset) {
    return { preset: directPreset };
  }

  return { preset: null };
}
