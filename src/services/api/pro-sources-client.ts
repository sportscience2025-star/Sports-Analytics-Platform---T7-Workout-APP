/**
 * src/services/api/pro-sources-client.ts
 * Client Thin-Client per TASK-031 (FLOW-5B #11):
 * - Recupero Schede Tecniche di Sintesi copyright-safe (GET /api/v1/pro/sources/summaries/:paperId)
 * - Invio segnalazioni DOI/PMID e tesi/ricerche inedite alla Commissione Scientifica T7
 *   (POST /api/v1/pro/sources/contribute) con fallback offline su SyncQueueService.
 *
 * Vincoli architetturali:
 * - Riservato ai piani Professionista e Club Elite (HTTP 403 su piano Base).
 * - ZERO chiamate dirette dal browser a Crossref/PubMed (solo via API Gateway / SyncQueue).
 * - NO AI, NO RAG in Piano Professionista.
 * - Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti in MAIUSCOLO), Regola 11.
 */

import { scientificSources } from '../../data/sources';
import type { ScientificSourceRecord } from '../../types/sources';
import {
  SILO1_PRO,
  TIER_LEVEL_CONSUMER,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import {
  SyncQueueService,
  syncQueueService,
} from '../storage/sync-queue';
import { readApiEnvironment } from './api-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_LOCAL,
  type EngineApiResponse,
} from './contracts';

const DEFAULT_API_TIMEOUT_MS = 10000;

// ============================================================================
// COSTANTI DI CONFIGURAZIONE E VALIDAZIONE (REGOLA 02)
// ============================================================================

export const ENDPOINT_PRO_SOURCES_SUMMARIES = `${API_BASE_PATH}/pro/sources/summaries`;
export const ENDPOINT_PRO_SOURCES_CONTRIBUTE = `${API_BASE_PATH}/pro/sources/contribute`;

export const ERR_PRO_SOURCES_TIER2_REQUIRED = 'NON_PRO_USER';
export const ERR_INVALID_DOI_FORMAT = 'INVALID_DOI_FORMAT';
export const ERR_DOI_ALREADY_EXISTS = 'DOI_ALREADY_EXISTS';
export const ERR_SUBMISSION_FILE_OVERSIZE = 'SUBMISSION_FILE_OVERSIZE';
export const ERR_SUBMISSION_LIMIT_EXCEEDED = 'SUBMISSION_LIMIT_EXCEEDED';

export const MAX_COMMISSION_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_DAILY_COMMISSION_SUBMISSIONS = 10;
export const ROLLING_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MIN_UNPUBLISHED_TITLE_LENGTH = 5;
export const MIN_UNPUBLISHED_ABSTRACT_LENGTH = 30;
export const DEFAULT_COMMITTEE_REVIEW_DATE = '2026-12-01';
export const ESTIMATED_REVIEW_DAYS = 5;

const HTTP_STATUS_BAD_REQUEST = 400;
const HTTP_STATUS_FORBIDDEN = 403;
const HTTP_STATUS_PAYLOAD_TOO_LARGE = 413;
const HTTP_STATUS_UNPROCESSABLE = 422;
const HTTP_STATUS_TOO_MANY_REQUESTS = 429;
const HTTP_STATUS_NETWORK_ERROR = null;

/** Regex ISO 26324 per DOI accademici validi (es. 10.1519/JSC.0000000000004512) */
const ISO_26324_DOI_PATTERN = /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/;

/** Regex per PMID PubMed numerico (5-9 cifre) */
const PUBMED_PMID_PATTERN = /^\d{5,9}$/;

const DOI_PREFIX_STRIP_PATTERN = /^https?:\/\/(?:dx\.)?doi\.org\//i;
const PMID_PREFIX_STRIP_PATTERN = /^pmid:\s*/i;

// ============================================================================
// CONTRATTI DTO (FLOW-5B #11)
// ============================================================================

export interface StructuredSynthesisContent {
  readonly studyObjective: string;
  readonly sampleAndMethodology: string;
  readonly keyFindings: readonly string[];
  readonly practicalTakeaways: readonly string[];
  readonly verifiedByCommittee: boolean;
  readonly reviewDate: string;
}

export interface PremiumSynthesisRecord {
  readonly summaryId: string;
  readonly paperId: string;
  readonly officialDoi: string | null;
  readonly officialDoiUrl: string | null;
  readonly pmid: string | null;
  readonly title: string;
  readonly authors: string;
  readonly journal: string;
  readonly publicationYear: number;
  readonly studyType: string;
  readonly copyrightNotice: string;
  readonly structuredContent: StructuredSynthesisContent;
}

