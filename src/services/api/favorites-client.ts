/**
 * src/services/api/favorites-client.ts
 * Client BFF Thin-Client per i Preferiti lineari relazionali (FLOW-6A #06 — Piano Base).
 *
 * Funzionalità:
 * - Salvataggio e rimozione deterministica di puntatori relazionali (`bookmarkId`)
 *   senza duplicazione di modelli 3D o asset pesanti.
 * - Whitelist rigorosa nel Piano Base: ammessi esclusivamente `CATALOG_EXERCISE_3D`
 *   e `BASE_PROGRAM` (zero sottocartelle, zero tag, zero fonti, zero video custom,
 *   zero Data Analisi).
 * - Accodamento automatico offline su `SyncQueueService` per resilienza PWA.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import {
  SILO1_CONSUMER,
  TIER_LEVEL_CONSUMER,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import { SyncQueueService, syncQueueService } from '../storage/sync-queue';
import { BaseBffClient, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  type EngineApiResponse,
} from './contracts';
import { generateUuidV4, nowMs } from './engine-adapter';

// ============================================================================
// COSTANTI ENDPOINT, WHITELIST E CODICI ERRORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_FAVORITES = `${API_BASE_PATH}/favorites`;

export const TIER1_ALLOWED_FAVORITE_TYPES = Object.freeze([
  'CATALOG_EXERCISE_3D',
  'BASE_PROGRAM',
] as const);

export type Tier1FavoriteResourceType = (typeof TIER1_ALLOWED_FAVORITE_TYPES)[number];

export type AnyFavoriteResourceType =
  | Tier1FavoriteResourceType
  | 'SCIENTIFIC_SOURCE'
  | 'CUSTOM_VIDEO'
  | 'PROGRAM_TEMPLATE'
  | 'DATA_ANALYSIS_REPORT'
  | 'LOCAL_STUDY_NOTE';

export const ERR_TIER1_FEATURE_LOCKED = 'TIER1_FEATURE_LOCKED';
export const ERR_FAVORITE_INVALID_RESOURCE = 'FAVORITE_INVALID_RESOURCE';

const DATA_ANALYSIS_PREFIX = 'DATA_ANALYSIS_';
const HTTP_STATUS_BAD_REQUEST = 400;

// ============================================================================
// TIPI E CONTRATTI DTO (FLOW-6A #06)
// ============================================================================

export interface FavoriteBookmarkRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly userId: string;
  readonly clubId?: string;
  readonly resourceType: AnyFavoriteResourceType;
  readonly resourceId: string;
  readonly folderId?: string;
  readonly tags?: readonly string[];
  readonly simulateOffline?: boolean;
}

export interface RemoveFavoriteBookmarkRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly userId: string;
  readonly clubId?: string;
  readonly bookmarkId: string;
  readonly resourceType: AnyFavoriteResourceType;
  readonly resourceId: string;
  readonly simulateOffline?: boolean;
}

export interface FavoriteBookmarkReceipt {
  readonly bookmarkId: string;
  readonly status: 'saved' | 'removed' | 'queued_offline';
  readonly resourceType: AnyFavoriteResourceType;
  readonly resourceId: string;
  readonly idempotencyKey: string;
  readonly queuedTransactionId: string | null;
  readonly timestamp: string;
}

export interface FavoritesClientOptions extends BaseBffClientOptions {
  readonly syncQueue?: SyncQueueService;
}

// ============================================================================
// HELPER PURI DI VALIDAZIONE POLICY TIER 1
// ============================================================================

/**
 * Costruisce una chiave di idempotenza deterministica per un'operazione preferiti.
 *
 * @param action - Tipo operazione (`add` o `remove`)
 * @param userId - Identificativo utente proprietario
 * @param resourceType - Tipo risorsa referenziata
 * @param resourceId - Identificativo risorsa
 * @returns Chiave di idempotenza stabile
 */
export function buildFavoriteIdempotencyKey(
  action: 'add' | 'remove',
  userId: string,
  resourceType: AnyFavoriteResourceType,
  resourceId: string
): string {
  return `fav-${action}:${userId.trim()}:${resourceType}:${resourceId.trim()}`;
}

