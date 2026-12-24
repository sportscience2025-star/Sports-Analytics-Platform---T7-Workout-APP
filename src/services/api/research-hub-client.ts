/**
 * src/services/api/research-hub-client.ts
 * Client BFF Thin-Client per il modulo accademico Research Hub (M10 — TASK-038B, Silo 3 Research Warehouse).
 *
 * Responsabilità:
 * - Accesso strettamente riservato a `tier === 'tier3'`, `role === 'researcher'` e `siloPartition === 'silo3_research'`.
 * - Proiezione irreversibile HMAC-SHA256 verso `DeidentifiedResearchAthlete` con rimozione garantita di ogni PII.
 * - Gestione consenso granulare GDPR (`optInResearchWarehouse`, disabilitato di default = `false`) con revoca immediata.
 * - Query su coorti aggregate anonimizzate (`ResearchCohort`, `AnonymizedAthleteSeries`) e verifica k-anonymity.
 * - Registro audit immutabile (`AcademicAccessLogEntry`) per query, esportazioni e variazioni di consenso.
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 3 Research), GDPR Art. 9,
 * Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import type { Athlete, DeidentifiedResearchAthlete } from '../../types/athlete';
import { asKilograms } from '../../types/physics';
import {
  SILO1_CONSUMER,
  SILO3_RESEARCH,
  TIER_LEVEL_ELITE,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { generateUuidV4 } from '../../utils/uuid';
import { BaseBffClient, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  type EngineApiResponse,
} from './contracts';
import { nowMs } from './engine-adapter';

// ============================================================================
// COSTANTI DI ENDPOINT, SICUREZZA, ANONIMIZZAZIONE E K-ANONYMITY (REGOLA 02)
// ============================================================================

export const ENDPOINT_RESEARCH_COHORTS = `${API_BASE_PATH}/research/cohorts`;
export const ENDPOINT_RESEARCH_CONSENT = `${API_BASE_PATH}/research/consent`;
export const ENDPOINT_RESEARCH_AUDIT = `${API_BASE_PATH}/research/audit-log`;

export const ERR_RESEARCH_ROLE_REQUIRED = 'ERR_RESEARCH_ROLE_REQUIRED';
export const ERR_RESEARCH_SILO3_REQUIRED = 'ERR_RESEARCH_SILO3_REQUIRED';
export const ERR_RESEARCH_OPT_IN_REQUIRED = 'ERR_RESEARCH_OPT_IN_REQUIRED';
export const ERR_PII_LEAK_DETECTED = 'ERR_PII_LEAK_DETECTED';
export const ERR_RESEARCH_SUBJECT_NOT_FOUND = 'ERR_RESEARCH_SUBJECT_NOT_FOUND';

export const MIN_COHORT_K_ANONYMITY = 3;
export const DEFAULT_OPT_IN_RESEARCH_WAREHOUSE = false;
export const DEFAULT_HMAC_DOMAIN_SALT = 't7-silo3-hmac-sha256-v1';
export const PSEUDONYM_PREFIX = 'anon_';
export const PSEUDONYM_HEX_LENGTH = 24;
export const HMAC_BLOCK_SIZE_BYTES = 64;

export const PII_FORBIDDEN_KEYS: readonly string[] = Object.freeze([
  'name',
  'surname',
  'dateOfBirth',
  'teamId',
  'email',
  'phone',
  'fiscalCode',
  'id',
]);

const ROLE_RESEARCHER: UserRole = 'researcher';
const HMAC_INNER_PAD = 0x36;
const HMAC_OUTER_PAD = 0x5c;
const DECIMAL_ROUND_FACTOR = 100;
const HEX_PAD_LENGTH = 8;

const SHA256_K: readonly number[] = Object.freeze([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

// ============================================================================
// TIPI PUBBLICI DEL DOMINIO RESEARCH HUB
// ============================================================================

export type ResearchDiscipline =
  | 'football'
  | 'basketball'
  | 'volleyball'
  | 'athletics'
  | 'rugby'
  | 'all';

export type ResearchAgeBand = 'u18' | '18_23' | '24_29' | '30_plus' | 'all';

export type ResearchRoleGroup =
  | 'goalkeeper'
  | 'defender'
  | 'midfielder'
  | 'forward'
  | 'mixed'
  | 'all';

export type ConcreteResearchDiscipline = Exclude<ResearchDiscipline, 'all'>;
export type ConcreteResearchAgeBand = Exclude<ResearchAgeBand, 'all'>;
export type ConcreteResearchRoleGroup = Exclude<ResearchRoleGroup, 'all'>;

export interface ResearchAccessScope {
  readonly tier: TierLevel;
  readonly role: UserRole;
  readonly siloPartition: DataSiloPartition;
}

export interface ResearchCohortQueryParams extends ResearchAccessScope {
  readonly researcherActorId: string;
  readonly discipline?: ResearchDiscipline;
  readonly ageBand?: ResearchAgeBand;
  readonly roleGroup?: ResearchRoleGroup;
}

export interface AnonymizedAthleteSeries {
  readonly pseudonymId: string;
  readonly athlete: DeidentifiedResearchAthlete;
  readonly discipline: ConcreteResearchDiscipline;
  readonly ageBand: ConcreteResearchAgeBand;
  readonly roleGroup: ConcreteResearchRoleGroup;
  readonly meanPeakVelocityMs: number;
  readonly meanPeakPowerW: number;
  readonly acwrMean: number;
  readonly sessionsCount: number;
}

export interface ResearchCohort {
  readonly cohortId: string;
  readonly label: string;
  readonly discipline: ResearchDiscipline;
  readonly ageBand: ResearchAgeBand;
  readonly roleGroup: ResearchRoleGroup;
  readonly sampleSize: number;
  readonly kAnonymitySatisfied: boolean;
  readonly meanPeakVelocityMs: number;
  readonly meanPeakPowerW: number;
  readonly meanAcwr: number;
  readonly series: readonly AnonymizedAthleteSeries[];
}

export type GdprConsentLastAction = 'DEFAULT_DISABLED' | 'GRANTED' | 'REVOKED';

export interface GdprConsentRecord {
  readonly subjectKey: string;
  readonly displayLabel: string;
  readonly discipline: ConcreteResearchDiscipline;
  readonly ageBand: ConcreteResearchAgeBand;
  readonly roleGroup: ConcreteResearchRoleGroup;
  readonly optInResearchWarehouse: boolean;
  readonly updatedAt: string;
  readonly lastAction: GdprConsentLastAction;
}

export type AcademicAccessAction =
  | 'COHORT_QUERY'
  | 'SERIES_EXPORT'
  | 'CONSENT_GRANTED'
  | 'CONSENT_REVOKED';

export interface AcademicAccessLogEntry {
  readonly logId: string;
  readonly timestamp: string;
  readonly actorRole: UserRole;
  readonly action: AcademicAccessAction;
  readonly summary: string;
  readonly recordCount: number;
  readonly piiVerifiedZero: true;
}

export interface CohortQueryResponse {
  readonly cohort: ResearchCohort;
  readonly auditEntry: AcademicAccessLogEntry;
}

export interface ConsentUpdateResponse {
  readonly record: GdprConsentRecord;
  readonly auditEntry: AcademicAccessLogEntry;
}

export interface UpdateOptInConsentParams extends ResearchAccessScope {
  readonly subjectKey: string;
  readonly optInResearchWarehouse: boolean;
}

export interface RecordSeriesExportParams extends ResearchAccessScope {
  readonly format: 'csv' | 'xlsx';
  readonly recordCount: number;
  readonly cohortLabel: string;
}

interface ResearchSourceSubject {
  readonly subjectKey: string;
  readonly displayLabel: string;
  readonly athlete: Athlete;
  readonly discipline: ConcreteResearchDiscipline;
  readonly ageBand: ConcreteResearchAgeBand;
  readonly roleGroup: ConcreteResearchRoleGroup;
  readonly meanPeakVelocityMs: number;
  readonly meanPeakPowerW: number;
  readonly acwrMean: number;
  readonly sessionsCount: number;
  readonly updatedAt: string;
  readonly lastAction: GdprConsentLastAction;
}

// ============================================================================
// ETICHETTE UMANE IN ITALIANO PER FILTRI E TABELLE (REGOLA 11)
// ============================================================================

export const DISCIPLINE_LABELS: Readonly<Record<ResearchDiscipline, string>> = Object.freeze({
  all: 'Tutte le discipline',
  football: 'Calcio',
  basketball: 'Pallacanestro',
  volleyball: 'Pallavolo',
  athletics: 'Atletica leggera',
  rugby: 'Rugby',
});

export const AGE_BAND_LABELS: Readonly<Record<ResearchAgeBand, string>> = Object.freeze({
  all: 'Tutte le fasce d’età',
  u18: 'Under 18',
  '18_23': '18–23 anni',
  '24_29': '24–29 anni',
  '30_plus': '30+ anni',
});

export const ROLE_GROUP_LABELS: Readonly<Record<ResearchRoleGroup, string>> = Object.freeze({
  all: 'Tutti i ruoli',
  goalkeeper: 'Portiere',
  defender: 'Difensore',
  midfielder: 'Centrocampista',
  forward: 'Attaccante',
  mixed: 'Profilo misto',
});

export const AVAILABILITY_LABELS_IT: Readonly<Record<Athlete['availabilityStatus'], string>> =
  Object.freeze({
    fit: 'Disponibile',
    caution: 'Attenzione',
    rehab: 'In riabilitazione',
    injured: 'Infortunato',
  });

export const CONSENT_ACTION_LABELS_IT: Readonly<Record<GdprConsentLastAction, string>> =
  Object.freeze({
    DEFAULT_DISABLED: 'Escluso per impostazione predefinita',
    GRANTED: 'Consenso attivo',
    REVOKED: 'Consenso revocato',
  });

// ============================================================================
// PRIMITIVA CRITTOGRAFICA PURA HMAC-SHA256 (BROWSER + NODE, ZERO DIPENDENZE)
// ============================================================================

/** Converte una stringa UTF-8 in array di byte. */
function encodeUtf8(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      code = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      i += 1;
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

/** Rotazione circolare a destra su interi a 32 bit. */
function rotateRight(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/** Calcola il digest SHA-256 grezzo (32 byte) secondo FIPS 180-4. */
function sha256Bytes(message: Uint8Array): Uint8Array {
  const bitLen = message.length * 8;
  const paddedLen = Math.ceil((message.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(message);
  padded[message.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotateRight(w[i - 15], 7) ^ rotateRight(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotateRight(w[i - 2], 17) ^ rotateRight(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  const state = [h0, h1, h2, h3, h4, h5, h6, h7];
  for (let i = 0; i < state.length; i += 1) {
    outView.setUint32(i * 4, state[i], false);
  }
  return out;
}

/** Calcola HMAC-SHA256 puro in TypeScript (RFC 2104) e restituisce la stringa esadecimale. */
function hmacSha256Hex(keyText: string, messageText: string): string {
  const rawKey = encodeUtf8(keyText);
  const blockKey = new Uint8Array(HMAC_BLOCK_SIZE_BYTES);
  if (rawKey.length > HMAC_BLOCK_SIZE_BYTES) {
    blockKey.set(sha256Bytes(rawKey));
  } else {
    blockKey.set(rawKey);
  }

  const message = encodeUtf8(messageText);
  const innerInput = new Uint8Array(HMAC_BLOCK_SIZE_BYTES + message.length);
  for (let i = 0; i < HMAC_BLOCK_SIZE_BYTES; i += 1) {
    innerInput[i] = blockKey[i] ^ HMAC_INNER_PAD;
  }
  innerInput.set(message, HMAC_BLOCK_SIZE_BYTES);
  const innerHash = sha256Bytes(innerInput);

  const outerInput = new Uint8Array(HMAC_BLOCK_SIZE_BYTES + innerHash.length);
  for (let i = 0; i < HMAC_BLOCK_SIZE_BYTES; i += 1) {
    outerInput[i] = blockKey[i] ^ HMAC_OUTER_PAD;
  }
  outerInput.set(innerHash, HMAC_BLOCK_SIZE_BYTES);
  const digest = sha256Bytes(outerInput);

  let hex = '';
  for (let i = 0; i < digest.length; i += 4) {
    const word =
      ((digest[i] << 24) | (digest[i + 1] << 16) | (digest[i + 2] << 8) | digest[i + 3]) >>> 0;
    hex += word.toString(16).padStart(HEX_PAD_LENGTH, '0');
  }
  return hex;
}

/** Arrotonda un valore numerico a due decimali. */
function roundTwoDecimals(value: number): number {
  return Math.round(value * DECIMAL_ROUND_FACTOR) / DECIMAL_ROUND_FACTOR;
}

// ============================================================================
// FUNZIONI PURE DI GUARDIA RBAC, PSEUDONIMIZZAZIONE E VERIFICA ZERO-PII
// ============================================================================

/**
 * Deriva uno pseudonimo irreversibile mediante HMAC-SHA256.
 * Nessuna porzione dell'identificativo sorgente o di dati anagrafici è presente nell'output.
 * @param sourceAthleteId Identificativo interno dell'atleta sorgente
 * @param salt Chiave crittografica opzionale per il dominio ricerca
 * @returns Identificativo pseudonimizzato deterministico prefissato con `anon_`
 */
export function deriveIrreversiblePseudonym(
  sourceAthleteId: string,
  salt: string = DEFAULT_HMAC_DOMAIN_SALT
): string {
  const digest = hmacSha256Hex(salt, sourceAthleteId.trim());
  return `${PSEUDONYM_PREFIX}${digest.slice(0, PSEUDONYM_HEX_LENGTH)}`;
}

/**
 * Verifica ricorsivamente che un payload anonimizzato non contenga chiavi PII vietate.
 * Solleva `ApiGatewayError` (HTTP 403, `ERR_PII_LEAK_DETECTED`) in caso di violazione.
 * @param record Oggetto o struttura annidata destinata all'archivio di ricerca
 */
export function assertNoPiiInDeidentifiedPayload(record: unknown): void {
  const seen = new WeakSet<object>();

  const inspect = (value: unknown, path: string): void => {
    if (value === null || typeof value !== 'object') {
      return;
    }
    if (seen.has(value)) {
      return;
    }
    seen.add(value);

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        inspect(value[i], `${path}[${i}]`);
      }
      return;
    }

    const entries = Object.entries(value as Record<string, unknown>);
    for (const [key, nestedValue] of entries) {
      if (PII_FORBIDDEN_KEYS.includes(key)) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_FORBIDDEN,
          status: HTTP_STATUS_FORBIDDEN,
          message: `Violazione isolamento privacy: chiave identificativa '${key}' rilevata in ${path}.`,
          retryable: false,
          details: { errorCode: ERR_PII_LEAK_DETECTED, forbiddenKey: key, path },
        });
      }
      inspect(nestedValue, `${path}.${key}`);
    }
  };

  inspect(record, 'root');
}

/**
 * Verifica in modo rigoroso che il chiamante sia un ricercatore accreditato su piano Enterprise e archivio ricerca.
 * @param params Contesto tier, ruolo e partizione dati
 */
export function assertResearchWarehouseAccess(params: ResearchAccessScope): void {
  if (params.tier !== TIER_LEVEL_ELITE || params.role !== ROLE_RESEARCHER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Accesso riservato esclusivamente al ruolo ricercatore accreditato sul piano Enterprise.',
      retryable: false,
      details: { errorCode: ERR_RESEARCH_ROLE_REQUIRED, tier: params.tier, role: params.role },
    });
  }
  if (params.siloPartition !== SILO3_RESEARCH) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Le interrogazioni aggregate sono consentite solo sull’archivio di ricerca anonimizzato.',
      retryable: false,
      details: { errorCode: ERR_RESEARCH_SILO3_REQUIRED, siloPartition: params.siloPartition },
    });
  }
}

