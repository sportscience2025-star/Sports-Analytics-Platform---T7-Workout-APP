/**
 * src/services/api/pro-favorites-client.ts
 * Client BFF Thin-Client per i Preferiti Pro (FLOW-6B #12 — Piano Professionista).
 *
 * Funzionalità:
 * - Cartelle tematiche a singolo livello (gerarchie multi-livello riservate al Piano Club).
 * - Tag personalizzati con filtro deterministico per cartella e intersezione tag.
 * - Salvataggio di esercizi, video 1080p, modelli programma riutilizzabili (`program_template`),
 *   fonti scientifiche e riferimenti ad appunti locali (`local_study_note`).
 * - Clonazione 1:1 di un modello programma per un singolo cliente (blocco broadcast di squadra).
 * - Fallback automatico cross-device alla scheda di sintesi cloud per appunti locali assenti.
 * - Deny-list rigorosa su qualsiasi puntatore `DATA_ANALYSIS_*` (Data Analisi isolata).
 * - Isolamento rigoroso su `silo1_pro` in Piano Pro (mai `silo2_club_bunker`).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import {
  SILO1_PRO,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import {
  athleteScopedStorage,
  type AthleteScopedStorageService,
  type AthleteStorageScope,
} from '../storage/athlete-scoped-storage';
import { SyncQueueService, syncQueueService } from '../storage/sync-queue';
import type { FavoriteItemType, StudyNoteRecord } from '../storage/types';
import { generateUuidV4 } from '../../utils/uuid';
import { BaseBffClient, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  type EngineApiResponse,
} from './contracts';
import { nowMs } from './engine-adapter';

// ============================================================================
// COSTANTI ENDPOINT, LIMITI E CODICI ERRORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_PRO_FAVORITES = `${API_BASE_PATH}/pro/favorites`;
export const ENDPOINT_PRO_FAVORITE_FOLDERS = `${API_BASE_PATH}/pro/favorites/folders`;
export const ENDPOINT_PRO_FAVORITE_TAGS = `${API_BASE_PATH}/pro/favorites/tags`;
export const ENDPOINT_PRO_TEMPLATE_CLONE = `${API_BASE_PATH}/pro/favorites/templates`;

export const ERR_PRO_FAVORITES_TIER2_REQUIRED = 'PRO_FAVORITES_TIER2_REQUIRED';
export const ERR_PRO_FAVORITES_SILO1_PRO_ONLY = 'PRO_FAVORITES_SILO1_PRO_ONLY';
export const ERR_DATA_ANALYSIS_ISOLATION_TIER2 = 'DATA_ANALYSIS_ISOLATION_TIER2';
export const ERR_PRO_BROADCAST_FORBIDDEN = 'PRO_BROADCAST_FORBIDDEN';
export const ERR_PRO_NESTED_FOLDER_FORBIDDEN = 'PRO_NESTED_FOLDER_FORBIDDEN';
export const ERR_PRO_INVALID_FOLDER_NAME = 'PRO_INVALID_FOLDER_NAME';
export const ERR_PRO_INVALID_TAG_NAME = 'PRO_INVALID_TAG_NAME';
export const ERR_PRO_TEMPLATE_NOT_FOUND = 'PRO_TEMPLATE_NOT_FOUND';

export const MAX_PRO_FOLDERS = 40;
export const MAX_TAGS_PER_POINTER = 8;
export const MAX_FOLDER_NAME_LENGTH = 60;
export const MAX_TAG_LENGTH = 32;

const PRO_WORKSPACE_KV_KEY = 'pro_favorites_workspace_v1';
const DATA_ANALYSIS_REGEX = /data_analysis/i;
const HTTP_STATUS_BAD_REQUEST = 400;
const HTTP_STATUS_NOT_FOUND = 404;

// ============================================================================
// CONTRATTI DTO (FLOW-6B #12)
// ============================================================================

export interface ProFavoriteFolder {
  readonly folderId: string;
  readonly name: string;
  readonly colorAccent?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProFavoritePointer {
  readonly bookmarkId: string;
  readonly itemType: FavoriteItemType;
  readonly itemId: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly folderId?: string | null;
  readonly tags: readonly string[];
  readonly sourcePaperId?: string;
  readonly localStudyNoteId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProFavoritesWorkspaceData {
  readonly folders: readonly ProFavoriteFolder[];
  readonly tags: readonly string[];
  readonly pointers: readonly ProFavoritePointer[];
}

export interface ProFavoritesContextInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly userId: string;
  readonly simulateOffline?: boolean;
}

export interface GetProWorkspaceRequest extends ProFavoritesContextInput {
  readonly folderId?: string | null | 'unfiled';
  readonly requiredTags?: readonly string[];
}

export interface CreateProFolderRequest extends ProFavoritesContextInput {
  readonly name: string;
  readonly parentFolderId?: string | null;
  readonly colorAccent?: string;
}

export interface DeleteProFolderRequest extends ProFavoritesContextInput {
  readonly folderId: string;
}

export interface SaveProPointerRequest extends ProFavoritesContextInput {
  readonly itemType: FavoriteItemType;
  readonly itemId: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly folderId?: string | null;
  readonly tags?: readonly string[];
  readonly sourcePaperId?: string;
  readonly localStudyNoteId?: string;
}

export interface UpdateProPointerOrganizationRequest extends ProFavoritesContextInput {
  readonly bookmarkId: string;
  readonly folderId?: string | null;
  readonly tags?: readonly string[];
}

export interface DeleteProPointerRequest extends ProFavoritesContextInput {
  readonly bookmarkId: string;
}

export interface CloneProTemplateRequest extends ProFavoritesContextInput {
  readonly bookmarkId: string;
  readonly targetClientIds: readonly string[];
}

export interface CloneProTemplateReceipt {
  readonly programDraftId: string;
  readonly sourceTemplateId: string;
  readonly templateTitle: string;
  readonly targetClientId: string;
  readonly clonedAt: string;
  readonly queuedTransactionId: string | null;
  readonly message: string;
}

export interface LocalStudyNoteResolution {
  readonly availableLocally: boolean;
  readonly note?: StudyNoteRecord;
  readonly fallbackPaperId: string | null;
  readonly fallbackHash: string;
  readonly fallbackMessage?: string;
}

export interface ProFavoritesClientOptions extends BaseBffClientOptions {
  readonly storageService?: AthleteScopedStorageService;
  readonly syncQueue?: SyncQueueService;
}

// ============================================================================
// HELPER PURI DI VALIDAZIONE E NORMALIZZAZIONE
// ============================================================================

/**
 * Determina se un identificativo o tipo risorsa proviene dalla sezione Data Analisi
 * (rigorosamente isolata e non salvabile nei Preferiti Pro).
 *
 * @param itemId - Identificativo della risorsa candidata
 * @param itemType - Tipo opzionale della risorsa
 * @returns `true` se la risorsa appartiene a Data Analisi
 */
