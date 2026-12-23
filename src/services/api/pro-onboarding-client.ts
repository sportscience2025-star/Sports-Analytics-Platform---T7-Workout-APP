/**
 * src/services/api/pro-onboarding-client.ts
 * Client BFF Thin-Client per TASK-012 (FLOW-1B Pro Coach Onboarding - Tier 2):
 * - Verifica fiscale P.IVA italiana / VIES, ATECO sportivo/sanitario, Codice SDI e INI-PEC Two-Way OTP
 * - Verifica Albi sanitari distinti (FNOMCEO, FNOFI, TSRM-PSTRP, FNOB) con rigetto dell'obsoleto ONB
 * - Confinamento ORCID ID (solo ricerca accademica/non clinica, Art. 348 c.p.)
 * - Stripe Identity 3D / Stripe Connect IBAN, Polizza RC e stato intermedio PRO_SANDBOX
 * - Enforcement tetto massimo atleti MAX_ATHLETES_TIER2 (50) su partizione silo1_pro
 *
 * Conforme a:
 * - ADR-01: Thin Client API Boundary (nessuna validazione fiscale/frode isolata solo in UI).
 * - ADR-02: Isolamento Silo 1 Pro (silo1_pro) e compliance Art. 348 c.p.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo, riuso helper/costanti esistenti.
 */

import { MAX_ATHLETES_TIER2, SILO1_PRO } from '../../types/tier';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_UNAUTHORIZED,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNAUTHORIZED,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
  type EngineExecutionSource,
} from './contracts';
import {
  computeElapsedLatencyMs,
  generateUuidV4,
  nowMs,
} from './engine-adapter';
import {
  AUTH_SCHEME_BEARER,
  DEFAULT_API_TIMEOUT_MS,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type FetchLike,
} from './http-engine-adapter';
import { getApiAuthCallbacks } from './auth-context-registry';
import { CLOUD_BACKEND_FLAG_ENABLED, readApiEnvironment } from './api-client';
import { computeAuditSha256Hex } from './onboarding-client';

// ============================================================================
// COSTANTI ENDPOINT, ALBI SANITARI, ATECO E CODICI ERRORE (REGOLA 02)
// ============================================================================

/** Endpoint REST Tier 2 Pro per verifica P.IVA, ATECO, SDI e invio OTP INI-PEC */
export const ENDPOINT_PRO_VERIFY_TAX = `${API_BASE_PATH}/pro/onboarding/validate-tax`;

/** Endpoint REST Tier 2 Pro per conferma codice OTP recapitato su casella PEC */
export const ENDPOINT_PRO_CONFIRM_PEC_OTP = `${API_BASE_PATH}/pro/confirm-pec-otp`;

/** Endpoint REST Tier 2 Pro per sottomissione dossier KYC Stripe Identity/Connect, RC e contratto */
export const ENDPOINT_PRO_SUBMIT_KYC = `${API_BASE_PATH}/pro/onboarding/submit-kyc`;

/** Percorsi professionali supportati in Tier 2 Pro */
export const PRO_TRACK_SPORT_COACH = 'SPORT_COACH' as const;
export const PRO_TRACK_HEALTHCARE = 'HEALTHCARE_CLINICAL' as const;
export const PRO_TRACK_ACADEMIC_ORCID = 'ACADEMIC_ORCID' as const;

/** Albi professionali sanitari riconosciuti dalla normativa italiana vigente */
export const VALID_HEALTHCARE_REGISTERS = Object.freeze([
  'FNOMCEO',
  'FNOFI',
  'TSRM-PSTRP',
  'FNOB',
] as const);

/** Codice Albo soppresso (confluito in FNOB) da bloccare esplicitamente */
export const OBSOLETE_REGISTER_ONB = 'ONB';

/** Codici ATECO sportivi/chinesiologici riconosciuti (es. 85.51.00) */
export const SPORT_ATECO_CODES = Object.freeze([
  '85.51.00',
  '93.13.00',
  '93.19.99',
] as const);