/**
 * Proietta un profilo atleta operativo nella struttura anonimizzata `DeidentifiedResearchAthlete`.
 * Rifiuta categoricamente profili privi di consenso esplicito `optInResearchWarehouse === true`.
 * @param athlete Record atleta operativo sorgente
 * @param salt Chiave crittografica opzionale per HMAC-SHA256
 * @returns Proiezione irreversibile priva di PII e validata da `assertNoPiiInDeidentifiedPayload`
 */
export function projectDeidentifiedAthlete(
  athlete: Athlete,
  salt: string = DEFAULT_HMAC_DOMAIN_SALT
): DeidentifiedResearchAthlete {
  if (athlete.optInResearchWarehouse !== true) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Consenso esplicito GDPR non attivo: il profilo è escluso dall’archivio di ricerca.',
      retryable: false,
      details: { errorCode: ERR_RESEARCH_OPT_IN_REQUIRED },
    });
  }

  const deidentified: DeidentifiedResearchAthlete = {
    pseudonymId: deriveIrreversiblePseudonym(athlete.id, salt),
    siloPartition: 'silo3_research',
    sensitivityClass: athlete.sensitivityClass,
    tacticalRole: athlete.tacticalRole,
    dualRole: athlete.dualRole,
    availabilityStatus: athlete.availabilityStatus,
    currentRtpPhase: athlete.currentRtpPhase,
    heightCm: athlete.heightCm,
    currentWeightKg: athlete.currentWeightKg,
    bodyMassHistory: athlete.bodyMassHistory,
    baselineMetrics: athlete.baselineMetrics,
    optInResearchWarehouse: true,
  };

  assertNoPiiInDeidentifiedPayload(deidentified);
  return deidentified;
}