export function isDataAnalysisPointer(itemId: string, itemType?: string): boolean {
  return (
    DATA_ANALYSIS_REGEX.test(itemId || '') ||
    (typeof itemType === 'string' && DATA_ANALYSIS_REGEX.test(itemType))
  );
}

/**
 * Normalizza un tag personalizzato (lowercase, trim, spazi convertiti in trattino, max 32 char).
 *
 * @param raw - Stringa tag inserita dall'utente
 * @returns Tag normalizzato oppure stringa vuota se non valido
 */
export function normalizeProTag(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9àèéìòù_-]/gi, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(0, MAX_TAG_LENGTH);
}

/**
 * Deduplica e normalizza un elenco di tag rispettando il limite per puntatore.
 */
function sanitizeTagList(rawTags?: readonly string[]): string[] {
  if (!rawTags || rawTags.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawTags) {
    const normalized = normalizeProTag(raw);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
      if (result.length >= MAX_TAGS_PER_POINTER) {
        break;
      }
    }
  }
  return result;
}

/**
 * Impone l'accesso minimo Piano Pro e l'isolamento rigoroso su `silo1_pro` (mai `silo2_club_bunker`).
 *
 * @param tier - Piano abbonamento attivo
 * @param siloPartition - Partizione dati corrente
 * @param requestId - ID richiesta
 * @param endpoint - Percorso endpoint REST
 */