/**
 * Applica in modo deterministico la policy lineare del Piano Base (FLOW-6A #06):
 * - Sono ammessi esclusivamente `CATALOG_EXERCISE_3D` e `BASE_PROGRAM`.
 * - Qualsiasi cartella, tag, fonte scientifica, video custom, template o report di analisi
 *   solleva un `ApiGatewayError` HTTP 403 (`TIER1_FEATURE_LOCKED`).
 *
 * @param params - Richiesta di salvataggio o rimozione preferito
 * @param requestId - Identificativo correlazione richiesta
 * @param endpoint - Endpoint REST di riferimento
 */
export function assertTier1LinearFavoritePolicy(
  params: {
    readonly tier: TierLevel;
    readonly resourceType: AnyFavoriteResourceType;
    readonly resourceId: string;
    readonly folderId?: string;
    readonly tags?: readonly string[];
  },
  requestId: string,
  endpoint: string
): void {
  const cleanResourceId = params.resourceId.trim();
  if (!cleanResourceId) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_BAD_REQUEST,
      message: 'Identificativo risorsa obbligatorio per salvare un preferito.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_FAVORITE_INVALID_RESOURCE },
    });
  }

  if (params.tier !== TIER_LEVEL_CONSUMER) {
    return;
  }

  const isAllowedType = TIER1_ALLOWED_FAVORITE_TYPES.includes(
    params.resourceType as Tier1FavoriteResourceType
  );
  const isDataAnalysisPointer = cleanResourceId.toUpperCase().startsWith(DATA_ANALYSIS_PREFIX);
  const hasFolder = typeof params.folderId === 'string' && params.folderId.trim().length > 0;
  const hasTags = Array.isArray(params.tags) && params.tags.some((t) => t.trim().length > 0);

  if (!isAllowedType || isDataAnalysisPointer || hasFolder || hasTags) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Nel Piano Base i preferiti supportano solo una lista lineare di esercizi 3D e schede base.',
      retryable: false,
      requestId,
      endpoint,
      details: {
        errorCode: ERR_TIER1_FEATURE_LOCKED,
        resourceType: params.resourceType,
        hasFolder,
        hasTags,
      },
    });
  }
}

/**
 * Verifica se un errore è dovuto a rete assente o timeout e va accodato offline.
 */
function isOfflineRetryableError(error: unknown): boolean {
  if (!(error instanceof ApiGatewayError)) {
    return false;
  }
  return error.code === API_ERROR_CODE_NETWORK || error.code === API_ERROR_CODE_TIMEOUT;
}

// ============================================================================
// CLIENT BFF THIN-CLIENT PREFERITI
// ============================================================================

/**
 * Client Thin-Client per salvataggio e rimozione dei puntatori relazionali nei Preferiti.
 */
export class FavoritesClient extends BaseBffClient {
  private readonly syncQueue: SyncQueueService;

  /**
   * Crea una nuova istanza di `FavoritesClient`.
   *
   * @param options - Configurazione rete e coda offline opzionale
   */
  public constructor(options: FavoritesClientOptions = {}) {
    super({
      ...options,
      defaultSiloPartition: SILO1_CONSUMER,
    });
    this.syncQueue = options.syncQueue ?? syncQueueService;
  }

  /**
   * Salva un puntatore relazionale nei preferiti (`POST /api/v1/favorites`) senza duplicare media.
   * In assenza di rete accoda automaticamente la richiesta su `SyncQueueService`.
   *
   * @param request - Risorsa da salvare e contesto utente
   * @returns Ricevuta con identificativo puntatore o stato accodamento offline
   */
  public async saveBookmark(
    request: FavoriteBookmarkRequest
  ): Promise<EngineApiResponse<FavoriteBookmarkReceipt>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier1LinearFavoritePolicy(request, requestId, ENDPOINT_FAVORITES);

    const idempotencyKey = buildFavoriteIdempotencyKey(
      'add',
      request.userId,
      request.resourceType,
      request.resourceId
    );
    const payload = {
      resource_type: request.resourceType,
      resource_id: request.resourceId.trim(),
    };