/** Codici ATECO sanitari/riabilitativi riconosciuti (es. 86.90.29) */
export const CLINICAL_ATECO_CODES = Object.freeze([
  '86.90.29',
  '86.21.00',
  '86.22.09',
  '86.90.21',
] as const);

/** OTP deterministico usato nella simulazione locale dev per INI-PEC Two-Way */
export const DEV_SIMULATION_PEC_OTP = '482910';

/** Codici di errore normalizzati FLOW-1B */
export const PRO_ERROR_INVALID_VAT = 'ERR_INVALID_VAT';
export const PRO_ERROR_INVALID_ATECO = 'ERR_INVALID_ATECO';
export const PRO_ERROR_PEC_OTP_WRONG = 'ERR_PEC_OTP_WRONG';
export const PRO_ERROR_OBSOLETE_ONB = 'ERR_OBSOLETE_REGISTER_ONB';
export const PRO_ERROR_ORCID_NOT_CLINICAL = 'ERR_ORCID_NOT_CLINICAL';
export const PRO_ERROR_ATHLETE_CAP_EXCEEDED = 'ERR_ATHLETE_CAP_EXCEEDED';
export const PRO_ERROR_INVALID_IBAN = 'ERR_INVALID_IBAN';
export const PRO_ERROR_INSURANCE_REQUIRED = 'ERR_INSURANCE_REQUIRED';

const ITALIAN_VAT_LENGTH = 11;
const VAT_PREFIX_IT = 'IT';
const VAT_ALL_ZERO = '00000000000';
const VAT_DIGITS_REGEX = /^\d{11}$/;
const SDI_CODE_REGEX = /^[A-Z0-9]{7}$/;
const EMAIL_BASIC_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
const SEPA_IBAN_REGEX = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;
const ATECO_FORMAT_REGEX = /^\d{2}\.\d{2}\.\d{2}$/;
const MIN_ATHLETE_SLOTS_TIER2 = 1;
const MIN_POLICY_LENGTH = 5;
const MIN_STRIPE_SESSION_LENGTH = 6;
const PRO_PROFILE_ID_PREFIX = 'pro_';
const PRO_PROFILE_ID_SLICE = 8;

// ============================================================================
// TIPI E CONTRATTI DTO FLOW-1B
// ============================================================================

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

// ============================================================================
// VALIDATORI PURI FISCALI, ALBI SANITARI, ORCID E CAP TIER 2
// ============================================================================

/**
 * Normalizza e valida una Partita IVA italiana a 11 cifre (con eventuale prefisso `IT`)
 * applicando il controllo formale della cifra di controllo (checksum Luhn-variante italiano).
 *
 * @param rawVat - Stringa Partita IVA inserita dall'utente
 * @returns true se la P.IVA rispetta il formato italiano a 11 cifre e il check digit
 */
export function isValidItalianVat(rawVat: string): boolean {
  if (typeof rawVat !== 'string') {
    return false;
  }
  const normalized = rawVat
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(new RegExp(`^${VAT_PREFIX_IT}`), '');

  if (!VAT_DIGITS_REGEX.test(normalized) || normalized === VAT_ALL_ZERO) {
    return false;
  }

  let oddSum = 0;
  let evenSum = 0;
  for (let i = 0; i < ITALIAN_VAT_LENGTH - 1; i += 1) {
    const digit = Number(normalized[i]);
    if (i % 2 === 0) {
      oddSum += digit;
    } else {
      const doubled = digit * 2;
      evenSum += doubled > 9 ? doubled - 9 : doubled;
    }
  }

  const checkDigit = (10 - ((oddSum + evenSum) % 10)) % 10;
  return checkDigit === Number(normalized[ITALIAN_VAT_LENGTH - 1]);
}

