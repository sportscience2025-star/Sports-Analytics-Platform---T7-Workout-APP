/**
 * src/features/onboarding/useProOnboarding.ts
 * Hook React e helper puri per gestire FLOW-1B (Pro Coach Onboarding, ATECO & Setup Fiscale Anti-Frode - Tier 2):
 * - Verifica P.IVA / VIES, ATECO sportivo/sanitario, Codice SDI, INI-PEC Two-Way OTP
 * - Albi sanitari distinti (FNOMCEO, FNOFI, TSRM-PSTRP, FNOB) e confinamento ORCID ID (Art. 348 c.p.)
 * - Stripe Identity 3D / Stripe Connect IBAN + Polizza RC + stato intermedio PRO_SANDBOX
 * - Contrattualistica digitale coach-atleta con tetto MAX_ATHLETES_TIER2 (50) su silo1_pro
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import { useCallback, useMemo, useState } from 'react';
import { MAX_ATHLETES_TIER2, SILO1_PRO } from '../../types/tier';
import { extractSafeErrorMessage } from '../../components/common/ui-state-utils';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import {
  CLINICAL_ATECO_CODES,
  createProOnboardingClient,
  DEV_SIMULATION_PEC_OTP,
  PRO_TRACK_ACADEMIC_ORCID,
  PRO_TRACK_HEALTHCARE,
  PRO_TRACK_SPORT_COACH,
  SPORT_ATECO_CODES,
  type HealthcareRegisterCode,
  type ProKycStatus,
  type ProOnboardingClient,
  type ProProfessionalTrack,
} from '../../services/api/pro-onboarding-client';

// ============================================================================
// COSTANTI DI STEP, CATALOGHI ALBI E CHIAVI STORAGE SILO 1 PRO (REGOLA 02)
// ============================================================================

/** Chiave logica scoped per il salvataggio sanitizzato del profilo Pro (silo1_pro) */
export const PRO_ONBOARDING_STORAGE_KEY = 'pro_onboarding_profile_v1';

/** Sequenza degli step del wizard FLOW-1B */
export type ProOnboardingStepId =
  | 'fiscal_verification'
  | 'contract_setup'
  | 'completed';

export const PRO_ONBOARDING_STEPS: readonly ProOnboardingStepId[] = Object.freeze([
  'fiscal_verification',
  'contract_setup',
  'completed',
]);

export interface HealthcareRegisterOption {
  readonly code: HealthcareRegisterCode;
  readonly label: string;
  readonly scopeDescription: string;
}

/** I 4 Albi sanitari riconosciuti in sostituzione dell'obsoleto ONB */
export const HEALTHCARE_REGISTER_OPTIONS: readonly HealthcareRegisterOption[] = Object.freeze([
  {
    code: 'FNOMCEO',
    label: 'FNOMCEO (Medici Chirurghi e Medici dello Sport)',
    scopeDescription: 'Abilitato a refertazione medica, Cartella Clinica EMR e certificazione.',
  },
  {
    code: 'FNOFI',
    label: 'FNOFI (Fisioterapisti)',
    scopeDescription: 'Abilitato a percorsi riabilitativi, Return to Play e schede cliniche.',
  },
  {
    code: 'TSRM-PSTRP',
    label: 'TSRM-PSTRP (Dietisti e Professioni Sanitarie Tecniche)',
    scopeDescription: 'Abilitato a prescrizione dietetica clinica (Art. 348 c.p.).',
  },
  {
    code: 'FNOB',
    label: 'FNOB (Biologi Nutrizionisti - ex ONB)',
    scopeDescription: 'Albo nazionale vigente dei Biologi (sostituisce l obsoleto ONB).',
  },
]);

export interface AtecoOptionItem {
  readonly code: string;
  readonly label: string;
  readonly category: 'SPORT' | 'HEALTHCARE';
}

/** Elenco codici ATECO canonici per il selettore guidato Pro */
export const PRO_ATECO_OPTIONS: readonly AtecoOptionItem[] = Object.freeze([
  {
    code: SPORT_ATECO_CODES[0],
    label: '85.51.00 — Corsi sportivi, chinesiologia e preparazione atletica',
    category: 'SPORT',
  },
  {
    code: SPORT_ATECO_CODES[1],
    label: '93.13.00 — Gestione centri fitness e studi personal training',
    category: 'SPORT',
  },
  {
    code: CLINICAL_ATECO_CODES[0],
    label: '86.90.29 — Altre attivita paramediche e nutrizione clinica',
    category: 'HEALTHCARE',
  },
  {
    code: CLINICAL_ATECO_CODES[3],
    label: '86.90.21 — Fisioterapia e riabilitazione motoria',
    category: 'HEALTHCARE',
  },
  {
    code: CLINICAL_ATECO_CODES[1],
    label: '86.21.00 — Servizi degli studi medici generici e sportivi',
    category: 'HEALTHCARE',
  },
]);

