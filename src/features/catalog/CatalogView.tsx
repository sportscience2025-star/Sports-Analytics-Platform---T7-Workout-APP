/**
 * src/features/catalog/CatalogView.tsx
 * Visualizzatore completo del Catalogo Esercizi (Cockpit Dark Theme).
 * Integrato con TierContext (blocco esercizi custom in Tier 1 tramite FeatureGate/TierUpgradeModal),
 * AthleteContext (allerta controindicazioni cliniche per atleti in rehab/injured/caution)
 * e ViewStateContainer (4 stati UI).
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari).
 * - Regola 02: Zero numeri magici, costanti MAIUSCOLE in testa.
 * - Regola 03: Zero stringhe 'undefined' o raw keys nella UI.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { useCatalog } from './useCatalog';
import { useFavorites } from '../../hooks/useFavorites';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { MultiParamFilterBar } from './MultiParamFilterBar';
import { ExerciseCard } from './ExerciseCard';
import { ExerciseBiomechanicsModal } from './ExerciseBiomechanicsModal';
import { AddExerciseModal } from '../../components/exercises/AddExerciseModal';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { FeatureGate } from '../../components/common/FeatureGate';
import { TierUpgradeModal } from '../../components/layout/TierUpgradeModal';
import type { CanonicalModuleItem } from '../../components/layout/navigation-config';
import type { Athlete, AthleticAvailabilityStatus } from '../../types/athlete';
import type { Exercise } from '../../types/exercise';

const DEFAULT_PAGE_SIZE = 12;

const CLINICAL_AVAILABILITY_LABELS: Readonly<Record<AthleticAvailabilityStatus, string>> = Object.freeze({
  fit: 'Idoneo',
  caution: 'Attenzione / Carico Ridotto',
  rehab: 'Riabilitazione Attiva (RTP)',
  injured: 'Infortunato / Protezione Acuta',
});

const HIGH_STRESS_KEYWORDS: readonly string[] = Object.freeze([
  'pliometr',
  'plyo',
  'jump',
  'salto',
  'balz',
  'snatch',
  'strappo',
  'clean',
  'slancio',
  'massimal',
  'sprint',
  'profond',
  'squat',
  'stacco',
  'deadlift',
]);

const CUSTOM_EXERCISE_UPGRADE_TARGET: CanonicalModuleItem = {
  id: 'catalog',
  label: 'Esercizi Personalizzati',
  shortLabel: 'Catalogo Pro',
  hash: '#catalog',
  description:
    'Crea e salva esercizi personalizzati isolati per ogni atleta con persistenza IndexedDB.',
  requiredTier: 'tier2',
  isMobilePrimary: false,
  upgradeBenefits: Object.freeze([
    'Creazione illimitata di esercizi custom nel catalogo personale',
    'Isolamento automatico per atleta e partizione Silo Pro / Bunker',
    'Integrazione immediata nei preferiti e nella programmazione periodizzata',
  ]),
};

interface ExerciseClinicalCaution {
  readonly flagged: boolean;
  readonly severity: 'high' | 'moderate';
  readonly reason: string;
}

/**
 * Valuta se un esercizio presenta controindicazioni o cautele per atleti in stato
 * `injured`, `rehab` o `caution` in base a qualita neuromuscolare, livello e pattern.
 *
 * @param exercise - Esercizio del catalogo da valutare
 * @param athlete - Profilo dell'atleta attivo o null
 * @returns Oggetto con flag di allerta, severita e motivazione leggibile
 */
function assessExerciseClinicalCaution(
  exercise: Exercise,
  athlete: Athlete | null
): ExerciseClinicalCaution {
  if (!athlete || athlete.availabilityStatus === 'fit') {
    return { flagged: false, severity: 'moderate', reason: '' };
  }

  const text = `${exercise.name} ${exercise.description} ${(exercise.tags ?? []).join(' ')}`.toLowerCase();
  const hasHighImpactKeyword = HIGH_STRESS_KEYWORDS.some((kw) => text.includes(kw));
  const isHighIntensityProfile =
    exercise.quality === 'Potenza' ||
    exercise.quality === 'Forza' ||
    exercise.level === 'Avanzato' ||
    exercise.level === 'Elite/Pro';

  if (athlete.availabilityStatus === 'injured') {
    if (exercise.type === 'Multiarticolare' || hasHighImpactKeyword || isHighIntensityProfile) {
      return {
        flagged: true,
        severity: 'high',
        reason: 'Controindicato in fase acuta (atleta infortunato): preferire esercizi isometrici/controllati.',
      };
    }
  }

  if (athlete.availabilityStatus === 'rehab') {
    if (hasHighImpactKeyword || exercise.quality === 'Potenza' || exercise.level === 'Elite/Pro') {
      return {
        flagged: true,
        severity: 'high',
        reason: 'Cautela RTP: carico balistico/assiale elevato non raccomandato durante riabilitazione.',
      };
    }
  }

  if (athlete.availabilityStatus === 'caution') {
    if (exercise.level === 'Elite/Pro' || (exercise.quality === 'Potenza' && hasHighImpactKeyword)) {
      return {
        flagged: true,
        severity: 'moderate',
        reason: 'Monitorare RPE e dolore articolare: profilo neuromuscolare ad alta richiesta.',
      };
    }
  }

  return { flagged: false, severity: 'moderate', reason: '' };
}