export type CommissionSubmissionKind = 'doi_pmid_lookup' | 'unpublished_research';

export interface DoiLookupSubmissionInput {
  readonly kind: 'doi_pmid_lookup';
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly userId: string;
  readonly clubId?: string;
  readonly identifier: string;
  readonly rationaleNote?: string;
}

export interface UnpublishedResearchSubmissionInput {
  readonly kind: 'unpublished_research';
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly userId: string;
  readonly clubId?: string;
  readonly title: string;
  readonly authors: string;
  readonly abstract: string;
  readonly fileName?: string;
  readonly fileSizeBytes?: number;
  readonly authorshipConfirmed: boolean;
}

export type CommissionSubmissionInput =
  | DoiLookupSubmissionInput
  | UnpublishedResearchSubmissionInput;

export interface CommissionSubmissionReceipt {
  readonly submissionId: string;
  readonly kind: CommissionSubmissionKind;
  readonly status: 'in_review' | 'queued_offline';
  readonly normalizedIdentifier?: string;
  readonly queuedTransactionId?: string;
  readonly remainingDailyQuota: number;
  readonly estimatedReviewDays: number;
  readonly message: string;
  readonly submittedAt: string;
}

export interface ProSourcesClientOptions {
  readonly baseUrl?: string;
  readonly useCloudBackend?: boolean;
  readonly timeoutMs?: number;
  readonly syncQueue?: SyncQueueService;
  readonly fetchFn?: typeof fetch;
  readonly catalog?: readonly ScientificSourceRecord[];
}

// ============================================================================
// HELPER PURI DI VALIDAZIONE E SINTESI COPYRIGHT-SAFE
// ============================================================================

/**
 * Normalizza un identificativo DOI o PMID rimuovendo prefissi URL (`https://doi.org/`) o `PMID:`.
 *
 * @param rawIdentifier - Testo inserito dal professionista
 * @returns Oggetto con tipo rilevato (`doi`, `pmid` o `invalid`) e stringa normalizzata
 */
export function parseAcademicIdentifier(rawIdentifier: string): {
  readonly type: 'doi' | 'pmid' | 'invalid';
  readonly normalized: string;
} {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) {
    return { type: 'invalid', normalized: '' };
  }
  const withoutDoiUrl = trimmed.replace(DOI_PREFIX_STRIP_PATTERN, '').trim();
  if (ISO_26324_DOI_PATTERN.test(withoutDoiUrl)) {
    return { type: 'doi', normalized: withoutDoiUrl };
  }
  const withoutPmidPrefix = trimmed.replace(PMID_PREFIX_STRIP_PATTERN, '').trim();
  if (PUBMED_PMID_PATTERN.test(withoutPmidPrefix)) {
    return { type: 'pmid', normalized: withoutPmidPrefix };
  }
  return { type: 'invalid', normalized: trimmed };
}

/**
 * Verifica che il piano abbonamento sia almeno Professionista (blocca il Piano Base).
 *
 * @param tier - Livello piano attivo dell'utente
 * @throws ApiGatewayError con HTTP 403 se l'utente è sul Piano Base
 */
export function assertProSourcesAccess(tier: TierLevel): void {
  if (tier === TIER_LEVEL_CONSUMER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      message:
        'Le Schede Tecniche di Sintesi, la Commissione Scientifica e l\'Area Studio sono riservate ai piani Professionista e Club Elite.',
      status: HTTP_STATUS_FORBIDDEN,
      retryable: false,
      details: { reasonCode: ERR_PRO_SOURCES_TIER2_REQUIRED },
    });
  }
}

/**
 * Costruisce una Scheda Tecnica di Sintesi strutturata in 5 sezioni nel pieno rispetto del copyright
 * a partire dal record bibliografico peer-reviewed indicizzato.
 *
 * @param source - Record scientifico `ScientificSourceRecord`
 * @returns Oggetto `PremiumSynthesisRecord` strutturato e pronto per il rendering
 */
