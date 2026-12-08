/**
 * src/features/onboarding/useConsumerOnboarding.ts
 * Hook React e helper puri per gestire il flusso FLOW-1A Consumer Onboarding (Tier 1):
 * AUTH_FORK, Codice Azienda Movely (isolato GDPR Art. 9), Anamnesi Base con Age Gate >= 18,
 * Questionario PAR-Q+ a 7 domande con attivazione MEDICAL_CAUTION (senza hard-block account),
 * Manleva Clickwrap e persistenza sanitizzata su AthleteScopedStorage (silo1_consumer).
 *
 * Conforme a:
 * - ADR-01: Thin Client API Boundary (nessun calcolo BMR o triage locale in UI).
 * - ADR-02: Isolamento Silo 1 Consumer e zero dati clinici al tenant HR Movely.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc su ogni funzione/interfaccia.
 */

import { useCallback, useMemo, useState } from 'react';
import { SILO1_CONSUMER } from '../../types/tier';
import {
  createConsumerOnboardingClient,
  isAgeGateSatisfied,
  calculateAgeYears,
  type BiologicalSex,
  type CompanyCodeValidationResponse,
  type ConsumerOnboardingClient,
  type JointPainArea,
  type ParqAnswers,
  type ParqTriageStatus,
} from '../../services/api/onboarding-client';
import { extractSafeErrorMessage } from '../../components/common/ui-state-utils';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';

// ============================================================================
// COSTANTI E QUESTIONARIO CANONICO PAR-Q+ (REGOLA 02)
// ============================================================================

/** Chiave logica per la persistenza scoped del riepilogo onboarding non-clinico */
export const CONSUMER_ONBOARDING_STORAGE_KEY = 'consumer_onboarding_profile_v1';

/** Numero canonico di quesiti del questionario sanitario PAR-Q+ */
export const PARQ_QUESTION_COUNT = 7;

/** Sequenza ordinata degli step del wizard FLOW-1A */
export type OnboardingStepId =
  | 'auth_fork'
  | 'company_code'
  | 'anamnesis'
  | 'parq'
  | 'waiver'
  | 'completed';

export const ONBOARDING_STEPS: readonly OnboardingStepId[] = Object.freeze([
  'auth_fork',
  'company_code',
  'anamnesis',
  'parq',
  'waiver',
  'completed',
]);

/** Ramo iniziale selezionabile dall'utente nel nodo AUTH_FORK */
export type AuthForkChoice =
  | 'login_1tap'
  | 'register_standard'
  | 'register_company_code';

export interface ParqQuestionItem {
  readonly index: number;
  readonly code: string;
  readonly text: string;
  readonly clinicalRationale: string;
}

/** I 7 quesiti ufficiali PAR-Q+ in lingua italiana */
export const PARQ_QUESTIONS: readonly ParqQuestionItem[] = Object.freeze([
  {
    index: 0,
    code: 'PARQ-1',
    text: 'Un medico ti ha mai detto che soffri di una patologia cardiaca o di ipertensione arteriosa?',
    clinicalRationale: 'Valutazione rischio cardiovascolare di base.',
  },
  {
    index: 1,
    code: 'PARQ-2',
    text: 'Avverti dolore al petto a riposo, durante le attivita quotidiane oppure durante l attivita fisica?',
    clinicalRationale: 'Screening sintomi cardiopolmonari sotto sforzo.',
  },
  {
    index: 2,
    code: 'PARQ-3',
    text: 'Perdi l equilibrio a causa di capogiri oppure hai mai perso conoscenza negli ultimi 12 mesi?',
    clinicalRationale: 'Prevenzione sincopi e cadute da sforzo.',
  },
  {
    index: 3,
    code: 'PARQ-4',
    text: 'Ti e mai stata diagnosticata un altra condizione medica cronica (es. diabete, asma severa, patologia renale)?',
    clinicalRationale: 'Modulazione metabolica e intensita respiratoria.',
  },
  {
    index: 4,
    code: 'PARQ-5',
    text: 'Stai attualmente assumendo farmaci prescritti per una condizione cronica cardiaca o pressoria?',
    clinicalRationale: 'Interferenza frequenza cardiaca e risposta pressoria.',
  },
  {
    index: 5,
    code: 'PARQ-6',
    text: 'Hai problemi ossei, articolari o ai legamenti (schiena, ginocchia, spalle) che possono peggiorare con il movimento?',
    clinicalRationale: 'Attivazione Low-Impact Shield ed esclusione AXIAL_HIGH_LOAD.',
  },
  {
    index: 6,
    code: 'PARQ-7',
    text: 'Un medico ti ha mai consigliato di svolgere attivita fisica esclusivamente sotto supervisione medica?',
    clinicalRationale: 'Necessita di cautela precauzionale senza blocco account.',
  },
]);

