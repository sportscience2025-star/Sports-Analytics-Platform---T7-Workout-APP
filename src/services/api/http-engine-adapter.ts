/**
 * src/services/api/http-engine-adapter.ts
 * Implementazione HTTP di produzione per T7EngineAdapter verso i microservizi Cloud Run tramite API Gateway.
 * Gestisce autenticazione JWT Bearer, isolamento tenant (X-Club-Tenant-ID), chiavi di idempotenza UUID v4,
 * timeout controllato via AbortController e normalizzazione degli errori 401/403/409/422/429/503/TIMEOUT/NETWORK.
 *
 * Conforme a:
 * - ADR-01: Thin-Client API Boundary (zero formule locali nel percorso HTTP).
 * - ADR-02: Propagazione esplicita di X-Club-Tenant-ID e X-Silo-Partition.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 */

import type { DataSiloPartition } from '../../types/tier';
import {
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  ApiGatewayError,
  ENDPOINT_CLINICAL_TRIAGE,
  ENDPOINT_PAP_ANALYZE,
  ENDPOINT_PROGRAM_GENERATE,
  ENDPOINT_RAG_QUERY,
  ENDPOINT_VBT_CALCULATE_PROFILE,
  EXECUTION_SOURCE_CLOUD,
  HTTP_STATUS_UNAUTHORIZED,
  mapHttpStatusToGatewayError,
  type ClinicalRiskRequest,
  type ClinicalRiskResponse,
  type EngineApiResponse,
  type PapAnalysisRequest,
  type PapAnalysisResponse,
  type ProgramGenerationRequest,
  type ProgramGenerationResponse,
  type RagQueryRequest,
  type RagQueryResponse,
  type VbtAnalysisRequest,
  type VbtAnalysisResponse,
} from './contracts';
import {
  computeElapsedLatencyMs,
  generateUuidV4,
  nowMs,
  type T7EngineAdapter,
} from './engine-adapter';

// ============================================================================
// COSTANTI DI TRASPORTO HTTP E HEADER DI SICUREZZA GATEWAY
// ============================================================================

/** Timeout predefinito per le chiamate verso l'API Gateway Cloud Run (15 secondi) */
export const DEFAULT_API_TIMEOUT_MS = 15000;

export const HEADER_CONTENT_TYPE = 'Content-Type';
export const HEADER_ACCEPT = 'Accept';
export const HEADER_AUTHORIZATION = 'Authorization';
export const HEADER_CLUB_TENANT_ID = 'X-Club-Tenant-ID';
export const HEADER_IDEMPOTENCY_KEY = 'Idempotency-Key';
export const HEADER_REQUEST_ID = 'X-Request-ID';
export const HEADER_SILO_PARTITION = 'X-Silo-Partition';

export const MIME_APPLICATION_JSON = 'application/json';
export const AUTH_SCHEME_BEARER = 'Bearer';
export const HTTP_METHOD_POST = 'POST';

const ABORT_ERROR_NAME = 'AbortError';
const ERROR_BASE_URL_REQUIRED = 'baseUrl obbligatorio per inizializzare HttpEngineAdapter.';
const ERROR_FETCH_UNAVAILABLE = 'API fetch non disponibile nell ambiente corrente.';

/** Firma tipizzata di fetch iniettabile per test unitari deterministici senza chiamate di rete reali */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Funzione fornitrice del token JWT corrente */
export type AuthTokenProvider = () => string | null | undefined | Promise<string | null | undefined>;

/** Funzione fornitrice dell'identificativo tenant Club (Silo 2) */
export type ClubTenantIdProvider = () => string | null | undefined;

/** Handler invocato su HTTP 401 Unauthorized per ottenere un nuovo accessToken JWT tramite silent refresh */
export type UnauthorizedRefreshHandler = () => Promise<string | null | undefined>;