/**
 * Crea un nuovo record di consenso GDPR con `optInResearchWarehouse` disattivato per impostazione predefinita.
 * @param params Dati di classificazione aggregata del profilo
 * @returns Record `GdprConsentRecord` conforme al principio di opt-in esplicito
 */
export function createDefaultConsentRecord(params: {
  readonly subjectKey: string;
  readonly displayLabel: string;
  readonly discipline: ConcreteResearchDiscipline;
  readonly ageBand: ConcreteResearchAgeBand;
  readonly roleGroup: ConcreteResearchRoleGroup;
  readonly updatedAt?: string;
}): GdprConsentRecord {
  return {
    subjectKey: params.subjectKey,
    displayLabel: params.displayLabel,
    discipline: params.discipline,
    ageBand: params.ageBand,
    roleGroup: params.roleGroup,
    optInResearchWarehouse: DEFAULT_OPT_IN_RESEARCH_WAREHOUSE,
    updatedAt: params.updatedAt ?? new Date().toISOString(),
    lastAction: 'DEFAULT_DISABLED',
  };
}

// ============================================================================
// DATASET INIZIALE DI SIMULAZIONE (5 CONSENSI ATTIVI + 3 DISATTIVATI DEFAULT)
// ============================================================================

function createInitialSubjects(): ResearchSourceSubject[] {
  const mkAthlete = (
    id: string,
    name: string,
    surname: string,
    dateOfBirth: string,
    tacticalRole: Athlete['tacticalRole'],
    availabilityStatus: Athlete['availabilityStatus'],
    weightKg: number,
    heightCm: number,
    optIn: boolean
  ): Athlete => ({
    id,
    name,
    surname,
    dateOfBirth,
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO1_CONSUMER,
    sensitivityClass: 'STANDARD',
    tacticalRole,
    availabilityStatus,
    heightCm,
    currentWeightKg: asKilograms(weightKg),
    teamId: 'club-source-internal-01',
    optInResearchWarehouse: optIn,
  });

  return [
    {
      subjectKey: 'subj_01',
      displayLabel: 'Profilo di studio A (Calcio)',
      athlete: mkAthlete('ath-internal-101', 'Marco', 'Rossi', '2001-04-12', 'central_midfielder', 'fit', 74.5, 181, true),
      discipline: 'football',
      ageBand: '24_29',
      roleGroup: 'midfielder',
      meanPeakVelocityMs: 0.94,
      meanPeakPowerW: 920,
      acwrMean: 1.06,
      sessionsCount: 42,
      updatedAt: '2026-11-18T09:15:00.000Z',
      lastAction: 'GRANTED',
    },
    {
      subjectKey: 'subj_02',
      displayLabel: 'Profilo di studio B (Calcio)',
      athlete: mkAthlete('ath-internal-102', 'Luca', 'Bianchi', '2004-08-22', 'striker', 'fit', 78.2, 184, true),
      discipline: 'football',
      ageBand: '18_23',
      roleGroup: 'forward',
      meanPeakVelocityMs: 1.02,
      meanPeakPowerW: 1015,
      acwrMean: 1.12,
      sessionsCount: 38,
      updatedAt: '2026-11-20T14:30:00.000Z',
      lastAction: 'GRANTED',
    },
    {
      subjectKey: 'subj_03',
      displayLabel: 'Profilo di studio C (Calcio)',
      athlete: mkAthlete('ath-internal-103', 'Davide', 'Verdi', '1999-02-05', 'center_back', 'caution', 81.0, 187, true),
      discipline: 'football',
      ageBand: '24_29',
      roleGroup: 'defender',
      meanPeakVelocityMs: 0.88,
      meanPeakPowerW: 965,
      acwrMean: 1.24,
      sessionsCount: 45,
      updatedAt: '2026-11-22T11:00:00.000Z',
      lastAction: 'GRANTED',
    },
    {
      subjectKey: 'subj_04',
      displayLabel: 'Profilo di studio D (Pallacanestro)',
      athlete: mkAthlete('ath-internal-104', 'Giulia', 'Conti', '2002-11-09', 'winger', 'fit', 71.8, 182, true),
      discipline: 'basketball',
      ageBand: '24_29',
      roleGroup: 'forward',
      meanPeakVelocityMs: 1.05,
      meanPeakPowerW: 880,
      acwrMean: 0.98,
      sessionsCount: 34,
      updatedAt: '2026-12-01T16:10:00.000Z',
      lastAction: 'GRANTED',
    },
    {
      subjectKey: 'subj_05',
      displayLabel: 'Profilo di studio E (Atletica)',
      athlete: mkAthlete('ath-internal-105', 'Elena', 'Ferrari', '2005-06-19', 'generic_athlete', 'fit', 62.4, 172, true),
      discipline: 'athletics',
      ageBand: '18_23',
      roleGroup: 'mixed',
      meanPeakVelocityMs: 1.18,
      meanPeakPowerW: 1120,
      acwrMean: 1.02,
      sessionsCount: 29,
      updatedAt: '2026-12-04T08:45:00.000Z',
      lastAction: 'GRANTED',
    },
    {
      subjectKey: 'subj_06',
      displayLabel: 'Profilo di studio F (Calcio)',
      athlete: mkAthlete('ath-internal-106', 'Matteo', 'Galli', '2008-03-14', 'defensive_midfielder', 'fit', 69.0, 178, DEFAULT_OPT_IN_RESEARCH_WAREHOUSE),
      discipline: 'football',
      ageBand: 'u18',
      roleGroup: 'midfielder',
      meanPeakVelocityMs: 0.91,
      meanPeakPowerW: 830,
      acwrMean: 1.01,
      sessionsCount: 19,
      updatedAt: '2026-12-06T10:00:00.000Z',
      lastAction: 'DEFAULT_DISABLED',
    },
    {
      subjectKey: 'subj_07',
      displayLabel: 'Profilo di studio G (Pallavolo)',
      athlete: mkAthlete('ath-internal-107', 'Sofia', 'Moretti', '1994-09-28', 'center_back', 'rehab', 70.6, 186, DEFAULT_OPT_IN_RESEARCH_WAREHOUSE),
      discipline: 'volleyball',
      ageBand: '30_plus',
      roleGroup: 'defender',
      meanPeakVelocityMs: 0.85,
      meanPeakPowerW: 790,
      acwrMean: 0.89,
      sessionsCount: 24,
      updatedAt: '2026-12-07T15:20:00.000Z',
      lastAction: 'DEFAULT_DISABLED',
    },
    {
      subjectKey: 'subj_08',
      displayLabel: 'Profilo di studio H (Rugby)',
      athlete: mkAthlete('ath-internal-108', 'Andrea', 'Lombardi', '1998-01-30', 'full_back', 'fit', 94.5, 191, DEFAULT_OPT_IN_RESEARCH_WAREHOUSE),
      discipline: 'rugby',
      ageBand: '24_29',
      roleGroup: 'defender',
      meanPeakVelocityMs: 0.82,
      meanPeakPowerW: 1185,
      acwrMean: 1.15,
      sessionsCount: 31,
      updatedAt: '2026-12-08T12:00:00.000Z',
      lastAction: 'DEFAULT_DISABLED',
    },
  ];
}