export interface JointPainOption {
  readonly id: JointPainArea;
  readonly label: string;
}

/** Aree articolari selezionabili nell'anamnesi pregressa Consumer */
export const JOINT_PAIN_OPTIONS: readonly JointPainOption[] = Object.freeze([
  { id: 'lower_back', label: 'Zona Lombare / Schiena' },
  { id: 'knee', label: 'Ginocchia' },
  { id: 'shoulder', label: 'Spalle / Cuffia dei Rotatori' },
  { id: 'hip', label: 'Anca / Bacino' },
  { id: 'ankle', label: 'Caviglia / Piede' },
  { id: 'cervical', label: 'Tratto Cervicale' },
  { id: 'wrist_elbow', label: 'Polsi / Gomiti' },
]);

/** Risposte iniziali predefinite PAR-Q+ (tutte false) */
export const INITIAL_PARQ_ANSWERS: ParqAnswers = Object.freeze([
  false,
  false,
  false,
  false,
  false,
  false,
  false,
]);

const DEFAULT_BIRTH_DATE = '1994-05-18';
const DEFAULT_HEIGHT_CM = 175;
const DEFAULT_WEIGHT_KG = 74;
const ERROR_AGE_UNDER_18 =
  'Accesso consentito esclusivamente a utenti maggiorenni (>= 18 anni). Correggi la data di nascita.';
const ERROR_EMAIL_INVALID = 'Inserire un indirizzo email valido per creare il profilo Consumer.';
const ERROR_CONSENT_MISSING =
  'Accetta i consensi GDPR Art. 6, GDPR Art. 9 e la manleva digitale per completare l onboarding.';
const ERROR_PARQ_SUBMIT = 'Impossibile completare lo screening PAR-Q+. Riprova.';
const ERROR_COMPANY_CODE_GENERIC = 'Verifica Codice Azienda non riuscita.';

// ============================================================================
// TIPI DI STATO HOOK E RECORD STORAGE SANITIZZATO (GDPR ART. 9)
// ============================================================================

/** Riepilogo non-clinico salvabile in IndexedDB (Silo 1) senza payload PAR-Q+ grezzi */
export interface SanitizedConsumerOnboardingRecord {
  readonly athleteId: string;
  readonly siloPartition: typeof SILO1_CONSUMER;
  readonly triageStatus: ParqTriageStatus;
  readonly cautionMode: boolean;
  readonly lowImpactShieldActive: boolean;
  readonly restrictedCategories: readonly string[];
  readonly calculatedBmrKcal: number;
  readonly waiverHashSha256: string;
  readonly optInResearchWarehouse: boolean;
  readonly movelyOrganizationId: string | null;
  readonly completedAtUtc: string;
}

/** Stato completo del wizard Consumer Onboarding */
export interface ConsumerOnboardingState {
  readonly currentStep: OnboardingStepId;
  readonly authForkChoice: AuthForkChoice;
  readonly email: string;
  readonly birthDate: string;
  readonly biologicalSex: BiologicalSex;
  readonly heightCm: number;
  readonly weightKg: number;
  readonly jointPainAreas: readonly JointPainArea[];
  readonly companyCodeInput: string;
  readonly verifiedCompany: CompanyCodeValidationResponse | null;
  readonly parqAnswers: ParqAnswers;
  readonly gdprArt6Accepted: boolean;
  readonly gdprArt9Accepted: boolean;
  readonly optInResearchWarehouse: boolean;
  readonly waiverSigned: boolean;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly assignedAthleteId: string | null;
  readonly completionResult: SanitizedConsumerOnboardingRecord | null;
}