/** Parametri di configurazione per HttpEngineAdapter */
export interface HttpEngineAdapterConfig {
  readonly baseUrl: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly getClubTenantId?: ClubTenantIdProvider;
  readonly onUnauthorized?: UnauthorizedRefreshHandler;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/**
 * Normalizza e combina baseUrl ed endpoint garantendo un singolo separatore slash.
 *
 * @param baseUrl - URL base del gateway API
 * @param endpoint - Percorso relativo dell'endpoint REST
 * @returns URL completo pronto per fetch
 */
function buildEndpointUrl(baseUrl: string, endpoint: string): string {
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${normalizedBase}${normalizedEndpoint}`;
}

/**
 * Verifica se un valore sconosciuto rappresenta un oggetto plain indicizzabile per chiave.
 *
 * @param value - Valore decodificato da JSON
 * @returns true se value e un record non nullo
 */
function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Estrae in sicurezza messaggio e dettagli da un payload di errore HTTP JSON senza sollevare eccezioni.
 *
 * @param response - Oggetto Response HTTP con stato non-2xx
 * @returns Messaggio testuale opzionale e record dettagli opzionale
 */
async function extractErrorPayload(response: Response): Promise<{
  readonly message?: string;
  readonly details?: Readonly<Record<string, unknown>>;
}> {
  try {
    const parsed: unknown = await response.json();
    if (!isRecordObject(parsed)) {
      return {};
    }
    const rawMessage = parsed.message ?? parsed.error;
    const message = typeof rawMessage === 'string' && rawMessage.trim().length > 0
      ? rawMessage.trim()
      : undefined;
    return { message, details: parsed };
  } catch {
    return {};
  }
}

/**
 * Verifica se l'errore sollevato da fetch corrisponde a una cancellazione AbortController/timeout.
 *
 * @param error - Eccezione catturata durante fetch
 * @param signalAborted - Flag di stato del segnale AbortController
 * @returns true se l'errore e dovuto a timeout/abort
 */
function isAbortOrTimeoutError(error: unknown, signalAborted: boolean): boolean {
  if (signalAborted) {
    return true;
  }
  return error instanceof Error && error.name === ABORT_ERROR_NAME;
}

/**
 * Adapter HTTP di produzione conforme a T7EngineAdapter per invocare i microservizi Cloud Run.
 */
export class HttpEngineAdapter implements T7EngineAdapter {
  public readonly executionSource = EXECUTION_SOURCE_CLOUD;

  private readonly baseUrl: string;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly getClubTenantId?: ClubTenantIdProvider;
  private readonly onUnauthorized?: UnauthorizedRefreshHandler;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;

  /**
   * Inizializza l'adapter HTTP verso l'API Gateway con timeout, header tenant/auth e fetch iniettabile.
   *
   * @param config - Configurazione dell'adapter HTTP
   */
  constructor(config: HttpEngineAdapterConfig) {
    const normalizedBaseUrl = config.baseUrl.trim();
    if (normalizedBaseUrl.length === 0) {
      throw new Error(ERROR_BASE_URL_REQUIRED);
    }

    this.baseUrl = normalizedBaseUrl;
    this.getAuthToken = config.getAuthToken;
    this.getClubTenantId = config.getClubTenantId;
    this.onUnauthorized = config.onUnauthorized;
    this.timeoutMs =
      config.timeoutMs !== undefined && Number.isFinite(config.timeoutMs) && config.timeoutMs > 0
        ? Math.floor(config.timeoutMs)
        : DEFAULT_API_TIMEOUT_MS;

    if (config.fetchFn) {
      this.fetchFn = config.fetchFn;
    } else if (typeof globalThis.fetch === 'function') {
      this.fetchFn = (input: string, init?: RequestInit) => globalThis.fetch(input, init);
    } else {
      throw new Error(ERROR_FETCH_UNAVAILABLE);
    }
  }

  /**
   * Invoca l'endpoint remoto VBT per regressione OLS/quadratica e stima 1RM.
   *
   * @param request - Richiesta VBT con punti carico-velocita
   * @returns Risposta EngineApiResponse con executionSource = 'CLOUD_RUN_HTTP'
   */
  public async analyzeVbt(
    request: VbtAnalysisRequest
  ): Promise<EngineApiResponse<VbtAnalysisResponse>> {
    return this.postJson<VbtAnalysisRequest, VbtAnalysisResponse>(
      ENDPOINT_VBT_CALCULATE_PROFILE,
      request,
      request.siloPartition
    );
  }

  /**
   * Invoca l'endpoint remoto PAP per potenziamento, statistica inferenziale e RSI.
   *
   * @param request - Richiesta PAP con serie baseline/post
   * @returns Risposta EngineApiResponse con executionSource = 'CLOUD_RUN_HTTP'
   */
  public async analyzePap(
    request: PapAnalysisRequest
  ): Promise<EngineApiResponse<PapAnalysisResponse>> {
    return this.postJson<PapAnalysisRequest, PapAnalysisResponse>(
      ENDPOINT_PAP_ANALYZE,
      request,
      request.siloPartition
    );
  }

  /**
   * Invoca l'endpoint remoto di triage clinico patologie e classificazione esercizi.
   *
   * @param request - Richiesta clinica con patologie attive
   * @returns Risposta EngineApiResponse con executionSource = 'CLOUD_RUN_HTTP'
   */
  public async analyzeClinicalRisk(
    request: ClinicalRiskRequest
  ): Promise<EngineApiResponse<ClinicalRiskResponse>> {
    return this.postJson<ClinicalRiskRequest, ClinicalRiskResponse>(
      ENDPOINT_CLINICAL_TRIAGE,
      request,
      request.siloPartition
    );
  }

  /**
   * Invoca l'endpoint remoto di generazione macrociclo e periodizzazione.
   *
   * @param request - Richiesta con parametri di periodizzazione e profilo di rischio
   * @returns Risposta EngineApiResponse con executionSource = 'CLOUD_RUN_HTTP'
   */
  public async generateProgram(
    request: ProgramGenerationRequest
  ): Promise<EngineApiResponse<ProgramGenerationResponse>> {
    return this.postJson<ProgramGenerationRequest, ProgramGenerationResponse>(
      ENDPOINT_PROGRAM_GENERATE,
      request,
      request.siloPartition
    );
  }

  /**
   * Invoca l'endpoint remoto del motore RAG scientifico.
   *
   * @param request - Richiesta RAG con query e limite risultati
   * @returns Risposta EngineApiResponse con executionSource = 'CLOUD_RUN_HTTP'
   */
  public async queryRag(
    request: RagQueryRequest
  ): Promise<EngineApiResponse<RagQueryResponse>> {
    return this.postJson<RagQueryRequest, RagQueryResponse>(
      ENDPOINT_RAG_QUERY,
      request,
      request.siloPartition
    );
  }

  /**
   * Costruisce gli header HTTP canonici includendo autenticazione Bearer, tenant club,
   * chiave di idempotenza UUID v4 e correlazione richiesta.
   *
   * @param requestId - Identificatore univoco della richiesta
   * @param idempotencyKey - Chiave UUID v4 anti-duplicazione
   * @param siloPartition - Partizione Silo opzionale (ADR-02)
   * @returns Mappa di header HTTP pronta per RequestInit
   */
  private async buildRequestHeaders(
    requestId: string,
    idempotencyKey: string,
    siloPartition?: DataSiloPartition
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_IDEMPOTENCY_KEY]: idempotencyKey,
      [HEADER_REQUEST_ID]: requestId,
    };

    const rawToken = this.getAuthToken ? await this.getAuthToken() : undefined;
    if (typeof rawToken === 'string' && rawToken.trim().length > 0) {
      headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${rawToken.trim()}`;
    }

