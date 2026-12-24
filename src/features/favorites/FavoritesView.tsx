/**
 * src/features/favorites/FavoritesView.tsx
 * Visualizzatore dei Preferiti lineari (esercizi 3D e schede pre-confezionate).
 * Integrato con scoping athlete-specific tramite `useFavorites`, `useAthleteContext`,
 * `useTier` (perimetro Piano Base lineare senza cartelle/tag/fonti/custom/AI),
 * `ViewStateContainer`, etichette singolare/plurale corrette e griglia CSS responsive.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari), strict TS, zero any.
 * - Regola 02: Zero numeri magici, costanti in MAIUSCOLO.
 * - Regola 11: Italiano corretto con accenti, nessun termine tecnico o ID interno esposto.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { useFavorites } from '../../hooks/useFavorites';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { getAllExercises } from '../../data/exercises';
import { ExerciseCard } from '../catalog/ExerciseCard';
import {
  ExerciseBiomechanicsModal,
  assessExerciseRtpCaution,
} from '../catalog/ExerciseBiomechanicsModal';
import { MultiParamFilterBar } from '../catalog/MultiParamFilterBar';
import { PREBUILT_PROGRAMS, type PrebuiltProgramPreset } from '../programming/prebuilt';
import { matchExerciseMuscle } from '../../hooks/useExerciseCatalog';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { TierUpgradeModal } from '../../components/layout/TierUpgradeModal';
import type { CanonicalModuleItem } from '../../components/layout/navigation-config';
import type { Exercise } from '../../types/exercise';
import { BookmarkToggleBtn } from './BookmarkToggleBtn';
import { ProFavoritesView } from './ProFavoritesView';
import { EnterpriseFavoritesView } from './EnterpriseFavoritesView';

type FavoriteKindFilter = 'all' | 'exercises' | 'programs';

const CATALOG_HASH = '#catalogo';
const PROGRAMMING_HASH = '#programmazione';
const EXPLORE_CATALOG_LABEL = 'Esplora Catalogo';
const EXPLORE_PROGRAMS_LABEL = 'Esplora Schede Base';
const GO_TO_PROGRAMMING_LABEL = 'Vai a Programmazione';
const MIN_TOUCH_TARGET_PX = 44;

const FAVORITES_PRO_UPGRADE_TARGET: CanonicalModuleItem = {
  id: 'favorites',
  label: 'Cartelle Tematiche e Tag Personalizzati',
  shortLabel: 'Preferiti Pro',
  hash: '#preferiti',
  description:
    'Organizza esercizi, schede riutilizzabili, video personali e fonti scientifiche con cartelle tematiche e tag dedicati.',
  requiredTier: 'tier2',
  isMobilePrimary: false,
  upgradeBenefits: Object.freeze([
    'Cartelle tematiche dedicate e tag personalizzati',
    'Salvataggio di fonti scientifiche e note di studio',
    'Modelli di programma riutilizzabili per i tuoi clienti',
  ]),
};

/**
 * Formatta l'etichetta grammaticale corretta (singolare/plurale) del conteggio preferiti.
 *
 * @param exerciseCount - Numero di esercizi salvati
 * @param programCount - Numero di schede pre-confezionate salvate
 * @returns Stringa italiana coerente con singolare e plurale
 */
export function formatFavoritesCountLabel(exerciseCount: number, programCount: number): string {
  const safeEx = Math.max(0, Math.floor(exerciseCount));
  const safeProg = Math.max(0, Math.floor(programCount));

  if (safeEx === 0 && safeProg === 0) {
    return 'elementi salvati';
  }
  if (safeProg === 0) {
    return safeEx === 1 ? 'esercizio salvato' : 'esercizi salvati';
  }
  if (safeEx === 0) {
    return safeProg === 1 ? 'scheda salvata' : 'schede salvate';
  }
  const exPart = safeEx === 1 ? '1 esercizio' : `${safeEx} esercizi`;
  const progPart = safeProg === 1 ? '1 scheda' : `${safeProg} schede`;
  return `${exPart} e ${progPart} salvati`;
}

/**
 * View del modulo Preferiti con lista lineare per esercizi 3D e schede pre-confezionate.
 */