const DEFAULT_PLANNED_ATHLETE_SLOTS = 15;
const DEFAULT_MONTHLY_FEE_EUR = 149;
const DEFAULT_CANCELLATION_HOURS = 24;
const ERROR_FISCAL_DEFAULT = 'Verifica fiscale P.IVA / INI-PEC non riuscita.';
const ERROR_OTP_DEFAULT = 'Conferma OTP INI-PEC non riuscita.';
const ERROR_SUBMIT_DEFAULT = 'Finalizzazione KYC / contratto Pro non riuscita.';

// ============================================================================
// RECORD STORAGE SANITIZZATO & TIPI DI STATO HOOK
// ============================================================================

/** Riepilogo non sensibile salvabile in AthleteScopedStorage sotto silo1_pro */
export interface SanitizedProOnboardingRecord {
  readonly proProfileId: string;
  readonly siloPartition: typeof SILO1_PRO;
  readonly kycStatus: ProKycStatus;
  readonly sandboxMode: boolean;
  readonly verifiedBadge: boolean;
  readonly professionalTrack: ProProfessionalTrack;
  readonly healthcareRegister: HealthcareRegisterCode | null;
  readonly canPerformClinicalActs: boolean;
  readonly maxAthletesCap: number;
  readonly plannedAthleteSlots: number;
  readonly contractTemplateHashSha256: string;
  readonly completedAtUtc: string;
}

/** Stato completo del wizard FLOW-1B */
export interface ProOnboardingState {
  readonly currentStep: ProOnboardingStepId;
  readonly professionalTrack: ProProfessionalTrack;
  readonly businessName: string;
  readonly vatNumber: string;
  readonly atecoCode: string;
  readonly sdiRecipientCode: string;
  readonly certifiedPecEmail: string;
  readonly healthcareRegister: string;
  readonly registerEnrollmentNumber: string;
  readonly orcidId: string;
  readonly claimClinicalPrivileges: boolean;
  readonly taxVerified: boolean;
  readonly pecOtpChallengeId: string | null;
  readonly pecOtpInput: string;
  readonly pecVerified: boolean;
  readonly stripeIdentitySessionId: string;
  readonly stripeConnectIban: string;
  readonly insurancePolicyNumber: string;
  readonly requestManualReviewSandbox: boolean;
  readonly studioDisplayName: string;
  readonly plannedAthleteSlots: number;
  readonly monthlyFeeEur: number;
  readonly cancellationNoticeHours: number;
  readonly includeClinicalDisclaimer: boolean;
  readonly gdprControllerNoticeAccepted: boolean;
  readonly contractAccepted: boolean;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly completionResult: SanitizedProOnboardingRecord | null;
}

export interface UseProOnboardingOptions {
  readonly client?: ProOnboardingClient;
  readonly onCompleted?: (record: SanitizedProOnboardingRecord) => void;
}

export interface UseProOnboardingReturn {
  readonly state: ProOnboardingState;
  readonly progressPercent: number;
  readonly athleteCapExceeded: boolean;
  readonly setStep: (step: ProOnboardingStepId) => void;
  readonly setProfessionalTrack: (track: ProProfessionalTrack) => void;
  readonly setBusinessName: (value: string) => void;
  readonly setVatNumber: (value: string) => void;
  readonly setAtecoCode: (value: string) => void;
  readonly setSdiRecipientCode: (value: string) => void;
  readonly setCertifiedPecEmail: (value: string) => void;
  readonly setHealthcareRegister: (value: string) => void;
  readonly setRegisterEnrollmentNumber: (value: string) => void;
  readonly setOrcidId: (value: string) => void;
  readonly setClaimClinicalPrivileges: (value: boolean) => void;
  readonly setPecOtpInput: (value: string) => void;
  readonly setStripeIdentitySessionId: (value: string) => void;
  readonly setStripeConnectIban: (value: string) => void;
  readonly setInsurancePolicyNumber: (value: string) => void;
  readonly setRequestManualReviewSandbox: (value: boolean) => void;
  readonly setStudioDisplayName: (value: string) => void;
  readonly setPlannedAthleteSlots: (value: number) => void;
  readonly setMonthlyFeeEur: (value: number) => void;
  readonly setCancellationNoticeHours: (value: number) => void;
  readonly setIncludeClinicalDisclaimer: (value: boolean) => void;
  readonly setGdprControllerNoticeAccepted: (value: boolean) => void;
  readonly setContractAccepted: (value: boolean) => void;
  readonly verifyFiscalAndSendOtp: () => Promise<boolean>;
  readonly verifyPecOtp: () => Promise<boolean>;
  readonly proceedToContractStep: () => boolean;
  readonly submitProOnboarding: () => Promise<SanitizedProOnboardingRecord | null>;
  readonly resetWizard: () => void;
}

