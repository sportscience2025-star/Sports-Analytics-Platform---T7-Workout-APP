/**
 * src/features/programming/useProgramming.ts
 * Custom Hook per la gestione reattiva della Programmazione & Periodizzazione Macrociclo.
 * Delega triage clinico e generazione programma all'API Gateway (`useEngineApi`),
 * sincronizzando dinamicamente il profilo dell'atleta attivo (`useAthleteContext`) e il Tier (`useTier`).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silos), Regola 01 (zero any, zero emoji),
 * Regola 02 (costanti in MAIUSCOLO, JSDoc) e Regola 03 (zero placeholder 'Atleta Esempio').
 */

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { useEngineApi } from '../../services/api/useEngineApi';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import type { EngineExecutionSource } from '../../services/api/contracts';
import type { PeriodizationMethod, WorkoutProgram } from '../../types/program';
import type {
  RiskAnalysisProfile,
  ClinicalCondition,
  ClinicalCategory,
} from '../../types/clinical';
import type { Athlete } from '../../types/athlete';
import type { DataSiloPartition } from '../../types/tier';
import { clinicalConditions } from '../../data/conditions';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE E DESCRITTORI PERIODIZZAZIONE (REGOLA 02)
// ============================================================================

const DEFAULT_FALLBACK_ATHLETE_NAME = 'Atleta Attivo';
const DEFAULT_SPORT = 'Preparazione Atletica';
const DEFAULT_WEEKS = 12;
const DEFAULT_DAYS = 3;
const DEFAULT_ACTIVE_PHASE_INDEX = 1;
const LINEAR_MAX_WEEKS = 10;
const BLOCK_MIN_WEEKS = 12;

/** Chiave logica persistita in athleteScopedStorage per la bozza di Scheda Rapida. */
export const WIZARD_DRAFT_STORAGE_KEY = 't7_wizard_draft_v1';

/** Stato bozza persistito per `{ athleteId, siloPartition }` nella vista WorkoutWizardView. */
export interface WizardDraftState {
  readonly formData: AthleteFormData;
  readonly selectedConditionIds: readonly string[];
  readonly program: WorkoutProgram | null;
  readonly activePhaseIndex: number;
  readonly hasManualReset: boolean;
  readonly updatedAt: string;
}

export interface AthleteFormData {
  athleteName: string;
  patientType: 'Atleta' | 'Clinico' | 'Clinico_Anziano';
  level: 'Principiante' | 'Intermedio' | 'Avanzato';
  goal: 'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione';
  sport: string;
  durationWeeks: number;
  daysPerWeek: number;
}

export interface PeriodizationDetailInfo {
  method: PeriodizationMethod;
  name: string;
  rationale: string;
  progressionPattern: string;
  keyResearchers: string;
}

