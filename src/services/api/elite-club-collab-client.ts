/**
 * src/services/api/elite-club-collab-client.ts
 *
 * Scopo:
 * Facade sottile del client BFF Thin-Client per TASK-019B (Club Workgroups, Batch Multi-Upload
 * & Vector Telestrator - FLOW-2C #14 Tier 3). Estende `BaseBffClient` e riesporta integralmente
 * costanti, tipi e helper puri dai sottomoduli in `./elite-club-collab/`.
 *
 * Usato da:
 * - `src/services/api/index.ts`
 * - `src/features/catalog/*` (`ClubWorkgroupsManager`, `BatchMultiAthleteUploader`, `VectorTelestratorOverlay`)
 * - `tests/club-collab-telestrator.test.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/storage/sync-queue.ts`
 * - `src/services/api/base-bff-client.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/elite-club-collab/*`
 */

import { SILO2_CLUB_BUNKER } from '../../types/tier';
import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';
import { BaseBffClient, isNetworkOrTimeoutError } from './base-bff-client';
import { API_ERROR_CODE_VALIDATION, ApiGatewayError, HTTP_STATUS_UNPROCESSABLE_ENTITY, type EngineApiResponse } from './contracts';
import { generateUuidV4, nowMs } from './engine-adapter';
import { HTTP_METHOD_POST } from './http-engine-adapter';
import {
  DEFAULT_CLUB_ID, DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC, DEFAULT_USER_ID,
  ENDPOINT_BATCH_ATHLETE_UPLOAD, ENDPOINT_CLUB_WORKGROUPS, ENDPOINT_TELESTRATOR_ANNOTATIONS,
  ERR_BATCH_LIMIT_EXCEEDED, ERR_COLLAB_SILO2_REQUIRED, ERR_COLLAB_TIER3_ONLY, ERR_GDPR_CONSENT_REQUIRED,
  FULL_PROGRESS_PCT, MAX_BATCH_ATHLETES_UPLOAD, MAX_NORMALIZED_COORD, MIN_NORMALIZED_COORD,
  TELESTRATOR_SCHEMA_VERSION, ZERO_PROGRESS_PCT,
} from './elite-club-collab/constants';
import {
  applyExerciseShareToWorkgroupList, applyLocalBatchClipRetry, assertBatchUploadSize,
  assertCollabTier3Silo2, buildInitialClubWorkgroups, buildLocalBatchUploadJob,
  createLocalWorkgroupRecord, findBatchClipIndex, validateCreateWorkgroupRequest,
} from './elite-club-collab/rbacAndBatch';
import {
  buildTelestratorDocKey, convertAnnotationsToCanvasStrokes, createEmptyTelestratorDocument,
  deserializeTelestratorDocument, serializeTelestratorDocument,
} from './elite-club-collab/telestratorSync';
import type {
  BatchUploadJob, ClubWorkgroup, CreateWorkgroupRequest, EliteClubCollabClientOptions,
  ListWorkgroupsRequest, LoadTelestratorDocumentRequest, RetryBatchClipRequest,
  SaveTelestratorDocumentRequest, SaveTelestratorDocumentResult, ShareExerciseToWorkgroupRequest,
  SubmitBatchUploadRequest, TelestratorAnnotationDocument,
} from './elite-club-collab/types';

// Riesportazioni pubbliche invariate per piena retrocompatibilità
export {
  MAX_BATCH_ATHLETES_UPLOAD, ENDPOINT_CLUB_WORKGROUPS, ENDPOINT_BATCH_ATHLETE_UPLOAD,
  ENDPOINT_TELESTRATOR_ANNOTATIONS, ERR_COLLAB_TIER3_ONLY, ERR_COLLAB_SILO2_REQUIRED,
  ERR_BATCH_LIMIT_EXCEEDED, ERR_GDPR_CONSENT_REQUIRED, TELESTRATOR_SCHEMA_VERSION,
  DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC, MIN_NORMALIZED_COORD, MAX_NORMALIZED_COORD,
  FULL_PROGRESS_PCT, ZERO_PROGRESS_PCT,
  serializeTelestratorDocument, deserializeTelestratorDocument, convertAnnotationsToCanvasStrokes,
};
export type * from './elite-club-collab/types';