export const FavoritesView: React.FC = () => {
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const { isTier1, isTier3 } = useTier();
  const {
    isFavorite,
    toggleFavorite,
    isProgramFavorite,
    toggleProgramFavorite,
    exerciseFavoritesCount,
    programFavoritesCount,
    favoritesCount,
    getFavoriteExercises,
    getFavoritePrograms,
    isHydrated,
  } = useFavorites();

  const [kindFilter, setKindFilter] = useState<FavoriteKindFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedMuscle, setSelectedMuscle] = useState<string>('Tutti');
  const [selectedLevel, setSelectedLevel] = useState<string>('Tutti');
  const [selectedEquipment, setSelectedEquipment] = useState<string>('Tutta');
  const [selectedQuality, setSelectedQuality] = useState<string>('Tutte');
  const [modalExercise, setModalExercise] = useState<Exercise | null>(null);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState<boolean>(false);

  const catalogExercises = useMemo<Exercise[]>(() => getAllExercises(), []);

  // Recupera tutti gli esercizi preferiti dell'atleta attivo (zero custom nel Piano Base)
  const allFavExercises = useMemo<Exercise[]>(
    () => getFavoriteExercises(catalogExercises),
    [getFavoriteExercises, catalogExercises]
  );

  // Risolve le schede pre-confezionate salvate tramite puntatore ID senza duplicazioni
  const allFavPrograms = useMemo<PrebuiltProgramPreset[]>(
    () => getFavoritePrograms(PREBUILT_PROGRAMS),
    [getFavoritePrograms]
  );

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
    setKindFilter('all');
  }, []);

  const handleExploreCatalog = useCallback((): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = CATALOG_HASH;
    }
  }, []);

  const handleGoToProgramming = useCallback((): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = PROGRAMMING_HASH;
    }
  }, []);

  const cautionsByExerciseId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof assessExerciseRtpCaution>>();
    for (const ex of allFavExercises) {
      const result = assessExerciseRtpCaution(ex, selectedAthlete);
      if (result.flagged) {
        map.set(ex.id, result);
      }
    }
    return map;
  }, [allFavExercises, selectedAthlete]);

  const modalCaution = modalExercise
    ? cautionsByExerciseId.get(modalExercise.id)
    : undefined;

  const showPrograms = (kindFilter === 'all' || kindFilter === 'programs') && allFavPrograms.length > 0;
  const showExercises = (kindFilter === 'all' || kindFilter === 'exercises') && filteredFavorites.length > 0;
  const hasVisibleContent = showPrograms || showExercises;

  const countDescription = formatFavoritesCountLabel(exerciseFavoritesCount, programFavoritesCount);
  const showSplitCounter = exerciseFavoritesCount > 0 && programFavoritesCount > 0;

  const viewState =
    !isHydrated && favoritesCount === 0
      ? 'loading'
      : favoritesCount === 0 || !hasVisibleContent
        ? 'empty'
        : 'populated';

  if (isTier3) {
    return <EnterpriseFavoritesView />;
  }

  if (!isTier1) {
    return (
      <>
        <ProFavoritesView onUpgradeClick={() => setIsUpgradeModalOpen(true)} />
        <TierUpgradeModal
          isOpen={isUpgradeModalOpen}
          targetModule={{
            ...FAVORITES_PRO_UPGRADE_TARGET,
            requiredTier: 'tier3',
            label: 'Preferiti Club e Ricerca Avanzata',
          }}
          onClose={() => setIsUpgradeModalOpen(false)}
        />
      </>
    );
  }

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
              {isTier1 ? 'LISTA LINEARE' : 'LA TUA LIBRERIA'}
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
              {showSplitCounter ? (
                <strong style={{ color: '#f87171' }}>{countDescription}</strong>
              ) : (
                <>
                  <strong style={{ color: '#f87171' }}>{favoritesCount}</strong> {countDescription}
                </>
              )}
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
            {cautionsByExerciseId.size > 0 && (
              <span
                role="status"
                title="Numero di esercizi preferiti con cautela clinica RTP attiva per l'atleta selezionato."
                style={{
                  fontSize: '0.75rem',
                  color: '#F0B429',
                  background: 'rgba(240, 180, 41, 0.12)',
                  border: '1px solid rgba(240, 180, 41, 0.38)',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  fontWeight: 700,
                }}
              >
                Attenzione RTP: {cautionsByExerciseId.size}
              </span>
            )}
          </div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0, color: 'var(--text-primary, #f1f5f9)' }}>
            Preferiti
          </h2>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary, #94a3b8)' }}>
            Accesso rapido a esercizi 3D e schede pre-confezionate salvate per {athleteFullName || "l'atleta attivo"}, senza duplicare file sul dispositivo.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoToProgramming}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 1rem',
            borderRadius: '0.5rem',
            border: '1px solid rgba(94, 106, 210, 0.65)',
            background: '#5E6AD2',
            color: '#F3F5F7',
            fontSize: '0.85rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            boxSizing: 'border-box',
          }}
        >
          <span>{GO_TO_PROGRAMMING_LABEL}</span>
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </button>
      </section>

      {/* Nota perimetro Piano Base */}
      {isTier1 && (
        <section
          role="note"
          aria-label="Perimetro preferiti Piano Base"
          style={{
            background: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            borderRadius: '0.75rem',
            padding: '0.85rem 1.15rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <span style={{ fontSize: '0.8rem', color: '#cbd5e1', flex: '1 1 260px', lineHeight: 1.45 }}>
            <strong style={{ color: '#38bdf8' }}>Lista lineare del Piano Base:</strong> puoi salvare esercizi 3D e schede pre-confezionate. Cartelle tematiche, tag, fonti scientifiche e video personali sono disponibili dal Piano Pro.
          </span>
          <button
            type="button"
            onClick={() => setIsUpgradeModalOpen(true)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.95rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: 'rgba(56, 189, 248, 0.14)',
              color: '#38bdf8',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Scopri Piano Pro
          </button>
        </section>
      )}

      {/* Filtri tipo rapido (solo quando ci sono preferiti salvati) */}
      {favoritesCount > 0 && (
        <div
          role="group"
          aria-label="Filtra tipologia preferiti"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}
        >
          {(
            [
              { id: 'all', label: `Tutti (${favoritesCount})` },
              { id: 'exercises', label: `Esercizi 3D (${exerciseFavoritesCount})` },
              { id: 'programs', label: `Schede base (${programFavoritesCount})` },
            ] as const
          ).map((tab) => {
            const active = kindFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setKindFilter(tab.id)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.4rem 0.9rem',
                  borderRadius: '999px',
                  border: active
                    ? '1px solid rgba(239, 68, 68, 0.55)'
                    : '1px solid rgba(148, 163, 184, 0.3)',
                  background: active ? 'rgba(239, 68, 68, 0.16)' : 'rgba(15, 23, 42, 0.65)',
                  color: active ? '#fecaca' : '#cbd5e1',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Toolbar Ricerca & Filtri esercizi */}
      {exerciseFavoritesCount > 0 && kindFilter !== 'programs' && (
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

      {/* Contenuto Preferiti o Empty State orchestrati da ViewStateContainer */}
      <ViewStateContainer
        state={viewState}
        populatedAriaLabel="Lista lineare preferiti"
        loadingProps={{
          variant: 'card',
          rows: 3,
          label: 'Caricamento preferiti in corso...',
        }}
        emptyProps={
          favoritesCount === 0
            ? {
                title: 'Nessun elemento salvato',
                description:
                  'Non hai ancora salvato esercizi 3D o schede pre-confezionate. Salvali dal catalogo o dalla sezione Programmazione per ritrovarli subito qui.',
                actionLabel: EXPLORE_CATALOG_LABEL,
                onAction: handleExploreCatalog,
              }
            : {
                title: 'Nessun preferito corrispondente',
                description:
                  'Nessun elemento salvato corrisponde ai filtri selezionati.',
                actionLabel: 'Reimposta Filtri',
                onAction: handleResetFilters,
              }
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Schede pre-confezionate salvate */}
          {showPrograms && (
            <section aria-label="Schede pre-confezionate salvate" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f1f5f9' }}>
                Schede pre-confezionate salvate ({allFavPrograms.length})
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))',
                  gap: '1rem',
                }}
              >
                {allFavPrograms.map((program) => (
                  <article
                    key={program.id}
                    style={{
                      background: 'var(--bg-surface, #111827)',
                      border: '1px solid var(--border, #1f293d)',
                      borderRadius: '0.65rem',
                      padding: '1rem 1.15rem',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color: '#38bdf8',
                          }}
                        >
                          Scheda base · {program.category}
                        </span>
                        <BookmarkToggleBtn
                          isSaved={isProgramFavorite(program.id)}
                          itemLabel={program.title}
                          itemType="program"
                          compact
                          onToggle={() => toggleProgramFavorite(program.id)}
                        />
                      </div>
                      <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#f8fafc' }}>
                        {program.title}
                      </h4>
                      <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.45 }}>
                        {program.summary}
                      </p>
                      <span style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>
                        {program.frequencyPerWeek} volte/settimana · {program.estimatedDurationMin} min
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleGoToProgramming}
                      style={{
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0.45rem 0.9rem',
                        borderRadius: '0.5rem',
                        border: '1px solid rgba(94, 106, 210, 0.55)',
                        background: 'rgba(94, 106, 210, 0.16)',
                        color: '#e0e7ff',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        boxSizing: 'border-box',
                      }}
                    >
                      Apri in Programmazione
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Esercizi 3D salvati */}
          {showExercises && (
            <section aria-label="Esercizi 3D salvati" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f1f5f9' }}>
                Esercizi 3D salvati ({filteredFavorites.length})
              </h3>
              <div className="catalog-grid favorites-grid">
                {filteredFavorites.map((exercise) => (
                  <ExerciseCard
                    key={exercise.id}
                    exercise={exercise}
                    isFavorite={isFavorite(exercise.id)}
                    onToggleFavorite={toggleFavorite}
                    onOpenDetailModal={setModalExercise}
                    caution={cautionsByExerciseId.get(exercise.id)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </ViewStateContainer>

      {/* Collegamento rapido alle Schede Base quando l'archivio è vuoto */}
      {favoritesCount === 0 && (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={handleGoToProgramming}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 1.15rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#f1f5f9',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            {EXPLORE_PROGRAMS_LABEL}
          </button>
        </div>
      )}

      {/* Modale Dettaglio Biomeccanico */}
      <ExerciseBiomechanicsModal
        exercise={modalExercise}
        isOpen={modalExercise !== null}
        onClose={() => setModalExercise(null)}
        isFavorite={modalExercise ? isFavorite(modalExercise.id) : false}
        onToggleFavorite={toggleFavorite}
        caution={modalCaution}
      />

      {/* Modale Upgrade per funzioni avanzate */}
      <TierUpgradeModal
        isOpen={isUpgradeModalOpen}
        targetModule={FAVORITES_PRO_UPGRADE_TARGET}
        onClose={() => setIsUpgradeModalOpen(false)}
      />
    </div>
  );
};
