/**
 * src/services/api/pro-onboarding/constants.ts
 *
 * Scopo:
 * Costanti di endpoint REST, percorsi professionali, Albi sanitari vigenti, codici ATECO,
 * OTP di simulazione locale, codici di errore normalizzati e pattern di validazione per FLOW-1B
 * (Pro Coach Onboarding - Tier 2 / Silo 1 Pro).
 *
 * Usato da:
 * - `src/services/api/pro-onboarding/types.ts`
 * - `src/services/api/pro-onboarding/validators.ts`
 * - `src/services/api/pro-onboarding-client.ts`
 *
 * Dipende da:
 * - `src/services/api/contracts.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE).
 */

import { API_BASE_PATH } from '../contracts';

// ============================================================================
// ENDPOINT REST E PERCORSI PROFESSIONALI FLOW-1B
// ============================================================================

/** Endpoint REST Tier 2 Pro per verifica P.IVA, ATECO, SDI e invio OTP INI-PEC */
export const ENDPOINT_PRO_VERIFY_TAX = `${API_BASE_PATH}/pro/onboarding/validate-tax`;

/** Endpoint REST Tier 2 Pro per conferma codice OTP recapitato su casella PEC */
export const ENDPOINT_PRO_CONFIRM_PEC_OTP = `${API_BASE_PATH}/pro/confirm-pec-otp`;

/** Endpoint REST Tier 2 Pro per sottomissione dossier KYC Stripe Identity/Connect, RC e contratto */
export const ENDPOINT_PRO_SUBMIT_KYC = `${API_BASE_PATH}/pro/onboarding/submit-kyc`;

/** Percorso professionale per coach/chinesiologo sportivo */
export const PRO_TRACK_SPORT_COACH = 'SPORT_COACH' as const;

/** Percorso professionale sanitario abilitato ad atti clinici */
export const PRO_TRACK_HEALTHCARE = 'HEALTHCARE_CLINICAL' as const;

/** Percorso professionale accademico/ricerca non clinica tramite ORCID */
export const PRO_TRACK_ACADEMIC_ORCID = 'ACADEMIC_ORCID' as const;

// ============================================================================
// ALBI SANITARI, CODICI ATECO E OTP SIMULAZIONE DEV
// ============================================================================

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

// ============================================================================
// CODICI DI ERRORE NORMALIZZATI FLOW-1B
// ============================================================================

/** Codice errore per Partita IVA o codice SDI non valido */
export const PRO_ERROR_INVALID_VAT = 'ERR_INVALID_VAT';

/** Codice errore per formato o categoria ATECO non abilitata */
export const PRO_ERROR_INVALID_ATECO = 'ERR_INVALID_ATECO';

/** Codice errore per codice OTP INI-PEC errato o non confermato */
export const PRO_ERROR_PEC_OTP_WRONG = 'ERR_PEC_OTP_WRONG';

/** Codice errore per utilizzo dell'Albo soppresso ONB */
export const PRO_ERROR_OBSOLETE_ONB = 'ERR_OBSOLETE_REGISTER_ONB';

/** Codice errore per rivendicazione clinica senza Albo / con solo ORCID */
export const PRO_ERROR_ORCID_NOT_CLINICAL = 'ERR_ORCID_NOT_CLINICAL';

/** Codice errore per superamento del tetto massimo atleti Tier 2 */
export const PRO_ERROR_ATHLETE_CAP_EXCEEDED = 'ERR_ATHLETE_CAP_EXCEEDED';

/** Codice errore per codice IBAN SEPA non valido */
export const PRO_ERROR_INVALID_IBAN = 'ERR_INVALID_IBAN';

/** Codice errore per numero di polizza RC mancante o troppo breve */
export const PRO_ERROR_INSURANCE_REQUIRED = 'ERR_INSURANCE_REQUIRED';

// ============================================================================
// COSTANTI DI VALIDAZIONE INTERNE (REGOLA 02)
// ============================================================================

export const ITALIAN_VAT_LENGTH = 11;
export const VAT_PREFIX_IT = 'IT';
export const VAT_ALL_ZERO = '00000000000';
export const VAT_DIGITS_REGEX = /^\d{11}$/;
export const SDI_CODE_REGEX = /^[A-Z0-9]{7}$/;
export const EMAIL_BASIC_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ORCID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
export const SEPA_IBAN_REGEX = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/;
export const ATECO_FORMAT_REGEX = /^\d{2}\.\d{2}\.\d{2}$/;
export const MIN_ATHLETE_SLOTS_TIER2 = 1;
export const MIN_BUSINESS_NAME_LENGTH = 2;
export const MIN_POLICY_LENGTH = 5;
export const MIN_STRIPE_SESSION_LENGTH = 6;
export const PEC_CHALLENGE_ID_PREFIX = 'pec_chl_';
export const PEC_CHALLENGE_ID_SLICE = 8;
export const PRO_PROFILE_ID_PREFIX = 'pro_';
export const PRO_PROFILE_ID_SLICE = 8;
export const PRO_ONBOARDING_NETWORK_ERROR_MESSAGE =
  'Errore di rete durante la comunicazione con il servizio onboarding Pro.';
