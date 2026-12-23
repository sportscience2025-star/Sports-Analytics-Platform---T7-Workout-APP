/**
 * src/services/api/base-bff-client.ts
 *
 * Scopo:
 * Classe base astratta e helper riutilizzabili per i client BFF Thin-Client verso l'API Gateway:
 * incapsula `postJson` / `getJson`, timeout `AbortController`, rilevamento offline, classificazione
 * errori rete/timeout, guardie Tier/Silo (`assertTier3Silo2`, `assertMinimumTier`, `assertRequiredSilo`)
 * e iniezione automatica dei callback di autenticazione JWT Bearer / `X-Club-Tenant-ID` / silent refresh 401
 * da `auth-context-registry.ts`.
 *
 * Usato da:
 * - Client BFF di dominio in `src/services/api/*-client.ts`.
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/utils/uuid.ts`
 * - `src/services/api/api-client.ts`
 * - `src/services/api/auth-context-registry.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/http-engine-adapter.ts`
 *
 * Conforme ad ADR-01 (Thin-Client), ADR-02 (Silos Multi-Tenant), Regola 01 (strict TS, zero any, zero emoji)
 * e Regola 02 (costanti MAIUSCOLE, JSDoc completo).
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import { generateUuidV4 } from '../../utils/uuid';
import { CLOUD_BACKEND_FLAG_ENABLED, readApiEnvironment } from './api-client';
import { getApiAuthCallbacks } from './auth-context-registry';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNAUTHORIZED,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
} from './contracts';
import { computeElapsedLatencyMs, nowMs } from './engine-adapter';
import {
  AUTH_SCHEME_BEARER,
  DEFAULT_API_TIMEOUT_MS,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type ClubTenantIdProvider,
  type FetchLike,
  type UnauthorizedRefreshHandler,
} from './http-engine-adapter';

// ============================================================================
// COSTANTI DI TRASPORTO, GERARCHIA TIER E MESSAGGI PREDEFINITI (REGOLA 02)
// ============================================================================

export const HTTP_METHOD_GET = 'GET' as const;

const ABORT_ERROR_NAME = 'AbortError';
const DEFAULT_ERR_TIER3_ONLY = 'ERR_TIER3_ONLY';
const DEFAULT_ERR_SILO2_REQUIRED = 'ERR_SILO2_REQUIRED';
const DEFAULT_ERR_MIN_TIER_REQUIRED = 'ERR_MINIMUM_TIER_REQUIRED';
const DEFAULT_ERR_SILO_FORBIDDEN = 'ERR_SILO_FORBIDDEN';
const DEFAULT_NETWORK_UNAVAILABLE_MESSAGE =
  'Connessione di rete non disponibile per la chiamata al gateway API.';
const DEFAULT_NETWORK_ERROR_MESSAGE =
  'Errore di rete durante la comunicazione con il gateway API.';

const TIER_RANK: Readonly<Record<TierLevel, number>> = Object.freeze({
  tier1: 1,
  tier2: 2,
  tier3: 3,
});

// ============================================================================
// TIPI E OPZIONI CONFIGURAZIONE BASE BFF CLIENT
// ============================================================================

/** Opzioni di configurazione per qualsiasi client BFF che estende `BaseBffClient` */
export interface BaseBffClientOptions {
  readonly baseUrl?: string;
  readonly apiBaseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly useCloudBackend?: boolean | string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly fetchFn?: FetchLike;
  readonly getAuthToken?: AuthTokenProvider;
  readonly getClubTenantId?: ClubTenantIdProvider;
  readonly onUnauthorized?: UnauthorizedRefreshHandler;
  readonly defaultSiloPartition?: DataSiloPartition;
}

/** Opzioni per singola chiamata HTTP eseguita tramite `BaseBffClient` */
export interface BffRequestOptions {
  readonly clubId?: string;
  readonly siloPartition?: DataSiloPartition;
  readonly requestId?: string;
  readonly idempotencyKey?: string;
  readonly extraHeaders?: Readonly<Record<string, string>>;
  readonly networkUnavailableMessage?: string;
  readonly networkErrorMessage?: string;
}