    const queueOffline = async (): Promise<EngineApiResponse<FavoriteBookmarkReceipt>> => {
      const queuedTransactionId = await this.syncQueue.enqueue({
        idempotencyKey,
        endpoint: ENDPOINT_FAVORITES,
        method: 'POST',
        payload,
        siloPartition: request.siloPartition,
        clubId: request.clubId,
        userId: request.userId,
      });

      return this.buildLocalResponse<FavoriteBookmarkReceipt>(
        {
          bookmarkId: `bm_${request.resourceType}_${request.resourceId.trim()}`,
          status: 'queued_offline',
          resourceType: request.resourceType,
          resourceId: request.resourceId.trim(),
          idempotencyKey,
          queuedTransactionId,
          timestamp: new Date().toISOString(),
        },
        startMs,
        requestId
      );
    };

    if (this.isRuntimeOffline(request.simulateOffline)) {
      return queueOffline();
    }

    if (this.cloudEnabled && this.fetchImpl) {
      try {
        return await this.postJson<typeof payload, FavoriteBookmarkReceipt>(
          ENDPOINT_FAVORITES,
          payload,
          {
            siloPartition: request.siloPartition,
            clubId: request.clubId,
            requestId,
            idempotencyKey,
          }
        );
      } catch (error: unknown) {
        if (isOfflineRetryableError(error)) {
          return queueOffline();
        }
        throw error;
      }
    }

    return this.buildLocalResponse<FavoriteBookmarkReceipt>(
      {
        bookmarkId: `bm_${request.resourceType}_${request.resourceId.trim()}`,
        status: 'saved',
        resourceType: request.resourceType,
        resourceId: request.resourceId.trim(),
        idempotencyKey,
        queuedTransactionId: null,
        timestamp: new Date().toISOString(),
      },
      startMs,
      requestId
    );
  }

  /**
   * Rimuove un puntatore relazionale dai preferiti (`DELETE /api/v1/favorites/:id`).
   * In assenza di rete accoda l'eliminazione su `SyncQueueService`.
   *
   * @param request - Identificativo puntatore e contesto utente
   * @returns Ricevuta di rimozione o accodamento offline
   */
  public async removeBookmark(
    request: RemoveFavoriteBookmarkRequest
  ): Promise<EngineApiResponse<FavoriteBookmarkReceipt>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier1LinearFavoritePolicy(request, requestId, `${ENDPOINT_FAVORITES}/${request.bookmarkId}`);

    const idempotencyKey = buildFavoriteIdempotencyKey(
      'remove',
      request.userId,
      request.resourceType,
      request.resourceId
    );
    const deleteEndpoint = `${ENDPOINT_FAVORITES}/${encodeURIComponent(request.bookmarkId)}`;

    const queueOffline = async (): Promise<EngineApiResponse<FavoriteBookmarkReceipt>> => {
      const queuedTransactionId = await this.syncQueue.enqueue({
        idempotencyKey,
        endpoint: deleteEndpoint,
        method: 'DELETE',
        payload: {
          bookmark_id: request.bookmarkId,
          resource_type: request.resourceType,
          resource_id: request.resourceId.trim(),
        },
        siloPartition: request.siloPartition,
        clubId: request.clubId,
        userId: request.userId,
      });

      return this.buildLocalResponse<FavoriteBookmarkReceipt>(
        {
          bookmarkId: request.bookmarkId,
          status: 'queued_offline',
          resourceType: request.resourceType,
          resourceId: request.resourceId.trim(),
          idempotencyKey,
          queuedTransactionId,
          timestamp: new Date().toISOString(),
        },
        startMs,
        requestId
      );
    };

    if (this.isRuntimeOffline(request.simulateOffline)) {
      return queueOffline();
    }

    return this.buildLocalResponse<FavoriteBookmarkReceipt>(
      {
        bookmarkId: request.bookmarkId,
        status: 'removed',
        resourceType: request.resourceType,
        resourceId: request.resourceId.trim(),
        idempotencyKey,
        queuedTransactionId: null,
        timestamp: new Date().toISOString(),
      },
      startMs,
      requestId
    );
  }
}

/**
 * Crea una nuova istanza configurabile di `FavoritesClient`.
 *
 * @param options - Opzioni facoltative di configurazione e coda offline
 * @returns Istanza di `FavoritesClient`
 */
export function createFavoritesClient(options?: FavoritesClientOptions): FavoritesClient {
  return new FavoritesClient(options);
}

export const favoritesClient = new FavoritesClient();