/**
 * Costruisce il record sanitizzato per AthleteScopedStorage (`silo1_pro`).
 * Esclude categoricamente IBAN, OTP PEC, P.IVA grezza e riferimenti documentali KYC.
 *
 * @param params - Esito server-side KYC e configurazione contrattuale validata
 * @returns Record sanitizzato persistibile su IndexedDB sotto `silo1_pro`
 */
export function buildSanitizedProStorageRecord(params: {
  readonly proProfileId: string;
  readonly kycStatus: ProKycStatus;
  readonly sandboxMode: boolean;
  readonly verifiedBadge: boolean;
  readonly professionalTrack: ProProfessionalTrack;
  readonly healthcareRegister: HealthcareRegisterCode | null;
  readonly canPerformClinicalActs: boolean;
  readonly maxAthletesCap: number;
  readonly plannedAthleteSlots: number;
  readonly contractTemplateHashSha256: string;
  readonly completedAtUtc: string;
}): SanitizedProOnboardingRecord {
  return {
    proProfileId: params.proProfileId,
    siloPartition: SILO1_PRO,
    kycStatus: params.kycStatus,
    sandboxMode: params.sandboxMode,
    verifiedBadge: params.verifiedBadge,
    professionalTrack: params.professionalTrack,
    healthcareRegister: params.healthcareRegister,
    canPerformClinicalActs: params.canPerformClinicalActs,
    maxAthletesCap: params.maxAthletesCap,
    plannedAthleteSlots: params.plannedAthleteSlots,
    contractTemplateHashSha256: params.contractTemplateHashSha256,
    completedAtUtc: params.completedAtUtc,
  };
}

function createInitialProState(): ProOnboardingState {
  return {
    currentStep: 'fiscal_verification',
    professionalTrack: PRO_TRACK_SPORT_COACH,
    businessName: '',
    vatNumber: '',
    atecoCode: SPORT_ATECO_CODES[0],
    sdiRecipientCode: '',
    certifiedPecEmail: '',
    healthcareRegister: '',
    registerEnrollmentNumber: '',
    orcidId: '',
    claimClinicalPrivileges: false,
    taxVerified: false,
    pecOtpChallengeId: null,
    pecOtpInput: '',
    pecVerified: false,
    stripeIdentitySessionId: 'stripe_id_live_3d_ok',
    stripeConnectIban: '',
    insurancePolicyNumber: '',
    requestManualReviewSandbox: false,
    studioDisplayName: '',
    plannedAthleteSlots: DEFAULT_PLANNED_ATHLETE_SLOTS,
    monthlyFeeEur: DEFAULT_MONTHLY_FEE_EUR,
    cancellationNoticeHours: DEFAULT_CANCELLATION_HOURS,
    includeClinicalDisclaimer: false,
    gdprControllerNoticeAccepted: false,
    contractAccepted: false,
    isSubmitting: false,
    errorMessage: null,
    completionResult: null,
  };
}

/**
 * Hook React orchestratore di FLOW-1B (Pro Coach Onboarding - Tier 2 / Silo 1 Pro).
 *
 * @param options - Client BFF opzionale e callback al completamento onboarding
 * @returns Stato reattivo e azioni per guidare verifica fiscale, INI-PEC, KYC e contratto Tier 2
 */