/**
 * Client BFF per collaborazione staff per reparto, batch multi-upload (<= 30)
 * con consenso GDPR Art. 9 e salvataggio documenti telestrator su Silo 2 Bunker.
 */
export class EliteClubCollabClient extends BaseBffClient {
  private readonly syncQueue: SyncQueueService;
  private readonly workgroupsByClub: Map<string, ClubWorkgroup[]> = new Map();
  private readonly telestratorDocs: Map<string, TelestratorAnnotationDocument> = new Map();

  /**
   * Inizializza il client collaborazione Club Bunker Tier 3.
   *
   * @param options - Opzioni di endpoint, timeout, fetch e coda offline
   */
  constructor(options: EliteClubCollabClientOptions = {}) {
    super({
      baseUrl: options.baseUrl,
      cloudEnabled: options.cloudEnabled,
      timeoutMs: options.timeoutMs,
      getAuthToken: options.getAuthToken,
      fetchImpl: options.fetchImpl,
      defaultSiloPartition: SILO2_CLUB_BUNKER,
    });
    this.syncQueue = options.syncQueue ?? syncQueueService;
  }

  /**
   * Restituisce o inizializza l'elenco in-memory dei workgroup di un club.
   *
   * @param clubId - Identificativo club
   * @returns Array mutabile locale dei workgroup
   */
  private getOrSeedClubWorkgroups(clubId: string): ClubWorkgroup[] {
    const key = clubId.trim() || DEFAULT_CLUB_ID;
    let existing = this.workgroupsByClub.get(key);
    if (!existing) {
      existing = buildInitialClubWorkgroups(key);
      this.workgroupsByClub.set(key, existing);
    }
    return existing;
  }

  /**
   * Elenca i workgroup per reparto del club su partizione Silo 2 Club Bunker.
   *
   * @param request - Filtro club, reparto opzionale, tier e partizione Silo 2
   * @returns Elenco dei workgroup filtrati
   */
  public async listWorkgroups(request: ListWorkgroupsRequest): Promise<EngineApiResponse<readonly ClubWorkgroup[]>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertCollabTier3Silo2(request.tier, request.siloPartition, ENDPOINT_CLUB_WORKGROUPS, requestId);

