/**
 * src/features/favorites/FavoritesView.tsx
 * Visualizzatore completo degli Esercizi Preferiti (Cockpit Dark Theme).
 * Integrato con scoping athlete-specific tramite `useFavorites`, `useAthleteContext`,
 * `ViewStateContainer`, etichetta singolare/plurale corretta e griglia CSS responsive.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari).
 * - Regola 02: Zero numeri magici, costanti in MAIUSCOLO.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { useFavorites } from '../../hooks/useFavorites';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { getAllExercises } from '../../data/exercises';
import { ExerciseCard } from '../catalog/ExerciseCard';
import { ExerciseBiomechanicsModal } from '../catalog/ExerciseBiomechanicsModal';
import { MultiParamFilterBar } from '../catalog/MultiParamFilterBar';
import { matchExerciseMuscle } from '../../hooks/useExerciseCatalog';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import type { Exercise } from '../../types/exercise';

const SINGULAR_SAVED_LABEL = 'esercizio salvato';
const PLURAL_SAVED_LABEL = 'esercizi salvati';

/**
 * View del modulo Preferiti con isolamento per atleta attivo e gestione dei 4 stati UI.
 */
export const FavoritesView: React.FC = () => {
  const { athleteFullName } = useAthleteContext();
  const {
    isFavorite,
    toggleFavorite,
    favoritesCount,
    getFavoriteExercises,
    isHydrated,
  } = useFavorites();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedMuscle, setSelectedMuscle] = useState<string>('Tutti');
  const [selectedLevel, setSelectedLevel] = useState<string>('Tutti');
  const [selectedEquipment, setSelectedEquipment] = useState<string>('Tutta');
  const [selectedQuality, setSelectedQuality] = useState<string>('Tutte');
  const [modalExercise, setModalExercise] = useState<Exercise | null>(null);

  const catalogExercises = useMemo<Exercise[]>(() => getAllExercises(), []);

  // Recupera tutti gli esercizi preferiti dell'atleta attivo (inclusi eventuali custom Tier 2/3)
  const allFavExercises = useMemo<Exercise[]>(
    () => getFavoriteExercises(catalogExercises),
    [getFavoriteExercises, catalogExercises]
  );

  // Filtra per ricerca e parametri con logica identica al catalogo
  const filteredFavorites = useMemo<Exercise[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return allFavExercises.filter((ex) => {
      if (selectedMuscle !== 'Tutti' && !matchExerciseMuscle(ex, selectedMuscle)) return false;
      if (selectedLevel !== 'Tutti' && ex.level !== selectedLevel) return false;
      if (selectedQuality !== 'Tutte' && ex.quality !== selectedQuality) return false;
      if (
        selectedEquipment !== 'Tutta' &&
        !ex.equipment.toLowerCase().includes(selectedEquipment.toLowerCase())
      ) {
        return false;
      }

      if (!q) return true;
      const matchName = ex.name.toLowerCase().includes(q);
      const matchDesc = ex.description.toLowerCase().includes(q);
      const matchEquip = ex.equipment.toLowerCase().includes(q);
      const matchMuscles = ex.muscles
        ? ex.muscles.some((m) => m.toLowerCase().includes(q))
        : false;
      return matchName || matchDesc || matchEquip || matchMuscles;
    });
  }, [
    allFavExercises,
    searchQuery,
    selectedMuscle,
    selectedLevel,
    selectedEquipment,
    selectedQuality,
  ]);

  const isFilterActive =
    searchQuery.trim().length > 0 ||
    selectedMuscle !== 'Tutti' ||
    selectedLevel !== 'Tutti' ||
    selectedEquipment !== 'Tutta' ||
    selectedQuality !== 'Tutte';

  const handleResetFilters = useCallback((): void => {
    setSearchQuery('');
    setSelectedMuscle('Tutti');
    setSelectedLevel('Tutti');
    setSelectedEquipment('Tutta');
    setSelectedQuality('Tutte');
  }, []);

  const countUnitLabel = favoritesCount === 1 ? SINGULAR_SAVED_LABEL : PLURAL_SAVED_LABEL;
  const viewState = !isHydrated && favoritesCount === 0
    ? 'loading'
    : favoritesCount === 0 || filteredFavorites.length === 0
      ? 'empty'
      : 'populated';

  return (
    <div className="favorites-view-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header Modulo */}
      <section
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          borderBottom: '1px solid var(--border, #1f293d)',
          paddingBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#f87171',
                border: '1px solid rgba(239, 68, 68, 0.3)',
              }}
            >
              LA TUA LIBRERIA
            </span>
            <span
              className="results-counter-pill"
              style={{
                fontSize: '0.8rem',
                color: 'var(--text-secondary, #94a3b8)',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              <strong style={{ color: '#f87171' }}>{favoritesCount}</strong> {countUnitLabel}
            </span>
            {athleteFullName && (
              <span
                style={{
                  fontSize: '0.75rem',
                  color: '#38bdf8',
                  background: 'rgba(56, 189, 248, 0.1)',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  fontWeight: 600,
                }}
              >
                Atleta: {athleteFullName}
              </span>
            )}
          </div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0, color: 'var(--text-primary, #f1f5f9)' }}>
            Esercizi Preferiti
          </h2>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary, #94a3b8)' }}>
            Libreria personalizzata per {athleteFullName || 'l\'atleta attivo'} per la consultazione rapida e la composizione schede.
          </p>
        </div>
      </section>

      {/* Toolbar Ricerca & Filtri (visibile quando ci sono preferiti) */}
      {favoritesCount > 0 && (
        <MultiParamFilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedMuscle={selectedMuscle}
          onMuscleChange={setSelectedMuscle}
          selectedLevel={selectedLevel}
          onLevelChange={setSelectedLevel}
          selectedEquipment={selectedEquipment}
          onEquipmentChange={setSelectedEquipment}
          selectedQuality={selectedQuality}
          onQualityChange={setSelectedQuality}
          onResetFilters={handleResetFilters}
          isFilterActive={isFilterActive}
        />
      )}

      {/* Griglia Esercizi Preferiti o Empty State orchestrati da ViewStateContainer */}
      <ViewStateContainer
        state={viewState}
        populatedAriaLabel="Griglia esercizi preferiti"
        loadingProps={{
          variant: 'card',
          rows: 3,
          label: 'Caricamento preferiti atleta in corso...',
        }}
        emptyProps={
          favoritesCount === 0
            ? {
                title: 'Nessun esercizio salvato',
                description:
                  'Non hai ancora salvato alcun esercizio nei preferiti di questo atleta. Clicca sull\'icona del cuore nel catalogo per aggiungerli qui.',
              }
            : {
                title: 'Nessun preferito corrispondente',
                description:
                  'Nessun esercizio preferito corrisponde ai filtri di ricerca selezionati.',
                actionLabel: 'Reimposta Filtri',
                onAction: handleResetFilters,
              }
        }
      >
        <section className="catalog-grid favorites-grid">
          {filteredFavorites.map((exercise) => (
            <ExerciseCard
              key={exercise.id}
              exercise={exercise}
              isFavorite={isFavorite(exercise.id)}
              onToggleFavorite={toggleFavorite}
              onOpenDetailModal={setModalExercise}
            />
          ))}
        </section>
      </ViewStateContainer>

      {/* Modale Dettaglio Biomeccanico */}
      <ExerciseBiomechanicsModal
        exercise={modalExercise}
        isOpen={modalExercise !== null}
        onClose={() => setModalExercise(null)}
        isFavorite={modalExercise ? isFavorite(modalExercise.id) : false}
        onToggleFavorite={toggleFavorite}
      />
    </div>
  );
};
