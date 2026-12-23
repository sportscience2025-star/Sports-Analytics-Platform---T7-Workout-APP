/**
 * src/services/api/pro-onboarding/validators.ts
 *
 * Scopo:
 * Validatori puri fiscali (P.IVA italiana, SDI, PEC, IBAN SEPA, ATECO), verifica Albi sanitari
 * vigenti (con rigetto dell'obsoleto ONB), confinamento ORCID ex Art. 348 c.p. ed enforcement del
 * tetto atleti Tier 2 (`MAX_ATHLETES_TIER2`).
 *
 * Usato da:
 * - `src/services/api/pro-onboarding-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/pro-onboarding/constants.ts`
 * - `src/services/api/pro-onboarding/types.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import { MAX_ATHLETES_TIER2 } from '../../../types/tier';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_UNAUTHORIZED,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNAUTHORIZED,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
} from '../contracts';
import {
  ATECO_FORMAT_REGEX,
  CLINICAL_ATECO_CODES,
  EMAIL_BASIC_REGEX,
  ENDPOINT_PRO_CONFIRM_PEC_OTP,
  ENDPOINT_PRO_SUBMIT_KYC,
  ENDPOINT_PRO_VERIFY_TAX,
  ITALIAN_VAT_LENGTH,
  MIN_ATHLETE_SLOTS_TIER2,
  MIN_BUSINESS_NAME_LENGTH,
  MIN_POLICY_LENGTH,
  MIN_STRIPE_SESSION_LENGTH,
  OBSOLETE_REGISTER_ONB,
  ORCID_REGEX,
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
  SDI_CODE_REGEX,
  SEPA_IBAN_REGEX,
  SPORT_ATECO_CODES,
  VALID_HEALTHCARE_REGISTERS,
  VAT_ALL_ZERO,
  VAT_DIGITS_REGEX,
  VAT_PREFIX_IT,
} from './constants';
import type {
  AtecoCategory,
  HealthcareRegisterCode,
  PecOtpConfirmRequest,
  ProKycSubmissionRequest,
  ProProfessionalTrack,
  ProTaxVerificationRequest,
} from './types';

/**
 * Normalizza e valida una Partita IVA italiana a 11 cifre (con eventuale prefisso `IT`)
 * applicando il controllo formale della cifra di controllo (checksum Luhn-variante italiano).
 *
 * @param rawVat - Stringa Partita IVA inserita dall'utente
 * @returns `true` se la P.IVA rispetta il formato italiano a 11 cifre e il check digit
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
 * @returns `true` se lungo esattamente 7 caratteri alfanumerici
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
 * @returns `true` se rispetta il formato email minimo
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
 * @returns `true` se conforme allo standard ISO 27729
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
 * @returns `true` se rispetta il formato IBAN internazionale minimo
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
 * l'obsoleto `ONB` (confluito in `FNOB`) in conformità alle specifiche di TASK-012.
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
 * solo il percorso `HEALTHCARE_CLINICAL` con Albo valido e numero iscrizione abilita atti clinici,
 * mentre `ORCID ID` è confinato alla sola ricerca accademica (HTTP 403 su pretese cliniche).
 *
 * @param params - Percorso professionale, eventuale Albo/numero iscrizione ed eventuale ORCID
 * @returns `true` esclusivamente per professionisti sanitari abilitati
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
 *
 * @param rawAteco - Codice ATECO in formato `XX.XX.XX`
 * @returns Categoria camerale (`SPORT` oppure `HEALTHCARE`)
 */
export function classifyAtecoCode(rawAteco: string): AtecoCategory {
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

/**
 * Valida integralmente una richiesta di verifica fiscale e conformità Art. 348 c.p. FLOW-1B.
 *
 * @param request - Payload fiscale inserito dallo studio Pro
 * @param requestId - Identificativo richiesta per correlazione errori
 * @returns Categoria ATECO risultante (`SPORT` o `HEALTHCARE`)
 */
export function validateTaxVerificationRequest(
  request: ProTaxVerificationRequest,
  requestId: string
): AtecoCategory {
  if (!request.businessName || request.businessName.trim().length < MIN_BUSINESS_NAME_LENGTH) {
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

  return atecoCategory;
}

/**
 * Valida la challenge e il codice OTP INI-PEC rispetto al codice atteso.
 *
 * @param request - Challenge ID e OTP inviato dall'utente
 * @param expectedOtp - Codice OTP atteso per la verifica
 * @param requestId - Identificativo richiesta per correlazione errori
 */
export function validatePecOtpRequest(
  request: PecOtpConfirmRequest,
  expectedOtp: string,
  requestId: string
): void {
  if (!request.challengeId || request.otpCode.trim() !== expectedOtp) {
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
}

/**
 * Valida la sottomissione completa KYC (P.IVA, PEC, Stripe Identity/Connect, polizza RC,
 * eleggibilità clinica, tetto atleti Tier 2 e accettazione contrattuale).
 *
 * @param request - Dossier KYC completo FLOW-1B
 * @param requestId - Identificativo richiesta per correlazione errori
 * @returns Abilitazione atti clinici e cap atleti validato
 */
export function validateKycSubmissionRequest(
  request: ProKycSubmissionRequest,
  requestId: string
): { readonly canPerformClinicalActs: boolean; readonly validatedCap: number } {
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

  return { canPerformClinicalActs, validatedCap };
}