// ============================================================================
// CLASSE CLIENT BFF RESEARCH HUB (M10 — SILO 3 RESEARCH WAREHOUSE)
// ============================================================================

/**
 * Client Thin-Client per interrogazioni aggregate anonimizzate e gestione consensi GDPR.
 */
export class ResearchHubClient extends BaseBffClient {
  private subjects: ResearchSourceSubject[];
  private readonly accessLogs: AcademicAccessLogEntry[];
  private readonly hmacSalt: string;

  /**
   * Inizializza il client Research Hub vincolato di default all'archivio di ricerca anonimizzato.
   * @param options Opzioni BFF opzionali (`fetchFn`, `baseUrl`, `cloudEnabled`, ecc.)
   */
  constructor(options: BaseBffClientOptions & { readonly hmacSalt?: string } = {}) {
    super({
      ...options,
      defaultSiloPartition: options.defaultSiloPartition ?? SILO3_RESEARCH,
    });
    this.hmacSalt = options.hmacSalt ?? DEFAULT_HMAC_DOMAIN_SALT;
    this.subjects = createInitialSubjects();
    this.accessLogs = [];
  }

  /**
   * Interroga la coorte aggregata restituendo solo profili anonimizzati con consenso GDPR attivo.
   * Ogni interrogazione viene tracciata in modo immutabile nel registro di accesso accademico.
   * @param params Parametri di autorizzazione e filtri di coorte
   * @returns Coorte anonimizzata `ResearchCohort` e voce audit `AcademicAccessLogEntry`
   */
  public async queryCohorts(
    params: ResearchCohortQueryParams
  ): Promise<EngineApiResponse<CohortQueryResponse>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertResearchWarehouseAccess(params);