export interface UseConsumerOnboardingOptions {
  readonly client?: ConsumerOnboardingClient;
  readonly onCompleted?: (record: SanitizedConsumerOnboardingRecord) => void;
}

export interface UseConsumerOnboardingReturn {
  readonly state: ConsumerOnboardingState;
  readonly progressPercent: number;
  readonly hasPositiveParq: boolean;
  readonly ageYears: number | null;
  readonly isAdult: boolean;
  readonly setStep: (step: OnboardingStepId) => void;
  readonly selectAuthFork: (choice: AuthForkChoice) => void;
  readonly setEmail: (email: string) => void;
  readonly setBirthDate: (birthDate: string) => void;
  readonly setBiologicalSex: (sex: BiologicalSex) => void;
  readonly setHeightCm: (heightCm: number) => void;
  readonly setWeightKg: (weightKg: number) => void;
  readonly toggleJointPainArea: (area: JointPainArea) => void;
  readonly setCompanyCodeInput: (code: string) => void;
  readonly validateAndAttachCompanyCode: (codeOverride?: string) => Promise<boolean>;
  readonly clearCompanyCode: () => void;
  readonly setParqAnswer: (index: number, value: boolean) => void;
  readonly setGdprArt6Accepted: (accepted: boolean) => void;
  readonly setGdprArt9Accepted: (accepted: boolean) => void;
  readonly setOptInResearchWarehouse: (optIn: boolean) => void;
  readonly setWaiverSigned: (signed: boolean) => void;
  readonly proceedFromAnamnesis: () => boolean;
  readonly proceedFromParq: () => void;
  readonly submitCompleteOnboarding: () => Promise<SanitizedConsumerOnboardingRecord | null>;
  readonly resetWizard: () => void;
}

// ============================================================================
// FUNZIONI HELPER PURE DI VERIFICA PAR-Q+ E SANITIZZAZIONE STORAGE
// ============================================================================

/**
 * Determina in modo puro se almeno una delle 7 domande PAR-Q+ ha ricevuto risposta positiva (SI).
 *
 * @param answers - Tupla delle 7 risposte booleane PAR-Q+
 * @returns true se e presente almeno una risposta positiva (attiva MEDICAL_CAUTION)
 */
export function hasPositiveParqAnswer(answers: ParqAnswers): boolean {
  return answers.some((answer) => answer === true);
}

/**
 * Costruisce il record sanitizzato da persistere in `AthleteScopedStorage` sotto `silo1_consumer`.
 * Garantisce l'assenza totale di risposte PAR-Q+ grezze o elenchi patologie/dolori in chiaro (GDPR Art. 9).
 *
 * @param params - Esito server-side di registrazione e triage PAR-Q+
 * @returns Record strettamente non-clinico pronto per la persistenza locale
 */
export function buildSanitizedOnboardingStorageRecord(params: {
  readonly athleteId: string;
  readonly triageStatus: ParqTriageStatus;
  readonly cautionMode: boolean;
  readonly lowImpactShieldActive: boolean;
  readonly restrictedCategories: readonly string[];
  readonly calculatedBmrKcal: number;
  readonly waiverHashSha256: string;
  readonly optInResearchWarehouse: boolean;
  readonly movelyOrganizationId?: string | null;
  readonly completedAtUtc: string;
}): SanitizedConsumerOnboardingRecord {
  return {
    athleteId: params.athleteId,
    siloPartition: SILO1_CONSUMER,
    triageStatus: params.triageStatus,
    cautionMode: params.cautionMode,
    lowImpactShieldActive: params.lowImpactShieldActive,
    restrictedCategories: [...params.restrictedCategories],
    calculatedBmrKcal: params.calculatedBmrKcal,
    waiverHashSha256: params.waiverHashSha256,
    optInResearchWarehouse: params.optInResearchWarehouse,
    movelyOrganizationId: params.movelyOrganizationId ?? null,
    completedAtUtc: params.completedAtUtc,
  };
}

