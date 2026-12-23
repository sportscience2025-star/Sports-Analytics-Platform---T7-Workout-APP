/**
 * src/services/api/onboarding-client.ts
 * Client BFF Thin-Client per TASK-011 (FLOW-1A Consumer Onboarding, Codice Azienda Movely,
 * Age Gate >= 18, calcolo BMR Mifflin-St Jeor server-side SRV_BMR_CALC e triage PAR-Q+).
 *
 * Conforme a:
 * - ADR-01: Thin Client API Boundary (nessun calcolo BMR o triage direttamente nei componenti UI).
 * - ADR-02: Isolamento Silo 1 Consumer (silo1_consumer) e segregazione totale GDPR Art. 9 verso Movely HR.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo, nessun numero magico.
 */

import { SILO1_CONSUMER } from '../../types/tier';
import {
  API_BASE_PATH,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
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

// ============================================================================
// COSTANTI ENDPOINT, SOGLIE FISIOLOGICHE E CODICI ERRORE (REGOLA 02)
// ============================================================================

/** Endpoint REST B2C Consumer per registrazione anagrafica e Age Gate (Silo 1) */
export const ENDPOINT_REGISTER_B2C = `${API_BASE_PATH}/auth/register-b2c`;

/** Endpoint REST B2C Consumer per sottomissione PAR-Q+, manleva e calcolo SRV_BMR_CALC */
export const ENDPOINT_PARQ_WAIVER = `${API_BASE_PATH}/auth/parq-waiver`;

/** Endpoint REST isolato per verifica Codice Azienda Movely (zero payload clinici) */
export const ENDPOINT_MOVELY_COMPANY_CODE = `${API_BASE_PATH}/auth/movely-company-code`;

/** Eta minima legale per l'accesso autonomo Consumer B2C (anni compiuti) */
export const MIN_CONSUMER_AGE_YEARS = 18;

/** Eta massima accettabile per validazione anagrafica coerente */
export const MAX_CONSUMER_AGE_YEARS = 110;

/** Limiti antropometrici fisiologici per calcolo Mifflin-St Jeor */
export const MIN_HEIGHT_CM = 100;
export const MAX_HEIGHT_CM = 250;
export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 250;

/** Coefficienti canonici equazione metabolica Mifflin-St Jeor (SRV_BMR_CALC) */
export const BMR_WEIGHT_COEFF = 10;
export const BMR_HEIGHT_COEFF = 6.25;
export const BMR_AGE_COEFF = 5;
export const BMR_MALE_OFFSET = 5;
export const BMR_FEMALE_OFFSET = -161;
export const BMR_ROUNDING_FACTOR = 10;

/** Numero fisso di quesiti del questionario sanitario PAR-Q+ */
export const PARQ_EXPECTED_ANSWER_COUNT = 7;

/** Categoria di esercizio bloccata automaticamente dal Low-Impact Shield */
export const RESTRICTED_CATEGORY_AXIAL_HIGH_LOAD = 'AXIAL_HIGH_LOAD';

/** Regex canonica per validazione formato Codice Azienda Movely / T7 Corporate */
export const MOVELY_COMPANY_CODE_REGEX = /^(MOVELY|T7CORP)-[A-Z0-9]{4,12}$/;

/** Codici di errore normalizzati specifici di FLOW-1A */
export const ONBOARDING_ERROR_INVALID_AGE = 'ERR_INVALID_AGE';
export const ONBOARDING_ERROR_INVALID_COMPANY_CODE = 'ERR_INVALID_COMPANY_CODE';
export const ONBOARDING_ERROR_WAIVER_REQUIRED = 'ERR_WAIVER_REQUIRED';
export const ONBOARDING_ERROR_CONSENT_REQUIRED = 'ERR_CONSENT_REQUIRED';

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const EMAIL_BASIC_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHA256_HEX_LENGTH = 64;
const LOCAL_ATHLETE_ID_PREFIX = 'ath_';
const LOCAL_ATHLETE_ID_SLICE = 8;
const MOVELY_ORG_ID_PREFIX = 'mov_org_';
const MOVELY_ORG_NAME_MAP: Readonly<Record<string, string>> = Object.freeze({
  'MOVELY-ACME2026': 'ACME Welfare Italia S.r.l.',
  'MOVELY-WELFARE1': 'Movely Corporate Wellness Hub',
  'T7CORP-MILANO01': 'Gruppo Sportivo Aziendale Milano',
});

// ============================================================================
// TIPI E CONTRATTI DTO FLOW-1A
// ============================================================================

/** Sesso biologico usato esclusivamente per il calcolo metabolico server-side */
export type BiologicalSex = 'MALE' | 'FEMALE';

/** Tupla rigorosa delle 7 risposte booleane PAR-Q+ */
export type ParqAnswers = readonly [
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean
];

/** Aree articolari tracciabili nell'anamnesi pregressa Consumer */
export type JointPainArea =
  | 'knee'
  | 'lower_back'
  | 'shoulder'
  | 'hip'
  | 'ankle'
  | 'cervical'
  | 'wrist_elbow';

/** Esito clinico-precauzionale dello screening PAR-Q+ */
export type ParqTriageStatus = 'FULL_CLEARANCE' | 'MEDICAL_CAUTION';

/** Richiesta strettamente isolata per verifica Codice Azienda (zero dati sanitari GDPR Art. 9) */
export interface CompanyCodeValidationRequest {
  readonly companyCode: string;
}

/** Risposta di verifica bridge Movely Welfare */
export interface CompanyCodeValidationResponse {
  readonly valid: boolean;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly movelyBridgeEnabled: boolean;
  readonly guidedLandingMode: 'MOVELY_WELFARE_PHASE1';
  readonly hrClinicalPayloadShared: false;
}

/** Payload di registrazione iniziale Consumer Tier 1 */
export interface ConsumerRegistrationRequest {
  readonly email: string;
  readonly birthDate: string;
  readonly biologicalSex: BiologicalSex;
  readonly heightCm: number;
  readonly weightKg: number;
  readonly companyCode?: string;
  readonly turnstileToken?: string;
  readonly gdprArt6Accepted: boolean;
  readonly gdprArt9Accepted: boolean;
  readonly optInResearchWarehouse: boolean;
}

/** Risposta di avvenuta creazione profilo su Silo 1 Consumer */
export interface ConsumerRegistrationResponse {
  readonly status: 'success';
  readonly athleteId: string;
  readonly siloPartition: typeof SILO1_CONSUMER;
  readonly nextStep: 'PARQ_SCREENING';
  readonly movelyOrganizationId?: string;
}

/** Payload di invio questionario PAR-Q+, manleva digitale e parametri per SRV_BMR_CALC */
export interface ParqWaiverRequest {
  readonly athleteId: string;
  readonly answers: ParqAnswers;
  readonly waiverSigned: boolean;
  readonly clientTimestampUtc: string;
  readonly gdprArt6Accepted: boolean;
  readonly gdprArt9Accepted: boolean;
  readonly optInResearchWarehouse: boolean;
  readonly weightKg: number;
  readonly heightCm: number;
  readonly ageYears: number;
  readonly biologicalSex: BiologicalSex;
  readonly jointPainAreas: readonly JointPainArea[];
}

/** Esito finale dello screening PAR-Q+ con attivazione eventuale MEDICAL_CAUTION */
export interface ParqWaiverResponse {
  readonly triageStatus: ParqTriageStatus;
  readonly cautionMode: boolean;
  readonly lowImpactShieldActive: boolean;
  readonly restrictedCategories: readonly string[];
  readonly calculatedBmrKcal: number;
  readonly waiverHashSha256: string;
  readonly siloPartition: typeof SILO1_CONSUMER;
  readonly completedAtUtc: string;
}

/** Opzioni di configurazione per la factory createConsumerOnboardingClient */
export interface ConsumerOnboardingClientOptions {
  readonly useCloudBackend?: boolean | string;
  readonly apiBaseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/** Contratto asincrono del client onboarding Consumer (Cloud HTTP vs Local Dev Simulation) */
export interface ConsumerOnboardingClient {
  readonly executionSource: EngineExecutionSource;
  validateCompanyCode(
    companyCode: string
  ): Promise<EngineApiResponse<CompanyCodeValidationResponse>>;
  registerConsumer(
    request: ConsumerRegistrationRequest
  ): Promise<EngineApiResponse<ConsumerRegistrationResponse>>;
  submitParqWaiver(
    request: ParqWaiverRequest
  ): Promise<EngineApiResponse<ParqWaiverResponse>>;
}

// ============================================================================
// HELPER PURI DI VALIDAZIONE, ISOLAMENTO MOVELY E SRV_BMR_CALC
// ============================================================================

/**
 * Calcola l'eta esatta in anni compiuti da una data ISO YYYY-MM-DD, rifiutando date
 * inesistenti (es. 31 febbraio) o future rispetto alla data di riferimento.
 *
 * @param birthDateIso - Data di nascita in formato YYYY-MM-DD
 * @param referenceDate - Data di riferimento opzionale (default: data corrente)
 * @returns Eta in anni compiuti oppure null se la data non e valida o e futura
 */
export function calculateAgeYears(
  birthDateIso: string,
  referenceDate: Date = new Date()
): number | null {
  if (typeof birthDateIso !== 'string') {
    return null;
  }
  const match = ISO_DATE_REGEX.exec(birthDateIso.trim());
  if (!match) {
    return null;
  }

  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]);
  const birthDay = Number(match[3]);

  if (
    !Number.isInteger(birthYear) ||
    !Number.isInteger(birthMonth) ||
    !Number.isInteger(birthDay) ||
    birthMonth < 1 ||
    birthMonth > 12 ||
    birthDay < 1 ||
    birthDay > 31
  ) {
    return null;
  }

  // Verifica rigorosa calendario gregoriano (es. evita wrap automatico 30/02 -> 02/03)
  const utcCheck = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));
  if (
    utcCheck.getUTCFullYear() !== birthYear ||
    utcCheck.getUTCMonth() !== birthMonth - 1 ||
    utcCheck.getUTCDate() !== birthDay
  ) {
    return null;
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let age = refYear - birthYear;
  if (refMonth < birthMonth || (refMonth === birthMonth && refDay < birthDay)) {
    age -= 1;
  }

  if (age < 0 || age > MAX_CONSUMER_AGE_YEARS) {
    return null;
  }

  return age;
}