const PERIODIZATION_DETAILS_MAP: Readonly<Record<PeriodizationMethod, PeriodizationDetailInfo>> =
  Object.freeze({
    CLINICAL: {
      method: 'CLINICAL',
      name: 'Progressione Clinica Adattata & Tutela Articolare',
      rationale:
        'Modello conservativo con modulazione del ROM, controllo del RPE e filtraggio delle controindicazioni assolute.',
      progressionPattern: 'Graduale (2-5% a blocco con verifica tolleranza)',
      keyResearchers: 'ACSM Guidelines (2022), Schoenfeld & Grgic',
    },
    LINEAR: {
      method: 'LINEAR',
      name: 'Periodizzazione Lineare Classica',
      rationale:
        'Incremento progressivo dell\'intensità (% 1RM) con riduzione parallela del volume attraverso i mesocicli.',
      progressionPattern: 'Volume alto -> Intensità alta',
      keyResearchers: 'Matveyev (1964), Bompa & Haff (2009)',
    },
    DUP: {
      method: 'DUP',
      name: 'Daily Undulating Periodization (Ondulata Giornaliera)',
      rationale:
        'Alternanza frequente di stimoli neuromuscolari (Forza, Ipertrofia, Potenza) all\'interno del medesimo microciclo.',
      progressionPattern: 'Variazione carico/ripetizioni ad ogni seduta',
      keyResearchers: 'Rhea et al. (2002), Zourdos et al. (2016)',
    },
    BLOCK: {
      method: 'BLOCK',
      name: 'Periodizzazione a Blocchi Concentrati (Issurin)',
      rationale:
        'Sequenza di mesocicli altamente focalizzati (Accumulo, Trasmutazione, Realizzazione) per atleti avanzati.',
      progressionPattern: 'Blocchi sequenziali ad effetto residuo',
      keyResearchers: 'Issurin (2008), Verkhoshansky (1985)',
    },
    POLARIZED: {
      method: 'POLARIZED',
      name: 'Modello Polarizzato 80/20',
      rationale:
        'Distribuzione bipolare del carico con elevata quota aerobica a bassa intensità e picchi neuromuscolari mirati.',
      progressionPattern: '80% Bassa Intensità / 20% Alta Intensità',
      keyResearchers: 'Seiler (2010), Stoggl & Sperlich (2014)',
    },
    CONJUGATE: {
      method: 'CONJUGATE',
      name: 'Metodo Coniugato (Westside / Simmons)',
      rationale:
        'Sviluppo parallelo di Forza Massimale (Max Effort), Velocità/Potenza (Dynamic Effort) e Ipertrofia (Repetition Method).',
      progressionPattern: 'Max Effort + Dynamic Effort + Repetition',
      keyResearchers: 'Simmons (1999), Zatsiorsky & Kraemer (2006)',
    },
  });

const EMPTY_RISK_PROFILE: RiskAnalysisProfile = {
  score: 0,
  level: 'low',
  activePathologyCount: 0,
  criticalCategoryPresent: false,
  comorbidityBonusApplied: false,
  notes: [],
};

export interface UseProgrammingReturn {
  selectedAthlete: Athlete | null;
  athleteFullName: string;
  isTier1: boolean;
  canExportExcel: boolean;
  dataSilo: DataSiloPartition;
  executionSource: EngineExecutionSource;
  error: string | null;
  clearError: () => void;

  formData: AthleteFormData;
  setAthleteName: (name: string) => void;
  setPatientType: (type: 'Atleta' | 'Clinico' | 'Clinico_Anziano') => void;
  setLevel: (level: 'Principiante' | 'Intermedio' | 'Avanzato') => void;
  setGoal: (goal: 'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione') => void;
  setSport: (sport: string) => void;
  setDurationWeeks: (weeks: number) => void;
  setDaysPerWeek: (days: number) => void;

  selectedConditionIds: string[];
  selectedConditions: ClinicalCondition[];
  excludedExerciseIds: ReadonlySet<string>;
  toggleCondition: (conditionId: string) => void;
  clearConditions: () => void;
  allConditions: ClinicalCondition[];
  categories: ClinicalCategory[];

  riskProfile: RiskAnalysisProfile;
  periodizationMethod: PeriodizationMethod;
  periodizationDetail: PeriodizationDetailInfo;

  program: WorkoutProgram | null;
  activePhaseIndex: number;
  setActivePhaseIndex: (phaseIndex: number) => void;
  isHydratingDraft: boolean;
  isGenerating: boolean;
  generateProgram: () => Promise<void>;
  resetProgram: () => void;
  updateProgram: (
    updated: WorkoutProgram | ((prev: WorkoutProgram | null) => WorkoutProgram | null)
  ) => void;
}

/**
 * Inferisce il metodo di periodizzazione coerente con il form e le condizioni cliniche
 * senza importare direttamente `src/logic/periodization.ts` nei componenti UI (ADR-01).
 *
 * @param params - Tipologia soggetto, livello, obiettivo, durata e numero patologie
 * @returns Identificativo `PeriodizationMethod`
 */
function inferPeriodizationMethod(params: {
  patientType: AthleteFormData['patientType'];
  level: AthleteFormData['level'];
  goal: AthleteFormData['goal'];
  durationWeeks: number;
  conditionCount: number;
}): PeriodizationMethod {
  if (
    params.conditionCount > 0 ||
    params.patientType === 'Clinico' ||
    params.patientType === 'Clinico_Anziano'
  ) {
    return 'CLINICAL';
  }
  if (params.level === 'Principiante' || params.durationWeeks <= LINEAR_MAX_WEEKS) {
    return 'LINEAR';
  }
  if (params.level === 'Avanzato' && params.durationWeeks >= BLOCK_MIN_WEEKS && params.goal === 'Potenza') {
    return 'BLOCK';
  }
  return 'DUP';
}

