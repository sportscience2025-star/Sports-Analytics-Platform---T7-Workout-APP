/**
 * src/services/api/api-client.ts
 * Factory deterministica per T7EngineAdapter (Cloud Run HTTP vs Local Simulation Dev-Only)
 * e SyncDrainWorker resiliente per il drenaggio automatico della coda offline al ritorno della rete.
 *
 * Conforme a:
 * - ADR-01: Isolamento Thin-Client / API Gateway.
 * - ADR-02: Propagazione di X-Club-Tenant-ID e X-Silo-Partition nelle transazioni accodate.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo, nessun codice duplicato.
 */

import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';
import type { QueuedTransaction, SyncQueueScopeFilter } from '../storage/types';
import type { T7EngineAdapter } from './engine-adapter';
import { LocalSimulationAdapter } from './local-simulation-adapter';
import {
  AUTH_SCHEME_BEARER,
  DEFAULT_API_TIMEOUT_MS,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_SILO_PARTITION,
  HttpEngineAdapter,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type ClubTenantIdProvider,
  type FetchLike,
  type UnauthorizedRefreshHandler,
} from './http-engine-adapter';
import { mapHttpStatusToGatewayError } from './contracts';
import { getApiAuthCallbacks } from './auth-context-registry';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE CLIENT E SYNC DRAIN WORKER
// ============================================================================

/** Valore esplicito che abilita il backend Cloud Run HTTP tramite variabile ambiente */
export const CLOUD_BACKEND_FLAG_ENABLED = 'true';

/** Ritardo base del backoff esponenziale per il SyncDrainWorker (1 secondo) */
export const SYNC_BASE_BACKOFF_MS = 1000;

/** Ritardo massimo del backoff esponenziale per il SyncDrainWorker (30 secondi) */
export const SYNC_MAX_BACKOFF_MS = 30000;

/** Numero massimo di tentativi prima che una transazione sia considerata fallita definitivamente */
export const SYNC_MAX_ATTEMPTS = 5;

const SYNC_BACKOFF_EXPONENT_BASE = 2;
const SYNC_DEFAULT_BATCH_LIMIT = 10;
const HTTP_SUCCESS_STATUS_MIN = 200;
const HTTP_SUCCESS_STATUS_MAX = 299;
const ONLINE_EVENT_NAME = 'online';
const TYPEOF_UNDEFINED = 'undefined';
const TYPEOF_FUNCTION = 'function';
const ERROR_SYNC_BASE_URL_MISSING =
  'URL base API non configurato per il drenaggio delle transazioni offline.';

/** Forma tipizzata delle variabili ambiente Vite usate dal client API */
interface ApiEnvRecord {
  readonly VITE_USE_CLOUD_BACKEND?: string;
  readonly VITE_API_BASE_URL?: string;
}

/** Forma tipizzata di import.meta con campo env opzionale in ambiente Vite */
interface ImportMetaWithEnv {
  readonly env?: ApiEnvRecord;
}

/** Forma tipizzata di globalThis con eventuale oggetto process.env in ambiente Node/TSX */
interface GlobalWithProcessEnv {
  readonly process?: {
    readonly env?: Readonly<Record<string, string | undefined>>;
  };
}