/**
 * View principale del modulo Catalogo Esercizi.
 */
export const CatalogView: React.FC = () => {
  const { isTier1 } = useTier();
  const { selectedAthlete, athleteFullName, activeAvailabilityStatus } = useAthleteContext();
  const {
    isFavorite,
    toggleFavorite,
    addCustomExercise,
    customExercises,
    canAddCustomExercise,
  } = useFavorites();

  const {
    searchQuery,
    setSearchQuery,
    selectedMuscle,
    setSelectedMuscle,
    selectedQuality,
    setSelectedQuality,
    selectedLevel,
    setSelectedLevel,
    selectedEquipment,
    setSelectedEquipment,
    page,
    setPage,
    paginatedExercises,
    totalCount,
    totalPages,
    resetFilters,
  } = useCatalog({
    initialPageSize: DEFAULT_PAGE_SIZE,
    customExercises: canAddCustomExercise ? customExercises : [],
  });

  const [modalExercise, setModalExercise] = useState<Exercise | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState<boolean>(false);

  const isFilterActive =
    searchQuery.trim().length > 0 ||
    selectedMuscle !== 'Tutti' ||
    selectedQuality !== 'Tutte' ||
    selectedLevel !== 'Tutti' ||
    selectedEquipment !== 'Tutta';

  const hasClinicalStatusAlert =
    activeAvailabilityStatus === 'rehab' ||
    activeAvailabilityStatus === 'injured' ||
    activeAvailabilityStatus === 'caution';

  const cautionCountOnPage = useMemo<number>(() => {
    if (!hasClinicalStatusAlert) {
      return 0;
    }
    return paginatedExercises.filter(
      (ex) => assessExerciseClinicalCaution(ex, selectedAthlete).flagged
    ).length;
  }, [hasClinicalStatusAlert, paginatedExercises, selectedAthlete]);

  const handleOpenAddModal = useCallback((): void => {
    if (!canAddCustomExercise || isTier1) {
      setIsUpgradeModalOpen(true);
      return;
    }
    setIsAddModalOpen(true);
  }, [canAddCustomExercise, isTier1]);

  const viewState = paginatedExercises.length === 0 ? 'empty' : 'populated';

  return (
    <div className="exercise-catalog-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header Modulo con Badge e Contatore Dinamico */}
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
                background: 'rgba(99, 102, 241, 0.15)',
                color: 'var(--primary, #6366f1)',
                border: '1px solid rgba(99, 102, 241, 0.3)',
              }}
            >
              LIBRERIA COMPLETA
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
              <strong style={{ color: 'var(--text-primary, #f1f5f9)' }}>{totalCount}</strong> esercizi disponibili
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
                Contesto: {athleteFullName}
              </span>
            )}
          </div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0, color: 'var(--text-primary, #f1f5f9)' }}>
            Catalogo Esercizi
          </h2>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary, #94a3b8)' }}>
            Libreria tassonomica con biomeccanica, cue tecnici verbali, criteri oggettivi ed errori comuni.
          </p>
        </div>
      </section>

      {/* Banner Allerta Controindicazioni Cliniche per Atleta in Rehab/Injured/Caution */}
      {hasClinicalStatusAlert && activeAvailabilityStatus && (
        <section
          role="status"
          aria-label="Allerta controindicazioni cliniche catalogo"
          style={{
            background:
              activeAvailabilityStatus === 'injured'
                ? 'rgba(239, 68, 68, 0.12)'
                : 'rgba(245, 158, 11, 0.12)',
            border:
              activeAvailabilityStatus === 'injured'
                ? '1px solid rgba(239, 68, 68, 0.45)'
                : '1px solid rgba(245, 158, 11, 0.45)',
            borderRadius: '0.75rem',
            padding: '0.9rem 1.15rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <strong
              style={{
                fontSize: '0.85rem',
                color: activeAvailabilityStatus === 'injured' ? '#fca5a5' : '#fcd34d',
              }}
            >
              Tutela Clinica Attiva: {athleteFullName || 'Atleta'} —{' '}
              {CLINICAL_AVAILABILITY_LABELS[activeAvailabilityStatus]}
            </strong>
            <span style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
              Gli esercizi ad alto impatto assiale, balistico o massimale sono evidenziati per prevenire sovraccarichi articolari.
            </span>
          </div>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '0.25rem 0.65rem',
              borderRadius: '999px',
              background: 'rgba(15, 23, 42, 0.85)',
              color: activeAvailabilityStatus === 'injured' ? '#fca5a5' : '#fcd34d',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            {cautionCountOnPage} segnalati in questa pagina
          </span>
        </section>
      )}

      {/* Barra Filtri Multi-Parametro */}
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
        onOpenAddModal={handleOpenAddModal}
        canAddCustomExercise={canAddCustomExercise}
        onLockedAddClick={() => setIsUpgradeModalOpen(true)}
        onResetFilters={resetFilters}
        isFilterActive={isFilterActive}
      />

      {/* Griglia Esercizi o Empty State orchestrati da ViewStateContainer */}
      <ViewStateContainer
        state={viewState}
        populatedAriaLabel="Griglia esercizi del catalogo"
        emptyProps={{
          title: 'Nessun esercizio trovato',
          description:
            'I parametri di ricerca o i filtri selezionati non hanno prodotto risultati. Reimposta i filtri per visualizzare tutti gli esercizi disponibili.',
          actionLabel: 'Reimposta Filtri',
          onAction: resetFilters,
        }}
      >
        <section className="catalog-grid">
          {paginatedExercises.map((exercise) => {
            const caution = assessExerciseClinicalCaution(exercise, selectedAthlete);
            return (
              <div
                key={exercise.id}
                style={
                  caution.flagged
                    ? {
                        borderRadius: '14px',
                        border:
                          caution.severity === 'high'
                            ? '1px solid rgba(239, 68, 68, 0.55)'
                            : '1px solid rgba(245, 158, 11, 0.55)',
                        padding: '0.35rem',
                        background:
                          caution.severity === 'high'
                            ? 'rgba(239, 68, 68, 0.06)'
                            : 'rgba(245, 158, 11, 0.06)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                      }
                    : undefined
                }
              >
                {caution.flagged && (
                  <div
                    role="note"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: caution.severity === 'high' ? '#fca5a5' : '#fcd34d',
                      padding: '0.25rem 0.55rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                      <line x1="12" y1="9" x2="12" y2="13" />
                      <line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    <span>{caution.reason}</span>
                  </div>
                )}
                <ExerciseCard
                  exercise={exercise}
                  isFavorite={isFavorite(exercise.id)}
                  onToggleFavorite={toggleFavorite}
                  onOpenDetailModal={setModalExercise}
                />
              </div>
            );
          })}
        </section>

        {/* Controlli di Paginazione */}
        {totalPages > 1 && (
          <nav
            aria-label="Paginazione catalogo"
            style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '0.5rem',
              marginTop: '1rem',
            }}
          >
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              style={{
                background: 'var(--bg-surface, #111827)',
                border: '1px solid var(--border, #1f293d)',
                color: page <= 1 ? '#475569' : 'var(--text-primary, #f1f5f9)',
                minHeight: '44px',
                padding: '0.45rem 0.85rem',
                borderRadius: '0.375rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: page <= 1 ? 'not-allowed' : 'pointer',
              }}
            >
              Precedente
            </button>

            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #94a3b8)', padding: '0 0.5rem' }}>
              Pagina <strong style={{ color: 'var(--text-primary, #f1f5f9)' }}>{page}</strong> di {totalPages}
            </span>

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              style={{
                background: 'var(--bg-surface, #111827)',
                border: '1px solid var(--border, #1f293d)',
                color: page >= totalPages ? '#475569' : 'var(--text-primary, #f1f5f9)',
                minHeight: '44px',
                padding: '0.45rem 0.85rem',
                borderRadius: '0.375rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: page >= totalPages ? 'not-allowed' : 'pointer',
              }}
            >
              Successiva
            </button>
          </nav>
        )}
      </ViewStateContainer>

      {/* Modale Dettaglio Biomeccanico */}
      <ExerciseBiomechanicsModal
        exercise={modalExercise}
        isOpen={modalExercise !== null}
        onClose={() => setModalExercise(null)}
        isFavorite={modalExercise ? isFavorite(modalExercise.id) : false}
        onToggleFavorite={toggleFavorite}
      />

      {/* Modale Aggiunta Esercizio (protetta da FeatureGate Tier 2+) */}
      {isAddModalOpen && (
        <FeatureGate
          requiredTier="tier2"
          title="Esercizi Personalizzati"
          description="La creazione di esercizi personalizzati e riservata ai piani Tier 2 Pro e Tier 3 Elite."
          fallback={null}
        >
          <AddExerciseModal
            isOpen={isAddModalOpen}
            onClose={() => setIsAddModalOpen(false)}
            onSave={(newEx) => {
              addCustomExercise(newEx);
              setIsAddModalOpen(false);
            }}
          />
        </FeatureGate>
      )}

      {/* Modale Upgrade per Tier 1 su trigger Aggiungi */}
      <TierUpgradeModal
        isOpen={isUpgradeModalOpen}
        targetModule={CUSTOM_EXERCISE_UPGRADE_TARGET}
        onClose={() => setIsUpgradeModalOpen(false)}
      />
    </div>
  );
};