    const discipline: ResearchDiscipline = params.discipline ?? 'all';
    const ageBand: ResearchAgeBand = params.ageBand ?? 'all';
    const roleGroup: ResearchRoleGroup = params.roleGroup ?? 'all';

    if (this.shouldUseCloud()) {
      const qs = new URLSearchParams({ discipline, ageBand, roleGroup }).toString();
      return this.getJson<CohortQueryResponse>(`${ENDPOINT_RESEARCH_COHORTS}?${qs}`, {
        siloPartition: params.siloPartition,
        requestId,
      });
    }

    const series: AnonymizedAthleteSeries[] = [];
    for (const subject of this.subjects) {
      if (subject.athlete.optInResearchWarehouse !== true) {
        continue;
      }
      if (discipline !== 'all' && subject.discipline !== discipline) {
        continue;
      }
      if (ageBand !== 'all' && subject.ageBand !== ageBand) {
        continue;
      }
      if (roleGroup !== 'all' && subject.roleGroup !== roleGroup) {
        continue;
      }

      const projected = projectDeidentifiedAthlete(subject.athlete, this.hmacSalt);
      series.push({
        pseudonymId: projected.pseudonymId,
        athlete: projected,
        discipline: subject.discipline,
        ageBand: subject.ageBand,
        roleGroup: subject.roleGroup,
        meanPeakVelocityMs: subject.meanPeakVelocityMs,
        meanPeakPowerW: subject.meanPeakPowerW,
        acwrMean: subject.acwrMean,
        sessionsCount: subject.sessionsCount,
      });
    }