/**
 * Verifica il rispetto dell'Age Gate obbligatorio (>= 18 anni) per onboarding Consumer.
 *
 * @param birthDateIso - Data di nascita in formato YYYY-MM-DD
 * @param referenceDate - Data di riferimento opzionale
 * @returns true se l'eta compiuta e almeno 18 anni
 */
export function isAgeGateSatisfied(
  birthDateIso: string,
  referenceDate: Date = new Date()
): boolean {
  const age = calculateAgeYears(birthDateIso, referenceDate);
  return age !== null && age >= MIN_CONSUMER_AGE_YEARS;
}

/**
 * Calcola il metabolismo basale (BMR, kcal/die) con equazione Mifflin-St Jeor (SRV_BMR_CALC)
 * validando rigorosamente i limiti fisiologici e metrologici dei parametri in ingresso.
 *
 * @param weightKg - Massa corporea in kg [30..250]
 * @param heightCm - Statura in cm [100..250]
 * @param ageYears - Eta compiuta in anni [18..110]
 * @param biologicalSex - Sesso biologico ('MALE' o 'FEMALE')
 * @returns BMR arrotondato al primo decimale in kcal/giorno
 */
export function computeMifflinStJeorBmr(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  biologicalSex: BiologicalSex
): number {
  const isWeightValid =
    Number.isFinite(weightKg) && weightKg >= MIN_WEIGHT_KG && weightKg <= MAX_WEIGHT_KG;
  const isHeightValid =
    Number.isFinite(heightCm) && heightCm >= MIN_HEIGHT_CM && heightCm <= MAX_HEIGHT_CM;
  const isAgeValid =
    Number.isFinite(ageYears) &&
    ageYears >= MIN_CONSUMER_AGE_YEARS &&
    ageYears <= MAX_CONSUMER_AGE_YEARS;

  if (!isWeightValid || !isHeightValid || !isAgeValid) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Parametri antropometrici o anagrafici fuori dai limiti fisiologici per SRV_BMR_CALC.',
      retryable: false,
      endpoint: ENDPOINT_PARQ_WAIVER,
      details: { weightKg, heightCm, ageYears },
    });
  }

  const sexOffset = biologicalSex === 'MALE' ? BMR_MALE_OFFSET : BMR_FEMALE_OFFSET;
  const rawBmr =
    BMR_WEIGHT_COEFF * weightKg +
    BMR_HEIGHT_COEFF * heightCm -
    BMR_AGE_COEFF * ageYears +
    sexOffset;

  return Math.round(rawBmr * BMR_ROUNDING_FACTOR) / BMR_ROUNDING_FACTOR;
}