/**
 * Determina la tipologia iniziale del soggetto in base allo stato clinico dell'atleta attivo.
 *
 * @param athlete - Profilo atleta attivo o null
 * @returns Tipologia soggetto coerente con lo stato atletico
 */
function resolveInitialPatientType(athlete: Athlete | null): AthleteFormData['patientType'] {
  if (
    athlete &&
    (athlete.availabilityStatus === 'rehab' || athlete.availabilityStatus === 'injured')
  ) {
    return 'Clinico';
  }
  return 'Atleta';
}

/**
 * Costruisce lo stato iniziale del form parametri a partire dall'atleta selezionato.
 *
 * @param athlete - Profilo atleta attivo o null
 * @param athleteName - Nome risolto dell'atleta
 * @returns Oggetto `AthleteFormData` con valori predefiniti coerenti
 */
function buildDefaultFormData(
  athlete: Athlete | null,
  athleteName: string
): AthleteFormData {
  return {
    athleteName,
    patientType: resolveInitialPatientType(athlete),
    level: 'Intermedio',
    goal: 'Forza',
    sport: DEFAULT_SPORT,
    durationWeeks: DEFAULT_WEEKS,
    daysPerWeek: DEFAULT_DAYS,
  };
}

/**
 * Valida la struttura minima di una bozza `WizardDraftState` letta dallo storage scoped.
 *
 * @param candidate - Valore deserializzato dallo storage
 * @returns true se la bozza è integra e utilizzabile per ripristinare lo stato del wizard
 */
function isValidWizardDraftState(candidate: unknown): candidate is WizardDraftState {
  if (!candidate || typeof candidate !== 'object') {
    return false;
  }
  const draft = candidate as Partial<WizardDraftState>;
  if (!draft.formData || typeof draft.formData !== 'object') {
    return false;
  }
  const form = draft.formData as Partial<AthleteFormData>;
  const hasValidForm =
    typeof form.athleteName === 'string' &&
    typeof form.sport === 'string' &&
    typeof form.durationWeeks === 'number' &&
    Number.isFinite(form.durationWeeks) &&
    typeof form.daysPerWeek === 'number' &&
    Number.isFinite(form.daysPerWeek);
  const hasValidConditions =
    Array.isArray(draft.selectedConditionIds) &&
    draft.selectedConditionIds.every((id) => typeof id === 'string');
  const hasValidProgram =
    draft.program === null ||
    (typeof draft.program === 'object' &&
      draft.program !== null &&
      Array.isArray((draft.program as WorkoutProgram).phases));
  return hasValidForm && hasValidConditions && hasValidProgram;
}

/**
 * Custom Hook per la Programmazione & Periodizzazione connesso ad API Gateway (`useEngineApi`),
 * `AthleteContext` e `TierContext`.
 *
 * @returns Stato completo del wizard, profilo clinico asincrono e azioni di generazione programma
 */
