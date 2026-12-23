/**
 * src/services/export/UnifiedExportService.ts
 * Scopo: Facade orchestratore unificato cross-modulo per l'esportazione documentale
 *        (XLSX sbloccato, PDF 1.4 statico, CSV UTF-8 BOM, Notes TXT, DOCX/PPTX via Cloud Engine 5
 *        con fallback automatico offline su SyncQueueService).
 * Usato da: services/export/index.ts, moduli Programming/Analysis/Workout, test suite.
 * Dipende da: exportTierGuard, csvNotesWriter, xlsxUnlockedWriter, pdfStaticWriter,
 *             api/api-client, api/auth-context-registry, api/http-engine-adapter, storage/sync-queue.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji), Regola 02 (costanti MAIUSCOLO, JSDoc)
 * e Regola 05 (fogli Excel sempre completamente modificabili, protected: false).
 */

import { SILO2_CLUB_BUNKER } from '../../types/tier';
import { readApiEnvironment } from '../api/api-client';
import { getApiAuthCallbacks } from '../api/auth-context-registry';
import {
  AUTH_SCHEME_BEARER, DEFAULT_API_TIMEOUT_MS, HEADER_ACCEPT, HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID, HEADER_CONTENT_TYPE, HEADER_IDEMPOTENCY_KEY, HEADER_SILO_PARTITION,
  HTTP_METHOD_POST, MIME_APPLICATION_JSON,
  type AuthTokenProvider, type ClubTenantIdProvider, type FetchLike, type UnauthorizedRefreshHandler,
} from '../api/http-engine-adapter';
import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';
import {
  CLOUD_EXPORT_ENDPOINT, EXPORT_MIME_TYPES, assertExportFormatAllowed, normalizeExportFilename,
  resolveTabularData, toStrictUint8Array, type ExportFormat, type UnifiedExportRequest, type UnifiedExportResult,
} from './exportTierGuard';
import { buildCsvContent, buildNotesContent, triggerBlobDownload } from './csvNotesWriter';
import { buildUnlockedExcelBytes } from './xlsxUnlockedWriter';
import { buildStaticPdfBytes } from './pdfStaticWriter';

// ============================================================================
// RE-EXPORT PUBBLICI (CONTRATTO INVARIATO PER CALLER E TEST SUITE)
// ============================================================================

export {
  ALLOWED_EXPORT_FORMATS_BY_TIER, CLOUD_EXPORT_ENDPOINT, EXPORT_MIME_TYPES, EXPORT_TIER_DENIED_CODE,
  ExportTierDeniedError, assertExportFormatAllowed, extractTabularDataFromProgram,
  type ExportCellValue, type ExportDeliveryMode, type ExportFormat, type UnifiedExportRequest, type UnifiedExportResult,
} from './exportTierGuard';
export {
  CSV_FORMULA_TRIGGER_PREFIXES, UTF8_BOM,
  buildCsvContent, buildNotesContent, sanitizeCsvCell, triggerBlobDownload,
} from './csvNotesWriter';
export { buildStaticPdfBytes } from './pdfStaticWriter';

// ============================================================================
// TIPI E COSTANTI DI ORCHESTRAZIONE CLOUD ENGINE 5
// ============================================================================

/** Opzioni di inizializzazione per UnifiedExportService */
export interface UnifiedExportServiceOptions {
  readonly syncQueue?: SyncQueueService;
  readonly apiBaseUrl?: string;
  readonly useCloudBackend?: boolean;
  readonly getAuthToken?: AuthTokenProvider;
  readonly getClubTenantId?: ClubTenantIdProvider;
  readonly onUnauthorized?: UnauthorizedRefreshHandler;
  readonly fetchFn?: FetchLike;
  readonly timeoutMs?: number;
  readonly isOnlineFn?: () => boolean;
}

const HTTP_SUCCESS_STATUS_MIN = 200;
const HTTP_SUCCESS_STATUS_MAX = 299;
const HTTP_STATUS_UNAUTHORIZED = 401;
const DEFAULT_OFFLINE_USER_ID = 'offline_export_user';
const DEFAULT_OFFLINE_CLUB_ID = 'offline_club_pending';
const TYPEOF_UNDEFINED = 'undefined';
const TYPEOF_FUNCTION = 'function';
const UUID_FALLBACK_TEMPLATE = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
const UUID_HEX_RADIX = 16;

/** Genera un identificatore UUID v4 per Idempotency-Key delle chiamate verso Engine 5. */
function generateIdempotencyKey(): string {
  if (typeof crypto !== TYPEOF_UNDEFINED && typeof crypto.randomUUID === TYPEOF_FUNCTION) {
    return crypto.randomUUID();
  }
  return UUID_FALLBACK_TEMPLATE.replace(/[xy]/g, (char) => {
    const rand = (Math.random() * UUID_HEX_RADIX) | 0;
    return (char === 'x' ? rand : (rand & 0x3) | 0x8).toString(UUID_HEX_RADIX);
  });
}