    const sampleSize = series.length;
    const meanPeakVelocityMs =
      sampleSize > 0
        ? roundTwoDecimals(series.reduce((sum, item) => sum + item.meanPeakVelocityMs, 0) / sampleSize)
        : 0;
    const meanPeakPowerW =
      sampleSize > 0
        ? roundTwoDecimals(series.reduce((sum, item) => sum + item.meanPeakPowerW, 0) / sampleSize)
        : 0;
    const meanAcwr =
      sampleSize > 0
        ? roundTwoDecimals(series.reduce((sum, item) => sum + item.acwrMean, 0) / sampleSize)
        : 0;

    const cohortLabel = `${DISCIPLINE_LABELS[discipline]} · ${AGE_BAND_LABELS[ageBand]} · ${ROLE_GROUP_LABELS[roleGroup]}`;
    const cohort: ResearchCohort = {
      cohortId: `cohort_${discipline}_${ageBand}_${roleGroup}`,
      label: cohortLabel,
      discipline,
      ageBand,
      roleGroup,
      sampleSize,
      kAnonymitySatisfied: sampleSize >= MIN_COHORT_K_ANONYMITY,
      meanPeakVelocityMs,
      meanPeakPowerW,
      meanAcwr,
      series,
    };

    const auditEntry = this.appendAuditLog({
      actorRole: params.role,
      action: 'COHORT_QUERY',
      summary: `Interrogazione coorte: ${cohortLabel}`,
      recordCount: sampleSize,
    });