/**
 * Valida il Codice Destinatario SDI a 7 caratteri alfanumerici maiuscoli.
 *
 * @param sdiCode - Codice SDI inserito
 * @returns true se lungo esattamente 7 caratteri alfanumerici
 */
export function isValidSdiCode(sdiCode: string): boolean {
  if (typeof sdiCode !== 'string') {
    return false;
  }
  return SDI_CODE_REGEX.test(sdiCode.trim().toUpperCase());
}

/**
 * Valida formalmente un indirizzo email / PEC.
 *
 * @param email - Indirizzo email o PEC
 * @returns true se rispetta il formato email minimo
 */
export function isValidPecEmail(email: string): boolean {
  if (typeof email !== 'string') {
    return false;
  }
  return EMAIL_BASIC_REGEX.test(email.trim());
}

/**
 * Valida il formato canonico di un ORCID ID accademico (`0000-0002-1825-0097`).
 * Nota normativa: l'ORCID non abilita mai ad atti clinici ne sostituisce P.IVA o Albi.
 *
 * @param orcid - Identificativo ORCID opzionale
 * @returns true se conforme allo standard ISO 27729
 */
export function isValidOrcidId(orcid: string): boolean {
  if (typeof orcid !== 'string') {
    return false;
  }
  return ORCID_REGEX.test(orcid.trim().toUpperCase());
}

/**
 * Valida un codice IBAN SEPA per l'accredito Stripe Connect.
 *
 * @param rawIban - IBAN con o senza spazi
 * @returns true se rispetta il formato IBAN internazionale minimo
 */
export function isValidSepaIban(rawIban: string): boolean {
  if (typeof rawIban !== 'string') {
    return false;
  }
  const normalized = rawIban.trim().toUpperCase().replace(/\s+/g, '');
  return SEPA_IBAN_REGEX.test(normalized);
}

/**
 * Valida il codice dell'Albo sanitario selezionato, respingendo esplicitamente
 * l'obsoleto `ONB` (confluito in `FNOB`) in conformita alle specifiche di TASK-012.
 *
 * @param registerCode - Codice Albo da verificare
 * @returns Codice Albo normalizzato fra `FNOMCEO`, `FNOFI`, `TSRM-PSTRP`, `FNOB`
 */
export function validateHealthcareRegisterInput(
  registerCode: string
): HealthcareRegisterCode {
  const normalized = typeof registerCode === 'string' ? registerCode.trim().toUpperCase() : '';
  if (normalized === OBSOLETE_REGISTER_ONB) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message:
        'L\'Albo ONB è obsoleto: i Biologi Nutrizionisti devono selezionare il nuovo Albo FNOB.',
      retryable: false,
      endpoint: ENDPOINT_PRO_VERIFY_TAX,
      details: { internalCode: PRO_ERROR_OBSOLETE_ONB },
    });
  }

  const matched = VALID_HEALTHCARE_REGISTERS.find((item) => item === normalized);
  if (!matched) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message:
        'Albo professionale sanitario non valido. Albi ammessi: FNOMCEO, FNOFI, TSRM-PSTRP, FNOB.',
      retryable: false,
      endpoint: ENDPOINT_PRO_VERIFY_TAX,
    });
  }

  return matched;
}

/**
 * Applica il tetto massimo di atleti gestibili in Tier 2 (`MAX_ATHLETES_TIER2` da `src/types/tier.ts`).
 *
 * @param plannedAthleteSlots - Numero di slot atleti configurati nello studio Pro
 * @returns Numero validato compreso in [1, MAX_ATHLETES_TIER2]
 */