    const rawClubTenantId = this.getClubTenantId ? this.getClubTenantId() : undefined;
    if (typeof rawClubTenantId === 'string' && rawClubTenantId.trim().length > 0) {
      headers[HEADER_CLUB_TENANT_ID] = rawClubTenantId.trim();
    }

    if (siloPartition) {
      headers[HEADER_SILO_PARTITION] = siloPartition;
    }

    return headers;
  }

  /**
   * Esegue una singola chiamata fetch POST con AbortController timeout dedicato e normalizzazione errori di trasporto.
   *
   * @param url - URL assoluto dell'endpoint
   * @param headers - Header HTTP della richiesta
   * @param serializedBody - Payload JSON serializzato
   * @param requestId - Identificatore univoco della richiesta
   * @param endpoint - Percorso relativo dell'endpoint per i metadati errore
   * @returns Risposta HTTP grezza del server
   */
  private async executeFetchWithTimeout(
    url: string,
    headers: Record<string, string>,
    serializedBody: string,
    requestId: string,
    endpoint: string
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      return await this.fetchFn(url, {
        method: HTTP_METHOD_POST,
        headers,
        body: serializedBody,
        signal: controller.signal,
      });
    } catch (error: unknown) {
      if (isAbortOrTimeoutError(error, controller.signal.aborted)) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_TIMEOUT,
          status: null,
          message: `Timeout richiesta API superato dopo ${this.timeoutMs} ms su ${endpoint}.`,
          retryable: true,
          requestId,
          endpoint,
        });
      }

      const detailMessage =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Errore di rete durante la comunicazione con il gateway API.';

      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: detailMessage,
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  /**
   * Esegue una richiesta HTTP POST tipizzata con AbortController timeout, silent refresh & single-retry
   * su HTTP 401 Unauthorized (F-01) e mappatura errori ApiGatewayError.
   *
   * @param endpoint - Percorso relativo dell'endpoint API
   * @param payload - Corpo JSON serializzabile della richiesta
   * @param siloPartition - Partizione Silo opzionale da propagare nell'header
   * @returns Envelope EngineApiResponse con payload deserializzato
   */
  private async postJson<TReq, TRes>(
    endpoint: string,
    payload: TReq,
    siloPartition?: DataSiloPartition
  ): Promise<EngineApiResponse<TRes>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();
    const idempotencyKey = generateUuidV4();
    const url = buildEndpointUrl(this.baseUrl, endpoint);
    const headers = await this.buildRequestHeaders(requestId, idempotencyKey, siloPartition);
    const serializedBody = JSON.stringify(payload);

    let response = await this.executeFetchWithTimeout(
      url,
      headers,
      serializedBody,
      requestId,
      endpoint
    );

    // Su 401 Unauthorized esegue al massimo un retry dopo silent refresh tramite onUnauthorized (F-01)
    if (response.status === HTTP_STATUS_UNAUTHORIZED && this.onUnauthorized) {
      const refreshedToken = await this.onUnauthorized();
      if (typeof refreshedToken === 'string' && refreshedToken.trim().length > 0) {
        const retryHeaders: Record<string, string> = {
          ...headers,
          [HEADER_AUTHORIZATION]: `${AUTH_SCHEME_BEARER} ${refreshedToken.trim()}`,
        };
        response = await this.executeFetchWithTimeout(
          url,
          retryHeaders,
          serializedBody,
          requestId,
          endpoint
        );
      }
    }

    if (!response.ok) {
      const mapped = mapHttpStatusToGatewayError(response.status);
      const errorBody = await extractErrorPayload(response);
      throw new ApiGatewayError({
        code: mapped.code,
        status: response.status,
        message: errorBody.message ?? mapped.defaultMessage,
        retryable: mapped.retryable,
        requestId,
        endpoint,
        details: errorBody.details,
      });
    }

    const data = (await response.json()) as TRes;
    return {
      data,
      executionSource: EXECUTION_SOURCE_CLOUD,
      latencyMs: computeElapsedLatencyMs(startedAtMs),
      requestId,
    };
  }
}
