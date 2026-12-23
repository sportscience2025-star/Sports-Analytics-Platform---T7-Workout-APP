/**
 * src/components/wizard/WorkoutWizardView.tsx
 * Componente visuale interattivo per la generazione schede di allenamento e periodizzazione.
 *
 * Conforme a:
 * - Foto 3: Box Evidenze RAG (METODOLOGIA RAG | 2026), selettore fasi a pillole, Obiettivo della Fase con KPI.
 * - Foto 4: Card seduta con i 6 box parametrici scuri (SERIE, REPS, REST, RPE, TEMPO, CARICO),
 *           allerta clinica, menu contestuale ... (edit, swap, delete con Undo Toast 5s)
 *           e sezione dedicata DEFATICAMENTO & CARDIO.
 * - Regola R3: Componente snello dedicato al rendering, logica delegata a useProgramming.
 * - Regola 01: Zero emoji spontanee nell'interfaccia.
 * - Regola 03: Zero chiavi snake_case grezze o nomi atleta placeholder.
 * - Regola R1: Zero any, tipizzazione TypeScript strict.
 * - Regola 02: Zero numeri magici.
 */

import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { useProgramming } from '../../features/programming/useProgramming';
import { useTier } from '../../hooks/useTier';
import { evaluateClinicalRoleGuard } from '../../services/api/anamnestic-periodization-client';
import type { ClinicalCategory } from '../../types/clinical';
import type { Exercise } from '../../types/exercise';
import type { FormattedExercise, WorkoutProgram } from '../../types/program';
import { ExerciseSwapModal } from '../exercises/ExerciseSwapModal';
import { ExerciseContextMenu } from './ExerciseContextMenu';
import { downloadProgramSpreadsheet } from '../../logic/excel-exporter';
import { printWorkoutProgram } from '../../logic/pdf-exporter';
import { downloadBackupFile } from '../../logic/data-persistence';
import { ProgramTimelineTable } from './ProgramTimelineTable';
import { ProgramActionsBar } from './ProgramActionsBar';
import { ProgramRationaleSection } from './ProgramRationaleSection';
import { ProgramPrintDossier } from './ProgramPrintDossier';
import { ViewStateContainer } from '../common/ViewStateContainer';
import { FeatureGate } from '../common/FeatureGate';
import { TierUpgradeModal } from '../layout/TierUpgradeModal';
import type { CanonicalModuleItem } from '../layout/navigation-config';

const TOAST_TIMEOUT_MS = 5000;
const MAX_CONDITIONS_PREVIEW = 48;
const HIGH_RPE_CAUTION_THRESHOLD = 8;
const DEFAULT_ESTIMATED_MIN = 50;

const CLINICAL_CATEGORY_LABELS: Readonly<Record<ClinicalCategory, string>> = Object.freeze({
  colonna: 'Colonna Vertebrale',
  arti_superiori: 'Arti Superiori',
  arti_inferiori: 'Arti Inferiori',
  altri_distretti: 'Altri Distretti',
  sistemiche: 'Sistemiche e Metaboliche',
  reumatologiche: 'Reumatologiche',
  neurologiche: 'Neurologiche',
  post_chirurgiche: 'Post-Chirurgiche',
  speciali: 'Popolazioni Speciali',
});

const EXCEL_UPGRADE_TARGET: CanonicalModuleItem = {
  id: 'programming',
  label: 'Esportazione Excel (.xlsx) & Wizard Clinico',
  shortLabel: 'Programmazione Pro',
  hash: '#programming',
  description:
    'Esporta i macrocicli periodizzati in formato Excel (.xlsx) multi-foglio e personalizza l\'anamnesi clinica.',
  requiredTier: 'tier2',
  isMobilePrimary: false,
  upgradeBenefits: Object.freeze([
    'Esportazione completa in Excel (.xlsx) multi-tab per staff e atleti',
    'Wizard anamnestico avanzato con 119 condizioni cliniche e triage automatico',
    'Gestione multi-atleta e sincronizzazione schede nel workspace Pro',
  ]),
};

/**
 * Converte una chiave categoria clinica `snake_case` in etichetta italiana leggibile.
 *
 * @param category - Chiave categoria clinica dal catalogo
 * @returns Etichetta formattata per la UI
 */
function formatClinicalCategoryLabel(category: string): string {
  if (category === 'Tutte') {
    return 'Tutte';
  }
  const mapped = CLINICAL_CATEGORY_LABELS[category as ClinicalCategory];
  if (mapped) {
    return mapped;
  }
  return category.replace(/_/g, ' ');
}

interface DeletedItem {
  phaseIndex: number;
  sessionDay: string;
  exerciseIndex: number;
  exercise: FormattedExercise;
}

/**
 * Componente principale del Generatore Allenamenti & Periodizzazione AI.
 */