export function validateAthleteCapTier2(plannedAthleteSlots: number): number {
  if (
    !Number.isFinite(plannedAthleteSlots) ||
    !Number.isInteger(plannedAthleteSlots) ||
    plannedAthleteSlots < MIN_ATHLETE_SLOTS_TIER2 ||
    plannedAthleteSlots > MAX_ATHLETES_TIER2
  ) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: `Numero assistiti non valido per il piano Professionista: consentito da 1 a ${MAX_ATHLETES_TIER2} atleti.`,
      retryable: false,
      endpoint: ENDPOINT_PRO_SUBMIT_KYC,
      details: {
        internalCode: PRO_ERROR_ATHLETE_CAP_EXCEEDED,
        maxAthletesTier2: MAX_ATHLETES_TIER2,
      },
    });
  }
  return plannedAthleteSlots;
}

/**
 * Valuta l'abilitazione ad atti clinici secondo Art. 348 c.p. e confinamento ORCID ID:
 * - Solo il percorso `HEALTHCARE_CLINICAL` con Albo valido e numero iscrizione abilita atti clinici.
 * - `ORCID ID` e confinato alla sola ricerca accademica e blocca ogni pretesa clinica (HTTP 403).
 *
 * @param params - Percorso professionale, eventuale Albo/numero iscrizione ed eventuale ORCID
 * @returns true esclusivamente per professionisti sanitari abilitati
 */
export function evaluateClinicalEligibility(params: {
  readonly professionalTrack: ProProfessionalTrack;
  readonly healthcareRegister?: string;
  readonly registerEnrollmentNumber?: string;
  readonly orcidId?: string;
  readonly claimClinicalPrivileges?: boolean;
}): boolean {
  const cleanOrcid = params.orcidId?.trim() ?? '';
  if (cleanOrcid.length > 0 && !isValidOrcidId(cleanOrcid)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Formato ORCID ID non valido (atteso 0000-0000-0000-000X).',
      retryable: false,
      endpoint: ENDPOINT_PRO_VERIFY_TAX,
    });
  }

  const hasValidRegisterInput =
    typeof params.healthcareRegister === 'string' &&
    params.healthcareRegister.trim().length > 0;
  const hasEnrollment =
    typeof params.registerEnrollmentNumber === 'string' &&
    params.registerEnrollmentNumber.trim().length > 0;

  // Guard di confinamento ORCID: non abilita mai ad atti clinici ne sostituisce P.IVA / Albi
  if (
    cleanOrcid.length > 0 &&
    (params.claimClinicalPrivileges === true ||
      (params.professionalTrack === PRO_TRACK_ACADEMIC_ORCID && hasValidRegisterInput))
  ) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'ORCID ID è riservato alla sola ricerca scientifica/accademica e non abilita ad atti clinici né sostituisce P.IVA/Albo (Art. 348 c.p.).',
      retryable: false,
      endpoint: ENDPOINT_PRO_VERIFY_TAX,
      details: { internalCode: PRO_ERROR_ORCID_NOT_CLINICAL },
    });
  }

  if (params.professionalTrack === PRO_TRACK_ACADEMIC_ORCID) {
    if (cleanOrcid.length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Inserire un ORCID ID valido per il percorso di ricerca non clinica.',
        retryable: false,
        endpoint: ENDPOINT_PRO_VERIFY_TAX,
      });
    }
    return false;
  }

  if (params.professionalTrack === PRO_TRACK_HEALTHCARE) {
    if (!hasValidRegisterInput) {
      if (cleanOrcid.length > 0) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_FORBIDDEN,
          status: HTTP_STATUS_FORBIDDEN,
          message:
            'ORCID ID non sostituisce l\'iscrizione ad Albo sanitario (Art. 348 c.p.).',
          retryable: false,
          endpoint: ENDPOINT_PRO_VERIFY_TAX,
          details: { internalCode: PRO_ERROR_ORCID_NOT_CLINICAL },
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Selezionare un Albo sanitario valido (FNOMCEO, FNOFI, TSRM-PSTRP o FNOB).',
        retryable: false,
        endpoint: ENDPOINT_PRO_VERIFY_TAX,
      });
    }

    validateHealthcareRegisterInput(params.healthcareRegister ?? '');
    if (!hasEnrollment) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Inserire il numero di iscrizione all\'Albo sanitario selezionato.',
        retryable: false,
        endpoint: ENDPOINT_PRO_VERIFY_TAX,
      });
    }
    return true;
  }

  // Ramo SPORT_COACH: se dichiara privilegi clinici senza Albo, blocca per Art. 348 c.p.
  if (params.claimClinicalPrivileges === true) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Il profilo chinesiologo/coach sportivo non può rivendicare privilegi clinici (Art. 348 c.p.).',
      retryable: false,
      endpoint: ENDPOINT_PRO_VERIFY_TAX,
      details: { internalCode: PRO_ERROR_ORCID_NOT_CLINICAL },
    });
  }

  return false;
}