export function useProOnboarding(
  options: UseProOnboardingOptions = {}
): UseProOnboardingReturn {
  const client = useMemo(
    () => options.client ?? createProOnboardingClient(),
    [options.client]
  );

  const [state, setState] = useState<ProOnboardingState>(createInitialProState);

  const athleteCapExceeded = useMemo(
    () => state.plannedAthleteSlots > MAX_ATHLETES_TIER2 || state.plannedAthleteSlots < 1,
    [state.plannedAthleteSlots]
  );

  const progressPercent = useMemo(() => {
    const idx = PRO_ONBOARDING_STEPS.indexOf(state.currentStep);
    if (idx < 0) {
      return 0;
    }
    return Math.round(((idx + 1) / PRO_ONBOARDING_STEPS.length) * 100);
  }, [state.currentStep]);

  const setStep = useCallback((currentStep: ProOnboardingStepId): void => {
    setState((prev) => ({ ...prev, currentStep, errorMessage: null }));
  }, []);

  const setProfessionalTrack = useCallback((professionalTrack: ProProfessionalTrack): void => {
    setState((prev) => ({
      ...prev,
      professionalTrack,
      atecoCode:
        professionalTrack === PRO_TRACK_HEALTHCARE
          ? CLINICAL_ATECO_CODES[0]
          : SPORT_ATECO_CODES[0],
      healthcareRegister: professionalTrack === PRO_TRACK_HEALTHCARE ? 'FNOFI' : '',
      claimClinicalPrivileges: professionalTrack === PRO_TRACK_HEALTHCARE,
      taxVerified: false,
      pecVerified: false,
      pecOtpChallengeId: null,
      errorMessage: null,
    }));
  }, []);

  const setBusinessName = useCallback((businessName: string): void => {
    setState((prev) => ({
      ...prev,
      businessName,
      studioDisplayName: prev.studioDisplayName.length === 0 ? businessName : prev.studioDisplayName,
      errorMessage: null,
    }));
  }, []);

  const setVatNumber = useCallback((vatNumber: string): void => {
    setState((prev) => ({
      ...prev,
      vatNumber,
      taxVerified: false,
      pecVerified: false,
      errorMessage: null,
    }));
  }, []);

  const setAtecoCode = useCallback((atecoCode: string): void => {
    setState((prev) => ({ ...prev, atecoCode, taxVerified: false, errorMessage: null }));
  }, []);

  const setSdiRecipientCode = useCallback((sdiRecipientCode: string): void => {
    setState((prev) => ({ ...prev, sdiRecipientCode, errorMessage: null }));
  }, []);

  const setCertifiedPecEmail = useCallback((certifiedPecEmail: string): void => {
    setState((prev) => ({ ...prev, certifiedPecEmail, pecVerified: false, errorMessage: null }));
  }, []);

  const setHealthcareRegister = useCallback((healthcareRegister: string): void => {
    setState((prev) => ({ ...prev, healthcareRegister, errorMessage: null }));
  }, []);

  const setRegisterEnrollmentNumber = useCallback((registerEnrollmentNumber: string): void => {
    setState((prev) => ({ ...prev, registerEnrollmentNumber, errorMessage: null }));
  }, []);

  const setOrcidId = useCallback((orcidId: string): void => {
    setState((prev) => ({ ...prev, orcidId, errorMessage: null }));
  }, []);

  const setClaimClinicalPrivileges = useCallback((claimClinicalPrivileges: boolean): void => {
    setState((prev) => ({ ...prev, claimClinicalPrivileges, errorMessage: null }));
  }, []);

  const setPecOtpInput = useCallback((pecOtpInput: string): void => {
    setState((prev) => ({ ...prev, pecOtpInput, errorMessage: null }));
  }, []);

  const setStripeIdentitySessionId = useCallback((stripeIdentitySessionId: string): void => {
    setState((prev) => ({ ...prev, stripeIdentitySessionId, errorMessage: null }));
  }, []);

  const setStripeConnectIban = useCallback((stripeConnectIban: string): void => {
    setState((prev) => ({ ...prev, stripeConnectIban, errorMessage: null }));
  }, []);

  const setInsurancePolicyNumber = useCallback((insurancePolicyNumber: string): void => {
    setState((prev) => ({ ...prev, insurancePolicyNumber, errorMessage: null }));
  }, []);

  const setRequestManualReviewSandbox = useCallback(
    (requestManualReviewSandbox: boolean): void => {
      setState((prev) => ({ ...prev, requestManualReviewSandbox, errorMessage: null }));
    },
    []
  );

  const setStudioDisplayName = useCallback((studioDisplayName: string): void => {
    setState((prev) => ({ ...prev, studioDisplayName, errorMessage: null }));
  }, []);

  const setPlannedAthleteSlots = useCallback((plannedAthleteSlots: number): void => {
    setState((prev) => ({ ...prev, plannedAthleteSlots, errorMessage: null }));
  }, []);

  const setMonthlyFeeEur = useCallback((monthlyFeeEur: number): void => {
    setState((prev) => ({ ...prev, monthlyFeeEur, errorMessage: null }));
  }, []);

  const setCancellationNoticeHours = useCallback((cancellationNoticeHours: number): void => {
    setState((prev) => ({ ...prev, cancellationNoticeHours, errorMessage: null }));
  }, []);

  const setIncludeClinicalDisclaimer = useCallback((includeClinicalDisclaimer: boolean): void => {
    setState((prev) => ({ ...prev, includeClinicalDisclaimer, errorMessage: null }));
  }, []);

  const setGdprControllerNoticeAccepted = useCallback(
    (gdprControllerNoticeAccepted: boolean): void => {
      setState((prev) => ({ ...prev, gdprControllerNoticeAccepted, errorMessage: null }));
    },
    []
  );

  const setContractAccepted = useCallback((contractAccepted: boolean): void => {
    setState((prev) => ({ ...prev, contractAccepted, errorMessage: null }));
  }, []);

  const verifyFiscalAndSendOtp = useCallback(async (): Promise<boolean> => {
    setState((prev) => ({ ...prev, isSubmitting: true, errorMessage: null }));
    try {
      const response = await client.verifyTaxAndSendPecOtp({
        vatNumber: state.vatNumber,
        atecoCode: state.atecoCode,
        sdiRecipientCode: state.sdiRecipientCode,
        certifiedPecEmail: state.certifiedPecEmail,
        businessName: state.businessName,
        professionalTrack: state.professionalTrack,
        ...(state.healthcareRegister ? { healthcareRegister: state.healthcareRegister } : {}),
        ...(state.registerEnrollmentNumber
          ? { registerEnrollmentNumber: state.registerEnrollmentNumber }
          : {}),
        ...(state.orcidId ? { orcidId: state.orcidId } : {}),
        claimClinicalPrivileges: state.claimClinicalPrivileges,
      });

      setState((prev) => ({
        ...prev,
        taxVerified: response.data.valid,
        pecOtpChallengeId: response.data.pecOtpChallengeId,
        pecOtpInput: prev.pecOtpInput || response.data.devHintOtp || DEV_SIMULATION_PEC_OTP,
        isSubmitting: false,
        errorMessage: null,
      }));
      return true;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        taxVerified: false,
        pecOtpChallengeId: null,
        isSubmitting: false,
        errorMessage: extractSafeErrorMessage(error, ERROR_FISCAL_DEFAULT),
      }));
      return false;
    }
  }, [client, state]);

  const verifyPecOtp = useCallback(async (): Promise<boolean> => {
    if (!state.pecOtpChallengeId) {
      setState((prev) => ({
        ...prev,
        errorMessage: 'Eseguire prima la verifica P.IVA per generare il codice OTP INI-PEC.',
      }));
      return false;
    }
    setState((prev) => ({ ...prev, isSubmitting: true, errorMessage: null }));
    try {
      await client.confirmPecOtp({
        challengeId: state.pecOtpChallengeId,
        otpCode: state.pecOtpInput,
      });
      setState((prev) => ({
        ...prev,
        pecVerified: true,
        isSubmitting: false,
        errorMessage: null,
      }));
      return true;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        pecVerified: false,
        isSubmitting: false,
        errorMessage: extractSafeErrorMessage(error, ERROR_OTP_DEFAULT),
      }));
      return false;
    }
  }, [client, state.pecOtpChallengeId, state.pecOtpInput]);

  const proceedToContractStep = useCallback((): boolean => {
    if (!state.taxVerified || !state.pecVerified) {
      setState((prev) => ({
        ...prev,
        errorMessage: 'Completare verifica P.IVA/ATECO e conferma OTP INI-PEC prima di proseguire.',
      }));
      return false;
    }
    setState((prev) => ({
      ...prev,
      currentStep: 'contract_setup',
      studioDisplayName: prev.studioDisplayName || prev.businessName,
      errorMessage: null,
    }));
    return true;
  }, [state.pecVerified, state.taxVerified]);

  const submitProOnboarding = useCallback(async (): Promise<SanitizedProOnboardingRecord | null> => {
    if (athleteCapExceeded) {
      setState((prev) => ({
        ...prev,
        errorMessage: `Superato il tetto massimo di ${MAX_ATHLETES_TIER2} atleti per Tier 2 Pro.`,
      }));
      return null;
    }

    setState((prev) => ({ ...prev, isSubmitting: true, errorMessage: null }));
    try {
      const response = await client.submitProKycAndContract({
        vatNumber: state.vatNumber,
        professionalTrack: state.professionalTrack,
        ...(state.healthcareRegister ? { healthcareRegister: state.healthcareRegister } : {}),
        ...(state.registerEnrollmentNumber
          ? { registerEnrollmentNumber: state.registerEnrollmentNumber }
          : {}),
        ...(state.orcidId ? { orcidId: state.orcidId } : {}),
        claimClinicalPrivileges: state.claimClinicalPrivileges,
        stripeIdentitySessionId: state.stripeIdentitySessionId,
        stripeConnectIban: state.stripeConnectIban,
        insurancePolicyNumber: state.insurancePolicyNumber,
        pecVerified: state.pecVerified,
        requestManualReviewSandbox: state.requestManualReviewSandbox,
        contractConfig: {
          studioDisplayName: state.studioDisplayName || state.businessName,
          plannedAthleteSlots: state.plannedAthleteSlots,
          monthlyFeeEur: state.monthlyFeeEur,
          cancellationNoticeHours: state.cancellationNoticeHours,
          includeClinicalDisclaimer: state.includeClinicalDisclaimer,
          gdprControllerNoticeAccepted: state.gdprControllerNoticeAccepted,
          contractAccepted: state.contractAccepted,
        },
      });

      const resolvedRegister: HealthcareRegisterCode | null =
        state.professionalTrack === PRO_TRACK_HEALTHCARE &&
        (state.healthcareRegister === 'FNOMCEO' ||
          state.healthcareRegister === 'FNOFI' ||
          state.healthcareRegister === 'TSRM-PSTRP' ||
          state.healthcareRegister === 'FNOB')
          ? state.healthcareRegister
          : null;

      const sanitized = buildSanitizedProStorageRecord({
        proProfileId: response.data.proProfileId,
        kycStatus: response.data.kycStatus,
        sandboxMode: response.data.sandboxMode,
        verifiedBadge: response.data.verifiedBadge,
        professionalTrack: state.professionalTrack,
        healthcareRegister: resolvedRegister,
        canPerformClinicalActs: response.data.canPerformClinicalActs,
        maxAthletesCap: response.data.maxAthletesCap,
        plannedAthleteSlots: state.plannedAthleteSlots,
        contractTemplateHashSha256: response.data.contractTemplateHashSha256,
        completedAtUtc: response.data.completedAtUtc,
      });

      await athleteScopedStorage.setScopedValue(
        { athleteId: response.data.proProfileId, siloPartition: SILO1_PRO },
        PRO_ONBOARDING_STORAGE_KEY,
        sanitized
      );

      setState((prev) => ({
        ...prev,
        isSubmitting: false,
        completionResult: sanitized,
        currentStep: 'completed',
        errorMessage: null,
      }));
      options.onCompleted?.(sanitized);
      return sanitized;
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isSubmitting: false,
        errorMessage: extractSafeErrorMessage(error, ERROR_SUBMIT_DEFAULT),
      }));
      return null;
    }
  }, [athleteCapExceeded, client, options, state]);

  const resetWizard = useCallback((): void => {
    setState(createInitialProState());
  }, []);

  return {
    state,
    progressPercent,
    athleteCapExceeded,
    setStep,
    setProfessionalTrack,
    setBusinessName,
    setVatNumber,
    setAtecoCode,
    setSdiRecipientCode,
    setCertifiedPecEmail,
    setHealthcareRegister,
    setRegisterEnrollmentNumber,
    setOrcidId,
    setClaimClinicalPrivileges,
    setPecOtpInput,
    setStripeIdentitySessionId,
    setStripeConnectIban,
    setInsurancePolicyNumber,
    setRequestManualReviewSandbox,
    setStudioDisplayName,
    setPlannedAthleteSlots,
    setMonthlyFeeEur,
    setCancellationNoticeHours,
    setIncludeClinicalDisclaimer,
    setGdprControllerNoticeAccepted,
    setContractAccepted,
    verifyFiscalAndSendOtp,
    verifyPecOtp,
    proceedToContractStep,
    submitProOnboarding,
    resetWizard,
  };
}
