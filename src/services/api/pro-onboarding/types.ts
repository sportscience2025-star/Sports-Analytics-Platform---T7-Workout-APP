/**
 * src/services/api/pro-onboarding/types.ts
 *
 * Scopo:
 * Contratti DTO, enumerazioni di stato, opzioni factory e interfaccia client per FLOW-1B
 * (Pro Coach Onboarding - Tier 2 / Silo 1 Pro).
 *
 * Usato da:
 * - `src/services/api/pro-onboarding/validators.ts`
 * - `src/services/api/pro-onboarding-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/pro-onboarding/constants.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import type { SILO1_PRO } from '../../../types/tier';
import type { EngineApiResponse, EngineExecutionSource } from '../contracts';
import type { AuthTokenProvider, FetchLike } from '../http-engine-adapter';
import type {
  PRO_TRACK_ACADEMIC_ORCID,
  PRO_TRACK_HEALTHCARE,
  PRO_TRACK_SPORT_COACH,
  VALID_HEALTHCARE_REGISTERS,
} from './constants';

/** Albo sanitario abilitante ad atti clinici/riabilitativi/nutrizionali */
export type HealthcareRegisterCode = (typeof VALID_HEALTHCARE_REGISTERS)[number];

/** Macro-percorso professionale selezionato nell'onboarding Tier 2 */
export type ProProfessionalTrack =
  | typeof PRO_TRACK_SPORT_COACH
  | typeof PRO_TRACK_HEALTHCARE
  | typeof PRO_TRACK_ACADEMIC_ORCID;

/** Stato compliance KYC/fiscale del professionista */
export type ProKycStatus = 'APPROVED' | 'PRO_SANDBOX';

/** Categoria ATECO risultante dalla verifica camerale */
export type AtecoCategory = 'SPORT' | 'HEALTHCARE';

/** Richiesta verifica fiscale e invio OTP Two-Way INI-PEC */
export interface ProTaxVerificationRequest {
  readonly vatNumber: string;
  readonly atecoCode: string;
  readonly sdiRecipientCode: string;
  readonly certifiedPecEmail: string;
  readonly businessName: string;
  readonly professionalTrack: ProProfessionalTrack;
  readonly healthcareRegister?: string;
  readonly registerEnrollmentNumber?: string;
  readonly orcidId?: string;
  readonly claimClinicalPrivileges?: boolean;
}

/** Risposta verifica fiscale VIES/ATECO e challenge INI-PEC */
export interface ProTaxVerificationResponse {
  readonly valid: boolean;
  readonly vatStatus: 'ACTIVE';
  readonly viesVerified: boolean;
  readonly atecoCategory: AtecoCategory;
  readonly pecOtpChallengeId: string;
  readonly pecOtpSent: true;
  readonly devHintOtp?: string;
  readonly siloPartition: typeof SILO1_PRO;
}

/** Richiesta di conferma codice OTP ricevuto via PEC */
export interface PecOtpConfirmRequest {
  readonly challengeId: string;
  readonly otpCode: string;
}

/** Risposta di conferma OTP INI-PEC */
export interface PecOtpConfirmResponse {
  readonly verified: true;
  readonly certifiedPecVerifiedAtUtc: string;
}

/** Configurazione contrattualistica digitale coach-atleta entro il tetto Tier 2 */
export interface CoachAthleteContractConfig {
  readonly studioDisplayName: string;
  readonly plannedAthleteSlots: number;
  readonly monthlyFeeEur: number;
  readonly cancellationNoticeHours: number;
  readonly includeClinicalDisclaimer: boolean;
  readonly gdprControllerNoticeAccepted: boolean;
  readonly contractAccepted: boolean;
}

/** Richiesta completa KYC Stripe Identity/Connect, polizza RC e contratto */
export interface ProKycSubmissionRequest {
  readonly vatNumber: string;
  readonly professionalTrack: ProProfessionalTrack;
  readonly healthcareRegister?: string;
  readonly registerEnrollmentNumber?: string;
  readonly orcidId?: string;
  readonly claimClinicalPrivileges?: boolean;
  readonly stripeIdentitySessionId: string;
  readonly stripeConnectIban: string;
  readonly insurancePolicyNumber: string;
  readonly pecVerified: boolean;
  readonly requestManualReviewSandbox?: boolean;
  readonly contractConfig: CoachAthleteContractConfig;
}

/** Risposta di provisioning profilo professionale su Silo 1 Pro */
export interface ProKycSubmissionResponse {
  readonly proProfileId: string;
  readonly kycStatus: ProKycStatus;
  readonly sandboxMode: boolean;
  readonly verifiedBadge: boolean;
  readonly canPerformClinicalActs: boolean;
  readonly maxAthletesCap: number;
  readonly siloPartition: typeof SILO1_PRO;
  readonly contractTemplateHashSha256: string;
  readonly completedAtUtc: string;
}

/** Opzioni factory per createProOnboardingClient */
export interface ProOnboardingClientOptions {
  readonly useCloudBackend?: boolean | string;
  readonly apiBaseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/** Contratto asincrono del client onboarding Pro Tier 2 */
export interface ProOnboardingClient {
  readonly executionSource: EngineExecutionSource;
  verifyTaxAndSendPecOtp(
    request: ProTaxVerificationRequest
  ): Promise<EngineApiResponse<ProTaxVerificationResponse>>;
  confirmPecOtp(
    request: PecOtpConfirmRequest
  ): Promise<EngineApiResponse<PecOtpConfirmResponse>>;
  submitProKycAndContract(
    request: ProKycSubmissionRequest
  ): Promise<EngineApiResponse<ProKycSubmissionResponse>>;
}