export function buildCopyrightSafeSynthesis(
  source: ScientificSourceRecord
): PremiumSynthesisRecord {
  const normalizedDoi = source.doi ? source.doi.replace(DOI_PREFIX_STRIP_PATTERN, '').trim() : null;
  const officialDoiUrl = normalizedDoi
    ? `https://doi.org/${encodeURIComponent(normalizedDoi).replace(/%2F/gi, '/')}`
    : source.url || null;

  const keyFindings =
    source.keyFindings && source.keyFindings.length > 0
      ? [...source.keyFindings]
      : [
          `Evidenza pubblicata su ${source.journal} (${source.year}) nell'area ${source.area}.`,
          'Consultare l\'abstract verificato e il DOI ufficiale per le tabelle statistiche complete.',
        ];

  const practicalTakeaways =
    source.practicalTakeaways && source.practicalTakeaways.length > 0
      ? [...source.practicalTakeaways]
      : [
          'Integrare i parametri di carico e progressione tenendo conto del profilo individuale dell\'atleta.',
          'Monitorare la risposta al carico nelle sedute successive prima di incrementare volume o intensità.',
        ];

  const studyTypeLabel = source.studyType?.trim() || 'Studio peer-reviewed';
  const targetGroups =
    source.muscleTargets && source.muscleTargets.length > 0
      ? ` Distretti prevalenti: ${source.muscleTargets.join(', ')}.`
      : '';

  return {
    summaryId: `syn_${source.id}`,
    paperId: source.id,
    officialDoi: normalizedDoi,
    officialDoiUrl,
    pmid: source.pmid ?? null,
    title: source.title,
    authors: source.authors,
    journal: source.journal,
    publicationYear: source.year,
    studyType: studyTypeLabel,
    copyrightNotice:
      'Sintesi tecnica originale redatta per finalità di aggiornamento professionale. Nessuna riproduzione integrale del testo protetto da copyright.',
    structuredContent: {
      studyObjective: source.abstract,
      sampleAndMethodology: `${studyTypeLabel} — ${source.journal} (${source.year}), area ${source.area}.${targetGroups}`,
      keyFindings,
      practicalTakeaways,
      verifiedByCommittee: true,
      reviewDate: DEFAULT_COMMITTEE_REVIEW_DATE,
    },
  };
}

// ============================================================================
// CLIENT THIN-CLIENT PRO SOURCES (FLOW-5B #11)
// ============================================================================

/**
 * Client Thin-Client per le funzionalità editoriali e di contribuzione della Libreria Fonti Pro.
 */
export class ProSourcesClient {
  private readonly baseUrl: string;
  private readonly useCloudBackend: boolean;
  private readonly timeoutMs: number;
  private readonly syncQueue: SyncQueueService;
  private readonly fetchFn?: typeof fetch;
  private readonly catalog: readonly ScientificSourceRecord[];
  private readonly dailySubmissionTimestamps = new Map<string, number[]>();

  /**
   * Inizializza il client Pro Sources con ambiente runtime o opzioni iniettate per test.
   *
   * @param options - Configurazione opzionale (URL backend, coda offline, catalogo test)
   */
  constructor(options: ProSourcesClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = options.baseUrl ?? env.apiBaseUrl;
    this.useCloudBackend = options.useCloudBackend ?? env.useCloudBackend;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.syncQueue = options.syncQueue ?? syncQueueService;
    this.fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
    this.catalog = options.catalog ?? scientificSources;
  }

  /**
   * Restituisce il numero residuo di invii giornalieri disponibili per l'utente nelle ultime 24 ore.
   *
   * @param userId - Identificativo utente
   * @param nowMs - Timestamp corrente in millisecondi (default `Date.now()`)
   * @returns Numero di invii ancora disponibili (`0..MAX_DAILY_COMMISSION_SUBMISSIONS`)
   */
  public getRemainingDailyQuota(userId: string, nowMs: number = Date.now()): number {
    const normalizedUser = userId.trim() || 'pro_user';
    const recent = (this.dailySubmissionTimestamps.get(normalizedUser) ?? []).filter(
      (ts) => nowMs - ts < ROLLING_QUOTA_WINDOW_MS
    );
    this.dailySubmissionTimestamps.set(normalizedUser, recent);
    return Math.max(0, MAX_DAILY_COMMISSION_SUBMISSIONS - recent.length);
  }