/** Parametri per la guardia di accesso stretta Tier 3 + Silo 2 Club Bunker */
export interface Tier3Silo2GuardParams {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly endpoint: string;
  readonly requestId?: string;
  readonly tierErrorCode?: string;
  readonly siloErrorCode?: string;
  readonly tierErrorMessage?: string;
  readonly siloErrorMessage?: string;
}

/** Parametri per la guardia generica di livello minimo di abbonamento */
export interface MinimumTierGuardParams {
  readonly tier: TierLevel;
  readonly minimumTier: TierLevel;
  readonly endpoint: string;
  readonly requestId?: string;
  readonly reasonCode?: string;
  readonly message?: string;
}

/** Parametri per la guardia generica di partizione Silo consentita */
export interface RequiredSiloGuardParams {
  readonly siloPartition: DataSiloPartition;
  readonly allowedSilos: readonly DataSiloPartition[];
  readonly endpoint: string;
  readonly requestId?: string;
  readonly reasonCode?: string;
  readonly message?: string;
}

// ============================================================================
// HELPER PURI DI RETE, URL, ERRORI E GUARDIE TIER / SILO
// ============================================================================

/**
 * Normalizza e combina URL base ed endpoint garantendo un singolo separatore slash.
 *
 * @param baseUrl - URL base del gateway API
 * @param endpoint - Percorso relativo dell'endpoint REST
 * @returns URL completo pronto per `fetch`
 */