export const WorkoutWizardView: React.FC = () => {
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
    isGenerating,
    generateProgram,
    resetProgram,
    updateProgram,
  } = useProgramming();
  const { role, hasClinicalLicense } = useTier();

  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('Tutte');
  const [conditionSearchText, setConditionSearchText] = useState<string>('');
  const [activePhaseIndex, setActivePhaseIndex] = useState<number>(1);
  const [isExcelUpgradeOpen, setIsExcelUpgradeOpen] = useState<boolean>(false);
  const [swapTarget, setSwapTarget] = useState<{
    phaseIndex: number;
    sessionDay: string;
    exerciseIndex: number;
    exerciseName: string;
    primaryMuscle?: string;
  } | null>(null);
  const [swapBlockedError, setSwapBlockedError] = useState<string | null>(null);

  // Stato per Undo Toast (5 secondi)
  const [deletedItem, setDeletedItem] = useState<DeletedItem | null>(null);
  const [isConfigOpen, setIsConfigOpen] = useState<boolean>(false);
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rilascia il timer del toast di annullamento allo smontaggio del componente
  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current !== null) {
        clearTimeout(undoTimeoutRef.current);
        undoTimeoutRef.current = null;
      }
    };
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

  // Filtraggio delle condizioni cliniche per il selettore
  const filteredConditions = allConditions.filter((c) => {
    const matchesCat = activeCategoryFilter === 'Tutte' || c.category === activeCategoryFilter;
    const matchesSearch =
      conditionSearchText.trim().length === 0 ||
      c.name.toLowerCase().includes(conditionSearchText.toLowerCase()) ||
      c.description.toLowerCase().includes(conditionSearchText.toLowerCase());
    return matchesCat && matchesSearch;
  });

  // Guardia normativa Art. 348 c.p.: segnala supervisione clinica quando un ruolo non clinico seleziona condizioni sensibili
  const clinicalRoleGuard = useMemo(() => {
    if (selectedConditionIds.length === 0) {
      return { requiresClinicalSupervision: false, restrictedCategoriesPresent: [] };
    }
    const selectedObjects = allConditions.filter((c) => selectedConditionIds.includes(c.id));
    return evaluateClinicalRoleGuard(role, hasClinicalLicense, selectedObjects);
  }, [allConditions, selectedConditionIds, role, hasClinicalLicense]);

  const getRiskBadgeColor = (level: string) => {
    switch (level) {
      case 'high':
        return { bg: '#450a0a', border: '#ef4444', text: '#fca5a5' };
      case 'medium':
        return { bg: '#451a03', border: '#f59e0b', text: '#fcd34d' };
      default:
        return { bg: '#064e3b', border: '#10b981', text: '#6ee7b7' };
    }
  };

  const riskBadge = getRiskBadgeColor(riskProfile.level);

  // Eliminazione esercizio con registrazione rollback
  const handleDeleteExercise = useCallback(
    (
      phaseIndex: number,
      sessionDay: string,
      exerciseIndex: number,
      exercise: FormattedExercise
    ) => {
      if (!program) return;
      if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);

      setDeletedItem({ phaseIndex, sessionDay, exerciseIndex, exercise });

      updateProgram((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          phases: prev.phases.map((p) => {
            if (p.phaseIndex !== phaseIndex) return p;
            return {
              ...p,
              sessions: p.sessions.map((s) => {
                if (s.dayName !== sessionDay) return s;
                return {
                  ...s,
                  exercises: s.exercises.filter((_, idx) => idx !== exerciseIndex),
                };
              }),
            };
          }),
        };
      });

      undoTimeoutRef.current = setTimeout(() => {
        undoTimeoutRef.current = null;
        setDeletedItem(null);
      }, TOAST_TIMEOUT_MS);
    },
    [program, updateProgram]
  );

  // Rollback eliminazione esercizio
  const handleUndoDelete = useCallback(() => {
    if (!deletedItem || !program) return;
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);

    const { phaseIndex, sessionDay, exerciseIndex, exercise } = deletedItem;

    updateProgram((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        phases: prev.phases.map((p) => {
          if (p.phaseIndex !== phaseIndex) return p;
          return {
            ...p,
            sessions: p.sessions.map((s) => {
              if (s.dayName !== sessionDay) return s;
              const newExs = [...s.exercises];
              newExs.splice(exerciseIndex, 0, exercise);
              return {
                ...s,
                exercises: newExs,
              };
            }),
          };
        }),
      };
    });

    setDeletedItem(null);
  }, [deletedItem, program, updateProgram]);

  // Modifica parametri esercizio
  const handleEditExercise = useCallback(
    (
      phaseIndex: number,
      sessionDay: string,
      exerciseIndex: number,
      updated: Partial<FormattedExercise>
    ) => {
      updateProgram((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          phases: prev.phases.map((p) => {
            if (p.phaseIndex !== phaseIndex) return p;
            return {
              ...p,
              sessions: p.sessions.map((s) => {
                if (s.dayName !== sessionDay) return s;
                return {
                  ...s,
                  exercises: s.exercises.map((ex, idx) => {
                    if (idx !== exerciseIndex) return ex;
                    return { ...ex, ...updated };
                  }),
                };
              }),
            };
          }),
        };
      });
    },
    [updateProgram]
  );

  // Sostituzione esercizio da modale con guardia bloccante contro esercizi EXCLUDED
  const handleSelectReplacement = useCallback(
    (replacement: Exercise) => {
      if (!swapTarget || !program) return;
      if (excludedExerciseIds.has(replacement.id.trim().toLowerCase())) {
        setSwapBlockedError(
          `Sostituzione bloccata per sicurezza clinica: "${replacement.name}" è classificato Escluso dalla valutazione attiva.`
        );
        setSwapTarget(null);
        return;
      }

      setSwapBlockedError(null);
      const { phaseIndex, sessionDay, exerciseIndex } = swapTarget;

      updateProgram((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          phases: prev.phases.map((p) => {
            if (p.phaseIndex !== phaseIndex) return p;
            return {
              ...p,
              sessions: p.sessions.map((s) => {
                if (s.dayName !== sessionDay) return s;
                return {
                  ...s,
                  exercises: s.exercises.map((ex, idx) => {
                    if (idx !== exerciseIndex) return ex;
                    return {
                      ...ex,
                      id: replacement.id,
                      name: replacement.name,
                      exerciseRef: replacement,
                    };
                  }),
                };
              }),
            };
          }),
        };
      });

      setSwapTarget(null);
    },
    [swapTarget, program, excludedExerciseIds, updateProgram]
  );

  const wizardViewState = !selectedAthlete
    ? 'empty'
    : error
      ? 'error'
      : isGenerating && !program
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
      {/* Intestazione modulo */}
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

      {/* Tier 1: FeatureGate sul Generatore Anamnestico + Anteprima Piano Base Preconfigurato */}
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

      {/* Pannello Configurazione Atleta & Periodizzazione (Tier 2/3, visibile su richiesta o se non c'è programma) */}
      {!isTier1 && (!program || isConfigOpen) && (
        <>
          {program && isConfigOpen && (
            <div
              style={{
                background: 'rgba(99, 102, 241, 0.1)',
                border: '1px solid rgba(99, 102, 241, 0.3)',
                borderRadius: '0.5rem',
                padding: '0.85rem 1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div>
                <strong style={{ color: '#818cf8', fontSize: '0.9rem' }}>
                  Configurazione Parametri Attiva
                </strong>
                <p style={{ color: '#cbd5e1', fontSize: '0.8rem', margin: '0.2rem 0 0' }}>
                  Modifica i parametri dell&apos;atleta, gli obiettivi o le condizioni cliniche e clicca su &ldquo;Genera Programma di Allenamento&rdquo; per ricalcolare tutte le 6 fasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsConfigOpen(false)}
                style={{
                  background: '#1e293b',
                  color: '#94a3b8',
                  border: '1px solid #334155',
                  padding: '0.4rem 0.8rem',
                  borderRadius: '0.25rem',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                Annulla e Torna alla Scheda
              </button>
            </div>
          )}

          {/* Pannello Superiore: Parametri Atleta & Configurazione */}
            <div
              style={{
                background: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
                borderRadius: '0.5rem',
                padding: '0.75rem 1rem',
                marginBottom: '0.85rem',
                fontSize: '0.8rem',
                color: '#cbd5e1',
              }}
            >
              <strong>Scheda Rapida</strong> — Percorso essenziale con pochi parametri per creare subito il programma. Per anamnesi clinica estesa su 119 patologie e durata fino a 6 mesi, seleziona la scheda <strong>Programmazione Clinica (6 Mesi)</strong>.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '1.5rem' }}>
        {/* Form Anagrafica e Obiettivi */}
        <section
          style={{
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '0.5rem',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            minWidth: 0,
            boxSizing: 'border-box'
          }}
        >
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>
            Profilo Atleta &amp; Parametri Allenamento
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', minWidth: 0 }}>
            <div>
              <label
                htmlFor="wizard-athlete-name"
                style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
              >
                Nome Atleta o Paziente
              </label>
              <input
                id="wizard-athlete-name"
                type="text"
                value={formData.athleteName}
                onChange={(e) => setAthleteName(e.target.value)}
                placeholder="es. Marco Bianchi"
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: '44px',
                  padding: '0.5rem 0.75rem',
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#f8fafc',
                  fontSize: '0.875rem',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-patient-type"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Tipologia Soggetto
                </label>
                <select
                  id="wizard-patient-type"
                  value={formData.patientType}
                  onChange={(e) =>
                    setPatientType(e.target.value as 'Atleta' | 'Clinico' | 'Clinico_Anziano')
                  }
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem'
                  }}
                >
                  <option value="Atleta">Atleta / Performance</option>
                  <option value="Clinico">Paziente Clinico</option>
                  <option value="Clinico_Anziano">Clinico Anziano / Fragile</option>
                </select>
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-level"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Livello Esperienza
                </label>
                <select
                  id="wizard-level"
                  value={formData.level}
                  onChange={(e) =>
                    setLevel(e.target.value as 'Principiante' | 'Intermedio' | 'Avanzato')
                  }
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem'
                  }}
                >
                  <option value="Principiante">Principiante</option>
                  <option value="Intermedio">Intermedio</option>
                  <option value="Avanzato">Avanzato</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-goal"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Obiettivo Primario
                </label>
                <select
                  id="wizard-goal"
                  value={formData.goal}
                  onChange={(e) =>
                    setGoal(
                      e.target.value as
                        | 'Forza'
                        | 'Ipertrofia'
                        | 'Potenza'
                        | 'Resistenza'
                        | 'Definizione'
                    )
                  }
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem'
                  }}
                >
                  <option value="Forza">Forza Massimale</option>
                  <option value="Ipertrofia">Ipertrofia Funzionale</option>
                  <option value="Potenza">Potenza &amp; RFD</option>
                  <option value="Resistenza">Resistenza Muscolare</option>
                  <option value="Definizione">Definizione / Ricomposizione</option>
                </select>
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-sport"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Disciplina o Sport
                </label>
                <input
                  id="wizard-sport"
                  type="text"
                  value={formData.sport}
                  onChange={(e) => setSport(e.target.value)}
                  placeholder="es. Powerlifting, Calcio, Basket"
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-duration-weeks"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Durata Macrociclo
                </label>
                <select
                  id="wizard-duration-weeks"
                  value={formData.durationWeeks}
                  onChange={(e) => setDurationWeeks(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem'
                  }}
                >
                  <option value="4">4 Settimane (1 Mese)</option>
                  <option value="6">6 Settimane</option>
                  <option value="8">8 Settimane (2 Mesi)</option>
                  <option value="12">12 Settimane (3 Mesi)</option>
                  <option value="16">16 Settimane (4 Mesi)</option>
                </select>
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="wizard-days-per-week"
                  style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.25rem' }}
                >
                  Frequenza Settimanale
                </label>
                <select
                  id="wizard-days-per-week"
                  value={formData.daysPerWeek}
                  onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: '44px',
                    boxSizing: 'border-box',
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '0.375rem',
                    color: '#f8fafc',
                    fontSize: '0.875rem'
                  }}
                >
                  <option value="2">2 Sedute / Settimana</option>
                  <option value="3">3 Sedute / Settimana</option>
                  <option value="4">4 Sedute / Settimana</option>
                  <option value="5">5 Sedute / Settimana</option>
                  <option value="6">6 Sedute / Settimana</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Profilo di Rischio Clinico & Periodizzazione Consigliata */}
        <section
          style={{
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '0.5rem',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}
        >
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>
            Valutazione Clinica &amp; Metodologia
          </h3>

          {/* Card Rischio Clinico */}
          <div
            style={{
              background: riskBadge.bg,
              border: `1px solid ${riskBadge.border}`,
              borderRadius: '0.375rem',
              padding: '0.85rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: riskBadge.text, textTransform: 'uppercase' }}>
                Livello Rischio Clinico: {riskProfile.level.toUpperCase()}
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '0.25rem',
                  background: '#0f172a',
                  color: '#e2e8f0'
                }}
              >
                Punteggio: {riskProfile.score}
              </span>
            </div>

            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              Condizioni Attive: {riskProfile.activePathologyCount} | Categorie Critiche:{' '}
              {riskProfile.criticalCategoryPresent ? 'Presenti' : 'Assenti'} | Bonus Comorbilità:{' '}
              {riskProfile.comorbidityBonusApplied ? 'Applicato (+1)' : 'No'}
            </div>

            {riskProfile.notes.length > 0 && (
              <div style={{ marginTop: '0.5rem', borderTop: '1px solid #334155', paddingTop: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', color: '#94a3b8', display: 'block', marginBottom: '0.25rem' }}>
                  Prescrizioni di Sicurezza:
                </span>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.75rem', color: '#cbd5e1' }}>
                  {riskProfile.notes.map((note, idx) => (
                    <li key={idx} style={{ marginBottom: '0.2rem' }}>
                      {note}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Card Metodo Periodizzazione Selezionato */}
          <div
            style={{
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              padding: '0.85rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase' }}>
                Metodo Consigliato: {periodizationMethod}
              </span>
            </div>
            <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f8fafc', marginTop: '0.25rem' }}>
              {periodizationDetail.name}
            </div>
            <p style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.35rem', marginBottom: 0 }}>
              {periodizationDetail.rationale}
            </p>
            <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: '#a78bfa' }}>
              Riferimenti: {periodizationDetail.keyResearchers}
            </div>
          </div>

          {/* Pulsante Genera Programma */}
          <button
            type="button"
            onClick={() => {
              void generateProgram().then(() => {
                setActivePhaseIndex(1);
                setIsConfigOpen(false);
              });
            }}
            disabled={isGenerating}
            style={{
              marginTop: 'auto',
              padding: '0.75rem 1.25rem',
              background: '#6366f1',
              color: '#ffffff',
              border: 'none',
              borderRadius: '0.375rem',
              fontWeight: 700,
              fontSize: '0.95rem',
              cursor: isGenerating ? 'not-allowed' : 'pointer',
              transition: 'background 0.15s ease'
            }}
          >
            {isGenerating ? 'Elaborazione Piano In Corso...' : 'Genera Programma di Allenamento'}
          </button>
        </section>
      </div>

      {/* Selettore Patologie Cliniche & Infortuni */}
      <section
        style={{
          background: '#0f172a',
          border: '1px solid #1e293b',
          borderRadius: '0.5rem',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>
              Selettore Condizioni Cliniche &amp; Infortuni
            </h3>
            <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
              Seleziona patologie per attivare il motore di tutela clinica e classificazione degli esercizi.
            </span>
          </div>

          {selectedConditionIds.length > 0 && (
            <button
              type="button"
              onClick={clearConditions}
              style={{
                background: '#334155',
                color: '#f8fafc',
                border: 'none',
                borderRadius: '0.25rem',
                padding: '0.35rem 0.75rem',
                fontSize: '0.75rem',
                cursor: 'pointer'
              }}
            >
              Deseleziona Tutte ({selectedConditionIds.length})
            </button>
          )}
        </div>

          {clinicalRoleGuard.requiresClinicalSupervision && (
            <div
              role="alert"
              data-clinical-role-guard="warning"
              style={{
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                borderRadius: '0.5rem',
                padding: '0.75rem 1rem',
                color: '#fcd34d',
                fontSize: '0.8rem',
                lineHeight: 1.45,
              }}
            >
              <strong>Attenzione — Supervisione Clinica Richiesta (Art. 348 c.p.):</strong>{' '}
              {clinicalRoleGuard.warningMessage ??
                'Le condizioni cliniche selezionate richiedono valutazione e supervisione diretta di un professionista sanitario abilitato.'}
            </div>
          )}

          {/* Categorie e Ricerca */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', minWidth: 0 }}>
            {['Tutte', ...categories].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategoryFilter(cat)}
                  style={{
                    minHeight: '44px',
                    padding: '0.35rem 0.7rem',
                    fontSize: '0.75rem',
                    borderRadius: '0.25rem',
                    border: 'none',
                    background: activeCategoryFilter === cat ? '#6366f1' : '#1e293b',
                    color: activeCategoryFilter === cat ? '#ffffff' : '#94a3b8',
                    cursor: 'pointer'
                  }}
                >
                  {formatClinicalCategoryLabel(cat)}
                </button>
            ))}
          </div>

          <input
            type="text"
            placeholder="Cerca condizione..."
            value={conditionSearchText}
            onChange={(e) => setConditionSearchText(e.target.value)}
            style={{
              marginLeft: 'auto',
              minHeight: '44px',
              padding: '0.45rem 0.65rem',
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: '0.25rem',
              color: '#f8fafc',
              fontSize: '0.8rem',
              minWidth: 0,
              width: '100%',
              maxWidth: '280px',
              boxSizing: 'border-box'
            }}
          />
        </div>

        {/* Griglia Selezione Patologie */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
            gap: '0.5rem',
            borderTop: '1px solid #1e293b',
            paddingTop: '0.75rem'
          }}
        >
          {filteredConditions.slice(0, MAX_CONDITIONS_PREVIEW).map((cond) => {
            const isSelected = selectedConditionIds.includes(cond.id);
            const b = getRiskBadgeColor(cond.riskLevel);
            return (
              <button
                key={cond.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleCondition(cond.id)}
                style={{
                  cursor: 'pointer',
                  minHeight: '44px',
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.5rem 0.75rem',
                  background: isSelected ? '#1e293b' : '#090d16',
                  border: isSelected ? '1px solid #6366f1' : '1px solid #1e293b',
                  borderRadius: '0.375rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  transition: 'border-color 0.1s ease'
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f8fafc' }}>{cond.name}</span>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                    {formatClinicalCategoryLabel(cond.category)}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: '0.65rem',
                    padding: '0.15rem 0.35rem',
                    borderRadius: '0.2rem',
                    background: b.bg,
                    color: b.text,
                    border: `1px solid ${b.border}`
                  }}
                >
                  {cond.riskLevel === 'high' ? 'ALTO' : cond.riskLevel === 'medium' ? 'MEDIO' : 'BASSO'}
                </span>
              </button>
            );
          })}
        </div>
      </section>
        </>
      )}

      {/* Programma di Allenamento Generato */}
      {program && (
        <section
          style={{
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '0.5rem',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            maxWidth: '100%',
            minWidth: 0,
            overflowX: 'hidden',
            boxSizing: 'border-box'
          }}
        >
          {/* Vista Interattiva a Schermo (Esclusa in fase di stampa da .screen-only-program-view) */}
          <div className="screen-only-program-view" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '100%', minWidth: 0 }}>
            {/* Header Programma & Barra Azioni Superiore */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: '1rem',
                borderBottom: '1px solid #1e293b',
                paddingBottom: '1rem'
              }}
            >
              <div>
                <span style={{ fontSize: '0.75rem', color: '#6366f1', fontWeight: 700, textTransform: 'uppercase' }}>
                  Scheda Generata con Successo
                </span>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#f8fafc', margin: '0.2rem 0' }}>
                  Programma: {program.athleteName} - {program.sport}
                </h3>
                <div style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
                  Metodo: <strong style={{ color: '#38bdf8' }}>{program.periodizationMethod}</strong> | Durata:{' '}
                  <strong>{program.durationWeeks} Settimane</strong> | Rischio:{' '}
                  <strong style={{ color: riskBadge.text }}>{program.riskProfile.level.toUpperCase()}</strong>
                </div>
              </div>

              <ProgramActionsBar
                position="top"
                onExportExcel={() => handleSafeExportExcel(program)}
                onExportPdf={() => printWorkoutProgram(program)}
                onBackupJson={handleScopedBackupJson}
                onLockedExcelClick={() => setIsExcelUpgradeOpen(true)}
                onReset={() => {
                  if (isTier1) {
                    setIsExcelUpgradeOpen(true);
                    return;
                  }
                  resetProgram();
                  setIsConfigOpen(true);
                }}
              />
            </div>

            {/* Box Sintesi Evidenze Scientifiche derivata dai dati reali del programma */}
            {(() => {
              const matchedEvidenceCount = program.rationale.matchedEvidence?.length ?? 0;
              const citationsCount = program.rationale.citations.length;
              const summaryBadgeLabel =
                matchedEvidenceCount > 0 || citationsCount > 0
                  ? `${matchedEvidenceCount} ${matchedEvidenceCount === 1 ? 'evidenza correlata' : 'evidenze correlate'} · ${citationsCount} ${citationsCount === 1 ? 'riferimento bibliografico' : 'riferimenti bibliografici'}`
                  : 'Nessuna evidenza esterna associata';
              const summaryBody =
                program.rationale.periodizationArchitecture ||
                program.rationale.vbtStrategy ||
                program.rationale.athleteProfile ||
                periodizationDetail.rationale;

              return (
                <div
                  className="rag-evidence-box"
                  style={{
                    background: 'linear-gradient(135deg, rgba(6, 78, 59, 0.4) 0%, rgba(15, 23, 42, 0.8) 100%)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    borderRadius: '0.5rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span
                      style={{
                        background: 'rgba(16, 185, 129, 0.2)',
                        border: '1px solid #10b981',
                        color: '#6ee7b7',
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        padding: '0.25rem 0.65rem',
                        borderRadius: '0.25rem',
                        letterSpacing: '0.05em',
                      }}
                    >
                      EVIDENZE SCIENTIFICHE INTEGRATE
                    </span>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: '#cbd5e1',
                        background: '#0f172a',
                        padding: '0.2rem 0.5rem',
                        borderRadius: '0.25rem',
                        border: '1px solid #1e293b',
                      }}
                    >
                      {summaryBadgeLabel}
                    </span>
                  </div>

                  <div>
                    <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#f8fafc', margin: '0 0 0.25rem 0' }}>
                      Sintesi Metodologica: {periodizationDetail.name}
                    </h4>
                    <p style={{ fontSize: '0.825rem', color: '#cbd5e1', margin: 0, lineHeight: 1.55 }}>
                      {summaryBody}
                    </p>
                  </div>
                </div>
              );
            })()}

            {/* 1. Timeline Settimane & Suddivisione Macrociclo (In Cima) */}
            <ProgramTimelineTable phases={program.phases} />

            {/* 2. Esplora Fasi del Programma (Schede Operative a Pillola - Foto 3) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>
                  Esplora le {program.phases.length} Fasi del Programma
                </h4>
                <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                  Seleziona una fase per visualizzare le sedute operative e personalizzare gli esercizi.
                </span>
              </div>

              {/* Navigazione Fasi (Tab Selettori a Pillola Foto 3) */}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {(() => {
                  let cumulativeWeek = 1;
                  return program.phases.map((phase) => {
                    const isActive = activePhaseIndex === phase.phaseIndex;
                    const isDeload = phase.name.toLowerCase().includes('scarico') || phase.name.toLowerCase().includes('taper');
                    const weekStart = cumulativeWeek;
                    const weekEnd = cumulativeWeek + phase.durationWeeks - 1;
                    cumulativeWeek = weekEnd + 1;
                    const weeksLabel = phase.durationWeeks > 1 ? `SETTIMANE ${weekStart}-${weekEnd}` : `SETTIMANA ${weekStart}`;

                    return (
                      <button
                        key={phase.phaseIndex}
                        type="button"
                        onClick={() => setActivePhaseIndex(phase.phaseIndex)}
                        style={{
                          padding: '0.65rem 1rem',
                          borderRadius: '0.5rem',
                          border: isActive
                            ? isDeload
                              ? '1px solid #34d399'
                              : '1px solid #10b981'
                            : '1px solid #334155',
                          background: isActive
                            ? 'linear-gradient(135deg, #059669 0%, #047857 100%)'
                            : '#1e293b',
                          color: isActive ? '#ffffff' : '#94a3b8',
                          boxShadow: isActive ? '0 4px 12px rgba(16, 185, 129, 0.3)' : 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          minWidth: '150px',
                        }}
                      >
                        <span style={{ fontSize: '0.68rem', opacity: 0.85, fontWeight: 700, letterSpacing: '0.05em' }}>
                          {weeksLabel} | Fase {phase.phaseIndex}
                        </span>
                        <span style={{ fontSize: '0.85rem', fontWeight: 700, marginTop: '0.15rem' }}>
                          {phase.name}
                        </span>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Dettagli Fase Selezionata */}
            {(() => {
              const currentPhase = program.phases.find((p) => p.phaseIndex === activePhaseIndex) || program.phases[0];
              if (!currentPhase) return null;

              return (
                <div
                  style={{
                    background: '#090d16',
                    border: '1px solid #1e293b',
                    borderRadius: '0.5rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1.25rem'
                  }}
                >
                  {/* Box Obiettivo della Fase con KPI (Foto 3) */}
                  <div
                    className="phase-objective-card"
                    style={{
                      background: 'rgba(30, 41, 59, 0.4)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderLeft: '4px solid #10b981',
                      padding: '1.25rem 1.5rem',
                      borderRadius: '4px 12px 12px 4px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem',
                    }}
                  >
                    <div>
                      <h4 style={{ margin: '0 0 0.35rem 0', fontSize: '1.15rem', color: '#f8fafc', fontWeight: 700 }}>
                        Obiettivo della Fase
                      </h4>
                      <p style={{ color: '#94a3b8', fontSize: '0.875rem', lineHeight: 1.6, margin: 0 }}>
                        {currentPhase.weeklyFocus || `Sviluppo mirato degli adattamenti neurofisiologici con target intensità ${currentPhase.intensityPctRange[0]}-${currentPhase.intensityPctRange[1]}% 1RM e controllo della fatica.`}
                      </p>
                    </div>

                    {/* Barra KPI Foto 3 */}
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '1.5rem',
                        fontSize: '0.825rem',
                        color: '#94a3b8',
                        borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                        paddingTop: '0.65rem',
                      }}
                    >
                      <span>
                        <strong style={{ color: '#f8fafc' }}>Volume:</strong> {currentPhase.volumeTier}
                      </span>
                      <span>
                        <strong style={{ color: '#f8fafc' }}>Intensità:</strong> {currentPhase.intensityPctRange[0]} - {currentPhase.intensityPctRange[1]}% 1RM
                      </span>
                      <span>
                        <strong style={{ color: '#f8fafc' }}>Focus:</strong> {currentPhase.weeklyFocus}
                      </span>
                      {currentPhase.rpeCap && (
                        <span>
                          <strong style={{ color: '#fcd34d' }}>Cap RPE:</strong> {currentPhase.rpeCap}
                        </span>
                      )}
                      {currentPhase.kneeRomLimitDeg && (
                        <span>
                          <strong style={{ color: '#34d399' }}>ROM Ginocchio:</strong> {currentPhase.kneeRomLimitDeg}° flessione max
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Sessioni della Fase */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '1.25rem' }}>
                    {currentPhase.sessions.map((sess, sIdx) => (
                      <div
                        key={sIdx}
                        style={{
                          background: 'var(--t7-bg-surface-1, #11141A)',
                          border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                          borderRadius: 'var(--t7-radius-md, 10px)',
                          padding: '1.1rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '1rem',
                          minWidth: 0,
                          boxSizing: 'border-box',
                        }}
                      >
                        {/* Intestazione Seduta */}
                        <div style={{ borderBottom: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))', paddingBottom: '0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: '1rem', color: 'var(--t7-text-primary, #F3F5F7)' }}>{sess.dayName}</strong>
                            <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--t7-text-secondary, #A3ADBD)', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.06em', marginTop: '0.15rem' }}>
                              {sess.focus}
                            </span>
                          </div>
                          <span className="t7-tabular" style={{ fontSize: '0.75rem', color: 'var(--t7-text-secondary, #A3ADBD)', background: 'var(--t7-bg-surface-2, #171B23)', border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))', padding: '0.2rem 0.5rem', borderRadius: 'var(--t7-radius-sm, 6px)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                            ~{sess.estimatedDurationMin || DEFAULT_ESTIMATED_MIN} min
                          </span>
                        </div>

                        {/* Riscaldamento (se presente) */}
                        {sess.warmup && sess.warmup.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
                            <h5 style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--t7-text-muted, #7A8599)', letterSpacing: '0.08em', margin: '0 0 0.25rem 0', borderLeft: '2px solid var(--t7-status-caution, #F0B429)', paddingLeft: '0.45rem', fontWeight: 700 }}>
                              Warm-Up (Riscaldamento)
                            </h5>
                            {sess.warmup.map((w, wIdx) => (
                              <div
                                key={wIdx}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: '0.5rem',
                                  padding: '0.45rem 0.65rem',
                                  background: 'var(--t7-bg-surface-2, #171B23)',
                                  borderRadius: 'var(--t7-radius-sm, 6px)',
                                  border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                                  fontSize: '0.8rem',
                                }}
                              >
                                <span style={{ color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 500 }}>{w.name}</span>
                                <span className="t7-tabular" style={{ color: 'var(--t7-text-secondary, #A3ADBD)', fontWeight: 600, whiteSpace: 'nowrap' }}>{w.sets} x {w.reps}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Esercizi della Seduta (@container responsive con 6 box metrici) */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', minWidth: 0 }}>
                          <h5 style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--t7-text-muted, #7A8599)', letterSpacing: '0.08em', margin: '0 0 0.15rem 0', borderLeft: '2px solid var(--t7-accent-action, #5E6AD2)', paddingLeft: '0.45rem', fontWeight: 700 }}>
                            Allenamento Principale
                          </h5>

                          {sess.exercises.map((ex, eIdx) => {
                            const isClinical = ex.category === 'Clinical' || (ex.notes && ex.notes.toLowerCase().includes('adatt'));
                            const numericRpe = Number(ex.rpe);
                            const isHighRpe = Number.isFinite(numericRpe) && numericRpe >= HIGH_RPE_CAUTION_THRESHOLD;

                            return (
                              <div
                                key={`${ex.id}-${eIdx}`}
                                className={isClinical ? 't7-workout-card t7-workout-card--clinical' : 't7-workout-card'}
                              >
                                {/* Header Esercizio: Indice, Nome, Allerta Clinica, Menu ... */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', minWidth: 0 }}>
                                    <span className="t7-tabular" style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--t7-text-muted, #7A8599)' }}>
                                      #{eIdx + 1}
                                    </span>
                                    <strong style={{ fontSize: '0.94rem', color: 'var(--t7-text-primary, #F3F5F7)', lineHeight: 1.3 }}>
                                      {ex.name}
                                    </strong>
                                    {isClinical && (
                                      <span
                                        style={{
                                          background: 'var(--t7-status-caution-bg, rgba(240, 180, 41, 0.12))',
                                          border: '1px solid rgba(240, 180, 41, 0.35)',
                                          color: 'var(--t7-status-caution, #F0B429)',
                                          fontSize: '0.68rem',
                                          padding: '2px 6px',
                                          borderRadius: '4px',
                                          fontWeight: 600,
                                          letterSpacing: '0.03em',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '0.25rem',
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        <svg
                                          width="12"
                                          height="12"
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
                                        <span>Clinico / Adattato</span>
                                      </span>
                                    )}
                                  </div>

                                  {/* Menu contestuale ... */}
                                  <ExerciseContextMenu
                                    exercise={ex}
                                    onEdit={(updated) =>
                                      handleEditExercise(currentPhase.phaseIndex, sess.dayName, eIdx, updated)
                                    }
                                    onSwap={() => {
                                      setSwapBlockedError(null);
                                      setSwapTarget({
                                        phaseIndex: currentPhase.phaseIndex,
                                        sessionDay: sess.dayName,
                                        exerciseIndex: eIdx,
                                        exerciseName: ex.name,
                                        primaryMuscle: ex.exerciseRef?.primaryMuscle,
                                      });
                                    }}
                                    onDelete={() =>
                                      handleDeleteExercise(currentPhase.phaseIndex, sess.dayName, eIdx, ex)
                                    }
                                  />
                                </div>

                                {/* I 6 Box Parametrici Scuri con @container responsive */}
                                <div className="t7-workout-metrics-grid">
                                  {/* SERIE */}
                                  <div className="t7-metric-cell">
                                    <span className="t7-metric-label">SERIE</span>
                                    <span className="t7-metric-value">{ex.sets}</span>
                                  </div>

                                  {/* REPS */}
                                  <div className="t7-metric-cell">
                                    <span className="t7-metric-label">REPS</span>
                                    <span className="t7-metric-value">{ex.reps}</span>
                                  </div>

                                  {/* REST */}
                                  <div className="t7-metric-cell">
                                    <span className="t7-metric-label">REST</span>
                                    <span className="t7-metric-value">{ex.restSec}s</span>
                                  </div>

                                  {/* RPE */}
                                  <div className="t7-metric-cell">
                                    <span className="t7-metric-label">RPE</span>
                                    <span
                                      className="t7-metric-value"
                                      style={{
                                        color: isHighRpe
                                          ? 'var(--t7-status-caution, #F0B429)'
                                          : 'var(--t7-text-primary, #F3F5F7)',
                                      }}
                                    >
                                      {ex.rpe}
                                    </span>
                                  </div>

                                  {/* TEMPO */}
                                  <div className="t7-metric-cell">
                                    <span className="t7-metric-label">TEMPO</span>
                                    <span className="t7-metric-value">{ex.tempo}</span>
                                  </div>

                                  {/* CARICO */}
                                  <div className="t7-metric-cell">
                                    <span className="t7-metric-label">CARICO</span>
                                    <span
                                      className="t7-metric-value"
                                      style={{ color: 'var(--t7-status-optimal, #16C784)' }}
                                    >
                                      {ex.loadPct1RM ? `${ex.loadPct1RM}%` : ex.loadKg ? `${ex.loadKg}kg` : 'Auto'}
                                    </span>
                                  </div>
                                </div>

                                {/* Note Coach / Cliniche */}
                                {ex.notes && (
                                  <div className="t7-coach-note">
                                    <strong style={{ color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 600 }}>
                                      Note Coach:
                                    </strong>{' '}
                                    {ex.notes}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Defaticamento & Cardio (Foto 4) */}
                        {sess.cooldown && sess.cooldown.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
                            <h5 style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--t7-text-muted, #7A8599)', letterSpacing: '0.08em', margin: '0 0 0.25rem 0', borderLeft: '2px solid var(--t7-status-optimal, #16C784)', paddingLeft: '0.45rem', fontWeight: 700 }}>
                              Defaticamento &amp; Cardio
                            </h5>
                            {sess.cooldown.map((c, cIdx) => (
                              <div
                                key={cIdx}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: '0.5rem',
                                  padding: '0.45rem 0.65rem',
                                  background: 'var(--t7-bg-surface-2, #171B23)',
                                  borderRadius: 'var(--t7-radius-sm, 6px)',
                                  border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                                  fontSize: '0.8rem',
                                }}
                              >
                                <span style={{ color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 500 }}>{c.name}</span>
                                <span className="t7-tabular" style={{ color: 'var(--t7-status-optimal, #16C784)', fontWeight: 600, whiteSpace: 'nowrap' }}>{c.sets} serie · {c.reps}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* 3. Rationale Scientifico, Periodizzazione, Note Cliniche & Bibliografia (In Fondo) */}
            <ProgramRationaleSection
              rationale={program.rationale}
              periodizationMethod={program.periodizationMethod}
              periodizationDetail={periodizationDetail}
              clinicalNotes={program.riskProfile.notes}
            />

            {/* 4. Barra Azioni Inferiore (In Calce) */}
            <ProgramActionsBar
              position="bottom"
              onExportExcel={() => handleSafeExportExcel(program)}
              onExportPdf={() => printWorkoutProgram(program)}
              onBackupJson={handleScopedBackupJson}
              onLockedExcelClick={() => setIsExcelUpgradeOpen(true)}
              onReset={() => {
                if (isTier1) {
                  setIsExcelUpgradeOpen(true);
                  return;
                }
                resetProgram();
                setIsConfigOpen(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>

          {/* Dossier Completo A4 per Stampa (Tutte le Fasi 1..N - Visibile SOLO in Stampa) */}
          <ProgramPrintDossier
            program={program}
            periodizationDetail={periodizationDetail}
          />
        </section>
      )}

      {swapBlockedError && (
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
          {swapBlockedError}
        </div>
      )}

      {/* Modale Sostituzione Esercizio */}
      {swapTarget && (
        <ExerciseSwapModal
          isOpen={true}
          targetExerciseName={swapTarget.exerciseName}
          targetPrimaryMuscle={swapTarget.primaryMuscle}
          excludedExerciseIds={excludedExerciseIds}
          onClose={() => setSwapTarget(null)}
          onSelectReplacement={handleSelectReplacement}
        />
      )}

      {/* Modale Upgrade Excel / Wizard Clinico per Tier 1 o ruoli senza export */}
      <TierUpgradeModal
        isOpen={isExcelUpgradeOpen}
        targetModule={EXCEL_UPGRADE_TARGET}
        onClose={() => setIsExcelUpgradeOpen(false)}
      />

      {/* Toast Undo per Ripristino Esercizio Rimosso (5000ms) */}
      {deletedItem && (
        <div
          className="undo-toast"
          role="status"
          style={{
            position: 'fixed',
            bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))',
            left: '16px',
            right: '16px',
            maxWidth: '420px',
            background: '#1e293b',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '10px',
            padding: '0.75rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
            zIndex: 1200,
          }}
        >
          <span style={{ fontSize: '0.88rem', color: '#f8fafc' }}>
            Esercizio &ldquo;{deletedItem.exercise.name}&rdquo; rimosso.
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            style={{
              background: '#10b981',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '0.4rem 0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              fontSize: '0.825rem',
            }}
          >
            Annulla
          </button>
        </div>
      )}
    </div>
    </ViewStateContainer>
  );
};
