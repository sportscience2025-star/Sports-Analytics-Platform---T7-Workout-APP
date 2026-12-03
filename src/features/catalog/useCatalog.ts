/**
 * src/features/catalog/useCatalog.ts
 * Custom hook per il modulo Catalogo Esercizi.
 * Incapsula lo stato di ricerca, multi-filtri, paginazione e integrazione opzionale
 * con gli esercizi personalizzati autorizzati dal Tier attivo.
 * Rispetta la Regola 01 (zero any, zero emoji), Regola 02 (costanti in MAIUSCOLO) e Regola R3.
 */

import { useMemo } from 'react';
import {
  useExerciseCatalog,
  matchExerciseMuscle,
  type UseExerciseCatalogOptions,
  type UseExerciseCatalogReturn,
} from '../../hooks/useExerciseCatalog';
import type { Exercise } from '../../types/exercise';

export interface UseCatalogOptions extends UseExerciseCatalogOptions {
  /** Esercizi custom athlete-scoped da unire al catalogo quando consentito dal Tier. */
  readonly customExercises?: readonly Exercise[];
}

export type UseCatalogReturn = UseExerciseCatalogReturn;

/**
 * Hook del Catalogo Esercizi che estende `useExerciseCatalog` integrando in sicurezza
 * eventuali esercizi personalizzati autorizzati dal piano attivo.
 *
 * @param options - Opzioni di paginazione, filtri iniziali ed esercizi custom
 * @returns Stato filtrato, paginato e setter dei controlli di ricerca
 */
export function useCatalog(options: UseCatalogOptions = {}): UseCatalogReturn {
  const baseCatalog = useExerciseCatalog(options);
  const customExercises = options.customExercises;

  const extraFilteredCustom = useMemo<Exercise[]>(() => {
    if (!customExercises || customExercises.length === 0) {
      return [];
    }
    const queryNorm = baseCatalog.searchQuery.trim().toLowerCase();

    return customExercises.filter((exercise) => {
      if (queryNorm) {
        const matchName = exercise.name.toLowerCase().includes(queryNorm);
        const matchNameEn = exercise.nameEn ? exercise.nameEn.toLowerCase().includes(queryNorm) : false;
        const matchMuscle = exercise.muscles.some((m) => m.toLowerCase().includes(queryNorm));
        const matchTags = exercise.tags ? exercise.tags.some((t) => t.toLowerCase().includes(queryNorm)) : false;
        const matchDesc = exercise.description.toLowerCase().includes(queryNorm);
        if (!matchName && !matchNameEn && !matchMuscle && !matchTags && !matchDesc) {
          return false;
        }
      }
      if (
        baseCatalog.selectedMuscle !== 'Tutti' &&
        !matchExerciseMuscle(exercise, baseCatalog.selectedMuscle)
      ) {
        return false;
      }
      if (
        baseCatalog.selectedQuality !== 'Tutte' &&
        exercise.quality !== baseCatalog.selectedQuality
      ) {
        return false;
      }
      if (baseCatalog.selectedLevel !== 'Tutti' && exercise.level !== baseCatalog.selectedLevel) {
        return false;
      }
      if (
        baseCatalog.selectedEquipment !== 'Tutta' &&
        !exercise.equipment.toLowerCase().includes(baseCatalog.selectedEquipment.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [
    customExercises,
    baseCatalog.searchQuery,
    baseCatalog.selectedMuscle,
    baseCatalog.selectedQuality,
    baseCatalog.selectedLevel,
    baseCatalog.selectedEquipment,
  ]);

  return useMemo<UseCatalogReturn>(() => {
    if (extraFilteredCustom.length === 0) {
      return baseCatalog;
    }

    const existingIds = new Set(baseCatalog.filteredExercises.map((ex) => ex.id));
    const uniqueExtras = extraFilteredCustom.filter((ex) => !existingIds.has(ex.id));
    if (uniqueExtras.length === 0) {
      return baseCatalog;
    }

    const mergedFiltered = [...uniqueExtras, ...baseCatalog.filteredExercises];
    const totalCount = mergedFiltered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / baseCatalog.pageSize));
    const safePage = Math.min(baseCatalog.page, totalPages);
    const startIndex = (safePage - 1) * baseCatalog.pageSize;

    return {
      ...baseCatalog,
      filteredExercises: mergedFiltered,
      paginatedExercises: mergedFiltered.slice(startIndex, startIndex + baseCatalog.pageSize),
      totalCount,
      totalPages,
    };
  }, [baseCatalog, extraFilteredCustom]);
}