  /**
   * Recupera la Scheda Tecnica di Sintesi strutturata per uno studio peer-reviewed.
   *
   * @param paperId - Identificativo dello studio nel catalogo
   * @param tier - Piano attivo dell'utente (richiesto almeno Professionista)
   * @returns Envelope `EngineApiResponse<PremiumSynthesisRecord>`
   */
  public async fetchPremiumSynthesis(
    paperId: string,
    tier: TierLevel
  ): Promise<EngineApiResponse<PremiumSynthesisRecord>> {
    assertProSourcesAccess(tier);

    const normalizedId = paperId.trim();
    const matched = this.catalog.find((item) => item.id === normalizedId);
    if (!matched) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        message: 'La scheda di sintesi richiesta non è presente nell\'archivio attivo.',
        status: HTTP_STATUS_UNPROCESSABLE,
        retryable: false,
      });
    }

    const startMs = Date.now();
    if (this.useCloudBackend && this.fetchFn) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);
        try {
          const response = await this.fetchFn(
            `${this.baseUrl}${ENDPOINT_PRO_SOURCES_SUMMARIES}/${encodeURIComponent(normalizedId)}`,
            {
              method: 'GET',
              headers: { Accept: 'application/json' },
              signal: controller.signal,
            }
          );
          if (response.ok) {
            const payload = (await response.json()) as EngineApiResponse<PremiumSynthesisRecord>;
            return payload;
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // Fallback deterministico offline-first su catalogo locale
      }
    }

    return {
      data: buildCopyrightSafeSynthesis(matched),
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: Math.max(1, Date.now() - startMs),
      requestId: `pro_syn_${startMs}`,
    };
  }

  /**
   * Invia una segnalazione DOI/PMID oppure una tesi/ricerca inedita alla Commissione Scientifica T7.
   * Non esegue mai fetch diretti a Crossref dal browser: invia al gateway o accoda su `SyncQueueService`.
   *
   * @param input - Payload di segnalazione DOI/PMID o proposta inedita
   * @returns Envelope `EngineApiResponse<CommissionSubmissionReceipt>`
   */
  public async submitToScientificCommission(
    input: CommissionSubmissionInput
  ): Promise<EngineApiResponse<CommissionSubmissionReceipt>> {
    assertProSourcesAccess(input.tier);

    const normalizedUserId = input.userId.trim();
    if (!normalizedUserId) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        message: 'Profilo utente non valido per inviare una proposta alla Commissione Scientifica.',
        status: HTTP_STATUS_BAD_REQUEST,
        retryable: false,
      });
    }

    const nowMs = Date.now();
    const remainingBefore = this.getRemainingDailyQuota(normalizedUserId, nowMs);
    if (remainingBefore <= 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        message: `Limite giornaliero di ${MAX_DAILY_COMMISSION_SUBMISSIONS} proposte raggiunto. Riprova nelle 24 ore successive.`,
        status: HTTP_STATUS_TOO_MANY_REQUESTS,
        retryable: false,
        details: { reasonCode: ERR_SUBMISSION_LIMIT_EXCEEDED },
      });
    }

    let normalizedIdentifier: string | undefined;

    if (input.kind === 'doi_pmid_lookup') {
      const parsed = parseAcademicIdentifier(input.identifier);
      if (parsed.type === 'invalid') {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          message: 'Formato DOI o PMID non valido. Inserisci un codice DOI standard (es. 10.1519/...) oppure un PMID numerico.',
          status: HTTP_STATUS_BAD_REQUEST,
          retryable: false,
          details: { reasonCode: ERR_INVALID_DOI_FORMAT },
        });
      }
      normalizedIdentifier = parsed.normalized;

      const duplicate = this.catalog.find((item) => {
        if (parsed.type === 'doi' && item.doi) {
          return item.doi.replace(DOI_PREFIX_STRIP_PATTERN, '').trim().toLowerCase() === parsed.normalized.toLowerCase();
        }
        if (parsed.type === 'pmid' && item.pmid) {
          return item.pmid.trim() === parsed.normalized;
        }
        return false;
      });
      if (duplicate) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          message: `Questo studio è già presente nell'archivio scientifico (${duplicate.title}).`,
          status: HTTP_STATUS_UNPROCESSABLE,
          retryable: false,
          details: { reasonCode: ERR_DOI_ALREADY_EXISTS, existingPaperId: duplicate.id },
        });
      }
    } else {
      if (input.title.trim().length < MIN_UNPUBLISHED_TITLE_LENGTH) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          message: `Inserisci un titolo completo per la ricerca o tesi inedita (almeno ${MIN_UNPUBLISHED_TITLE_LENGTH} caratteri).`,
          status: HTTP_STATUS_BAD_REQUEST,
          retryable: false,
        });
      }
      if (input.abstract.trim().length < MIN_UNPUBLISHED_ABSTRACT_LENGTH) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          message: `Inserisci un abstract descrittivo di almeno ${MIN_UNPUBLISHED_ABSTRACT_LENGTH} caratteri.`,
          status: HTTP_STATUS_BAD_REQUEST,
          retryable: false,
        });
      }
      if (!input.authorshipConfirmed) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          message: 'È obbligatorio confermare la dichiarazione di paternità intellettuale prima dell\'invio.',
          status: HTTP_STATUS_BAD_REQUEST,
          retryable: false,
        });
      }
      if (
        typeof input.fileSizeBytes === 'number' &&
        input.fileSizeBytes > MAX_COMMISSION_FILE_SIZE_BYTES
      ) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          message: 'Il file allegato supera il limite massimo consentito di 25 MB.',
          status: HTTP_STATUS_PAYLOAD_TOO_LARGE,
          retryable: false,
          details: { reasonCode: ERR_SUBMISSION_FILE_OVERSIZE },
        });
      }
    }

    const submittedAt = new Date(nowMs).toISOString();
    const submissionId = `sub_${nowMs}_${Math.floor(Math.random() * 10000)}`;
    const targetSilo = input.siloPartition ?? SILO1_PRO;

    // Se backend remoto attivo, prova invio diretto al gateway (mai a Crossref dal browser)
    if (this.useCloudBackend && this.fetchFn) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);
        try {
          const response = await this.fetchFn(`${this.baseUrl}${ENDPOINT_PRO_SOURCES_CONTRIBUTE}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              ...input,
              normalizedIdentifier,
              submittedAt,
            }),
            signal: controller.signal,
          });
          if (response.ok) {
            this.recordSubmissionTimestamp(normalizedUserId, nowMs);
            const serverData = (await response.json()) as EngineApiResponse<CommissionSubmissionReceipt>;
            return serverData;
          }
          if (response.status >= 400 && response.status < 500) {
            throw new ApiGatewayError({
              code: API_ERROR_CODE_VALIDATION,
              message: 'La proposta non ha superato la verifica del servizio editoriale.',
              status: response.status,
              retryable: false,
            });
          }
        } finally {
          clearTimeout(timer);
        }
      } catch (err) {
        if (err instanceof ApiGatewayError && err.status !== null && err.status >= 400 && err.status < 500) {
          throw err;
        }
        // Errore rete o 5xx: prosegue con accodamento resiliente su SyncQueueService
      }
    }

    // Fallback offline-first: accoda nella SyncQueueService (ADR-01 / ADR-02)
    let queuedTransactionId: string;
    try {
      queuedTransactionId = await this.syncQueue.enqueue({
        endpoint: ENDPOINT_PRO_SOURCES_CONTRIBUTE,
        method: 'POST',
        payload: {
          ...input,
          normalizedIdentifier,
          submittedAt,
        },
        siloPartition: targetSilo,
        clubId: input.clubId,
        userId: normalizedUserId,
      });
    } catch {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        message: 'Impossibile salvare la proposta nella coda di sincronizzazione locale.',
        status: HTTP_STATUS_NETWORK_ERROR,
        retryable: true,
      });
    }

    this.recordSubmissionTimestamp(normalizedUserId, nowMs);
    const remainingAfter = this.getRemainingDailyQuota(normalizedUserId, nowMs);

    return {
      data: {
        submissionId,
        kind: input.kind,
        status: 'queued_offline',
        normalizedIdentifier,
        queuedTransactionId,
        remainingDailyQuota: remainingAfter,
        estimatedReviewDays: ESTIMATED_REVIEW_DAYS,
        message:
          input.kind === 'doi_pmid_lookup'
            ? 'Segnalazione DOI/PMID salvata in coda: la verifica dei metadati verrà elaborata automaticamente dal server.'
            : 'Proposta registrata per la Commissione Scientifica T7 (risposta stimata entro 5 giorni lavorativi).',
        submittedAt,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: Math.max(1, Date.now() - nowMs),
      requestId: submissionId,
    };
  }

  /**
   * Registra un invio andato a buon fine nella finestra mobile di 24 ore per quota anti-spam.
   */
  private recordSubmissionTimestamp(userId: string, timestampMs: number): void {
    const existing = this.dailySubmissionTimestamps.get(userId) ?? [];
    this.dailySubmissionTimestamps.set(userId, [...existing, timestampMs]);
  }
}

/**
 * Factory helper per istanziare `ProSourcesClient` con opzioni personalizzate o mock di test.
 *
 * @param options - Opzioni opzionali del client
 * @returns Nuova istanza di `ProSourcesClient`
 */
export function createProSourcesClient(
  options: ProSourcesClientOptions = {}
): ProSourcesClient {
  return new ProSourcesClient(options);
}

/** Istanza singleton predefinita del client Pro Sources */
export const proSourcesClient = new ProSourcesClient();
