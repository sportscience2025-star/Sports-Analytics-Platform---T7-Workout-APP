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
import {
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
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
} from '../../components/common/ui-state-utils';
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

const PRO_VIDEO_UPGRADE_TARGET: CanonicalModuleItem = {
  id: 'catalog',
  label: 'Studio Video Pro 1080p & AI Coach',
  shortLabel: 'Video Pro',
  hash: '#catalog-pro-video',
  description:
    'Caricamento clip 1080p, trimmer frame-accurate, slow-motion e correzioni AI Coach.',
  requiredTier: 'tier2',
  isMobilePrimary: false,
  upgradeBenefits: Object.freeze([
    'Upload e trimming video fino a 1080p Full HD con controlli velocita',
    'Correzioni tecniche AI Coach ancorate a 322 paper peer-reviewed',
    'Condivisione privata 1:1 su Silo 1 Pro nel rispetto GDPR Art. 9',
  ]),
};

const ELITE_VIDEO_UPGRADE_TARGET: CanonicalModuleItem = {
  id: 'catalog',
  label: 'Suite Elite Multi-Camera 4K & FEA',
  shortLabel: 'Suite Elite 4K',
  hash: '#catalog-elite-4k',
  description:
    'Sincronizzazione multi-camera 4K, mappe stress muscolare FEA (N/MPa) e Secret Vault.',
  requiredTier: 'tier3',
  isMobilePrimary: false,
  upgradeBenefits: Object.freeze([
    'Player sincronizzato multi-camera 4K HLS-DRM con watermark forense',
    'Viewer 3D passivo delle mappe di stress muscolare FEA (N / MPa)',
    'Doppia firma congiunta FIDO2 (Medico Sociale + Head S&C) su Silo 2',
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
  const { isTier1, isTier3 } = useTier();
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
  const [upgradeTarget, setUpgradeTarget] = useState<CanonicalModuleItem | null>(null);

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
      setUpgradeTarget(CUSTOM_EXERCISE_UPGRADE_TARGET);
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
          borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          paddingBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.6875rem',
                fontWeight: 600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                padding: '0.2rem 0.55rem',
                borderRadius: 'var(--t7-radius-sm, 6px)',
                background: SURFACE_SUBTLE_BG,
                color: TEXT_SECONDARY_CONTRAST,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              }}
            >
              LIBRERIA COMPLETA
            </span>
            <span
              className="results-counter-pill t7-tabular"
              style={{
                fontSize: '0.8rem',
                color: TEXT_SECONDARY_CONTRAST,
                background: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                padding: '0.2rem 0.6rem',
                borderRadius: 'var(--t7-radius-sm, 6px)',
              }}
            >
              <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{totalCount}</strong> esercizi disponibili
            </span>
            {athleteFullName && (
              <span
                style={{
                  fontSize: '0.75rem',
                  color: INFO_TEXT_SAFE,
                  background: INFO_SURFACE_BG,
                  border: `1px solid ${INFO_BORDER_COLOR}`,
                  padding: '0.2rem 0.6rem',
                  borderRadius: 'var(--t7-radius-sm, 6px)',
                  fontWeight: 600,
                }}
              >
                Contesto: {athleteFullName}
              </span>
            )}
          </div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0, color: TEXT_PRIMARY_CONTRAST }}>
            Catalogo Esercizi
          </h2>
          <p style={{ margin: 0, fontSize: '0.875rem', color: TEXT_SECONDARY_CONTRAST }}>
            Libreria tassonomica con biomeccanica, cue tecnici verbali, criteri oggettivi ed errori comuni.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              if (!canAddCustomExercise || isTier1) {
                setUpgradeTarget(PRO_VIDEO_UPGRADE_TARGET);
                return;
              }
              if (typeof window !== 'undefined') {
                window.location.hash = '#catalog-pro-video';
              }
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.95rem',
              borderRadius: '0.5rem',
              border: isTier1 ? `1px solid ${SURFACE_BORDER_SUBTLE}` : '1px solid #6366F1',
              background: isTier1 ? SURFACE_CARD_BG : 'rgba(99, 102, 241, 0.2)',
              color: isTier1 ? TEXT_SECONDARY_CONTRAST : '#E0E7FF',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Studio Video Pro 1080p
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isTier3) {
                setUpgradeTarget(ELITE_VIDEO_UPGRADE_TARGET);
                return;
              }
              if (typeof window !== 'undefined') {
                window.location.hash = '#catalog-elite-4k';
              }
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.95rem',
              borderRadius: '0.5rem',
              border: !isTier3 ? `1px solid ${SURFACE_BORDER_SUBTLE}` : '1px solid #A855F7',
              background: !isTier3 ? SURFACE_CARD_BG : 'rgba(168, 85, 247, 0.2)',
              color: !isTier3 ? TEXT_SECONDARY_CONTRAST : '#F3E8FF',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Suite Elite 4K &amp; FEA
          </button>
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
                ? ERROR_SURFACE_BG
                : WARNING_SURFACE_BG,
            border:
              activeAvailabilityStatus === 'injured'
                ? `1px solid ${ERROR_BORDER_COLOR}`
                : `1px solid ${WARNING_BORDER_COLOR}`,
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
                color: activeAvailabilityStatus === 'injured' ? ERROR_TEXT_SAFE : WARNING_TEXT_SAFE,
              }}
            >
              Tutela Clinica Attiva: {athleteFullName || 'Atleta'} —{' '}
              {CLINICAL_AVAILABILITY_LABELS[activeAvailabilityStatus]}
            </strong>
            <span style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Gli esercizi ad alto impatto assiale, balistico o massimale sono evidenziati per prevenire sovraccarichi articolari.
            </span>
          </div>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '0.25rem 0.65rem',
              borderRadius: '999px',
              background: SURFACE_DARK_BG,
              color: activeAvailabilityStatus === 'injured' ? ERROR_TEXT_SAFE : WARNING_TEXT_SAFE,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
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
        onLockedAddClick={() => setUpgradeTarget(CUSTOM_EXERCISE_UPGRADE_TARGET)}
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
              <ExerciseCard
                key={exercise.id}
                exercise={exercise}
                isFavorite={isFavorite(exercise.id)}
                onToggleFavorite={toggleFavorite}
                onOpenDetailModal={setModalExercise}
                caution={caution}
              />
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
                background: SURFACE_CARD_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: page <= 1 ? TEXT_MUTED_SAFE : TEXT_PRIMARY_CONTRAST,
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '0.375rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: page <= 1 ? 'not-allowed' : 'pointer',
              }}
            >
              Precedente
            </button>

            <span style={{ fontSize: '0.85rem', color: TEXT_SECONDARY_CONTRAST, padding: '0 0.5rem' }}>
              Pagina <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{page}</strong> di {totalPages}
            </span>

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              style={{
                background: SURFACE_CARD_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: page >= totalPages ? TEXT_MUTED_SAFE : TEXT_PRIMARY_CONTRAST,
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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

      {/* Modale Upgrade contestuale per Esercizi Custom, Video 1080p e Suite Elite 4K */}
      <TierUpgradeModal
        isOpen={upgradeTarget !== null}
        targetModule={upgradeTarget}
        onClose={() => setUpgradeTarget(null)}
        onUpgradeSuccess={() => {
          const targetHash = upgradeTarget?.hash;
          setUpgradeTarget(null);
          if (
            targetHash &&
            (targetHash === '#catalog-pro-video' || targetHash === '#catalog-elite-4k') &&
            typeof window !== 'undefined'
          ) {
            window.location.hash = targetHash;
          }
        }}
      />
    </div>
  );
};