export function assertProFavoritesAccess(
  tier: TierLevel,
  siloPartition: DataSiloPartition,
  requestId: string,
  endpoint: string
): void {
  if (tier === TIER_LEVEL_CONSUMER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Cartelle tematiche, tag e modelli di programma sono riservati al Piano Pro.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_PRO_FAVORITES_TIER2_REQUIRED, tier },
    });
  }

  if (tier === TIER_LEVEL_PRO && siloPartition !== SILO1_PRO) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'I Preferiti professionali devono essere archiviati nello spazio personale Pro.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_PRO_FAVORITES_SILO1_PRO_ONLY, siloPartition },
    });
  }
}

/**
 * Blocca la creazione di cartelle annidate (consentito solo singolo livello in Piano Pro).
 */
export function assertSingleLevelFolder(
  parentFolderId: string | null | undefined,
  requestId: string,
  endpoint: string
): void {
  if (typeof parentFolderId === 'string' && parentFolderId.trim().length > 0) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Nel Piano Pro sono supportate solo cartelle tematiche a singolo livello.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_PRO_NESTED_FOLDER_FORBIDDEN, parentFolderId },
    });
  }
}

/**
 * Impone la clonazione 1:1 verso un singolo cliente (blocco broadcast di squadra in Piano Pro).
 */
export function assertSingleClient1to1(
  targetClientIds: readonly string[],
  requestId: string,
  endpoint: string
): string {
  const cleaned = targetClientIds.map((id) => id.trim()).filter((id) => id.length > 0);
  if (cleaned.length !== 1) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'La clonazione di un modello nel Piano Pro è consentita verso un solo cliente alla volta.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_PRO_BROADCAST_FORBIDDEN, recipientsCount: cleaned.length },
    });
  }
  return cleaned[0];
}

/**
 * Verifica che il valore caricato dallo storage corrisponda alla struttura workspace valida.
 */
function normalizeWorkspaceSnapshot(raw: unknown): {
  folders: ProFavoriteFolder[];
  pointers: ProFavoritePointer[];
} {
  if (!raw || typeof raw !== 'object') {
    return { folders: [], pointers: [] };
  }
  const candidate = raw as { folders?: unknown; pointers?: unknown };
  const folders = Array.isArray(candidate.folders)
    ? (candidate.folders as ProFavoriteFolder[]).filter(
        (f) => f && typeof f.folderId === 'string' && typeof f.name === 'string'
      )
    : [];
  const pointers = Array.isArray(candidate.pointers)
    ? (candidate.pointers as ProFavoritePointer[]).filter(
        (p) => p && typeof p.bookmarkId === 'string' && typeof p.itemId === 'string'
      )
    : [];
  return { folders, pointers };
}

/**
 * Estrae e ordina l'elenco univoco di tag presenti in tutti i puntatori.
 */
