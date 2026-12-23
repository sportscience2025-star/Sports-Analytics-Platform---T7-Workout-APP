/**
 * src/components/wizard/WorkoutWizardView.tsx
 * Scopo: Facciata snella del generatore di allenamenti e periodizzazione (delega stato a useProgramming/useWizardActions e UI ai sotto-componenti).
 * Usato da: ProgrammingView.tsx e router principale.
 * Dipende da: useProgramming, useTier, evaluateClinicalRoleGuard, ./useWizardActions, ./WizardSetupForm, ./WizardClinicalConditionsSelector, ./WizardProgramView, ./WizardUndoToast.
 */

import React, { useState, useCallback, useMemo } from 'react';
import { useProgramming } from '../../features/programming/useProgramming';
import { useTier } from '../../hooks/useTier';
import { evaluateClinicalRoleGuard } from '../../services/api/anamnestic-periodization-client';
import type { Exercise } from '../../types/exercise';
import type { FormattedExercise, WorkoutProgram } from '../../types/program';
import { getAllExercises, getExerciseById } from '../../data/exercises';
import { ExerciseBiomechanicsModal } from '../../features/catalog/ExerciseBiomechanicsModal';
import { ExerciseSwapModal } from '../exercises/ExerciseSwapModal';
import { downloadProgramSpreadsheet } from '../../logic/excel-exporter';
import { downloadBackupFile } from '../../logic/data-persistence';
import { ViewStateContainer } from '../common/ViewStateContainer';
import { FeatureGate } from '../common/FeatureGate';
import { TierUpgradeModal } from '../layout/TierUpgradeModal';
import { EXCEL_UPGRADE_TARGET } from './wizardConstants';
import { useWizardActions } from './useWizardActions';
import { WizardSetupForm } from './WizardSetupForm';
import { WizardClinicalConditionsSelector } from './WizardClinicalConditionsSelector';
import { WizardProgramView } from './WizardProgramView';
import { WizardUndoToast } from './WizardUndoToast';