    return this.buildLocalResponse({ cohort, auditEntry }, startedAtMs, requestId);
  }

  /**
   * Restituisce l'elenco dei record di consenso GDPR senza esporre dati anagrafici identificativi.
   * @param params Contesto di autorizzazione ricercatore
   * @returns Elenco immutabile di `GdprConsentRecord`
   */
  public async listConsentRecords(
    params: ResearchAccessScope
  ): Promise<EngineApiResponse<readonly GdprConsentRecord[]>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertResearchWarehouseAccess(params);

    if (this.shouldUseCloud()) {
      return this.getJson<readonly GdprConsentRecord[]>(ENDPOINT_RESEARCH_CONSENT, {
        siloPartition: params.siloPartition,
        requestId,
      });
    }

    const records: GdprConsentRecord[] = this.subjects.map((subject) => ({
      subjectKey: subject.subjectKey,
      displayLabel: subject.displayLabel,
      discipline: subject.discipline,
      ageBand: subject.ageBand,
      roleGroup: subject.roleGroup,
      optInResearchWarehouse: subject.athlete.optInResearchWarehouse,
      updatedAt: subject.updatedAt,
      lastAction: subject.lastAction,
    }));

    return this.buildLocalResponse(Object.freeze(records), startedAtMs, requestId);
  }

  /**
   * Attiva esplicitamente o revoca immediatamente il consenso GDPR di inclusione nell'archivio ricerca.
   * @param params Chiave soggetto e nuovo stato booleano di consenso
   * @returns Record aggiornato e voce immutabile di registro accessi
   */
  public async updateOptInConsent(
    params: UpdateOptInConsentParams
  ): Promise<EngineApiResponse<ConsentUpdateResponse>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertResearchWarehouseAccess(params);

    if (this.shouldUseCloud()) {
      return this.postJson<UpdateOptInConsentParams, ConsentUpdateResponse>(
        ENDPOINT_RESEARCH_CONSENT,
        params,
        { siloPartition: params.siloPartition, requestId }
      );
    }

    const targetIndex = this.subjects.findIndex((item) => item.subjectKey === params.subjectKey);
    if (targetIndex < 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Profilo di consenso non trovato.',
        retryable: false,
        details: { errorCode: ERR_RESEARCH_SUBJECT_NOT_FOUND },
      });
    }

    const current = this.subjects[targetIndex];
    const timestamp = new Date().toISOString();
    const lastAction: GdprConsentLastAction = params.optInResearchWarehouse ? 'GRANTED' : 'REVOKED';

    const updatedSubject: ResearchSourceSubject = {
      ...current,
      athlete: {
        ...current.athlete,
        optInResearchWarehouse: params.optInResearchWarehouse,
      },
      updatedAt: timestamp,
      lastAction,
    };

    const nextSubjects = [...this.subjects];
    nextSubjects[targetIndex] = updatedSubject;
    this.subjects = nextSubjects;

    const record: GdprConsentRecord = {
      subjectKey: updatedSubject.subjectKey,
      displayLabel: updatedSubject.displayLabel,
      discipline: updatedSubject.discipline,
      ageBand: updatedSubject.ageBand,
      roleGroup: updatedSubject.roleGroup,
      optInResearchWarehouse: updatedSubject.athlete.optInResearchWarehouse,
      updatedAt: timestamp,
      lastAction,
    };

    const auditEntry = this.appendAuditLog({
      actorRole: params.role,
      action: params.optInResearchWarehouse ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED',
      summary: params.optInResearchWarehouse
        ? `Consenso GDPR attivato per ${updatedSubject.displayLabel}`
        : `Consenso GDPR revocato per ${updatedSubject.displayLabel}`,
      recordCount: 1,
    });

    return this.buildLocalResponse({ record, auditEntry }, startedAtMs, requestId);
  }

  /**
   * Restituisce il registro cronologico immutabile delle interrogazioni, esportazioni e revoche.
   * @param params Contesto di autorizzazione ricercatore
   * @returns Lista ordinata dal più recente
   */
  public async listAccessLogs(
    params: ResearchAccessScope
  ): Promise<EngineApiResponse<readonly AcademicAccessLogEntry[]>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertResearchWarehouseAccess(params);

    if (this.shouldUseCloud()) {
      return this.getJson<readonly AcademicAccessLogEntry[]>(ENDPOINT_RESEARCH_AUDIT, {
        siloPartition: params.siloPartition,
        requestId,
      });
    }

    return this.buildLocalResponse(Object.freeze([...this.accessLogs]), startedAtMs, requestId);
  }

  /**
   * Registra nell'audit log un'operazione di esportazione di serie aggregate prive di PII.
   * @param params Formato esportato, conteggio record e label coorte
   * @returns Voce audit registrata
   */
  public async recordSeriesExport(
    params: RecordSeriesExportParams
  ): Promise<EngineApiResponse<AcademicAccessLogEntry>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    assertResearchWarehouseAccess(params);

    const entry = this.appendAuditLog({
      actorRole: params.role,
      action: 'SERIES_EXPORT',
      summary: `Esportazione ${params.format.toUpperCase()} serie aggregate (${params.cohortLabel})`,
      recordCount: params.recordCount,
    });

    return this.buildLocalResponse(entry, startedAtMs, requestId);
  }

  /**
   * Converte una coorte anonimizzata in righe tabellari prive di PII pronte per CSV/Excel.
   * @param cohort Coorte restituita da `queryCohorts`
   * @returns Righe pronte per `UnifiedExportService`
   */
  public buildExportRows(cohort: ResearchCohort): readonly (readonly (string | number)[])[] {
    return cohort.series.map((item) => {
      assertNoPiiInDeidentifiedPayload(item.athlete);
      return [
        item.pseudonymId,
        DISCIPLINE_LABELS[item.discipline],
        AGE_BAND_LABELS[item.ageBand],
        ROLE_GROUP_LABELS[item.roleGroup],
        AVAILABILITY_LABELS_IT[item.athlete.availabilityStatus],
        item.athlete.currentWeightKg !== undefined ? Number(item.athlete.currentWeightKg) : '-',
        item.meanPeakVelocityMs,
        item.meanPeakPowerW,
        item.acwrMean,
        item.sessionsCount,
      ];
    });
  }

  /** Aggiunge una voce immutabile in testa al registro di accesso accademico. */
  private appendAuditLog(params: {
    readonly actorRole: UserRole;
    readonly action: AcademicAccessAction;
    readonly summary: string;
    readonly recordCount: number;
  }): AcademicAccessLogEntry {
    const entry: AcademicAccessLogEntry = Object.freeze({
      logId: generateUuidV4(),
      timestamp: new Date().toISOString(),
      actorRole: params.actorRole,
      action: params.action,
      summary: params.summary,
      recordCount: params.recordCount,
      piiVerifiedZero: true,
    });
    this.accessLogs.unshift(entry);
    return entry;
  }
}

export const researchHubClient = new ResearchHubClient();