export function buildBffEndpointUrl(baseUrl: string, endpoint: string): string {
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${normalizedBase}${normalizedEndpoint}`;
}

/**
 * Determina in modo puro se il runtime corrente risulta offline (simulazione esplicita o `navigator.onLine`).
 *
 * @param simulateOffline - Flag opzionale per simulare lo stato offline in test o UI
 * @returns `true` se il runtime è offline, `false` altrimenti
 */
export function isRuntimeOffline(simulateOffline?: boolean): boolean {
  if (simulateOffline === true) {
    return true;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  return false;
}

/**
 * Verifica se un'eccezione catturata corrisponde a un errore di rete o timeout di `ApiGatewayError`,
 * consentendo ai client BFF di attivare il fallback locale o l'accodamento offline.
 *
 * @param error - Eccezione sconosciuta catturata durante la chiamata HTTP
 * @returns `true` se l'errore è `API_ERROR_CODE_NETWORK` oppure `API_ERROR_CODE_TIMEOUT`
 */
export function isNetworkOrTimeoutError(error: unknown): boolean {
  return (
    error instanceof ApiGatewayError &&
    (error.code === API_ERROR_CODE_NETWORK || error.code === API_ERROR_CODE_TIMEOUT)
  );
}

/**
 * Normalizza un flag booleano o stringa di abilitazione backend cloud combinandolo con il default di ambiente.
 *
 * @param explicitFlag - Flag esplicito da opzioni client (`boolean | string | undefined`)
 * @param envDefault - Valore di default letto da `readApiEnvironment()`
 * @returns `true` se la modalità cloud HTTP è attiva
 */
export function resolveCloudEnabledFlag(
  explicitFlag: boolean | string | undefined,
  envDefault: boolean
): boolean {
  if (typeof explicitFlag === 'boolean') {
    return explicitFlag;
  }
  if (typeof explicitFlag === 'string') {
    return explicitFlag.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED;
  }
  return envDefault;
}

/**
 * Verifica che il chiamante operi contemporaneamente su `tier3` e `silo2_club_bunker` (ADR-02).
 * In caso contrario solleva un `ApiGatewayError` con HTTP 403 e codice ragione strutturato in `details`.
 *
 * @param params - Contesto Tier/Silo, endpoint e codici/messaggi di errore personalizzabili
 */
export function assertTier3Silo2(params: Tier3Silo2GuardParams): void {
  if (params.tier !== TIER_LEVEL_ELITE) {
    const reasonCode = params.tierErrorCode ?? DEFAULT_ERR_TIER3_ONLY;
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        params.tierErrorMessage ??
        'Funzionalità riservata al Piano Club (livello superiore richiesto).',
      retryable: false,
      requestId: params.requestId,
      endpoint: params.endpoint,
      details: { reasonCode, tier: params.tier },
    });
  }

  if (params.siloPartition !== SILO2_CLUB_BUNKER) {
    const reasonCode = params.siloErrorCode ?? DEFAULT_ERR_SILO2_REQUIRED;
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        params.siloErrorMessage ??
        'Operazione consentita esclusivamente nello spazio riservato del Club.',
      retryable: false,
      requestId: params.requestId,
      endpoint: params.endpoint,
      details: { reasonCode, siloPartition: params.siloPartition },
    });
  }
}

/**
 * Verifica che il piano attivo raggiunga almeno il livello minimo richiesto (`tier1 < tier2 < tier3`).
 *
 * @param params - Piano corrente, piano minimo richiesto ed endpoint di riferimento
 */
export function assertMinimumTier(params: MinimumTierGuardParams): void {
  if (TIER_RANK[params.tier] < TIER_RANK[params.minimumTier]) {
    const reasonCode = params.reasonCode ?? DEFAULT_ERR_MIN_TIER_REQUIRED;
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        params.message ??
        'Livello di abbonamento insufficiente per accedere alla funzionalità richiesta.',
      retryable: false,
      requestId: params.requestId,
      endpoint: params.endpoint,
      details: {
        reasonCode,
        tier: params.tier,
        minimumTier: params.minimumTier,
      },
    });
  }
}

/**
 * Verifica che la partizione Silo attiva appartenga all'insieme delle partizioni consentite per l'operazione.
 *
 * @param params - Partizione corrente, elenco partizioni consentite ed endpoint di riferimento
 */
export function assertRequiredSilo(params: RequiredSiloGuardParams): void {
  if (!params.allowedSilos.includes(params.siloPartition)) {
    const reasonCode = params.reasonCode ?? DEFAULT_ERR_SILO_FORBIDDEN;
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        params.message ??
        'Ambiente dati non autorizzato per questa operazione.',
      retryable: false,
      requestId: params.requestId,
      endpoint: params.endpoint,
      details: {
        reasonCode,
        siloPartition: params.siloPartition,
        allowedSilos: params.allowedSilos,
      },
    });
  }
}

/**
 * Verifica se un valore sconosciuto è un oggetto plain indicizzabile.
 *
 * @param value - Valore decodificato da JSON
 * @returns `true` se `value` è un record non nullo e non array
 */
function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Estrae in sicurezza messaggio e dettagli da un payload di errore HTTP JSON senza lanciare eccezioni.
 *
 * @param response - Oggetto `Response` HTTP con stato non-2xx
 * @returns Messaggio testuale opzionale e dettagli opzionali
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
    const message =
      typeof rawMessage === 'string' && rawMessage.trim().length > 0
        ? rawMessage.trim()
        : undefined;
    return { message, details: parsed };
  } catch {
    return {};
  }
}

/**
 * Verifica se l'errore sollevato da `fetch` corrisponde a un timeout/abort di `AbortController`.
 *
 * @param error - Eccezione catturata
 * @param signalAborted - Stato del segnale `AbortController`
 * @returns `true` se l'errore deriva da timeout o abort
 */
function isAbortOrTimeoutError(error: unknown, signalAborted: boolean): boolean {
  if (signalAborted) {
    return true;
  }
  return error instanceof Error && error.name === ABORT_ERROR_NAME;
}

// ============================================================================
// CLASSE BASE ASTRATTA PER CLIENT BFF THIN-CLIENT
// ============================================================================

/**
 * Classe base astratta per i client BFF Thin-Client della piattaforma T7 Workout.
 * Incapsula configurazione ambiente, iniezione automatica di JWT Bearer / `X-Club-Tenant-ID` /
 * silent refresh su HTTP 401 tramite `auth-context-registry`, timeout `AbortController` e
 * normalizzazione uniforme di `ApiGatewayError` ed `EngineApiResponse`.
 */
export abstract class BaseBffClient {
  protected readonly baseUrl: string;
  protected readonly cloudEnabled: boolean;
  protected readonly timeoutMs: number;
  protected readonly fetchImpl?: FetchLike;
  protected readonly defaultSiloPartition?: DataSiloPartition;

  private readonly explicitAuthTokenProvider?: AuthTokenProvider;
  private readonly explicitClubTenantIdProvider?: ClubTenantIdProvider;
  private readonly explicitUnauthorizedHandler?: UnauthorizedRefreshHandler;

  /**
   * Inizializza il client BFF leggendo le variabili di ambiente di default e applicando
   * eventuali override espliciti (es. mock di `fetch`, timeout personalizzato o provider auth).
   *
   * @param options - Opzioni opzionali di configurazione rete, timeout e autenticazione
   */
  constructor(options: BaseBffClientOptions = {}) {
    const env = readApiEnvironment();
    const rawBaseUrl = options.baseUrl ?? options.apiBaseUrl ?? env.apiBaseUrl;
    this.baseUrl = rawBaseUrl.trim().replace(/\/+$/, '');

    const explicitCloudFlag =
      options.cloudEnabled !== undefined ? options.cloudEnabled : options.useCloudBackend;
    this.cloudEnabled = resolveCloudEnabledFlag(explicitCloudFlag, env.useCloudBackend);

    this.timeoutMs =
      options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? Math.floor(options.timeoutMs)
        : DEFAULT_API_TIMEOUT_MS;

    const resolvedFetch = options.fetchImpl ?? options.fetchFn;
    this.fetchImpl =
      resolvedFetch ??
      (typeof globalThis.fetch === 'function'
        ? (input: string, init?: RequestInit) => globalThis.fetch(input, init)
        : undefined);

    this.explicitAuthTokenProvider = options.getAuthToken;
    this.explicitClubTenantIdProvider = options.getClubTenantId;
    this.explicitUnauthorizedHandler = options.onUnauthorized;
    this.defaultSiloPartition = options.defaultSiloPartition;
  }

  /**
   * Verifica se il runtime corrente risulta offline delegando all'helper puro `isRuntimeOffline`.
   *
   * @param simulateOffline - Flag opzionale di simulazione offline
   * @returns `true` se offline
   */
  protected isRuntimeOffline(simulateOffline?: boolean): boolean {
    return isRuntimeOffline(simulateOffline);
  }

  /**
   * Determina se la richiesta può essere instradata al backend cloud HTTP.
   *
   * @param simulateOffline - Flag opzionale di simulazione offline
   * @returns `true` se il backend cloud è abilitato e il runtime non è offline
   */
  protected shouldUseCloud(simulateOffline?: boolean): boolean {
    return this.cloudEnabled && !this.isRuntimeOffline(simulateOffline);
  }

  /**
   * Costruisce un envelope `EngineApiResponse` per il percorso di simulazione locale.
   *
   * @param data - Payload di risposta calcolato localmente
   * @param startedAtMs - Timestamp iniziale ottenuto tramite `nowMs()`
   * @param requestId - Identificativo UUID v4 della richiesta
   * @returns Envelope conforme a `EngineApiResponse<TData>`
   */
  protected buildLocalResponse<TData>(
    data: TData,
    startedAtMs: number,
    requestId: string
  ): EngineApiResponse<TData> {
    return {
      data,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startedAtMs),
      requestId,
    };
  }

  /**
   * Esegue una richiesta HTTP POST JSON verso l'API Gateway con timeout `AbortController`,
   * header di sicurezza/idempotenza, silent refresh su HTTP 401 e mappatura `ApiGatewayError`.
   *
   * @param endpoint - Percorso relativo dell'endpoint REST
   * @param payload - Corpo JSON serializzabile della richiesta
   * @param options - Opzioni opzionali per tenant Club, Silo, requestId e header extra
   * @returns Envelope `EngineApiResponse<TResponse>` con `executionSource = 'CLOUD_RUN_HTTP'`
   */
  protected async postJson<TRequest, TResponse>(
    endpoint: string,
    payload: TRequest,
    options: BffRequestOptions = {}
  ): Promise<EngineApiResponse<TResponse>> {
    return this.requestJson<TResponse>(HTTP_METHOD_POST, endpoint, JSON.stringify(payload), options);
  }

  /**
   * Esegue una richiesta HTTP GET JSON verso l'API Gateway con timeout `AbortController`,
   * header di sicurezza, silent refresh su HTTP 401 e mappatura `ApiGatewayError`.
   *
   * @param endpoint - Percorso relativo dell'endpoint REST (eventualmente comprensivo di query string)
   * @param options - Opzioni opzionali per tenant Club, Silo, requestId e header extra
   * @returns Envelope `EngineApiResponse<TResponse>` con `executionSource = 'CLOUD_RUN_HTTP'`
   */
  protected async getJson<TResponse>(
    endpoint: string,
    options: BffRequestOptions = {}
  ): Promise<EngineApiResponse<TResponse>> {
    return this.requestJson<TResponse>(HTTP_METHOD_GET, endpoint, undefined, options);
  }

  /**
   * Risolve il token JWT Bearer attivo dando priorità al provider esplicito del client
   * e ricadendo automaticamente su `getApiAuthCallbacks().getAuthToken`.
   *
   * @returns Token JWT normalizzato oppure `undefined`
   */
  private async resolveAuthToken(): Promise<string | undefined> {
    const provider = this.explicitAuthTokenProvider ?? getApiAuthCallbacks().getAuthToken;
    if (!provider) {
      return undefined;
    }
    const rawToken = await provider();
    if (typeof rawToken === 'string' && rawToken.trim().length > 0) {
      return rawToken.trim();
    }
    return undefined;
  }

  /**
   * Risolve l'identificativo tenant Club (`X-Club-Tenant-ID`) dando priorità al parametro di chiamata,
   * quindi al provider esplicito del client e infine a `getApiAuthCallbacks().getClubTenantId`.
   *
   * @param explicitClubId - Identificativo Club passato sulla singola chiamata
   * @returns Identificativo tenant normalizzato oppure `undefined`
   */
  private resolveClubTenantId(explicitClubId?: string): string | undefined {
    if (typeof explicitClubId === 'string' && explicitClubId.trim().length > 0) {
      return explicitClubId.trim();
    }
    const provider = this.explicitClubTenantIdProvider ?? getApiAuthCallbacks().getClubTenantId;
    const rawClubId = provider ? provider() : undefined;
    if (typeof rawClubId === 'string' && rawClubId.trim().length > 0) {
      return rawClubId.trim();
    }
    return undefined;
  }

  /**
   * Risolve il gestore di silent refresh per HTTP 401 dando priorità all'override del client
   * e ricadendo su `getApiAuthCallbacks().onUnauthorized`.
   *
   * @returns Funzione di refresh token oppure `undefined`
   */
  private resolveUnauthorizedHandler(): UnauthorizedRefreshHandler | undefined {
    return this.explicitUnauthorizedHandler ?? getApiAuthCallbacks().onUnauthorized;
  }

  /**
   * Costruisce gli header HTTP canonici con correlazione richiesta, idempotenza, Silo, tenant Club e Bearer JWT.
   *
   * @param method - Metodo HTTP (`GET` o `POST`)
   * @param requestId - Identificativo univoco richiesta
   * @param idempotencyKey - Chiave di idempotenza UUID v4
   * @param options - Opzioni della singola richiesta
   * @returns Mappa di header pronta per `fetch`
   */
  private async buildHeaders(
    method: string,
    requestId: string,
    idempotencyKey: string,
    options: BffRequestOptions
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_REQUEST_ID]: requestId,
    };

    if (method !== HTTP_METHOD_GET) {
      headers[HEADER_CONTENT_TYPE] = MIME_APPLICATION_JSON;
      headers[HEADER_IDEMPOTENCY_KEY] = idempotencyKey;
    }

    const siloPartition = options.siloPartition ?? this.defaultSiloPartition;
    if (siloPartition) {
      headers[HEADER_SILO_PARTITION] = siloPartition;
    }

    const clubTenantId = this.resolveClubTenantId(options.clubId);
    if (clubTenantId) {
      headers[HEADER_CLUB_TENANT_ID] = clubTenantId;
    }

    const authToken = await this.resolveAuthToken();
    if (authToken) {
      headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${authToken}`;
    }

    if (options.extraHeaders) {
      for (const [key, value] of Object.entries(options.extraHeaders)) {
        headers[key] = value;
      }
    }

    return headers;
  }

  /**
   * Esegue una singola chiamata `fetch` con timeout `AbortController` e normalizzazione errori di trasporto.
   *
   * @param url - URL assoluto dell'endpoint
   * @param method - Metodo HTTP
   * @param headers - Header HTTP della richiesta
   * @param body - Corpo serializzato opzionale
   * @param requestId - Identificativo univoco della richiesta
   * @param endpoint - Percorso relativo dell'endpoint
   * @param networkErrorMessage - Messaggio opzionale di fallback per errori di rete
   * @returns Oggetto `Response` HTTP grezzo
   */
  private async executeFetchWithTimeout(
    url: string,
    method: string,
    headers: Record<string, string>,
    body: string | undefined,
    requestId: string,
    endpoint: string,
    networkErrorMessage?: string
  ): Promise<Response> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: networkErrorMessage ?? DEFAULT_NETWORK_UNAVAILABLE_MESSAGE,
        retryable: true,
        requestId,
        endpoint,
      });
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutHandle =
      controller !== null
        ? setTimeout(() => {
            controller.abort();
          }, this.timeoutMs)
        : null;

    try {
      return await this.fetchImpl(url, {
        method,
        headers,
        body,
        signal: controller ? controller.signal : undefined,
      });
    } catch (error: unknown) {
      const signalAborted = controller ? controller.signal.aborted : false;
      if (isAbortOrTimeoutError(error, signalAborted)) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_TIMEOUT,
          status: null,
          message: `Timeout gateway dopo ${this.timeoutMs} ms su ${endpoint}.`,
          retryable: true,
          requestId,
          endpoint,
        });
      }

      const detailMessage =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : (networkErrorMessage ?? DEFAULT_NETWORK_ERROR_MESSAGE);

      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: detailMessage,
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  /**
   * Pipeline HTTP completa con silent refresh & single-retry su HTTP 401 e decodifica JSON tipizzata.
   *
   * @param method - Metodo HTTP (`GET` o `POST`)
   * @param endpoint - Percorso relativo dell'endpoint REST
   * @param serializedBody - Payload JSON serializzato opzionale
   * @param options - Opzioni della singola chiamata
   * @returns Envelope `EngineApiResponse<TResponse>`
   */
  private async requestJson<TResponse>(
    method: string,
    endpoint: string,
    serializedBody: string | undefined,
    options: BffRequestOptions
  ): Promise<EngineApiResponse<TResponse>> {
    const requestId = options.requestId ?? generateUuidV4();
    const idempotencyKey = options.idempotencyKey ?? requestId;

    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: options.networkUnavailableMessage ?? DEFAULT_NETWORK_UNAVAILABLE_MESSAGE,
        retryable: true,
        requestId,
        endpoint,
      });
    }

    const startedAtMs = nowMs();
    const url = buildBffEndpointUrl(this.baseUrl, endpoint);
    const headers = await this.buildHeaders(method, requestId, idempotencyKey, options);

    let response = await this.executeFetchWithTimeout(
      url,
      method,
      headers,
      serializedBody,
      requestId,
      endpoint,
      options.networkErrorMessage
    );

    // Su HTTP 401 esegue al massimo un retry dopo silent refresh tramite auth-context-registry o override
    const onUnauthorized = this.resolveUnauthorizedHandler();
    if (response.status === HTTP_STATUS_UNAUTHORIZED && onUnauthorized) {
      const refreshedToken = await onUnauthorized();
      if (typeof refreshedToken === 'string' && refreshedToken.trim().length > 0) {
        const retryHeaders: Record<string, string> = {
          ...headers,
          [HEADER_AUTHORIZATION]: `${AUTH_SCHEME_BEARER} ${refreshedToken.trim()}`,
        };
        response = await this.executeFetchWithTimeout(
          url,
          method,
          retryHeaders,
          serializedBody,
          requestId,
          endpoint,
          options.networkErrorMessage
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

    const data = (await response.json()) as TResponse;
    return {
      data,
      executionSource: EXECUTION_SOURCE_CLOUD,
      latencyMs: computeElapsedLatencyMs(startedAtMs),
      requestId,
    };
  }
}