export interface WorkoutWizardViewProps {
  /** Callback opzionale per avviare una seduta pianificata direttamente nel Workout Player. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[],
    sessionId: string
  ) => void;
}

/**
 * Risolve l'oggetto completo `Exercise` del catalogo a partire da un `FormattedExercise` del Wizard.
 * @param formatted Esercizio formattato dalla scheda generata
 * @returns Oggetto `Exercise` compatibile con `ExerciseBiomechanicsModal` oppure `null` se non trovato
 */
function resolveCatalogExercise(formatted: FormattedExercise): Exercise | null {
  const byId = formatted.id ? getExerciseById(formatted.id) : undefined;
  if (byId) {
    return byId;
  }
  if (formatted.exerciseRef) {
    const refMatch = getExerciseById(formatted.exerciseRef.id);
    return refMatch ?? formatted.exerciseRef;
  }
  const normalizedName = formatted.name.trim().toLowerCase();
  if (!normalizedName) {
    return null;
  }
  const catalog = getAllExercises();
  const exactMatch = catalog.find(
    (ex) =>
      ex.name.trim().toLowerCase() === normalizedName ||
      (ex.nameEn ? ex.nameEn.trim().toLowerCase() === normalizedName : false)
  );
  if (exactMatch) {
    return exactMatch;
  }
  return (
    catalog.find(
      (ex) =>
        ex.name.trim().toLowerCase().includes(normalizedName) ||
        normalizedName.includes(ex.name.trim().toLowerCase())
    ) ?? null
  );
}

/**
 * Componente principale del Generatore Allenamenti & Periodizzazione AI.
 *
 * @param props Callback opzionale per handoff seduta verso il Workout Player
 * @returns Vista orchestrata del wizard e della scheda generata
 */
export const WorkoutWizardView: React.FC<WorkoutWizardViewProps> = ({
  onLaunchSessionInPlayer,
}) => {
  const {
    selectedAthlete,
    athleteFullName,
    isTier1,
    canExportExcel,
    dataSilo,
    error,
    clearError,
    formData,
    setAthleteName,
    setPatientType,
    setLevel,
    setGoal,
    setSport,
    setDurationWeeks,
    setDaysPerWeek,
    selectedConditionIds,
    excludedExerciseIds,
    toggleCondition,
    clearConditions,
    allConditions,
    categories,
    riskProfile,
    periodizationMethod,
    periodizationDetail,
    program,
    activePhaseIndex,
    setActivePhaseIndex,
    isHydratingDraft,
    isGenerating,
    generateProgram,
    resetProgram,
    updateProgram,
  } = useProgramming();
  const { role, hasClinicalLicense } = useTier();

  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('Tutte');
  const [conditionSearchText, setConditionSearchText] = useState<string>('');
  const [isExcelUpgradeOpen, setIsExcelUpgradeOpen] = useState<boolean>(false);
  const [isConfigOpen, setIsConfigOpen] = useState<boolean>(false);
  const [selectedModalExercise, setSelectedModalExercise] = useState<Exercise | null>(null);
  const [exerciseLookupNotice, setExerciseLookupNotice] = useState<string | null>(null);

  const actions = useWizardActions({ program, excludedExerciseIds, updateProgram });

  const handleOpenExerciseModal = useCallback((formatted: FormattedExercise): void => {
    const resolved = resolveCatalogExercise(formatted);
    if (!resolved) {
      setExerciseLookupNotice(`Scheda 3D non disponibile per "${formatted.name}".`);
      return;
    }
    setExerciseLookupNotice(null);
    setSelectedModalExercise(resolved);
  }, []);

  const handleSafeExportExcel = useCallback(
    (targetProgram: WorkoutProgram): void => {
      if (!canExportExcel || isTier1) {
        setIsExcelUpgradeOpen(true);
        return;
      }
      downloadProgramSpreadsheet(targetProgram);
    },
    [canExportExcel, isTier1]
  );

  const handleScopedBackupJson = useCallback((): void => {
    downloadBackupFile({
      athleteId: selectedAthlete?.id,
      siloPartition: dataSilo,
      allowCustomExercises: !isTier1,
    });
  }, [selectedAthlete?.id, dataSilo, isTier1]);

  const handleResetProgram = useCallback(
    (scrollTop: boolean): void => {
      if (isTier1) {
        setIsExcelUpgradeOpen(true);
        return;
      }
      resetProgram();
      setIsConfigOpen(true);
      if (scrollTop) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [isTier1, resetProgram]
  );

  const filteredConditions = useMemo(
    () =>
      allConditions.filter((c) => {
        const matchesCat = activeCategoryFilter === 'Tutte' || c.category === activeCategoryFilter;
        const matchesSearch =
          conditionSearchText.trim().length === 0 ||
          c.name.toLowerCase().includes(conditionSearchText.toLowerCase()) ||
          c.description.toLowerCase().includes(conditionSearchText.toLowerCase());
        return matchesCat && matchesSearch;
      }),
    [allConditions, activeCategoryFilter, conditionSearchText]
  );

  const clinicalRoleGuard = useMemo(() => {
    if (selectedConditionIds.length === 0) {
      return { requiresClinicalSupervision: false, restrictedCategoriesPresent: [] };
    }
    const selectedObjects = allConditions.filter((c) => selectedConditionIds.includes(c.id));
    return evaluateClinicalRoleGuard(role, hasClinicalLicense, selectedObjects);
  }, [allConditions, selectedConditionIds, role, hasClinicalLicense]);

  const wizardViewState = !selectedAthlete
    ? 'empty'
    : error
      ? 'error'
      : (isGenerating || isHydratingDraft) && !program
        ? 'loading'
        : 'populated';

  return (
    <ViewStateContainer
      state={wizardViewState}
      populatedAriaLabel="Programmazione e Periodizzazione Macrociclo"
      loadingProps={{
        variant: 'card',
        rows: 4,
        label: `Generazione macrociclo personalizzato per ${athleteFullName}...`,
      }}
      errorProps={{
        title: 'Errore generazione programmazione',
        error,
        onRetry: () => {
          clearError();
          void generateProgram();
        },
      }}
      emptyProps={{
        title: 'Nessun atleta selezionato',
        description:
          'Seleziona un atleta dal Selettore Globale in alto per generare o consultare la scheda di allenamento periodizzata.',
      }}
    >
      <div className="workout-wizard-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
        <section
          className="section-header"
          style={{
            borderBottom: '1px solid #1e293b',
            paddingBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>
              Programmazione &amp; Periodizzazione Macrociclo
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginTop: '0.25rem', marginBottom: 0 }}>
              Architettura deterministica DUP/VBT per <strong style={{ color: '#38bdf8' }}>{athleteFullName}</strong> con evidenze scientifiche e timeline a 6 fasi.
            </p>
          </div>
          {program && !isTier1 && (
            <button
              type="button"
              onClick={() => setIsConfigOpen((prev) => !prev)}
              style={{
                background: isConfigOpen ? '#334155' : 'rgba(99, 102, 241, 0.15)',
                border: isConfigOpen ? '1px solid #475569' : '1px solid rgba(99, 102, 241, 0.4)',
                color: isConfigOpen ? '#e2e8f0' : '#818cf8',
                minHeight: '44px',
                padding: '0.55rem 1rem',
                borderRadius: '0.375rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              {isConfigOpen ? 'Chiudi Configurazione Parametri' : '+ Nuova Scheda / Configura Parametri'}
            </button>
          )}
        </section>

        {isTier1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              role="status"
              style={{
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: '0.75rem',
                padding: '1rem 1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  PIANO BASE • ANTEPRIMA PRECONFIGURATA
                </span>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: '#cbd5e1' }}>
                  Visualizzazione del programma preimpostato per {athleteFullName}. Passa al Piano Pro per sbloccare il percorso anamnestico multi-patologia e l&apos;esportazione Excel.
                </p>
              </div>
            </div>

            <FeatureGate
              requiredTier="tier2"
              title="Generatore Anamnestico & Periodizzazione Clinica"
              description="La configurazione personalizzata di patologie cliniche, parametri di carico e periodizzazione multi-fase è disponibile dal Piano Pro."
            >
              <></>
            </FeatureGate>
          </div>
        )}

        {!isTier1 && (!program || isConfigOpen) && (
          <>
            <WizardSetupForm
              formData={formData}
              hasActiveProgram={Boolean(program)}
              riskProfile={riskProfile}
              periodizationMethod={periodizationMethod}
              periodizationDetail={periodizationDetail}
              isGenerating={isGenerating}
              onChangeAthleteName={setAthleteName}
              onChangePatientType={setPatientType}
              onChangeLevel={setLevel}
              onChangeGoal={setGoal}
              onChangeSport={setSport}
              onChangeDurationWeeks={setDurationWeeks}
              onChangeDaysPerWeek={setDaysPerWeek}
              onGenerate={() => {
                void generateProgram().then(() => {
                  setActivePhaseIndex(1);
                  setIsConfigOpen(false);
                });
              }}
              onCancelConfig={() => setIsConfigOpen(false)}
            />

            <WizardClinicalConditionsSelector
              filteredConditions={filteredConditions}
              categories={categories}
              selectedConditionIds={selectedConditionIds}
              activeCategoryFilter={activeCategoryFilter}
              conditionSearchText={conditionSearchText}
              clinicalRoleGuard={clinicalRoleGuard}
              onCategoryFilterChange={setActiveCategoryFilter}
              onSearchTextChange={setConditionSearchText}
              onToggleCondition={toggleCondition}
              onClearConditions={clearConditions}
            />
          </>
        )}

        {program && (
          <WizardProgramView
            program={program}
            periodizationDetail={periodizationDetail}
            activePhaseIndex={activePhaseIndex}
            onSelectPhase={setActivePhaseIndex}
            onExportExcel={handleSafeExportExcel}
            onBackupJson={handleScopedBackupJson}
            onLockedExcelClick={() => setIsExcelUpgradeOpen(true)}
            onResetProgram={handleResetProgram}
            onEditExercise={actions.handleEditExercise}
            onRequestSwap={actions.handleRequestSwap}
            onDeleteExercise={actions.handleDeleteExercise}
            onLaunchSessionInPlayer={onLaunchSessionInPlayer}
            onOpenExerciseModal={handleOpenExerciseModal}
          />
        )}

        {exerciseLookupNotice && (
          <div
            role="status"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '0.5rem',
              background: 'rgba(30, 41, 59, 0.85)',
              border: '1px solid #334155',
              color: '#cbd5e1',
              fontSize: '0.84rem',
            }}
          >
            {exerciseLookupNotice}
          </div>
        )}

        {actions.swapBlockedError && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '0.5rem',
              background: '#450a0a',
              border: '1px solid #ef4444',
              color: '#fca5a5',
              fontSize: '0.84rem',
              fontWeight: 600,
            }}
          >
            {actions.swapBlockedError}
          </div>
        )}

        {actions.swapTarget && (
          <ExerciseSwapModal
            isOpen={true}
            targetExerciseName={actions.swapTarget.exerciseName}
            targetPrimaryMuscle={actions.swapTarget.primaryMuscle}
            excludedExerciseIds={excludedExerciseIds}
            onClose={actions.handleCloseSwapModal}
            onSelectReplacement={actions.handleSelectReplacement}
          />
        )}

        <TierUpgradeModal
          isOpen={isExcelUpgradeOpen}
          targetModule={EXCEL_UPGRADE_TARGET}
          onClose={() => setIsExcelUpgradeOpen(false)}
        />

        <ExerciseBiomechanicsModal
          exercise={selectedModalExercise}
          isOpen={selectedModalExercise !== null}
          initialTab="viewer3d"
          onClose={() => setSelectedModalExercise(null)}
        />

        <WizardUndoToast deletedItem={actions.deletedItem} onUndo={actions.handleUndoDelete} />
      </div>
    </ViewStateContainer>
  );
};