export function useProgramming(): UseProgrammingReturn {
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const { isTier1, canExportExcel, dataSilo } = useTier();
  const { analyzeClinicalRisk, generateProgram: apiGenerateProgram, executionSource } =
    useEngineApi();

  const resolvedAthleteName = athleteFullName.trim() || DEFAULT_FALLBACK_ATHLETE_NAME;
  const resolvedAthleteId = selectedAthlete?.id ?? null;

  const storageScope = useMemo(
    () => ({ athleteId: resolvedAthleteId, siloPartition: dataSilo }),
    [resolvedAthleteId, dataSilo]
  );
  const scopeKey = resolvedAthleteId ? `${dataSilo}::${resolvedAthleteId}` : null;

  const [formData, setFormData] = useState<AthleteFormData>(() =>
    buildDefaultFormData(selectedAthlete, resolvedAthleteName)
  );

  const [selectedConditionIds, setSelectedConditionIds] = useState<string[]>([]);
  const [riskProfile, setRiskProfile] = useState<RiskAnalysisProfile>(EMPTY_RISK_PROFILE);
  const [activeConditions, setActiveConditions] = useState<ClinicalCondition[]>([]);
  const [excludedExerciseIds, setExcludedExerciseIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [program, setProgram] = useState<WorkoutProgram | null>(null);
  const [activePhaseIndex, setActivePhaseIndex] = useState<number>(DEFAULT_ACTIVE_PHASE_INDEX);
  const [hasManualReset, setHasManualReset] = useState<boolean>(false);
  const [hydratedScopeKey, setHydratedScopeKey] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const lastSyncedScopeKeyRef = useRef<string | null>(scopeKey);
  const hasAutoGeneratedForScopeRef = useRef<string | null>(null);

  // Reset immediato stato locale al cambio atleta o partizione Silo per prevenire overwrite cross-scope
  useEffect(() => {
    if (scopeKey === lastSyncedScopeKeyRef.current) {
      return;
    }
    lastSyncedScopeKeyRef.current = scopeKey;
    hasAutoGeneratedForScopeRef.current = null;
    setHydratedScopeKey(null);
    setFormData(buildDefaultFormData(selectedAthlete, resolvedAthleteName));
    setSelectedConditionIds([]);
    setRiskProfile(EMPTY_RISK_PROFILE);
    setActiveConditions([]);
    setExcludedExerciseIds(new Set());
    setProgram(null);
    setActivePhaseIndex(DEFAULT_ACTIVE_PHASE_INDEX);
    setHasManualReset(false);
    setError(null);
  }, [scopeKey, selectedAthlete, resolvedAthleteName]);

  // Ripristino asincrono della bozza persistita per { athleteId, siloPartition } al montaggio o cambio scope
  useEffect(() => {
    if (!selectedAthlete || !scopeKey) {
      setHydratedScopeKey(null);
      return;
    }

    let cancelled = false;
    const targetScopeKey = scopeKey;

    const hydrateDraft = async (): Promise<void> => {
      try {
        const savedDraft = await athleteScopedStorage.getScopedValue<WizardDraftState>(
          storageScope,
          WIZARD_DRAFT_STORAGE_KEY
        );
        if (cancelled) {
          return;
        }
        if (isValidWizardDraftState(savedDraft)) {
          const restoredName =
            savedDraft.formData.athleteName.trim().length > 0
              ? savedDraft.formData.athleteName
              : resolvedAthleteName;
          setFormData({
            ...savedDraft.formData,
            athleteName: restoredName,
          });
          setSelectedConditionIds([...savedDraft.selectedConditionIds]);
          setProgram(savedDraft.program);
          setActivePhaseIndex(
            typeof savedDraft.activePhaseIndex === 'number' &&
              Number.isFinite(savedDraft.activePhaseIndex) &&
              savedDraft.activePhaseIndex >= 1
              ? savedDraft.activePhaseIndex
              : DEFAULT_ACTIVE_PHASE_INDEX
          );
          const restoredManualReset = Boolean(savedDraft.hasManualReset);
          setHasManualReset(restoredManualReset);
          if (savedDraft.program !== null || restoredManualReset) {
            hasAutoGeneratedForScopeRef.current = targetScopeKey;
          }
        }
      } finally {
        if (!cancelled) {
          setHydratedScopeKey(targetScopeKey);
        }
      }
    };

    void hydrateDraft();
    return () => {
      cancelled = true;
    };
  }, [selectedAthlete, storageScope, scopeKey, resolvedAthleteName]);

  // Salvataggio automatico della bozza nello storage scoped solo dopo idratazione dello scope attivo
  useEffect(() => {
    if (!selectedAthlete || !scopeKey || hydratedScopeKey !== scopeKey) {
      return;
    }
    const draftPayload: WizardDraftState = {
      formData,
      selectedConditionIds,
      program,
      activePhaseIndex,
      hasManualReset,
      updatedAt: new Date().toISOString(),
    };
    void athleteScopedStorage.setScopedValue<WizardDraftState>(
      storageScope,
      WIZARD_DRAFT_STORAGE_KEY,
      draftPayload
    );
  }, [
    selectedAthlete,
    storageScope,
    scopeKey,
    hydratedScopeKey,
    formData,
    selectedConditionIds,
    program,
    activePhaseIndex,
    hasManualReset,
  ]);

  const setAthleteName = useCallback((athleteName: string) => {
    setFormData((prev) => ({ ...prev, athleteName }));
  }, []);

  const setPatientType = useCallback((patientType: AthleteFormData['patientType']) => {
    setFormData((prev) => ({ ...prev, patientType }));
  }, []);

  const setLevel = useCallback((level: AthleteFormData['level']) => {
    setFormData((prev) => ({ ...prev, level }));
  }, []);

  const setGoal = useCallback((goal: AthleteFormData['goal']) => {
    setFormData((prev) => ({ ...prev, goal }));
  }, []);

  const setSport = useCallback((sport: string) => {
    setFormData((prev) => ({ ...prev, sport }));
  }, []);

  const setDurationWeeks = useCallback((durationWeeks: number) => {
    setFormData((prev) => ({ ...prev, durationWeeks }));
  }, []);

  const setDaysPerWeek = useCallback((daysPerWeek: number) => {
    setFormData((prev) => ({ ...prev, daysPerWeek }));
  }, []);

  const toggleCondition = useCallback((conditionId: string) => {
    setSelectedConditionIds((prev) =>
      prev.includes(conditionId)
        ? prev.filter((id) => id !== conditionId)
        : [...prev, conditionId]
    );
  }, []);

  const clearConditions = useCallback(() => {
    setSelectedConditionIds([]);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const selectedConditions = useMemo<ClinicalCondition[]>(() => {
    if (activeConditions.length > 0 && selectedConditionIds.length > 0) {
      return activeConditions;
    }
    const idSet = new Set(selectedConditionIds);
    return clinicalConditions.filter((c) => idSet.has(c.id));
  }, [activeConditions, selectedConditionIds]);

  const categories = useMemo<ClinicalCategory[]>(() => {
    const set = new Set<ClinicalCategory>();
    clinicalConditions.forEach((c) => set.add(c.category));
    return Array.from(set);
  }, []);

  // Triage clinico reattivo tramite API Gateway
  useEffect(() => {
    if (!selectedAthlete) {
      setRiskProfile(EMPTY_RISK_PROFILE);
      setActiveConditions([]);
      setExcludedExerciseIds(new Set());
      return;
    }

    let cancelled = false;
    const effectiveIds = isTier1 ? [] : selectedConditionIds;

    const runTriage = async (): Promise<void> => {
      try {
        const res = await analyzeClinicalRisk({
          athleteId: selectedAthlete.id,
          selectedConditionIds: effectiveIds,
          allConditions: clinicalConditions,
          siloPartition: dataSilo,
        });
        if (!cancelled) {
          setRiskProfile(res.data.riskProfile);
          setActiveConditions([...res.data.activeConditions]);
          setExcludedExerciseIds(
            new Set(
              res.data.classifiedExercises.excluded.map((ex) => ex.id.trim().toLowerCase())
            )
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Errore durante il triage clinico API.'
          );
        }
      }
    };

    void runTriage();

    return () => {
      cancelled = true;
    };
  }, [selectedAthlete, selectedConditionIds, isTier1, dataSilo, analyzeClinicalRisk]);

  const periodizationMethod = useMemo<PeriodizationMethod>(() => {
    if (program?.periodizationMethod) {
      return program.periodizationMethod;
    }
    return inferPeriodizationMethod({
      patientType: formData.patientType,
      level: formData.level,
      goal: formData.goal,
      durationWeeks: formData.durationWeeks,
      conditionCount: isTier1 ? 0 : selectedConditionIds.length,
    });
  }, [
    program?.periodizationMethod,
    formData.patientType,
    formData.level,
    formData.goal,
    formData.durationWeeks,
    isTier1,
    selectedConditionIds.length,
  ]);

  const periodizationDetail = useMemo<PeriodizationDetailInfo>(
    () => PERIODIZATION_DETAILS_MAP[periodizationMethod] ?? PERIODIZATION_DETAILS_MAP.DUP,
    [periodizationMethod]
  );

  /**
   * Genera il programma periodizzato tramite API Gateway (`useEngineApi().generateProgram`).
   * In Tier 1 applica parametri base senza condizioni cliniche avanzate.
   */
  const generateProgram = useCallback(async (): Promise<void> => {
    if (!selectedAthlete || !scopeKey) {
      return;
    }
    hasAutoGeneratedForScopeRef.current = scopeKey;
    setHasManualReset(false);
    setIsGenerating(true);
    setError(null);

    try {
      const effectiveConditions = isTier1 ? [] : selectedConditions;
      const effectivePatientType =
        formData.patientType === 'Clinico_Anziano'
          ? 'Clinico_Anziano'
          : effectiveConditions.length > 0 || formData.patientType === 'Clinico'
            ? 'Clinico'
            : formData.patientType;

      const triageRes = await analyzeClinicalRisk({
        athleteId: selectedAthlete.id,
        selectedConditionIds: isTier1 ? [] : selectedConditionIds,
        allConditions: clinicalConditions,
        siloPartition: dataSilo,
      });

      const genRes = await apiGenerateProgram({
        athleteId: selectedAthlete.id,
        params: {
          athleteName: formData.athleteName.trim() || resolvedAthleteName,
          patientType: effectivePatientType,
          sport: formData.sport,
          level: formData.level,
          goal: formData.goal,
          weeks: formData.durationWeeks,
          days: formData.daysPerWeek,
        },
        riskProfile: triageRes.data.riskProfile,
        selectedConditions: triageRes.data.activeConditions,
        siloPartition: dataSilo,
      });

      setRiskProfile(triageRes.data.riskProfile);
      setActiveConditions([...triageRes.data.activeConditions]);
      setExcludedExerciseIds(
        new Set(
          triageRes.data.classifiedExercises.excluded.map((ex) => ex.id.trim().toLowerCase())
        )
      );
      setProgram(genRes.data.program);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Errore durante la generazione del programma di allenamento.'
      );
    } finally {
      setIsGenerating(false);
    }
  }, [
    selectedAthlete,
    scopeKey,
    isTier1,
    selectedConditions,
    selectedConditionIds,
    formData,
    resolvedAthleteName,
    dataSilo,
    analyzeClinicalRisk,
    apiGenerateProgram,
  ]);

  // Genera automaticamente il programma iniziale una sola volta per scope attivo dopo idratazione (senza sovrascrivere bozze o reset manuali)
  useEffect(() => {
    if (
      !scopeKey ||
      hydratedScopeKey !== scopeKey ||
      hasManualReset ||
      program !== null ||
      isGenerating ||
      error !== null ||
      hasAutoGeneratedForScopeRef.current === scopeKey
    ) {
      return;
    }
    hasAutoGeneratedForScopeRef.current = scopeKey;
    void generateProgram();
  }, [scopeKey, hydratedScopeKey, hasManualReset, program, isGenerating, error, generateProgram]);

  /**
   * Azzera il programma generato senza riattivare la rigenerazione automatica per lo scope corrente.
   */
  const resetProgram = useCallback(() => {
    if (scopeKey) {
      hasAutoGeneratedForScopeRef.current = scopeKey;
    }
    setHasManualReset(true);
    setProgram(null);
    setActivePhaseIndex(DEFAULT_ACTIVE_PHASE_INDEX);
  }, [scopeKey]);

  const updateProgram = useCallback(
    (updated: WorkoutProgram | ((prev: WorkoutProgram | null) => WorkoutProgram | null)) => {
      setProgram(updated);
    },
    []
  );

  const isHydratingDraft = Boolean(scopeKey && hydratedScopeKey !== scopeKey);

  return {
    selectedAthlete,
    athleteFullName: resolvedAthleteName,
    isTier1,
    canExportExcel,
    dataSilo,
    executionSource,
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
    selectedConditions,
    excludedExerciseIds,
    toggleCondition,
    clearConditions,
    allConditions: clinicalConditions,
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
  };
}