function collectAllTags(pointers: readonly ProFavoritePointer[]): string[] {
  const set = new Set<string>();
  for (const ptr of pointers) {
    for (const tag of ptr.tags) {
      if (tag) {
        set.add(tag);
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
}

// ============================================================================
// CLIENT BFF THIN-CLIENT PREFERITI PRO (FLOW-6B #12)
// ============================================================================

/**
 * Client Thin-Client per cartelle tematiche a singolo livello, tag personalizzati,
 * clonazione 1:1 di template programma e fallback cross-device per appunti locali.
 */
export class ProFavoritesClient extends BaseBffClient {
  private readonly storage: AthleteScopedStorageService;
  private readonly syncQueue: SyncQueueService;

  /**
   * Crea un'istanza configurabile di `ProFavoritesClient`.
   *
   * @param options - Opzioni opzionali di rete, storage scoped e coda offline
   */
  public constructor(options: ProFavoritesClientOptions = {}) {
    super({
      ...options,
      defaultSiloPartition: SILO1_PRO,
    });
    this.storage = options.storageService ?? athleteScopedStorage;
    this.syncQueue = options.syncQueue ?? syncQueueService;
  }

  private buildScope(userId: string, siloPartition: DataSiloPartition): AthleteStorageScope {
    return { athleteId: userId.trim() || 'default', siloPartition };
  }

  private async loadWorkspaceRaw(
    userId: string,
    siloPartition: DataSiloPartition
  ): Promise<{ folders: ProFavoriteFolder[]; pointers: ProFavoritePointer[] }> {
    const scope = this.buildScope(userId, siloPartition);
    const saved = await this.storage.getScopedValue<unknown>(scope, PRO_WORKSPACE_KV_KEY);
    return normalizeWorkspaceSnapshot(saved);
  }

  private async persistWorkspaceRaw(
    userId: string,
    siloPartition: DataSiloPartition,
    snapshot: { readonly folders: readonly ProFavoriteFolder[]; readonly pointers: readonly ProFavoritePointer[] }
  ): Promise<void> {
    const scope = this.buildScope(userId, siloPartition);
    await this.storage.setScopedValue(scope, PRO_WORKSPACE_KV_KEY, snapshot);
  }

  private async enqueueOfflineIfNeeded(params: {
    readonly simulateOffline?: boolean;
    readonly endpoint: string;
    readonly method: 'POST' | 'PATCH' | 'DELETE';
    readonly payload: unknown;
    readonly siloPartition: DataSiloPartition;
    readonly userId: string;
    readonly idempotencyKey: string;
  }): Promise<string | null> {
    if (!this.isRuntimeOffline(params.simulateOffline)) {
      return null;
    }
    return this.syncQueue.enqueue({
      idempotencyKey: params.idempotencyKey,
      endpoint: params.endpoint,
      method: params.method,
      payload: params.payload,
      siloPartition: params.siloPartition,
      userId: params.userId,
    });
  }

  /**
   * Carica cartelle, tag e puntatori Pro applicando eventuali filtri deterministici.
   *
   * @param request - Contesto utente e filtri opzionali (`folderId`, `requiredTags`)
   * @returns Dati filtrati del workspace Preferiti Pro
   */
  public async getWorkspace(
    request: GetProWorkspaceRequest
  ): Promise<EngineApiResponse<ProFavoritesWorkspaceData>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertProFavoritesAccess(request.tier, request.siloPartition, requestId, ENDPOINT_PRO_FAVORITES);

    const snapshot = await this.loadWorkspaceRaw(request.userId, request.siloPartition);
    const allTags = collectAllTags(snapshot.pointers);
    const normalizedFilterTags = sanitizeTagList(request.requiredTags);

    const filteredPointers = snapshot.pointers.filter((ptr) => {
      if (request.folderId === 'unfiled') {
        if (ptr.folderId) return false;
      } else if (typeof request.folderId === 'string' && request.folderId.trim().length > 0) {
        if (ptr.folderId !== request.folderId) return false;
      }

      if (normalizedFilterTags.length > 0) {
        const ptrTagSet = new Set(ptr.tags);
        if (!normalizedFilterTags.every((t) => ptrTagSet.has(t))) {
          return false;
        }
      }
      return true;
    });

    return this.buildLocalResponse<ProFavoritesWorkspaceData>(
      {
        folders: snapshot.folders,
        tags: allTags,
        pointers: filteredPointers,
      },
      startMs,
      requestId
    );
  }

  /**
   * Crea una nuova cartella tematica a singolo livello nello spazio Pro.
   */
  public async createFolder(
    request: CreateProFolderRequest
  ): Promise<EngineApiResponse<ProFavoriteFolder>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertProFavoritesAccess(
      request.tier,
      request.siloPartition,
      requestId,
      ENDPOINT_PRO_FAVORITE_FOLDERS
    );
    assertSingleLevelFolder(request.parentFolderId, requestId, ENDPOINT_PRO_FAVORITE_FOLDERS);

    const cleanName = request.name.trim();
    if (!cleanName || cleanName.length > MAX_FOLDER_NAME_LENGTH) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: `Il nome della cartella deve avere tra 1 e ${MAX_FOLDER_NAME_LENGTH} caratteri.`,
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_FAVORITE_FOLDERS,
        details: { errorCode: ERR_PRO_INVALID_FOLDER_NAME },
      });
    }

    const snapshot = await this.loadWorkspaceRaw(request.userId, request.siloPartition);
    if (snapshot.folders.length >= MAX_PRO_FOLDERS) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: `Limite massimo di ${MAX_PRO_FOLDERS} cartelle tematiche raggiunto.`,
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_FAVORITE_FOLDERS,
        details: { errorCode: ERR_PRO_INVALID_FOLDER_NAME },
      });
    }

    const existing = snapshot.folders.find(
      (f) => f.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) {
      return this.buildLocalResponse<ProFavoriteFolder>(existing, startMs, requestId);
    }

    const nowIso = new Date().toISOString();
    const folder: ProFavoriteFolder = {
      folderId: `fld_${generateUuidV4().slice(0, 8)}`,
      name: cleanName,
      colorAccent: request.colorAccent,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await this.persistWorkspaceRaw(request.userId, request.siloPartition, {
      folders: [...snapshot.folders, folder],
      pointers: snapshot.pointers,
    });

    await this.enqueueOfflineIfNeeded({
      simulateOffline: request.simulateOffline,
      endpoint: ENDPOINT_PRO_FAVORITE_FOLDERS,
      method: 'POST',
      payload: folder,
      siloPartition: request.siloPartition,
      userId: request.userId,
      idempotencyKey: `pro-folder-add:${request.userId}:${folder.folderId}`,
    });

    return this.buildLocalResponse<ProFavoriteFolder>(folder, startMs, requestId);
  }

  /**
   * Elimina una cartella tematica spostando i puntatori associati in "Senza cartella".
   */
  public async deleteFolder(
    request: DeleteProFolderRequest
  ): Promise<EngineApiResponse<{ readonly deleted: boolean }>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertProFavoritesAccess(
      request.tier,
      request.siloPartition,
      requestId,
      `${ENDPOINT_PRO_FAVORITE_FOLDERS}/${request.folderId}`
    );

    const snapshot = await this.loadWorkspaceRaw(request.userId, request.siloPartition);
    const nextFolders = snapshot.folders.filter((f) => f.folderId !== request.folderId);
    const nextPointers = snapshot.pointers.map((ptr) =>
      ptr.folderId === request.folderId ? { ...ptr, folderId: null } : ptr
    );

    await this.persistWorkspaceRaw(request.userId, request.siloPartition, {
      folders: nextFolders,
      pointers: nextPointers,
    });

    return this.buildLocalResponse(
      { deleted: nextFolders.length !== snapshot.folders.length },
      startMs,
      requestId
    );
  }

  /**
   * Salva un puntatore relazionale Pro applicando la deny-list `DATA_ANALYSIS_*`.
   */
  public async savePointer(
    request: SaveProPointerRequest
  ): Promise<EngineApiResponse<ProFavoritePointer>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertProFavoritesAccess(request.tier, request.siloPartition, requestId, ENDPOINT_PRO_FAVORITES);

    if (isDataAnalysisPointer(request.itemId, request.itemType)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'I report e i video della sezione Data Analisi restano isolati e non possono essere salvati nei Preferiti del Piano Pro.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_FAVORITES,
        details: { errorCode: ERR_DATA_ANALYSIS_ISOLATION_TIER2, itemId: request.itemId },
      });
    }

    const cleanTags = sanitizeTagList(request.tags);
    const snapshot = await this.loadWorkspaceRaw(request.userId, request.siloPartition);
    const nowIso = new Date().toISOString();

    const existingIdx = snapshot.pointers.findIndex(
      (p) => p.itemType === request.itemType && p.itemId === request.itemId.trim()
    );

    const saved: ProFavoritePointer =
      existingIdx >= 0
        ? {
            ...snapshot.pointers[existingIdx],
            title: request.title.trim() || snapshot.pointers[existingIdx].title,
            subtitle: request.subtitle ?? snapshot.pointers[existingIdx].subtitle,
            folderId: request.folderId !== undefined ? request.folderId : snapshot.pointers[existingIdx].folderId,
            tags: cleanTags.length > 0 ? cleanTags : snapshot.pointers[existingIdx].tags,
            sourcePaperId: request.sourcePaperId ?? snapshot.pointers[existingIdx].sourcePaperId,
            localStudyNoteId: request.localStudyNoteId ?? snapshot.pointers[existingIdx].localStudyNoteId,
            updatedAt: nowIso,
          }
        : {
            bookmarkId: `pbm_${generateUuidV4().slice(0, 8)}`,
            itemType: request.itemType,
            itemId: request.itemId.trim(),
            title: request.title.trim() || request.itemId.trim(),
            subtitle: request.subtitle,
            folderId: request.folderId ?? null,
            tags: cleanTags,
            sourcePaperId: request.sourcePaperId,
            localStudyNoteId: request.localStudyNoteId,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

    const nextPointers =
      existingIdx >= 0
        ? snapshot.pointers.map((ptr, idx) => (idx === existingIdx ? saved : ptr))
        : [saved, ...snapshot.pointers];

    await this.persistWorkspaceRaw(request.userId, request.siloPartition, {
      folders: snapshot.folders,
      pointers: nextPointers,
    });

    await this.enqueueOfflineIfNeeded({
      simulateOffline: request.simulateOffline,
      endpoint: ENDPOINT_PRO_FAVORITES,
      method: 'POST',
      payload: saved,
      siloPartition: request.siloPartition,
      userId: request.userId,
      idempotencyKey: `pro-fav-save:${request.userId}:${saved.itemType}:${saved.itemId}`,
    });

    return this.buildLocalResponse<ProFavoritePointer>(saved, startMs, requestId);
  }

  /**
   * Aggiorna cartella assegnata e tag di un puntatore esistente.
   */
  public async updatePointerOrganization(
    request: UpdateProPointerOrganizationRequest
  ): Promise<EngineApiResponse<ProFavoritePointer>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertProFavoritesAccess(request.tier, request.siloPartition, requestId, ENDPOINT_PRO_FAVORITES);

    const snapshot = await this.loadWorkspaceRaw(request.userId, request.siloPartition);
    const idx = snapshot.pointers.findIndex((p) => p.bookmarkId === request.bookmarkId);
    if (idx < 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_NOT_FOUND,
        message: 'Puntatore preferito non trovato.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_FAVORITES,
      });
    }

    const updated: ProFavoritePointer = {
      ...snapshot.pointers[idx],
      folderId: request.folderId !== undefined ? request.folderId : snapshot.pointers[idx].folderId,
      tags: request.tags !== undefined ? sanitizeTagList(request.tags) : snapshot.pointers[idx].tags,
      updatedAt: new Date().toISOString(),
    };

    const nextPointers = snapshot.pointers.map((ptr, i) => (i === idx ? updated : ptr));
    await this.persistWorkspaceRaw(request.userId, request.siloPartition, {
      folders: snapshot.folders,
      pointers: nextPointers,
    });

    return this.buildLocalResponse<ProFavoritePointer>(updated, startMs, requestId);
  }

  /**
   * Rimuove un puntatore relazionale Pro senza intaccare le risorse sorgenti.
   */
  public async deletePointer(
    request: DeleteProPointerRequest
  ): Promise<EngineApiResponse<{ readonly deleted: boolean }>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertProFavoritesAccess(request.tier, request.siloPartition, requestId, ENDPOINT_PRO_FAVORITES);

    const snapshot = await this.loadWorkspaceRaw(request.userId, request.siloPartition);
    const nextPointers = snapshot.pointers.filter((p) => p.bookmarkId !== request.bookmarkId);
    await this.persistWorkspaceRaw(request.userId, request.siloPartition, {
      folders: snapshot.folders,
      pointers: nextPointers,
    });

    return this.buildLocalResponse(
      { deleted: nextPointers.length !== snapshot.pointers.length },
      startMs,
      requestId
    );
  }

  /**
   * Clona un template `'program_template'` verso un singolo cliente (1:1).
   * Blocca qualsiasi tentativo di invio multiplo broadcast nel Piano Pro.
   */
  public async cloneTemplateForClient(
    request: CloneProTemplateRequest
  ): Promise<EngineApiResponse<CloneProTemplateReceipt>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    const endpoint = `${ENDPOINT_PRO_TEMPLATE_CLONE}/${encodeURIComponent(request.bookmarkId)}/clone`;

    assertProFavoritesAccess(request.tier, request.siloPartition, requestId, endpoint);
    const targetClientId = assertSingleClient1to1(request.targetClientIds, requestId, endpoint);

    const snapshot = await this.loadWorkspaceRaw(request.userId, request.siloPartition);
    const templatePointer = snapshot.pointers.find(
      (p) => p.bookmarkId === request.bookmarkId && p.itemType === 'program_template'
    );

    if (!templatePointer) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_NOT_FOUND,
        message: 'Il modello di programma selezionato non è disponibile.',
        retryable: false,
        requestId,
        endpoint,
        details: { errorCode: ERR_PRO_TEMPLATE_NOT_FOUND, bookmarkId: request.bookmarkId },
      });
    }

    const programDraftId = `draft_${generateUuidV4().slice(0, 8)}`;
    const queuedTransactionId = await this.enqueueOfflineIfNeeded({
      simulateOffline: request.simulateOffline,
      endpoint,
      method: 'POST',
      payload: {
        source_template_id: templatePointer.itemId,
        target_client_id: targetClientId,
        program_draft_id: programDraftId,
      },
      siloPartition: request.siloPartition,
      userId: request.userId,
      idempotencyKey: `pro-clone:${request.userId}:${templatePointer.itemId}:${targetClientId}:${programDraftId}`,
    });

    return this.buildLocalResponse<CloneProTemplateReceipt>(
      {
        programDraftId,
        sourceTemplateId: templatePointer.itemId,
        templateTitle: templatePointer.title,
        targetClientId,
        clonedAt: new Date().toISOString(),
        queuedTransactionId,
        message: queuedTransactionId
          ? `Clonazione del modello "${templatePointer.title}" messa in coda per il cliente selezionato.`
          : `Bozza creata dal modello "${templatePointer.title}" per il cliente selezionato.`,
      },
      startMs,
      requestId
    );
  }

  /**
   * Risolve un puntatore `'local_study_note'` controllando la presenza locale in `STORE_STUDY_NOTES`.
   * Se assente (es. secondo dispositivo), degrada verso la scheda di sintesi cloud in `#fonti`.
   */
  public async resolveLocalStudyNote(
    scope: AthleteStorageScope,
    pointer: ProFavoritePointer
  ): Promise<LocalStudyNoteResolution> {
    const notes = await this.storage.getStudyNotes(scope, pointer.sourcePaperId);
    const matched = notes.find(
      (n) =>
        (pointer.localStudyNoteId && n.noteId === pointer.localStudyNoteId) ||
        n.noteId === pointer.itemId
    );

    if (matched) {
      return {
        availableLocally: true,
        note: matched,
        fallbackPaperId: pointer.sourcePaperId ?? matched.sourceId ?? null,
        fallbackHash: matched.sourceId ? `#fonti?paper=${encodeURIComponent(matched.sourceId)}` : '#fonti',
      };
    }

    const fallbackPaperId = pointer.sourcePaperId ?? null;
    return {
      availableLocally: false,
      fallbackPaperId,
      fallbackHash: fallbackPaperId
        ? `#fonti?paper=${encodeURIComponent(fallbackPaperId)}`
        : '#fonti',
      fallbackMessage:
        'Gli appunti locali risiedono sul dispositivo di origine: apertura della scheda di sintesi cloud.',
    };
  }
}

/**
 * Crea una nuova istanza configurabile di `ProFavoritesClient`.
 */
export function createProFavoritesClient(options?: ProFavoritesClientOptions): ProFavoritesClient {
  return new ProFavoritesClient(options);
}

export const proFavoritesClient = new ProFavoritesClient();