/** Configurazione opzionale per sovrascrivere il comportamento della factory createEngineClient */
export interface EngineClientFactoryOptions {
  readonly useCloudBackend?: boolean | string;
  readonly apiBaseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly getClubTenantId?: ClubTenantIdProvider;
  readonly onUnauthorized?: UnauthorizedRefreshHandler;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/** Configurazione opzionale per SyncDrainWorker */
export interface SyncDrainWorkerOptions {
  readonly syncQueue?: SyncQueueService;
  readonly baseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchFn?: FetchLike;
  readonly timeoutMs?: number;
  readonly batchLimit?: number;
  readonly maxAttempts?: number;
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  readonly scope?: SyncQueueScopeFilter;
  readonly onDrainComplete?: (summary: SyncDrainSummary) => void;
}

/** Riepilogo di un singolo ciclo di drenaggio eseguito da SyncDrainWorker */
export interface SyncDrainSummary {
  readonly processed: number;
  readonly succeeded: number;
  readonly retried: number;
  readonly permanentlyFailed: number;
}

/**
 * Legge in sicurezza le variabili ambiente VITE_USE_CLOUD_BACKEND e VITE_API_BASE_URL
 * sia in ambiente Vite browser sia in runtime Node/TSX, senza usare any.
 *
 * @returns Oggetto con flag cloud e URL base normalizzati
 */
export function readApiEnvironment(): {
  readonly useCloudBackend: boolean;
  readonly apiBaseUrl: string;
} {
  const metaEnv = (import.meta as unknown as ImportMetaWithEnv).env;
  const nodeEnv = (globalThis as unknown as GlobalWithProcessEnv).process?.env;

  const rawFlag =
    metaEnv?.VITE_USE_CLOUD_BACKEND ?? nodeEnv?.VITE_USE_CLOUD_BACKEND ?? '';
  const rawBaseUrl =
    metaEnv?.VITE_API_BASE_URL ?? nodeEnv?.VITE_API_BASE_URL ?? '';

  return {
    useCloudBackend: rawFlag.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED,
    apiBaseUrl: rawBaseUrl.trim(),
  };
}

/**
 * Factory che istanzia HttpEngineAdapter quando VITE_USE_CLOUD_BACKEND === 'true'
 * e VITE_API_BASE_URL e valorizzato, ripiegando altrimenti su LocalSimulationAdapter.
 *
 * @param options - Eventuali override di configurazione (utili per auth provider e test)
 * @returns Istanza conforme a T7EngineAdapter
 */
export function createEngineClient(
  options: EngineClientFactoryOptions = {}
): T7EngineAdapter {
  const env = readApiEnvironment();
  const useCloud =
    options.useCloudBackend !== undefined
      ? options.useCloudBackend === true ||
        (typeof options.useCloudBackend === 'string' &&
          options.useCloudBackend.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED)
      : env.useCloudBackend;

  const resolvedBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();

  if (useCloud && resolvedBaseUrl.length > 0) {
    return new HttpEngineAdapter({
      baseUrl: resolvedBaseUrl,
      getAuthToken:
        options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.()),
      getClubTenantId:
        options.getClubTenantId ?? (() => getApiAuthCallbacks().getClubTenantId?.()),
      onUnauthorized:
        options.onUnauthorized ??
        (() => getApiAuthCallbacks().onUnauthorized?.() ?? Promise.resolve(null)),
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new LocalSimulationAdapter();
}

/** Istanza singleton del client API motore condivisa dall'intera applicazione */
export const engineApiClient: T7EngineAdapter = createEngineClient();

/**
 * Calcola il ritardo di backoff esponenziale deterministico limitato a maxBackoffMs.
 * Formula: min(maxBackoffMs, baseBackoffMs * 2^attempt).
 *
 * @param attempt - Indice di tentativo (0, 1, 2, ...)
 * @param baseBackoffMs - Ritardo base in ms (default SYNC_BASE_BACKOFF_MS)
 * @param maxBackoffMs - Soglia massima in ms (default SYNC_MAX_BACKOFF_MS)
 * @returns Ritardo di backoff in millisecondi
 */
export function calculateSyncBackoffMs(
  attempt: number,
  baseBackoffMs: number = SYNC_BASE_BACKOFF_MS,
  maxBackoffMs: number = SYNC_MAX_BACKOFF_MS
): number {
  const safeAttempt = Number.isFinite(attempt) && attempt > 0 ? Math.floor(attempt) : 0;
  const safeBase =
    Number.isFinite(baseBackoffMs) && baseBackoffMs > 0
      ? baseBackoffMs
      : SYNC_BASE_BACKOFF_MS;
  const safeMax =
    Number.isFinite(maxBackoffMs) && maxBackoffMs >= safeBase
      ? maxBackoffMs
      : SYNC_MAX_BACKOFF_MS;

  const rawDelay = safeBase * Math.pow(SYNC_BACKOFF_EXPONENT_BASE, safeAttempt);
  return Math.min(safeMax, Math.round(rawDelay));
}

/**
 * Risolve l'URL completo di una transazione accodata combinando baseUrl e endpoint relativo.
 *
 * @param baseUrl - URL base del gateway API
 * @param endpoint - Endpoint assoluto (http/https) o relativo della transazione
 * @returns URL completo pronto per fetch
 */
function resolveTransactionUrl(baseUrl: string, endpoint: string): string {
  const trimmedEndpoint = endpoint.trim();
  if (/^https?:\/\//i.test(trimmedEndpoint)) {
    return trimmedEndpoint;
  }
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  if (normalizedBase.length === 0) {
    throw new Error(ERROR_SYNC_BASE_URL_MISSING);
  }
  const normalizedEndpoint = trimmedEndpoint.startsWith('/')
    ? trimmedEndpoint
    : `/${trimmedEndpoint}`;
  return `${normalizedBase}${normalizedEndpoint}`;
}

/**
 * Worker di sincronizzazione offline che collega SyncQueueService all'evento browser 'online'.
 * Trasmette le transazioni pendenti con Idempotency-Key e rimuove dalla coda SOLO in caso
 * di risposta HTTP 2xx, applicando backoff esponenziale fino a SYNC_MAX_ATTEMPTS in caso di errore.
 */
export class SyncDrainWorker {
  private readonly syncQueue: SyncQueueService;
  private readonly baseUrl: string;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly fetchFn?: FetchLike;
  private readonly timeoutMs: number;
  private readonly batchLimit: number;
  private readonly maxAttempts: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly scope?: SyncQueueScopeFilter;
  private readonly onDrainComplete?: (summary: SyncDrainSummary) => void;

  private started = false;
  private draining = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private consecutiveRetryCount = 0;

  /**
   * Inizializza il worker di drenaggio della coda offline.
   *
   * @param options - Parametri di configurazione per coda, trasporto HTTP e backoff
   */
  constructor(options: SyncDrainWorkerOptions = {}) {
    const env = readApiEnvironment();
    this.syncQueue = options.syncQueue ?? syncQueueService;
    this.baseUrl = (options.baseUrl ?? env.apiBaseUrl).trim();
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.fetchFn =
      options.fetchFn ??
      (typeof globalThis.fetch === TYPEOF_FUNCTION
        ? (input: string, init?: RequestInit) => globalThis.fetch(input, init)
        : undefined);
    this.timeoutMs =
      options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? Math.floor(options.timeoutMs)
        : DEFAULT_API_TIMEOUT_MS;
    this.batchLimit =
      options.batchLimit !== undefined && Number.isFinite(options.batchLimit) && options.batchLimit > 0
        ? Math.floor(options.batchLimit)
        : SYNC_DEFAULT_BATCH_LIMIT;
    this.maxAttempts =
      options.maxAttempts !== undefined && Number.isFinite(options.maxAttempts) && options.maxAttempts > 0
        ? Math.floor(options.maxAttempts)
        : SYNC_MAX_ATTEMPTS;
    this.baseBackoffMs =
      options.baseBackoffMs !== undefined && Number.isFinite(options.baseBackoffMs) && options.baseBackoffMs > 0
        ? options.baseBackoffMs
        : SYNC_BASE_BACKOFF_MS;
    this.maxBackoffMs =
      options.maxBackoffMs !== undefined && Number.isFinite(options.maxBackoffMs) && options.maxBackoffMs >= this.baseBackoffMs
        ? options.maxBackoffMs
        : SYNC_MAX_BACKOFF_MS;
    this.scope = options.scope;
    this.onDrainComplete = options.onDrainComplete;
  }

  /**
   * Calcola il backoff esponenziale configurato per il tentativo specificato.
   *
   * @param attempt - Numero di tentativo (0-based)
   * @returns Ritardo in millisecondi limitato a maxBackoffMs
   */
  public calculateBackoffMs(attempt: number): number {
    return calculateSyncBackoffMs(attempt, this.baseBackoffMs, this.maxBackoffMs);
  }

  /**
   * Indica se il worker ha attualmente registrato il listener sull'evento 'online'.
   *
   * @returns true se avviato, false altrimenti
   */
  public isRunning(): boolean {
    return this.started;
  }

  /**
   * Avvia il worker collegandolo a window.addEventListener('online', ...) in ambiente browser.
   */
  public start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    if (
      typeof window !== TYPEOF_UNDEFINED &&
      typeof window.addEventListener === TYPEOF_FUNCTION
    ) {
      window.addEventListener(ONLINE_EVENT_NAME, this.handleOnline);
    }
  }

  /**
   * Arresta il worker rimuovendo il listener 'online' e cancellando eventuali timer di retry pendenti.
   */
  public stop(): void {
    if (!this.started) {
      return;
    }
    this.started = false;
    if (
      typeof window !== TYPEOF_UNDEFINED &&
      typeof window.removeEventListener === TYPEOF_FUNCTION
    ) {
      window.removeEventListener(ONLINE_EVENT_NAME, this.handleOnline);
    }
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.consecutiveRetryCount = 0;
  }

  /**
   * Esegue un singolo passaggio FIFO sulla coda offline, rimuovendo le transazioni SOLO su HTTP 2xx.
   *
   * @returns Riepilogo SyncDrainSummary con contatori processati, riusciti, ritentati e falliti
   */
  public async drainOnce(): Promise<SyncDrainSummary> {
    if (this.draining) {
      return { processed: 0, succeeded: 0, retried: 0, permanentlyFailed: 0 };
    }
    this.draining = true;

    let processed = 0;
    let succeeded = 0;
    let retried = 0;
    let permanentlyFailed = 0;

    try {
      await this.syncQueue.recoverStaleSyncing();
      const pendingItems = await this.syncQueue.peekPending(this.batchLimit, this.scope);

      for (const tx of pendingItems) {
        processed++;
        const outcome = await this.dispatchTransaction(tx);
        if (outcome === 'succeeded') {
          succeeded++;
        } else if (outcome === 'retried') {
          retried++;
        } else {
          permanentlyFailed++;
        }
      }

      if (retried > 0) {
        this.consecutiveRetryCount++;
        this.scheduleRetryIfRunning();
      } else {
        this.consecutiveRetryCount = 0;
      }

      const summary: SyncDrainSummary = {
        processed,
        succeeded,
        retried,
        permanentlyFailed,
      };
      this.onDrainComplete?.(summary);
      return summary;
    } finally {
      this.draining = false;
    }
  }

  /**
   * Handler associato all'evento browser 'online' per rilanciare immediatamente il drenaggio.
   */
  private readonly handleOnline = (): void => {
    this.consecutiveRetryCount = 0;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    void this.drainOnce();
  };

  /**
   * Pianifica un nuovo tentativo di drenaggio con backoff esponenziale quando il worker e attivo.
   */
  private scheduleRetryIfRunning(): void {
    if (!this.started || this.retryTimer !== null) {
      return;
    }
    const delayMs = this.calculateBackoffMs(Math.max(0, this.consecutiveRetryCount - 1));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.started) {
        void this.drainOnce();
      }
    }, delayMs);
  }

  /**
   * Trasmette una singola transazione accodata e aggiorna il suo stato nella SyncQueueService.
   * La rimozione dalla coda (markCompleted) avviene esclusivamente per status HTTP 2xx.
   *
   * @param tx - Transazione offline da inviare al gateway
   * @returns Esito della trasmissione ('succeeded' | 'retried' | 'permanently_failed')
   */
  private async dispatchTransaction(
    tx: QueuedTransaction
  ): Promise<'succeeded' | 'retried' | 'permanently_failed'> {
    await this.syncQueue.markSyncing(tx.transactionId);

    if (!this.fetchFn) {
      const exhausted = tx.retryCount + 1 >= Math.min(tx.maxRetries, this.maxAttempts);
      await this.syncQueue.markFailed(
        tx.transactionId,
        'Fetch API non disponibile nell ambiente corrente.',
        exhausted
      );
      return exhausted ? 'permanently_failed' : 'retried';
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const url = resolveTransactionUrl(this.baseUrl, tx.endpoint);
      const headers: Record<string, string> = {
        ...(tx.headers ?? {}),
        [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
        [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
        [HEADER_IDEMPOTENCY_KEY]: tx.idempotencyKey,
        [HEADER_SILO_PARTITION]: tx.siloPartition,
      };

      if (tx.clubId) {
        headers[HEADER_CLUB_TENANT_ID] = tx.clubId;
      }

      const rawToken = this.getAuthToken ? await this.getAuthToken() : undefined;
      if (typeof rawToken === 'string' && rawToken.trim().length > 0) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${rawToken.trim()}`;
      }

      const response = await this.fetchFn(url, {
        method: tx.method,
        headers,
        body: tx.payload !== undefined ? JSON.stringify(tx.payload) : undefined,
        signal: controller.signal,
      });

      const isSuccess2xx =
        response.status >= HTTP_SUCCESS_STATUS_MIN &&
        response.status <= HTTP_SUCCESS_STATUS_MAX;

      if (isSuccess2xx) {
        await this.syncQueue.markCompleted(tx.transactionId);
        return 'succeeded';
      }

      const mappedError = mapHttpStatusToGatewayError(response.status);
      const effectiveMaxAttempts = Math.min(tx.maxRetries, this.maxAttempts);
      const isPermanent =
        !mappedError.retryable || tx.retryCount + 1 >= effectiveMaxAttempts;

      await this.syncQueue.markFailed(
        tx.transactionId,
        `HTTP ${response.status}: ${mappedError.defaultMessage}`,
        isPermanent
      );
      return isPermanent ? 'permanently_failed' : 'retried';
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Errore di rete durante il drenaggio offline.';
      const effectiveMaxAttempts = Math.min(tx.maxRetries, this.maxAttempts);
      const isPermanent = tx.retryCount + 1 >= effectiveMaxAttempts;

      await this.syncQueue.markFailed(tx.transactionId, errorMessage, isPermanent);
      return isPermanent ? 'permanently_failed' : 'retried';
    } finally {
      clearTimeout(timeoutHandle);
    }
  }
}