/**
 * Costruisce il payload strettamente isolato per la verifica del Codice Azienda Movely.
 * Garantisce strutturalmente (by construction) l'assenza di qualsiasi campo clinico,
 * anamnestico o PAR-Q+ nel traffico verso il tenant HR Movely.
 *
 * @param companyCode - Codice azienda inserito dall'utente
 * @returns Oggetto con la sola proprieta `companyCode` normalizzata in maiuscolo
 */
export function buildMovelyCompanyCodePayload(
  companyCode: string
): CompanyCodeValidationRequest {
  const normalizedCode = typeof companyCode === 'string' ? companyCode.trim().toUpperCase() : '';
  return { companyCode: normalizedCode };
}

/**
 * Calcola un digest esadecimale deterministico lungo 64 caratteri (256 bit) via WebCrypto SHA-256,
 * con fallback deterministico multipasso qualora `crypto.subtle` non sia disponibile in test/non-HTTPS.
 *
 * @param serializedPayload - Payload serializzato della manleva e delle risposte PAR-Q+
 * @returns Stringa esadecimale lowercase di esattamente 64 caratteri
 */
export async function computeAuditSha256Hex(serializedPayload: string): Promise<string> {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.subtle !== 'undefined' &&
    typeof TextEncoder !== 'undefined'
  ) {
    const encoded = new TextEncoder().encode(serializedPayload);
    const digestBuffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    const bytes = new Uint8Array(digestBuffer);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  // Fallback deterministico a 8 lane da 32 bit per garantire sempre un digest a 64 char hex
  const lanes = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  for (let i = 0; i < serializedPayload.length; i += 1) {
    const code = serializedPayload.charCodeAt(i);
    for (let laneIdx = 0; laneIdx < lanes.length; laneIdx += 1) {
      const mixed = Math.imul(lanes[laneIdx] ^ (code + i + laneIdx * 17), 0x01000193);
      lanes[laneIdx] = ((mixed << 13) | (mixed >>> 19)) >>> 0;
    }
  }
  return lanes.map((val) => val.toString(16).padStart(8, '0')).join('').slice(0, SHA256_HEX_LENGTH);
}