/**
 * Classifica il codice ATECO verificando che appartenga alle categorie ammesse (sportivo o sanitario).
 */
function classifyAtecoCode(rawAteco: string): AtecoCategory {
  const clean = rawAteco.trim();
  if (!ATECO_FORMAT_REGEX.test(clean)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Formato codice ATECO non valido (atteso es. 85.51.00 o 86.90.29).',
      retryable: false,
      endpoint: ENDPOINT_PRO_VERIFY_TAX,
      details: { internalCode: PRO_ERROR_INVALID_ATECO },
    });
  }

  if (CLINICAL_ATECO_CODES.some((code) => code === clean)) {
    return 'HEALTHCARE';
  }
  if (SPORT_ATECO_CODES.some((code) => code === clean)) {
    return 'SPORT';
  }

  throw new ApiGatewayError({
    code: API_ERROR_CODE_VALIDATION,
    status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
    message: `Codice ATECO ${clean} non abilitato per profili sportivi o sanitari T7 Pro.`,
    retryable: false,
    endpoint: ENDPOINT_PRO_VERIFY_TAX,
    details: { internalCode: PRO_ERROR_INVALID_ATECO },
  });
}

function joinGatewayUrl(baseUrl: string, endpoint: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${cleanBase}${cleanEndpoint}`;
}

async function readHttpErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === 'object' && parsed !== null && 'message' in parsed) {
      const candidate = (parsed as { message?: unknown }).message;
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }
  } catch {
    // Ignora errori parsing JSON e usa fallback
  }
  return fallback;
}

// ============================================================================
// IMPLEMENTAZIONI LOCAL DEV SIMULATION & CLOUD HTTP (SILO 1 PRO)
// ============================================================================

/**
 * Simulazione dev/offline fedele al BFF di FLOW-1B (Tier 2 Pro P.IVA).
 */
export class LocalProOnboardingSimulationClient implements ProOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_LOCAL;

  /**
   * Verifica P.IVA, ATECO, SDI, PEC e conformita Art. 348 c.p. / Albi / ORCID,
   * generando una challenge INI-PEC Two-Way OTP.
   */
  public async verifyTaxAndSendPecOtp(
    request: ProTaxVerificationRequest
  ): Promise<EngineApiResponse<ProTaxVerificationResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    if (!request.businessName || request.businessName.trim().length < 2) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Inserire la ragione sociale o denominazione dello studio professionale.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_VERIFY_TAX,
      });
    }

    if (!isValidItalianVat(request.vatNumber)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Partita IVA non valida (richieste 11 cifre italiane con check digit valido).',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_VERIFY_TAX,
        details: { internalCode: PRO_ERROR_INVALID_VAT },
      });
    }

    const atecoCategory = classifyAtecoCode(request.atecoCode);

    if (!isValidSdiCode(request.sdiRecipientCode)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Codice Destinatario SDI non valido (richiesti 7 caratteri alfanumerici).',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_VERIFY_TAX,
        details: { internalCode: PRO_ERROR_INVALID_VAT },
      });
    }

    if (!isValidPecEmail(request.certifiedPecEmail)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Indirizzo PEC certificato non valido.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_VERIFY_TAX,
      });
    }

    evaluateClinicalEligibility({
      professionalTrack: request.professionalTrack,
      healthcareRegister: request.healthcareRegister,
      registerEnrollmentNumber: request.registerEnrollmentNumber,
      orcidId: request.orcidId,
      claimClinicalPrivileges: request.claimClinicalPrivileges,
    });

    return {
      data: {
        valid: true,
        vatStatus: 'ACTIVE',
        viesVerified: true,
        atecoCategory,
        pecOtpChallengeId: `pec_chl_${generateUuidV4().slice(0, 8)}`,
        pecOtpSent: true,
        devHintOtp: DEV_SIMULATION_PEC_OTP,
        siloPartition: SILO1_PRO,
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  /**
   * Conferma il codice OTP a 6 cifre inviato sulla casella PEC (INI-PEC Two-Way).
   */
  public async confirmPecOtp(
    request: PecOtpConfirmRequest
  ): Promise<EngineApiResponse<PecOtpConfirmResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    if (!request.challengeId || request.otpCode.trim() !== DEV_SIMULATION_PEC_OTP) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_UNAUTHORIZED,
        status: HTTP_STATUS_UNAUTHORIZED,
        message: 'Codice OTP INI-PEC errato o scaduto.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_CONFIRM_PEC_OTP,
        details: { internalCode: PRO_ERROR_PEC_OTP_WRONG },
      });
    }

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

  /**
   * Completa la sottomissione KYC (Stripe Identity 3D, Stripe Connect IBAN, Polizza RC),
   * verifica il cap massimo atleti Tier 2 e salva il contratto digitale su `silo1_pro`.
   */
  public async submitProKycAndContract(
    request: ProKycSubmissionRequest
  ): Promise<EngineApiResponse<ProKycSubmissionResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    if (!isValidItalianVat(request.vatNumber)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Partita IVA non valida nella fase di finalizzazione KYC.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SUBMIT_KYC,
        details: { internalCode: PRO_ERROR_INVALID_VAT },
      });
    }

    if (!request.pecVerified) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_UNAUTHORIZED,
        status: HTTP_STATUS_UNAUTHORIZED,
        message: 'Completare prima la verifica OTP Two-Way INI-PEC.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SUBMIT_KYC,
        details: { internalCode: PRO_ERROR_PEC_OTP_WRONG },
      });
    }

    if (request.stripeIdentitySessionId.trim().length < MIN_STRIPE_SESSION_LENGTH) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Token di sessione Stripe Identity 3D mancante o non valido.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SUBMIT_KYC,
      });
    }

    if (!isValidSepaIban(request.stripeConnectIban)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'IBAN Stripe Connect non valido.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SUBMIT_KYC,
        details: { internalCode: PRO_ERROR_INVALID_IBAN },
      });
    }

    if (request.insurancePolicyNumber.trim().length < MIN_POLICY_LENGTH) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Inserire il numero di polizza RC professionale.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SUBMIT_KYC,
        details: { internalCode: PRO_ERROR_INSURANCE_REQUIRED },
      });
    }

    const canPerformClinicalActs = evaluateClinicalEligibility({
      professionalTrack: request.professionalTrack,
      healthcareRegister: request.healthcareRegister,
      registerEnrollmentNumber: request.registerEnrollmentNumber,
      orcidId: request.orcidId,
      claimClinicalPrivileges: request.claimClinicalPrivileges,
    });

    const validatedCap = validateAthleteCapTier2(request.contractConfig.plannedAthleteSlots);

    if (
      !request.contractConfig.contractAccepted ||
      !request.contractConfig.gdprControllerNoticeAccepted ||
      !request.contractConfig.includeClinicalDisclaimer
    ) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message:
          'Accettare la contrattualistica digitale, l\'informativa GDPR e il disclaimer Art. 348 c.p.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SUBMIT_KYC,
      });
    }

    const sandboxMode = request.requestManualReviewSandbox === true;
    const kycStatus: ProKycStatus = sandboxMode ? 'PRO_SANDBOX' : 'APPROVED';
    const verifiedBadge = !sandboxMode;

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
        verifiedBadge,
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

/**
 * Implementazione HTTP di produzione verso Cloud Run BFF per FLOW-1B (Silo 1 Pro).
 */
export class HttpProOnboardingClient implements ProOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_CLOUD;

  private readonly baseUrl: string;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;

  /**
   * Inizializza il client HTTP Pro vincolato alla partizione `silo1_pro`.
   */
  constructor(options: {
    readonly baseUrl: string;
    readonly getAuthToken?: AuthTokenProvider;
    readonly timeoutMs?: number;
    readonly fetchFn?: FetchLike;
  }) {
    this.baseUrl = options.baseUrl;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.fetchFn =
      options.fetchFn ??
      ((input: string, init?: RequestInit) => globalThis.fetch(input, init));
  }

  private async postJson<TReq, TRes>(
    endpoint: string,
    payload: TReq
  ): Promise<EngineApiResponse<TRes>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const idempotencyKey = generateUuidV4();
    const url = joinGatewayUrl(this.baseUrl, endpoint);

    const headers: Record<string, string> = {
      [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_IDEMPOTENCY_KEY]: idempotencyKey,
      [HEADER_SILO_PARTITION]: SILO1_PRO,
    };

    if (this.getAuthToken) {
      const token = await this.getAuthToken();
      if (token && token.trim().length > 0) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token.trim()}`;
      }
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: HTTP_METHOD_POST,
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        const serverMessage = await readHttpErrorMessage(response, mapped.defaultMessage);
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: serverMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint,
        });
      }

      const data = (await response.json()) as TRes;
      return {
        data,
        executionSource: this.executionSource,
        latencyMs: computeElapsedLatencyMs(startedAt),
        requestId,
      };
    } catch (error) {
      if (error instanceof ApiGatewayError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_TIMEOUT,
          status: null,
          message: `Timeout richiesta onboarding Pro dopo ${this.timeoutMs}ms.`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Errore di rete durante la comunicazione con il servizio onboarding Pro.',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  public verifyTaxAndSendPecOtp(
    request: ProTaxVerificationRequest
  ): Promise<EngineApiResponse<ProTaxVerificationResponse>> {
    return this.postJson<ProTaxVerificationRequest, ProTaxVerificationResponse>(
      ENDPOINT_PRO_VERIFY_TAX,
      request
    );
  }

  public confirmPecOtp(
    request: PecOtpConfirmRequest
  ): Promise<EngineApiResponse<PecOtpConfirmResponse>> {
    return this.postJson<PecOtpConfirmRequest, PecOtpConfirmResponse>(
      ENDPOINT_PRO_CONFIRM_PEC_OTP,
      request
    );
  }

  public submitProKycAndContract(
    request: ProKycSubmissionRequest
  ): Promise<EngineApiResponse<ProKycSubmissionResponse>> {
    return this.postJson<ProKycSubmissionRequest, ProKycSubmissionResponse>(
      ENDPOINT_PRO_SUBMIT_KYC,
      request
    );
  }
}

/**
 * Factory deterministica del client Pro Coach Onboarding (FLOW-1B / Tier 2).
 *
 * @param options - Override opzionali per trasporto HTTP o simulazione dev
 * @returns Istanza conforme a ProOnboardingClient
 */
export function createProOnboardingClient(
  options: ProOnboardingClientOptions = {}
): ProOnboardingClient {
  const env = readApiEnvironment();
  const useCloud =
    options.useCloudBackend !== undefined
      ? options.useCloudBackend === true ||
        (typeof options.useCloudBackend === 'string' &&
          options.useCloudBackend.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED)
      : env.useCloudBackend;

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
