/**
 * src/services/api/pro-onboarding-client.ts
 *
 * Scopo:
 * Facade Thin-Client per FLOW-1B (Pro Coach Onboarding - Tier 2 / Silo 1 Pro):
 * riesporta costanti, tipi e validatori dai moduli in `src/services/api/pro-onboarding/`,
 * implementa la simulazione locale (`LocalProOnboardingSimulationClient`), il trasporto HTTP
 * su `BaseBffClient` (`HttpProOnboardingClient`) e la factory `createProOnboardingClient`.
 *
 * Usato da:
 * - `src/services/api/index.ts`, `src/features/onboarding/*`, `tests/pro-onboarding.test.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`, `src/services/api/api-client.ts`, `src/services/api/base-bff-client.ts`,
 *   `src/services/api/contracts.ts`, `src/services/api/engine-adapter.ts`,
 *   `src/services/api/http-engine-adapter.ts`, `src/services/api/onboarding-client.ts`,
 *   `src/services/api/pro-onboarding/*`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import { MAX_ATHLETES_TIER2, SILO1_PRO } from '../../types/tier';
import { readApiEnvironment } from './api-client';
import { BaseBffClient, resolveCloudEnabledFlag } from './base-bff-client';
import {
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  type EngineApiResponse,
  type EngineExecutionSource,
} from './contracts';
import { computeElapsedLatencyMs, generateUuidV4, nowMs } from './engine-adapter';
import type { AuthTokenProvider, FetchLike } from './http-engine-adapter';
import { computeAuditSha256Hex } from './onboarding-client';
import {
  DEV_SIMULATION_PEC_OTP,
  ENDPOINT_PRO_CONFIRM_PEC_OTP,
  ENDPOINT_PRO_SUBMIT_KYC,
  ENDPOINT_PRO_VERIFY_TAX,
  PEC_CHALLENGE_ID_PREFIX,
  PEC_CHALLENGE_ID_SLICE,
  PRO_ONBOARDING_NETWORK_ERROR_MESSAGE,
  PRO_PROFILE_ID_PREFIX,
  PRO_PROFILE_ID_SLICE,
} from './pro-onboarding/constants';
import type {
  PecOtpConfirmRequest,
  PecOtpConfirmResponse,
  ProKycStatus,
  ProKycSubmissionRequest,
  ProKycSubmissionResponse,
  ProOnboardingClient,
  ProOnboardingClientOptions,
  ProTaxVerificationRequest,
  ProTaxVerificationResponse,
} from './pro-onboarding/types';
import {
  validateKycSubmissionRequest,
  validatePecOtpRequest,
  validateTaxVerificationRequest,
} from './pro-onboarding/validators';

export {
  CLINICAL_ATECO_CODES,
  DEV_SIMULATION_PEC_OTP,
  ENDPOINT_PRO_CONFIRM_PEC_OTP,
  ENDPOINT_PRO_SUBMIT_KYC,
  ENDPOINT_PRO_VERIFY_TAX,
  OBSOLETE_REGISTER_ONB,
  PRO_ERROR_ATHLETE_CAP_EXCEEDED,
  PRO_ERROR_INSURANCE_REQUIRED,
  PRO_ERROR_INVALID_ATECO,
  PRO_ERROR_INVALID_IBAN,
  PRO_ERROR_INVALID_VAT,
  PRO_ERROR_OBSOLETE_ONB,
  PRO_ERROR_ORCID_NOT_CLINICAL,
  PRO_ERROR_PEC_OTP_WRONG,
  PRO_TRACK_ACADEMIC_ORCID,
  PRO_TRACK_HEALTHCARE,
  PRO_TRACK_SPORT_COACH,
  SPORT_ATECO_CODES,
  VALID_HEALTHCARE_REGISTERS,
} from './pro-onboarding/constants';

export type {
  AtecoCategory,
  CoachAthleteContractConfig,
  HealthcareRegisterCode,
  PecOtpConfirmRequest,
  PecOtpConfirmResponse,
  ProKycStatus,
  ProKycSubmissionRequest,
  ProKycSubmissionResponse,
  ProOnboardingClient,
  ProOnboardingClientOptions,
  ProProfessionalTrack,
  ProTaxVerificationRequest,
  ProTaxVerificationResponse,
} from './pro-onboarding/types';

export {
  evaluateClinicalEligibility,
  isValidItalianVat,
  isValidOrcidId,
  isValidPecEmail,
  isValidSdiCode,
  isValidSepaIban,
  validateAthleteCapTier2,
  validateHealthcareRegisterInput,
} from './pro-onboarding/validators';

/** Simulazione dev/offline fedele al BFF di FLOW-1B (Tier 2 Pro P.IVA). */
export class LocalProOnboardingSimulationClient implements ProOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_LOCAL;

  /** Verifica P.IVA, ATECO, SDI, PEC e Art. 348 c.p., generando una challenge OTP INI-PEC. */
  public async verifyTaxAndSendPecOtp(
    request: ProTaxVerificationRequest
  ): Promise<EngineApiResponse<ProTaxVerificationResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const atecoCategory = validateTaxVerificationRequest(request, requestId);

    return {
      data: {
        valid: true,
        vatStatus: 'ACTIVE',
        viesVerified: true,
        atecoCategory,
        pecOtpChallengeId: `${PEC_CHALLENGE_ID_PREFIX}${generateUuidV4().slice(0, PEC_CHALLENGE_ID_SLICE)}`,
        pecOtpSent: true,
        devHintOtp: DEV_SIMULATION_PEC_OTP,
        siloPartition: SILO1_PRO,
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  /** Conferma il codice OTP a 6 cifre inviato sulla casella PEC (INI-PEC Two-Way). */
  public async confirmPecOtp(
    request: PecOtpConfirmRequest
  ): Promise<EngineApiResponse<PecOtpConfirmResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    validatePecOtpRequest(request, DEV_SIMULATION_PEC_OTP, requestId);

    return {
      data: {
        verified: true,
        certifiedPecVerifiedAtUtc: new Date().toISOString(),
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  /** Completa la sottomissione KYC Stripe, polizza RC, cap atleti Tier 2 e contratto su `silo1_pro`. */
  public async submitProKycAndContract(
    request: ProKycSubmissionRequest
  ): Promise<EngineApiResponse<ProKycSubmissionResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const { canPerformClinicalActs, validatedCap } = validateKycSubmissionRequest(
      request,
      requestId
    );

    const sandboxMode = request.requestManualReviewSandbox === true;
    const kycStatus: ProKycStatus = sandboxMode ? 'PRO_SANDBOX' : 'APPROVED';
    const proProfileId = `${PRO_PROFILE_ID_PREFIX}${generateUuidV4().slice(0, PRO_PROFILE_ID_SLICE)}`;
    const contractTemplateHashSha256 = await computeAuditSha256Hex(
      JSON.stringify({
        proProfileId,
        studioDisplayName: request.contractConfig.studioDisplayName,
        plannedAthleteSlots: validatedCap,
        monthlyFeeEur: request.contractConfig.monthlyFeeEur,
        cancellationNoticeHours: request.contractConfig.cancellationNoticeHours,
        siloPartition: SILO1_PRO,
      })
    );

    return {
      data: {
        proProfileId,
        kycStatus,
        sandboxMode,
        verifiedBadge: !sandboxMode,
        canPerformClinicalActs,
        maxAthletesCap: MAX_ATHLETES_TIER2,
        siloPartition: SILO1_PRO,
        contractTemplateHashSha256,
        completedAtUtc: new Date().toISOString(),
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }
}

/** Implementazione HTTP di produzione verso Cloud Run BFF per FLOW-1B basata su `BaseBffClient`. */
export class HttpProOnboardingClient extends BaseBffClient implements ProOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_CLOUD;

  /** Inizializza il client HTTP Pro vincolato alla partizione `silo1_pro`. */
  constructor(options: {
    readonly baseUrl: string;
    readonly getAuthToken?: AuthTokenProvider;
    readonly timeoutMs?: number;
    readonly fetchFn?: FetchLike;
  }) {
    super({
      baseUrl: options.baseUrl,
      cloudEnabled: true,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
      defaultSiloPartition: SILO1_PRO,
    });
  }

  /** Inoltra la richiesta di verifica fiscale e challenge INI-PEC al gateway API. */
  public verifyTaxAndSendPecOtp(
    request: ProTaxVerificationRequest
  ): Promise<EngineApiResponse<ProTaxVerificationResponse>> {
    return this.postJson<ProTaxVerificationRequest, ProTaxVerificationResponse>(
      ENDPOINT_PRO_VERIFY_TAX,
      request,
      {
        siloPartition: SILO1_PRO,
        idempotencyKey: generateUuidV4(),
        networkErrorMessage: PRO_ONBOARDING_NETWORK_ERROR_MESSAGE,
      }
    );
  }

  /** Inoltra la conferma del codice OTP INI-PEC al gateway API. */
  public confirmPecOtp(
    request: PecOtpConfirmRequest
  ): Promise<EngineApiResponse<PecOtpConfirmResponse>> {
    return this.postJson<PecOtpConfirmRequest, PecOtpConfirmResponse>(
      ENDPOINT_PRO_CONFIRM_PEC_OTP,
      request,
      {
        siloPartition: SILO1_PRO,
        idempotencyKey: generateUuidV4(),
        networkErrorMessage: PRO_ONBOARDING_NETWORK_ERROR_MESSAGE,
      }
    );
  }

  /** Inoltra la sottomissione completa KYC e contratto digitale al gateway API. */
  public submitProKycAndContract(
    request: ProKycSubmissionRequest
  ): Promise<EngineApiResponse<ProKycSubmissionResponse>> {
    return this.postJson<ProKycSubmissionRequest, ProKycSubmissionResponse>(
      ENDPOINT_PRO_SUBMIT_KYC,
      request,
      {
        siloPartition: SILO1_PRO,
        idempotencyKey: generateUuidV4(),
        networkErrorMessage: PRO_ONBOARDING_NETWORK_ERROR_MESSAGE,
      }
    );
  }
}

/**
 * Factory deterministica del client Pro Coach Onboarding (FLOW-1B / Tier 2).
 *
 * @param options - Override opzionali per trasporto HTTP o simulazione dev
 * @returns Istanza conforme a `ProOnboardingClient`
 */
export function createProOnboardingClient(
  options: ProOnboardingClientOptions = {}
): ProOnboardingClient {
  const env = readApiEnvironment();
  const useCloud = resolveCloudEnabledFlag(options.useCloudBackend, env.useCloudBackend);
  const resolvedBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();

  if (useCloud && resolvedBaseUrl.length > 0) {
    return new HttpProOnboardingClient({
      baseUrl: resolvedBaseUrl,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new LocalProOnboardingSimulationClient();
}