/**
 * Normalizza e valida il payload di richiesta HTTP con gestione timeout e mappatura ApiGatewayError.
 */
function resolveOrganizationName(normalizedCode: string): string {
  const mapped = MOVELY_ORG_NAME_MAP[normalizedCode];
  if (mapped) {
    return mapped;
  }
  const suffix = normalizedCode.split('-')[1] ?? 'PARTNER';
  return `Movely Partner ${suffix}`;
}

/**
 * Normalizza baseUrl ed endpoint garantendo un singolo slash di giunzione.
 */
function joinGatewayUrl(baseUrl: string, endpoint: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${cleanBase}${cleanEndpoint}`;
}

/**
 * Estrae eventuale codice errore o messaggio JSON da risposta non-2xx senza sollevare eccezioni.
 */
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
    // Ignora payload non JSON e usa messaggio di default del gateway
  }
  return fallback;
}

// ============================================================================
// IMPLEMENTAZIONI LOCAL SIMULATION & CLOUD HTTP
// ============================================================================

/**
 * Implementazione dev/offline isolata del client onboarding Consumer.
 * Replica fedelmente i controlli BFF server-side (Age Gate >= 18, formato Codice Azienda,
 * calcolo Mifflin-St Jeor, attivazione MEDICAL_CAUTION senza hard-block, audit SHA-256).
 */
export class LocalOnboardingSimulationClient implements ConsumerOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_LOCAL;

  /**
   * Valida il Codice Azienda Movely usando esclusivamente il payload isolato `{ companyCode }`.
   *
   * @param companyCode - Codice inserito dall'utente nel wizard
   * @returns Risposta envelope con identificativo organizzazione e `hrClinicalPayloadShared: false`
   */
  public async validateCompanyCode(
    companyCode: string
  ): Promise<EngineApiResponse<CompanyCodeValidationResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const isolatedPayload = buildMovelyCompanyCodePayload(companyCode);

    if (!MOVELY_COMPANY_CODE_REGEX.test(isolatedPayload.companyCode)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Codice Azienda non valido. Formato atteso: MOVELY-XXXX o T7CORP-XXXX.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_MOVELY_COMPANY_CODE,
        details: { internalCode: ONBOARDING_ERROR_INVALID_COMPANY_CODE },
      });
    }

    const organizationId = `${MOVELY_ORG_ID_PREFIX}${isolatedPayload.companyCode.toLowerCase()}`;
    return {
      data: {
        valid: true,
        organizationId,
        organizationName: resolveOrganizationName(isolatedPayload.companyCode),
        movelyBridgeEnabled: true,
        guidedLandingMode: 'MOVELY_WELFARE_PHASE1',
        hrClinicalPayloadShared: false,
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  /**
   * Registra un nuovo profilo Consumer Tier 1 applicando Age Gate >= 18 e consensi GDPR Art. 6/9.
   *
   * @param request - Payload anagrafico e antropometrico iniziale
   * @returns Risposta envelope con `athleteId` assegnato e partizione `silo1_consumer`
   */
  public async registerConsumer(
    request: ConsumerRegistrationRequest
  ): Promise<EngineApiResponse<ConsumerRegistrationResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    if (!EMAIL_BASIC_REGEX.test(request.email.trim())) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Inserire un indirizzo email valido.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_REGISTER_B2C,
      });
    }

    if (!isAgeGateSatisfied(request.birthDate)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'E richiesta la maggiore eta (>= 18 anni) per completare la registrazione.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_REGISTER_B2C,
        details: { internalCode: ONBOARDING_ERROR_INVALID_AGE },
      });
    }

    if (!request.gdprArt6Accepted || !request.gdprArt9Accepted) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'I consensi GDPR Art. 6 e Art. 9 sono obbligatori per procedere.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_REGISTER_B2C,
        details: { internalCode: ONBOARDING_ERROR_CONSENT_REQUIRED },
      });
    }

    let movelyOrganizationId: string | undefined;
    if (request.companyCode && request.companyCode.trim().length > 0) {
      const orgResult = await this.validateCompanyCode(request.companyCode);
      movelyOrganizationId = orgResult.data.organizationId;
    }

    const athleteId = `${LOCAL_ATHLETE_ID_PREFIX}${generateUuidV4().slice(0, LOCAL_ATHLETE_ID_SLICE)}`;

    return {
      data: {
        status: 'success',
        athleteId,
        siloPartition: SILO1_CONSUMER,
        nextStep: 'PARQ_SCREENING',
        ...(movelyOrganizationId ? { movelyOrganizationId } : {}),
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  /**
   * Valuta le 7 risposte PAR-Q+, calcola il BMR Mifflin-St Jeor e genera l'audit hash SHA-256.
   * Qualsiasi risposta positiva attiva `MEDICAL_CAUTION` (Low-Impact Shield) senza bloccare l'account.
   *
   * @param request - Questionario PAR-Q+, manleva firmata e parametri antropometrici
   * @returns Risposta envelope con triageStatus, BMR calcolato e SHA-256 della manleva
   */
  public async submitParqWaiver(
    request: ParqWaiverRequest
  ): Promise<EngineApiResponse<ParqWaiverResponse>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();

    if (!request.waiverSigned) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'La firma digitale della manleva (Clickwrap Liability Waiver) e obbligatoria.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PARQ_WAIVER,
        details: { internalCode: ONBOARDING_ERROR_WAIVER_REQUIRED },
      });
    }

    if (!request.gdprArt6Accepted || !request.gdprArt9Accepted) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'I consensi GDPR Art. 6 e Art. 9 sono obbligatori per l audit sanitario.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PARQ_WAIVER,
        details: { internalCode: ONBOARDING_ERROR_CONSENT_REQUIRED },
      });
    }

    if (request.answers.length !== PARQ_EXPECTED_ANSWER_COUNT) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Il questionario PAR-Q+ richiede esattamente 7 risposte booleane.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PARQ_WAIVER,
      });
    }

    const calculatedBmrKcal = computeMifflinStJeorBmr(
      request.weightKg,
      request.heightCm,
      request.ageYears,
      request.biologicalSex
    );

    const hasRedFlags = request.answers.some((answer) => answer === true);
    const triageStatus: ParqTriageStatus = hasRedFlags ? 'MEDICAL_CAUTION' : 'FULL_CLEARANCE';
    const restrictedCategories: readonly string[] = hasRedFlags
      ? [RESTRICTED_CATEGORY_AXIAL_HIGH_LOAD]
      : [];

    const serializedAudit = JSON.stringify({
      athleteId: request.athleteId,
      answers: request.answers,
      waiverSigned: request.waiverSigned,
      clientTimestampUtc: request.clientTimestampUtc,
      gdprArt6Accepted: request.gdprArt6Accepted,
      gdprArt9Accepted: request.gdprArt9Accepted,
      optInResearchWarehouse: request.optInResearchWarehouse,
    });
    const waiverHashSha256 = await computeAuditSha256Hex(serializedAudit);

    return {
      data: {
        triageStatus,
        cautionMode: hasRedFlags,
        lowImpactShieldActive: hasRedFlags,
        restrictedCategories,
        calculatedBmrKcal,
        waiverHashSha256,
        siloPartition: SILO1_CONSUMER,
        completedAtUtc: new Date().toISOString(),
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }
}

/**
 * Implementazione HTTP di produzione verso Cloud Run API Gateway per FLOW-1A.
 */
export class HttpOnboardingClient implements ConsumerOnboardingClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_CLOUD;

  private readonly baseUrl: string;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;

  /**
   * Inizializza il client HTTP di onboarding vincolato al Silo 1 Consumer.
   *
   * @param options - URL base del gateway, provider JWT, timeout e fetch iniettabile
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

  /**
   * Esegue una chiamata POST tipizzata con header di sicurezza e timeout controllato.
   */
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
      [HEADER_SILO_PARTITION]: SILO1_CONSUMER,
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
          message: `Timeout richiesta onboarding dopo ${this.timeoutMs}ms.`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Errore di rete durante la comunicazione con il servizio onboarding.',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  /**
   * Invia il solo Codice Azienda Movely (`{ companyCode }`) garantendo isolamento GDPR Art. 9.
   */
  public validateCompanyCode(
    companyCode: string
  ): Promise<EngineApiResponse<CompanyCodeValidationResponse>> {
    const isolatedPayload = buildMovelyCompanyCodePayload(companyCode);
    return this.postJson<CompanyCodeValidationRequest, CompanyCodeValidationResponse>(
      ENDPOINT_MOVELY_COMPANY_CODE,
      isolatedPayload
    );
  }

  /**
   * Inoltra la richiesta di registrazione Consumer B2C al gateway API.
   */
  public registerConsumer(
    request: ConsumerRegistrationRequest
  ): Promise<EngineApiResponse<ConsumerRegistrationResponse>> {
    return this.postJson<ConsumerRegistrationRequest, ConsumerRegistrationResponse>(
      ENDPOINT_REGISTER_B2C,
      request
    );
  }

  /**
   * Inoltra le risposte PAR-Q+ e la manleva digitale per valutazione server-side e SRV_BMR_CALC.
   */
  public submitParqWaiver(
    request: ParqWaiverRequest
  ): Promise<EngineApiResponse<ParqWaiverResponse>> {
    return this.postJson<ParqWaiverRequest, ParqWaiverResponse>(
      ENDPOINT_PARQ_WAIVER,
      request
    );
  }
}

/**
 * Factory deterministica del client Consumer Onboarding (Cloud HTTP in produzione, locale in dev).
 *
 * @param options - Override opzionali di configurazione e trasporto fetch
 * @returns Istanza conforme a ConsumerOnboardingClient
 */
export function createConsumerOnboardingClient(
  options: ConsumerOnboardingClientOptions = {}
): ConsumerOnboardingClient {
  const env = readApiEnvironment();
  const useCloud =
    options.useCloudBackend !== undefined
      ? options.useCloudBackend === true ||
        (typeof options.useCloudBackend === 'string' &&
          options.useCloudBackend.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED)
      : env.useCloudBackend;

  const resolvedBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();

  if (useCloud && resolvedBaseUrl.length > 0) {
    return new HttpOnboardingClient({
      baseUrl: resolvedBaseUrl,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new LocalOnboardingSimulationClient();
}
