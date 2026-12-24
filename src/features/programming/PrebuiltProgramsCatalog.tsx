/**
 * src/features/programming/PrebuiltProgramsCatalog.tsx
 * Scopo: Facciata snella del catalogo offline-first di schede pre-confezionate con ricerca debounce e delega a ./prebuilt/.
 * Usato da: ProgrammingView.tsx, index.ts, tests/workout-player-base.test.ts.
 * Dipende da: React, useDismissiblePopover, EmptyState, ReadOnlyPdfExport, ./prebuilt/.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { useFavorites } from '../../hooks/useFavorites';
import { EmptyState } from '../../components/common/EmptyState';
import { exportPrebuiltProgramReadOnlyPdf } from './ReadOnlyPdfExport';
import { SILO1_CONSUMER } from '../../types/tier';
import {
  ALL_FILTER_OPTION,
  PREBUILT_CATEGORIES,
  PREBUILT_PROGRAMS,
  PrebuiltFiltersBar,
  PrebuiltProgramCard,
  SEARCH_DEBOUNCE_MS,
  TIER1_GATING_NOTICE,
  filterPrebuiltPrograms,
  resolvePresetForDailyWorkout,
  type PrebuiltCatalogFilters,
  type PrebuiltExercisePreset,
  type PrebuiltProgramCategory,
  type PrebuiltProgramPreset,
  type PrebuiltProgramsCatalogProps,
} from './prebuilt';

export {
  ALL_FILTER_OPTION,
  PREBUILT_CATEGORIES,
  PREBUILT_PROGRAMS,
  SEARCH_DEBOUNCE_MS,
  TIER1_GATING_NOTICE,
  filterPrebuiltPrograms,
  resolvePresetForDailyWorkout,
};
export type {
  PrebuiltCatalogFilters,
  PrebuiltExercisePreset,
  PrebuiltProgramCategory,
  PrebuiltProgramPreset,
  PrebuiltProgramsCatalogProps,
};

/**
 * Catalogo offline-first delle schede standardizzate con razionali didattici statici,
 * ricerca con debounce 250ms, pulsante "Avvia Sessione", "Avvia Workout Libero" ed export PDF statico.
 *
 * @param props - Callback di avvio sessione, tier e partizione dati attiva
 * @returns Vista catalogo schede pre-confezionate
 */
export const PrebuiltProgramsCatalog: React.FC<PrebuiltProgramsCatalogProps> = ({
  onStartProgram,
  onStartFreeWorkout,
  tier = 'tier1',
  siloPartition = SILO1_CONSUMER,
  programs = PREBUILT_PROGRAMS,
}) => {
  const { isProgramFavorite, toggleProgramFavorite } = useFavorites();
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<PrebuiltProgramCategory | 'Tutte'>(
    ALL_FILTER_OPTION
  );
  const [selectedSport, setSelectedSport] = useState<string>(ALL_FILTER_OPTION);
  const [exportStatusMessage, setExportStatusMessage] = useState<string | null>(null);
  const [exportingProgramId, setExportingProgramId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [searchInput]);

  const availableSports = useMemo<readonly string[]>(() => {
    const set = new Set<string>();
    programs.forEach((p) => set.add(p.sport));
    return [ALL_FILTER_OPTION, ...Array.from(set).sort((a, b) => a.localeCompare(b, 'it'))];
  }, [programs]);

  const filteredPrograms = useMemo(
    () =>
      filterPrebuiltPrograms(programs, {
        query: debouncedQuery,
        category: selectedCategory,
        sport: selectedSport,
      }),
    [programs, debouncedQuery, selectedCategory, selectedSport]
  );

  const handleResetFilters = useCallback((): void => {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedCategory(ALL_FILTER_OPTION);
    setSelectedSport(ALL_FILTER_OPTION);
  }, []);

  const handleExportPdf = useCallback(
    async (program: PrebuiltProgramPreset): Promise<void> => {
      setExportingProgramId(program.id);
      setExportStatusMessage(null);
      try {
        const result = await exportPrebuiltProgramReadOnlyPdf(program, {
          tier,
          siloPartition,
          autoDownload: true,
        });
        setExportStatusMessage(
          result.ok
            ? `PDF Read-Only "${result.filename}" generato in locale.`
            : result.message
        );
      } catch (err: unknown) {
        setExportStatusMessage(
          err instanceof Error
            ? err.message
            : 'Impossibile generare il PDF Read-Only. Consulta la scheda in-app.'
        );
      } finally {
        setExportingProgramId(null);
      }
    },
    [tier, siloPartition]
  );

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) setFocusedId(id);
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  return (
    <section
      aria-label="Catalogo Schede Pre-Confezionate Piano Base"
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
      <PrebuiltFiltersBar
        tier={tier}
        searchInput={searchInput}
        selectedSport={selectedSport}
        availableSports={availableSports}
        selectedCategory={selectedCategory}
        focusedId={focusedId}
        onStartFreeWorkout={onStartFreeWorkout}
        onSearchChange={setSearchInput}
        onSportChange={setSelectedSport}
        onCategoryChange={setSelectedCategory}
        onControlFocus={handleFocus}
        onControlBlur={handleBlur}
      />

      {exportStatusMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            color: '#6ee7b7',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          {exportStatusMessage}
        </div>
      )}

      {filteredPrograms.length === 0 ? (
        <EmptyState
          title="Nessuna scheda trovata"
          description="Nessun programma standardizzato corrisponde ai filtri attuali. Ripristina i filtri o avvia un Workout Libero."
          actionLabel="Ripristina filtri"
          onAction={handleResetFilters}
        />
      ) : (
        <div className="t7-prebuilt-grid">
          {filteredPrograms.map((program) => (
            <PrebuiltProgramCard
              key={program.id}
              program={program}
              isExporting={exportingProgramId === program.id}
              focusedId={focusedId}
              isFavorite={isProgramFavorite(program.id)}
              onToggleFavorite={toggleProgramFavorite}
              onStart={onStartProgram}
              onExportPdf={(target) => {
                void handleExportPdf(target);
              }}
              onControlFocus={handleFocus}
              onControlBlur={handleBlur}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default PrebuiltProgramsCatalog;