/**
 * Crea lo stato iniziale deterministico del wizard FLOW-1A.
 */
function createInitialOnboardingState(): ConsumerOnboardingState {
  return {
    currentStep: 'auth_fork',
    authForkChoice: 'register_standard',
    email: '',
    birthDate: DEFAULT_BIRTH_DATE,
    biologicalSex: 'MALE',
    heightCm: DEFAULT_HEIGHT_CM,
    weightKg: DEFAULT_WEIGHT_KG,
    jointPainAreas: [],
    companyCodeInput: '',
    verifiedCompany: null,
    parqAnswers: [...INITIAL_PARQ_ANSWERS] as unknown as ParqAnswers,
    gdprArt6Accepted: false,
    gdprArt9Accepted: false,
    optInResearchWarehouse: false,
    waiverSigned: false,
    isSubmitting: false,
    errorMessage: null,
    assignedAthleteId: null,
    completionResult: null,
  };
}

/**
 * Hook React orchestratore di FLOW-1A Consumer Onboarding (`useConsumerOnboarding`).
 *
 * @param options - Client onboarding opzionale (per test/override) e callback di completamento
 * @returns Stato reattivo e azioni tipizzate per guidare il wizard passo per passo
 */
export function useConsumerOnboarding(
  options: UseConsumerOnboardingOptions = {}
): UseConsumerOnboardingReturn {
  const client = useMemo(
    () => options.client ?? createConsumerOnboardingClient(),
    [options.client]
  );

  const [state, setState] = useState<ConsumerOnboardingState>(createInitialOnboardingState);

  const hasPositiveParq = useMemo(
    () => hasPositiveParqAnswer(state.parqAnswers),
    [state.parqAnswers]
  );

  const ageYears = useMemo(
    () => calculateAgeYears(state.birthDate),
    [state.birthDate]
  );

  const isAdult = useMemo(
    () => isAgeGateSatisfied(state.birthDate),
    [state.birthDate]
  );

  const progressPercent = useMemo(() => {
    const idx = ONBOARDING_STEPS.indexOf(state.currentStep);
    if (idx < 0) {
      return 0;
    }
    return Math.round(((idx + 1) / ONBOARDING_STEPS.length) * 100);
  }, [state.currentStep]);

  const setStep = useCallback((step: OnboardingStepId): void => {
    setState((prev) => ({
      ...prev,
      currentStep: step,
      errorMessage: null,
    }));
  }, []);

  const selectAuthFork = useCallback((choice: AuthForkChoice): void => {
    setState((prev) => {
      if (choice === 'register_company_code') {
        return {
          ...prev,
          authForkChoice: choice,
          currentStep: 'company_code',
          errorMessage: null,
        };
      }
      if (choice === 'register_standard') {
        return {
          ...prev,
          authForkChoice: choice,
          currentStep: 'anamnesis',
          errorMessage: null,
        };
      }
      return {
        ...prev,
        authForkChoice: choice,
        errorMessage: null,
      };
    });
  }, []);

  const setEmail = useCallback((email: string): void => {
    setState((prev) => ({ ...prev, email, errorMessage: null }));
  }, []);

  const setBirthDate = useCallback((birthDate: string): void => {
    setState((prev) => ({ ...prev, birthDate, errorMessage: null }));
  }, []);

  const setBiologicalSex = useCallback((biologicalSex: BiologicalSex): void => {
    setState((prev) => ({ ...prev, biologicalSex, errorMessage: null }));
  }, []);

  const setHeightCm = useCallback((heightCm: number): void => {
    setState((prev) => ({ ...prev, heightCm, errorMessage: null }));
  }, []);

  const setWeightKg = useCallback((weightKg: number): void => {
    setState((prev) => ({ ...prev, weightKg, errorMessage: null }));
  }, []);

  const toggleJointPainArea = useCallback((area: JointPainArea): void => {
    setState((prev) => {
      const exists = prev.jointPainAreas.includes(area);
      const nextAreas = exists
        ? prev.jointPainAreas.filter((item) => item !== area)
        : [...prev.jointPainAreas, area];
      return { ...prev, jointPainAreas: nextAreas };
    });
  }, []);

  const setCompanyCodeInput = useCallback((companyCodeInput: string): void => {
    setState((prev) => ({ ...prev, companyCodeInput, errorMessage: null }));
  }, []);

  const clearCompanyCode = useCallback((): void => {
    setState((prev) => ({
      ...prev,
      companyCodeInput: '',
      verifiedCompany: null,
      errorMessage: null,
    }));
  }, []);

  const validateAndAttachCompanyCode = useCallback(
    async (codeOverride?: string): Promise<boolean> => {
      const rawCode = (codeOverride ?? state.companyCodeInput).trim();
      setState((prev) => ({ ...prev, isSubmitting: true, errorMessage: null }));
      try {
        const response = await client.validateCompanyCode(rawCode);
        setState((prev) => ({
          ...prev,
          companyCodeInput: rawCode.toUpperCase(),
          verifiedCompany: response.data,
          isSubmitting: false,
          errorMessage: null,
        }));
        return true;
      } catch (error) {
        setState((prev) => ({
          ...prev,
          verifiedCompany: null,
          isSubmitting: false,
          errorMessage: extractSafeErrorMessage(error, ERROR_COMPANY_CODE_GENERIC),
        }));
        return false;
      }
    },
    [client, state.companyCodeInput]
  );

  const setParqAnswer = useCallback((index: number, value: boolean): void => {
    if (index < 0 || index >= PARQ_QUESTION_COUNT) {
      return;
    }
    setState((prev) => {
      const next = [...prev.parqAnswers];
      next[index] = value;
      return {
        ...prev,
        parqAnswers: next as unknown as ParqAnswers,
        errorMessage: null,
      };
    });
  }, []);

  const setGdprArt6Accepted = useCallback((gdprArt6Accepted: boolean): void => {
    setState((prev) => ({ ...prev, gdprArt6Accepted, errorMessage: null }));
  }, []);

  const setGdprArt9Accepted = useCallback((gdprArt9Accepted: boolean): void => {
    setState((prev) => ({ ...prev, gdprArt9Accepted, errorMessage: null }));
  }, []);

  const setOptInResearchWarehouse = useCallback((optInResearchWarehouse: boolean): void => {
    setState((prev) => ({ ...prev, optInResearchWarehouse, errorMessage: null }));
  }, []);

  const setWaiverSigned = useCallback((waiverSigned: boolean): void => {
    setState((prev) => ({ ...prev, waiverSigned, errorMessage: null }));
  }, []);

  const proceedFromAnamnesis = useCallback((): boolean => {
    if (!state.email.trim().includes('@')) {
      setState((prev) => ({ ...prev, errorMessage: ERROR_EMAIL_INVALID }));
      return false;
    }
    if (!isAgeGateSatisfied(state.birthDate)) {
      setState((prev) => ({ ...prev, errorMessage: ERROR_AGE_UNDER_18 }));
      return false;
    }
    setState((prev) => ({
      ...prev,
      currentStep: 'parq',
      errorMessage: null,
    }));
    return true;
  }, [state.birthDate, state.email]);

  const proceedFromParq = useCallback((): void => {
    setState((prev) => ({
      ...prev,
      currentStep: 'waiver',
      errorMessage: null,
    }));
  }, []);

  const submitCompleteOnboarding = useCallback(async (): Promise<SanitizedConsumerOnboardingRecord | null> => {
    if (!isAgeGateSatisfied(state.birthDate)) {
      setState((prev) => ({ ...prev, errorMessage: ERROR_AGE_UNDER_18 }));
      return null;
    }

    if (!state.gdprArt6Accepted || !state.gdprArt9Accepted || !state.waiverSigned) {
      setState((prev) => ({ ...prev, errorMessage: ERROR_CONSENT_MISSING }));
      return null;
    }

    const resolvedAge = calculateAgeYears(state.birthDate);
    if (resolvedAge === null) {
      setState((prev) => ({ ...prev, errorMessage: ERROR_AGE_UNDER_18 }));
      return null;
    }

    setState((prev) => ({ ...prev, isSubmitting: true, errorMessage: null }));

    try {
      const regResponse = await client.registerConsumer({
        email: state.email.trim(),
        birthDate: state.birthDate,
        biologicalSex: state.biologicalSex,
        heightCm: state.heightCm,
        weightKg: state.weightKg,
        ...(state.verifiedCompany ? { companyCode: state.companyCodeInput } : {}),
        gdprArt6Accepted: state.gdprArt6Accepted,
        gdprArt9Accepted: state.gdprArt9Accepted,
        optInResearchWarehouse: state.optInResearchWarehouse,
      });

      const athleteId = regResponse.data.athleteId;
      const parqResponse = await client.submitParqWaiver({
        athleteId,
        answers: state.parqAnswers,
        waiverSigned: state.waiverSigned,
        clientTimestampUtc: new Date().toISOString(),
        gdprArt6Accepted: state.gdprArt6Accepted,
        gdprArt9Accepted: state.gdprArt9Accepted,
        optInResearchWarehouse: state.optInResearchWarehouse,
        weightKg: state.weightKg,
        heightCm: state.heightCm,
        ageYears: resolvedAge,
        biologicalSex: state.biologicalSex,
        jointPainAreas: state.jointPainAreas,
      });

      const sanitizedRecord = buildSanitizedOnboardingStorageRecord({
        athleteId,
        triageStatus: parqResponse.data.triageStatus,
        cautionMode: parqResponse.data.cautionMode,
        lowImpactShieldActive: parqResponse.data.lowImpactShieldActive,
        restrictedCategories: parqResponse.data.restrictedCategories,
        calculatedBmrKcal: parqResponse.data.calculatedBmrKcal,
        waiverHashSha256: parqResponse.data.waiverHashSha256,
        optInResearchWarehouse: state.optInResearchWarehouse,
        movelyOrganizationId:
          regResponse.data.movelyOrganizationId ?? state.verifiedCompany?.organizationId ?? null,
        completedAtUtc: parqResponse.data.completedAtUtc,
      });

      await athleteScopedStorage.setScopedValue(
        { athleteId, siloPartition: SILO1_CONSUMER },
        CONSUMER_ONBOARDING_STORAGE_KEY,
        sanitizedRecord
      );

      setState((prev) => ({
        ...prev,
        isSubmitting: false,
        assignedAthleteId: athleteId,
        completionResult: sanitizedRecord,
        currentStep: 'completed',
        errorMessage: null,
      }));

      options.onCompleted?.(sanitizedRecord);
      return sanitizedRecord;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isSubmitting: false,
        errorMessage: extractSafeErrorMessage(error, ERROR_PARQ_SUBMIT),
      }));
      return null;
    }
  }, [client, options, state]);

  const resetWizard = useCallback((): void => {
    setState(createInitialOnboardingState());
  }, []);

  return {
    state,
    progressPercent,
    hasPositiveParq,
    ageYears,
    isAdult,
    setStep,
    selectAuthFork,
    setEmail,
    setBirthDate,
    setBiologicalSex,
    setHeightCm,
    setWeightKg,
    toggleJointPainArea,
    setCompanyCodeInput,
    validateAndAttachCompanyCode,
    clearCompanyCode,
    setParqAnswer,
    setGdprArt6Accepted,
    setGdprArt9Accepted,
    setOptInResearchWarehouse,
    setWaiverSigned,
    proceedFromAnamnesis,
    proceedFromParq,
    submitCompleteOnboarding,
    resetWizard,
  };
}