    if (this.cloudEnabled) {
      return this.postJson<ListWorkgroupsRequest & { readonly action: 'list' }, readonly ClubWorkgroup[]>(
        ENDPOINT_CLUB_WORKGROUPS,
        { ...request, action: 'list' },
        { clubId: request.clubId, siloPartition: SILO2_CLUB_BUNKER }
      );
    }
    const list = this.getOrSeedClubWorkgroups(request.clubId);
    const filtered = request.department ? list.filter((wg) => wg.department === request.department) : [...list];
    return this.buildLocalResponse(filtered, startMs, requestId);
  }

  /**
   * Crea un nuovo workgroup di reparto su Silo 2 Club Bunker associando atleti e ruoli staff.
   *
   * @param request - Dati del nuovo gruppo, reparto e membri
   * @returns Workgroup creato e persistito
   */
  public async createWorkgroup(request: CreateWorkgroupRequest): Promise<EngineApiResponse<ClubWorkgroup>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertCollabTier3Silo2(request.tier, request.siloPartition, ENDPOINT_CLUB_WORKGROUPS, requestId);
    const normalizedName = validateCreateWorkgroupRequest(request, requestId);

    if (this.cloudEnabled) {
      return this.postJson<CreateWorkgroupRequest & { readonly action: 'create' }, ClubWorkgroup>(
        ENDPOINT_CLUB_WORKGROUPS,
        { ...request, action: 'create' },
        { clubId: request.clubId, siloPartition: SILO2_CLUB_BUNKER }
      );
    }
    const created = createLocalWorkgroupRecord(request, normalizedName);
    this.getOrSeedClubWorkgroups(created.clubId).push(created);
    return this.buildLocalResponse(created, startMs, requestId);
  }

  /**
   * Condivide un esercizio e relative note tecniche con un workgroup di reparto su Silo 2.
   *
   * @param request - Workgroup target, ID esercizio e note tecniche
   * @returns Workgroup aggiornato
   */
  public async shareExerciseToWorkgroup(request: ShareExerciseToWorkgroupRequest): Promise<EngineApiResponse<ClubWorkgroup>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertCollabTier3Silo2(request.tier, request.siloPartition, ENDPOINT_CLUB_WORKGROUPS, requestId);

    const normalizedExerciseId = request.exerciseId.trim();
    if (!normalizedExerciseId) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Identificativo esercizio obbligatorio per la condivisione.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_WORKGROUPS,
      });
    }

    if (this.cloudEnabled) {
      try {
        return await this.postJson<ShareExerciseToWorkgroupRequest & { readonly action: 'share' }, ClubWorkgroup>(
          ENDPOINT_CLUB_WORKGROUPS,
          { ...request, action: 'share' },
          { clubId: request.clubId, siloPartition: SILO2_CLUB_BUNKER }
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
        await this.syncQueue.enqueue({
          idempotencyKey: requestId,
          endpoint: ENDPOINT_CLUB_WORKGROUPS,
          method: HTTP_METHOD_POST,
          payload: { ...request, action: 'share' },
          siloPartition: SILO2_CLUB_BUNKER,
          clubId: request.clubId.trim() || DEFAULT_CLUB_ID,
          userId: request.userId?.trim() || DEFAULT_USER_ID,
        });
      }
    }

    const updated = applyExerciseShareToWorkgroupList(
      this.getOrSeedClubWorkgroups(request.clubId),
      request.workgroupId,
      normalizedExerciseId,
      request.technicalNotes,
      requestId
    );
    return this.buildLocalResponse(updated, startMs, requestId);
  }

  /**
   * Invia un upload batch multi-atleta (fino a 30 atleti) con consenso GDPR Art. 9 e coda offline.
   *
   * @param request - Elenco clip atleti con flag consenso GDPR Art. 9
   * @returns Job batch con stati individuali e correzioni AI
   */
  public async submitBatchAthleteUpload(request: SubmitBatchUploadRequest): Promise<EngineApiResponse<BatchUploadJob>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertCollabTier3Silo2(request.tier, request.siloPartition, ENDPOINT_BATCH_ATHLETE_UPLOAD, requestId);
    assertBatchUploadSize(request.items.length, requestId);

    const clubId = request.clubId.trim() || DEFAULT_CLUB_ID;
    const userId = request.userId?.trim() || DEFAULT_USER_ID;
    const offline = this.isRuntimeOffline(request.simulateOffline);

    if (this.shouldUseCloud(request.simulateOffline)) {
      try {
        return await this.postJson<SubmitBatchUploadRequest, BatchUploadJob>(
          ENDPOINT_BATCH_ATHLETE_UPLOAD,
          request,
          { clubId, siloPartition: SILO2_CLUB_BUNKER }
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    const willQueueOffline = offline || this.cloudEnabled;
    const job = buildLocalBatchUploadJob(request, clubId, willQueueOffline);
    if (willQueueOffline) {
      const consentedItems = job.items.filter((item) => item.gdprArt9Consent);
      if (consentedItems.length > 0) {
        await this.syncQueue.enqueue({
          idempotencyKey: requestId,
          endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
          method: HTTP_METHOD_POST,
          payload: { jobId: job.jobId, exerciseId: job.exerciseId, exerciseName: job.exerciseName, clubId, items: consentedItems },
          siloPartition: SILO2_CLUB_BUNKER,
          clubId,
          userId,
        });
      }
    }
    return this.buildLocalResponse(job, startMs, requestId);
  }

  /**
   * Ritenta l'elaborazione di una singola clip nel job batch rispettando il consenso GDPR Art. 9.
   *
   * @param request - Job corrente, ID clip target ed eventuale override consenso GDPR Art. 9
   * @returns Job aggiornato con il nuovo stato della clip
   */
  public async retryBatchClipItem(request: RetryBatchClipRequest): Promise<EngineApiResponse<BatchUploadJob>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertCollabTier3Silo2(request.tier, request.siloPartition, ENDPOINT_BATCH_ATHLETE_UPLOAD, requestId);
    const targetIndex = findBatchClipIndex(request.job, request.clipId, requestId);

    if (this.cloudEnabled) {
      return this.postJson<RetryBatchClipRequest & { readonly action: 'retry_clip' }, BatchUploadJob>(
        ENDPOINT_BATCH_ATHLETE_UPLOAD,
        { ...request, action: 'retry_clip' },
        { clubId: request.job.clubId, siloPartition: SILO2_CLUB_BUNKER }
      );
    }
    return this.buildLocalResponse(applyLocalBatchClipRetry(request, targetIndex), startMs, requestId);
  }

  /**
   * Persiste un documento telestrator vettoriale su Silo 2 Club Bunker separato dai fotogrammi video.
   *
   * @param request - Documento telestrator validato, tier e partizione Silo 2
   * @returns Risultato salvataggio e flag accodamento offline
   */
  public async saveTelestratorDocument(request: SaveTelestratorDocumentRequest): Promise<EngineApiResponse<SaveTelestratorDocumentResult>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertCollabTier3Silo2(request.tier, request.siloPartition, ENDPOINT_TELESTRATOR_ANNOTATIONS, requestId);

    const validatedDoc = deserializeTelestratorDocument(serializeTelestratorDocument(request.document));
    const updatedDoc: TelestratorAnnotationDocument = { ...validatedDoc, updatedAtIso: new Date().toISOString() };
    this.telestratorDocs.set(buildTelestratorDocKey(updatedDoc.clubId, updatedDoc.exerciseId, updatedDoc.streamId), updatedDoc);

    const offline = this.isRuntimeOffline(request.simulateOffline);
    if (this.shouldUseCloud(request.simulateOffline)) {
      try {
        return await this.postJson<SaveTelestratorDocumentRequest, SaveTelestratorDocumentResult>(
          ENDPOINT_TELESTRATOR_ANNOTATIONS,
          { ...request, document: updatedDoc },
          { clubId: updatedDoc.clubId, siloPartition: SILO2_CLUB_BUNKER }
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    if (offline || this.cloudEnabled) {
      const txId = await this.syncQueue.enqueue({
        idempotencyKey: requestId,
        endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
        method: HTTP_METHOD_POST,
        payload: updatedDoc,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: updatedDoc.clubId,
        userId: request.userId?.trim() || DEFAULT_USER_ID,
      });
      return this.buildLocalResponse({ document: updatedDoc, queuedOffline: true, queueTransactionId: txId }, startMs, requestId);
    }
    return this.buildLocalResponse({ document: updatedDoc, queuedOffline: false }, startMs, requestId);
  }

  /**
   * Carica il documento telestrator vettoriale associato a club/esercizio/stream su Silo 2.
   *
   * @param request - Identificativi club, esercizio, stream, tier e Silo 2
   * @returns Documento esistente oppure nuovo documento vuoto separato dai frame video
   */
  public async loadTelestratorDocument(request: LoadTelestratorDocumentRequest): Promise<EngineApiResponse<TelestratorAnnotationDocument>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertCollabTier3Silo2(request.tier, request.siloPartition, ENDPOINT_TELESTRATOR_ANNOTATIONS, requestId);

    if (this.cloudEnabled) {
      return this.postJson<LoadTelestratorDocumentRequest & { readonly action: 'load' }, TelestratorAnnotationDocument>(
        ENDPOINT_TELESTRATOR_ANNOTATIONS,
        { ...request, action: 'load' },
        { clubId: request.clubId, siloPartition: SILO2_CLUB_BUNKER }
      );
    }
    const docKey = buildTelestratorDocKey(request.clubId, request.exerciseId, request.streamId);
    const resolved =
      this.telestratorDocs.get(docKey) ??
      createEmptyTelestratorDocument(request.clubId, request.exerciseId, request.streamId);
    return this.buildLocalResponse(resolved, startMs, requestId);
  }
}

/**
 * Factory helper per istanziare `EliteClubCollabClient`.
 *
 * @param options - Opzioni opzionali di endpoint, timeout, fetch e syncQueue
 * @returns Nuova istanza di `EliteClubCollabClient`
 */
export function createEliteClubCollabClient(options: EliteClubCollabClientOptions = {}): EliteClubCollabClient {
  return new EliteClubCollabClient(options);
}

export const eliteClubCollabClient = new EliteClubCollabClient();