/** Risolve l'URL completo verso l'endpoint Cloud Run combinando baseUrl e percorso relativo. */
function buildCloudExportUrl(baseUrl: string, endpoint: string): string {
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${normalizedBase}${normalizedEndpoint}`;
}

/** Determina in sicurezza se il runtime corrente dispone di connettivita di rete attiva. */
function defaultIsOnline(): boolean {
  return typeof navigator === TYPEOF_UNDEFINED ? true : navigator.onLine !== false;
}

// ============================================================================
// CLASSE SERVIZIO UNIFICATO DI ESPORTAZIONE (FACADE)
// ============================================================================

/**
 * Servizio unificato di esportazione multi-formato con Tier Gating, generazione locale
 * offline-safe (PDF 1.4 binario, CSV BOM anti-injection, Notes TXT, XLSX sbloccato) e
 * integrazione Cloud Run Engine 5 con fallback automatico su coda offline per DOCX/PPTX.
 */
export class UnifiedExportService {
  private readonly syncQueue: SyncQueueService;
  private readonly apiBaseUrl: string;
  private readonly useCloudBackend: boolean;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly getClubTenantId?: ClubTenantIdProvider;
  private readonly onUnauthorized?: UnauthorizedRefreshHandler;
  private readonly fetchFn?: FetchLike;
  private readonly timeoutMs: number;
  private readonly isOnlineFn: () => boolean;

  /**
   * Inizializza UnifiedExportService con dipendenze iniettabili per test e produzione.
   * Mantiene il fallback automatico su getApiAuthCallbacks() per token e tenant club.
   */
  constructor(options: UnifiedExportServiceOptions = {}) {
    const env = readApiEnvironment();
    this.syncQueue = options.syncQueue ?? syncQueueService;
    this.apiBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();
    this.useCloudBackend =
      options.useCloudBackend !== undefined
        ? options.useCloudBackend
        : env.useCloudBackend || options.apiBaseUrl !== undefined || options.fetchFn !== undefined;
    this.getAuthToken = options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.getClubTenantId = options.getClubTenantId ?? (() => getApiAuthCallbacks().getClubTenantId?.());
    this.onUnauthorized =
      options.onUnauthorized ?? (() => getApiAuthCallbacks().onUnauthorized?.() ?? Promise.resolve(null));
    this.fetchFn =
      options.fetchFn ??
      (typeof globalThis.fetch === TYPEOF_FUNCTION
        ? (input: string, init?: RequestInit) => globalThis.fetch(input, init)
        : undefined);
    this.timeoutMs =
      options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? Math.floor(options.timeoutMs)
        : DEFAULT_API_TIMEOUT_MS;
    this.isOnlineFn = options.isOnlineFn ?? defaultIsOnline;
  }

  /** Esegue l'esportazione applicando Tier Gating e delegando al writer appropriato. */
  public async export(request: UnifiedExportRequest): Promise<UnifiedExportResult> {
    assertExportFormatAllowed(request.tier, request.format);
    const filename = normalizeExportFilename(request.filename, request.format);
    const mimeType = EXPORT_MIME_TYPES[request.format];

    if (request.format === 'pdf') {
      if (request.preferCloudEngine5) {
        return this.exportCloudDossier(request, filename, mimeType);
      }
      const tabular = resolveTabularData(request);
      const bytes = buildStaticPdfBytes(request.title, request.subtitle, tabular.headers, tabular.rows);
      return this.finalizeBlobResult(
        'pdf', filename, mimeType, bytes, 'LOCAL_BLOB', request.autoDownload,
        'Documento PDF statico generato correttamente in locale.'
      );
    }

    if (request.format === 'csv') {
      const tabular = resolveTabularData(request);
      const bytes = toStrictUint8Array(new TextEncoder().encode(buildCsvContent(tabular.headers, tabular.rows)));
      return this.finalizeBlobResult(
        'csv', filename, mimeType, bytes, 'LOCAL_BLOB', request.autoDownload,
        'File CSV generato con BOM UTF-8 e protezione anti-formula injection.'
      );
    }

    if (request.format === 'notes') {
      const notesText = buildNotesContent(request.title, request.subtitle, request.headers, request.rows, request.program);
      const bytes = toStrictUint8Array(new TextEncoder().encode(notesText));
      return this.finalizeBlobResult(
        'notes', filename, mimeType, bytes, 'LOCAL_BLOB', request.autoDownload,
        'Documento Notes (.txt) UTF-8 generato correttamente in locale.'
      );
    }

    if (request.format === 'xlsx') {
      const bytes = await buildUnlockedExcelBytes(request);
      return this.finalizeBlobResult(
        'xlsx', filename, mimeType, bytes, 'LOCAL_BLOB', request.autoDownload,
        'Cartella di lavoro Excel (.xlsx) generata in formato aperto e modificabile.'
      );
    }

    return this.exportCloudDossier(request, filename, mimeType);
  }

  /** Impacchetta i byte in Blob, attiva il download opzionale e restituisce UnifiedExportResult. */
  private finalizeBlobResult(
    format: ExportFormat,
    filename: string,
    mimeType: string,
    bytes: Uint8Array<ArrayBuffer>,
    deliveryMode: 'LOCAL_BLOB' | 'CLOUD_ENGINE_5',
    autoDownload: boolean | undefined,
    message: string
  ): UnifiedExportResult {
    const blob = new Blob([bytes], { type: mimeType });
    if (autoDownload) {
      triggerBlobDownload(blob, filename);
    }
    return { ok: true, format, filename, mimeType, deliveryMode, blob, bytes, protected: false, message };
  }

  /** Instrada DOCX/PPTX (o PDF pesante) verso Cloud Run Engine 5 con fallback su SyncQueueService offline. */
  private async exportCloudDossier(
    request: UnifiedExportRequest,
    filename: string,
    mimeType: string
  ): Promise<UnifiedExportResult> {
    const tabular = resolveTabularData(request);
    const cloudPayload = {
      format: request.format, filename, tier: request.tier, role: request.role,
      siloPartition: request.siloPartition, title: request.title, subtitle: request.subtitle,
      headers: tabular.headers, rows: tabular.rows, program: request.program,
    };

    const resolvedClubId = (request.clubId ?? this.getClubTenantId?.() ?? '').trim();
    const canCallCloud =
      this.isOnlineFn() && this.useCloudBackend && this.apiBaseUrl.length > 0 && this.fetchFn !== undefined;

    if (canCallCloud && this.fetchFn) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const url = buildCloudExportUrl(this.apiBaseUrl, CLOUD_EXPORT_ENDPOINT);
        const headers: Record<string, string> = {
          [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
          [HEADER_ACCEPT]: `${mimeType}, ${MIME_APPLICATION_JSON}`,
          [HEADER_SILO_PARTITION]: request.siloPartition,
          [HEADER_IDEMPOTENCY_KEY]: generateIdempotencyKey(),
        };
        if (resolvedClubId.length > 0) {
          headers[HEADER_CLUB_TENANT_ID] = resolvedClubId;
        }
        const rawToken = this.getAuthToken ? await this.getAuthToken() : undefined;
        if (typeof rawToken === 'string' && rawToken.trim().length > 0) {
          headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${rawToken.trim()}`;
        }

        const body = JSON.stringify(cloudPayload);
        let response = await this.fetchFn(url, { method: HTTP_METHOD_POST, headers, body, signal: controller.signal });

        if (response.status === HTTP_STATUS_UNAUTHORIZED && this.onUnauthorized) {
          const refreshedToken = await this.onUnauthorized();
          if (typeof refreshedToken === 'string' && refreshedToken.trim().length > 0) {
            headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${refreshedToken.trim()}`;
            response = await this.fetchFn(url, { method: HTTP_METHOD_POST, headers, body, signal: controller.signal });
          }
        }

        if (response.status >= HTTP_SUCCESS_STATUS_MIN && response.status <= HTTP_SUCCESS_STATUS_MAX) {
          const bytes = toStrictUint8Array(await response.arrayBuffer());
          return this.finalizeBlobResult(
            request.format, filename, mimeType, bytes, 'CLOUD_ENGINE_5', request.autoDownload,
            `Dossier ${request.format.toUpperCase()} generato tramite Cloud Run Engine 5.`
          );
        }
      } catch {
        // Fallback gestito sotto per evitare il blocco dell'interfaccia utente
      } finally {
        clearTimeout(timeoutHandle);
      }
    }

    if (request.offlineFallback === false) {
      return {
        ok: false, format: request.format, filename, mimeType, deliveryMode: 'CLOUD_ENGINE_5', protected: false,
        message: `Servizio Cloud Run Engine 5 non raggiungibile per l'esportazione ${request.format.toUpperCase()}.`,
      };
    }

    const effectiveUserId = (request.userId ?? '').trim() || DEFAULT_OFFLINE_USER_ID;
    const effectiveClubId =
      resolvedClubId.length > 0
        ? resolvedClubId
        : request.siloPartition === SILO2_CLUB_BUNKER ? DEFAULT_OFFLINE_CLUB_ID : undefined;

    const queuedTransactionId = await this.syncQueue.enqueue({
      endpoint: CLOUD_EXPORT_ENDPOINT,
      method: HTTP_METHOD_POST,
      payload: cloudPayload,
      siloPartition: request.siloPartition,
      userId: effectiveUserId,
      clubId: effectiveClubId,
    });

    return {
      ok: true, format: request.format, filename, mimeType, deliveryMode: 'QUEUED_OFFLINE',
      protected: false, queuedTransactionId,
      message: `Richiesta ${request.format.toUpperCase()} accodata offline su SyncQueueService (ID: ${queuedTransactionId}).`,
    };
  }
}

/** Istanza singleton condivisa di UnifiedExportService */
export const unifiedExportService = new UnifiedExportService();
