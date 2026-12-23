/**
 * src/services/api/pro-video-client.ts
 * Client BFF Thin-Client per TASK-018 (Pro Custom Video Uploader, Trimmer & AI Coach Biomechanics):
 * - Validazione upload video 1080p (.mp4, .mov, .webm), FPS ideal 30/60 (mai exact: 60),
 *   instradamento mp4-muxer (< 100 MB) vs Cloud Run FFmpeg (>= 100 MB)
 * - AI Coach 70% server-side con grounding deterministico sui metadati dei 322 paper (NO RAG vettoriale in Tier 2)
 * - Condivisione rigorosa 1:1 su Silo 1 Pro con consenso esplicito GDPR Art. 9 e blocco HTTP 403 su broadcast
 *
 * Conforme a ADR-01, ADR-02, ADR-04, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import { scientificSources } from '../../data/sources';
import type { ProVideoTranscodingStrategy } from '../../types/exercise';
import {
  SILO1_PRO,
  TIER_LEVEL_CONSUMER,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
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
import { readApiEnvironment } from './api-client';
import { computeAuditSha256Hex } from './onboarding-client';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE VIDEO PRO, LIMITI ADR-04 & CODICI ERRORE (REGOLA 02)
// ============================================================================

export const MAX_PRO_VIDEO_RES = '1080p' as const;
export const MAX_PRO_VIDEO_WIDTH_PX = 1920;
export const MAX_PRO_VIDEO_HEIGHT_PX = 1080;
export const MAX_PRO_VIDEO_FPS_IDEAL = 60;
export const DEFAULT_PRO_VIDEO_FPS_IDEAL = 30;
export const CLIENT_MUXER_MAX_BYTES = 100 * 1024 * 1024;
export const MAX_PRO_SHARE_RECIPIENTS = 1;
export const AI_COACH_CONFIDENCE_RATIO = 0.7;
export const MAX_GROUNDED_CITATIONS = 3;

export const ALLOWED_PRO_VIDEO_EXTENSIONS = Object.freeze(['.mp4', '.mov', '.webm'] as const);
export const ALLOWED_PRO_VIDEO_MIMES = Object.freeze([
  'video/mp4',
  'video/quicktime',
  'video/webm',
] as const);

export const ENDPOINT_PRO_VIDEO_UPLOAD = `${API_BASE_PATH}/catalog/pro/videos`;
export const ENDPOINT_PRO_AI_COACH_RATIONALE = `${API_BASE_PATH}/catalog/pro/ai-coach-rationale`;
export const ENDPOINT_PRO_SHARE_1TO1 = `${API_BASE_PATH}/catalog/pro/share-1to1`;

export const PRO_VIDEO_ERROR_BROADCAST_FORBIDDEN = 'ERR_PRO_BROADCAST_FORBIDDEN_403';
export const PRO_VIDEO_ERROR_GDPR_CONSENT_REQUIRED = 'ERR_PRO_GDPR_ART9_REQUIRED';
export const PRO_VIDEO_ERROR_UNSUPPORTED_FORMAT = 'ERR_PRO_VIDEO_UNSUPPORTED_FORMAT';
export const PRO_VIDEO_ERROR_RESOLUTION_EXCEEDED = 'ERR_PRO_VIDEO_RESOLUTION_EXCEEDED';
export const PRO_VIDEO_ERROR_RAG_FORBIDDEN_TIER2 = 'ERR_PRO_VECTOR_RAG_FORBIDDEN_TIER2';
export const PRO_VIDEO_ERROR_TIER1_FORBIDDEN = 'ERR_PRO_VIDEO_TIER1_FORBIDDEN';

export type AllowedProVideoMime = (typeof ALLOWED_PRO_VIDEO_MIMES)[number];

/** Vincoli MediaStream `ideal` compatibili con iOS Safari / Android (mai `exact`). */
export interface IdealVideoCaptureConstraints {
  readonly video: {
    readonly width: { readonly ideal: number; readonly max: number };
    readonly height: { readonly ideal: number; readonly max: number };
    readonly frameRate: { readonly ideal: number };
  };
}

/** Input per validazione preliminare file video Pro 1080p. */
export interface ProVideoValidationInput {
  readonly fileName: string;
  readonly mimeType: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly sizeBytes: number;
  readonly fps?: number;
}

/** Risultato deterministico della validazione video e selezione strategia transcoding. */
export interface ProVideoValidationResult {
  readonly valid: boolean;
  readonly errorCode?: string;
  readonly message?: string;
  readonly normalizedMime?: AllowedProVideoMime;
  readonly resolution: typeof MAX_PRO_VIDEO_RES;
  readonly transcodingStrategy?: ProVideoTranscodingStrategy;
}

/** Citazione deterministica estratta dai metadati dei 322 studi certificati. */
export interface GroundedPaperCitation {
  readonly sourceId: string;
  readonly title: string;
  readonly authors: string;
  readonly journal: string;
  readonly year: number;
  readonly pmid?: string;
  readonly summaryNote: string;
}

/** Voce strutturata per il confronto Diff (bozza manuale coach vs suggerimento AI 70%). */
export interface AiCoachDiffEntry {
  readonly field: 'strengths' | 'weaknesses' | 'rationale';
  readonly label: string;
  readonly coachManualValue: string;
  readonly aiSuggestedValue: string;
}

/** Richiesta di generazione razionale AI Coach 70% (NO RAG vettoriale in Tier 2). */
export interface AiCoachRationaleRequest {
  readonly tier: TierLevel;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly quality: string;
  readonly coachManualStrengths: string;
  readonly coachManualWeaknesses: string;
  readonly useVectorRag?: boolean;
}

/** Risposta server-side dell'AI Coach 70% ancorata ai metadati scientifici. */
export interface AiCoachRationaleResponse {
  readonly draftRatio: number;
  readonly vectorRagUsed: false;
  readonly siloPartition: typeof SILO1_PRO;
  readonly citations: readonly GroundedPaperCitation[];
  readonly suggestedStrengths: string;
  readonly suggestedWeaknesses: string;
  readonly suggestedRationale: string;
  readonly diffEntries: readonly AiCoachDiffEntry[];
}

/** Richiesta di assegnazione esclusiva 1:1 di un video personalizzato su Silo 1 Pro. */
export interface ProOneToOneShareRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly recipientAthleteIds: readonly string[];
  readonly gdprArt9ConsentAccepted: boolean;
}

/** Ricevuta immutabile dell'assegnazione 1:1 su Silo 1 Pro. */
export interface ProOneToOneShareReceipt {
  readonly shareId: string;
  readonly exerciseId: string;
  readonly assignedAthleteId: string;
  readonly siloPartition: typeof SILO1_PRO;
  readonly gdprArt9ConsentAccepted: true;
  readonly auditHashSha256: string;
  readonly sharedAtIso: string;
}

export interface ProVideoClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
}

/**
 * Costruisce vincoli di acquisizione video sicuri (`ideal`, mai `exact`)
 * fino a 1080p e 30/60fps conformemente ad ADR-04.
 *
 * @param preferredFps - Frequenza fotogrammi desiderata (30 o 60 fps)
 * @returns Oggetto MediaStreamConstraints tipizzato con soli vincoli ideal/max
 */
export function buildIdealCaptureConstraints(
  preferredFps: 30 | 60 = MAX_PRO_VIDEO_FPS_IDEAL
): IdealVideoCaptureConstraints {
  const safeFps = preferredFps === DEFAULT_PRO_VIDEO_FPS_IDEAL ? DEFAULT_PRO_VIDEO_FPS_IDEAL : MAX_PRO_VIDEO_FPS_IDEAL;
  return {
    video: {
      width: { ideal: MAX_PRO_VIDEO_WIDTH_PX, max: MAX_PRO_VIDEO_WIDTH_PX },
      height: { ideal: MAX_PRO_VIDEO_HEIGHT_PX, max: MAX_PRO_VIDEO_HEIGHT_PX },
      frameRate: { ideal: safeFps },
    },
  };
}

/**
 * Valida formato (.mp4, .mov, .webm), risoluzione massima 1080p e soglia < 100 MB
 * per decidere la strategia client `mp4-muxer` vs fallback server Cloud Run FFmpeg.
 *
 * @param input - Metadati tecnici del file selezionato dal preparatore
 * @returns Esito di validazione con strategia di transcoding raccomandata
 */
export function validateProVideoFile(input: ProVideoValidationInput): ProVideoValidationResult {
  const lowerName = input.fileName.trim().toLowerCase();
  const hasValidExt = ALLOWED_PRO_VIDEO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  const mimeNorm = input.mimeType.trim().toLowerCase();
  let resolvedMime: AllowedProVideoMime | undefined;
  if ((ALLOWED_PRO_VIDEO_MIMES as readonly string[]).includes(mimeNorm)) {
    resolvedMime = mimeNorm as AllowedProVideoMime;
  } else if (!mimeNorm && hasValidExt) {
    if (lowerName.endsWith('.mov')) resolvedMime = 'video/quicktime';
    else if (lowerName.endsWith('.webm')) resolvedMime = 'video/webm';
    else resolvedMime = 'video/mp4';
  }

  if (!hasValidExt || !resolvedMime) {
    return {
      valid: false,
      errorCode: PRO_VIDEO_ERROR_UNSUPPORTED_FORMAT,
      message: 'Formato video non supportato. Utilizzare esclusivamente clip .mp4, .mov o .webm.',
      resolution: MAX_PRO_VIDEO_RES,
    };
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return {
      valid: false,
      errorCode: API_ERROR_CODE_VALIDATION,
      message: 'Dimensione file video non valida (deve essere > 0 byte).',
      resolution: MAX_PRO_VIDEO_RES,
    };
  }

  if (
    !Number.isFinite(input.widthPx) ||
    !Number.isFinite(input.heightPx) ||
    input.widthPx <= 0 ||
    input.heightPx <= 0 ||
    input.widthPx > MAX_PRO_VIDEO_WIDTH_PX ||
    input.heightPx > MAX_PRO_VIDEO_HEIGHT_PX
  ) {
    return {
      valid: false,
      errorCode: PRO_VIDEO_ERROR_RESOLUTION_EXCEEDED,
      message: `Risoluzione massima consentita nel piano Professionista: ${MAX_PRO_VIDEO_RES} (${MAX_PRO_VIDEO_WIDTH_PX}x${MAX_PRO_VIDEO_HEIGHT_PX}).`,
      resolution: MAX_PRO_VIDEO_RES,
    };
  }

  const transcodingStrategy: ProVideoTranscodingStrategy =
    input.sizeBytes < CLIENT_MUXER_MAX_BYTES
      ? 'client-mp4-muxer'
      : 'cloud-run-ffmpeg-fallback';

  return {
    valid: true,
    normalizedMime: resolvedMime,
    resolution: MAX_PRO_VIDEO_RES,
    transcodingStrategy,
  };
}

/**
 * Seleziona deterministicamente fino a `limit` studi dai metadati dei 322 paper in `src/data/sources.ts`
 * senza alcuna ricerca vettoriale o embedding locale (NO RAG vettoriale in Tier 2).
 *
 * @param exerciseName - Nome dell'esercizio
 * @param primaryMuscle - Distretto muscolare primario
 * @param quality - Qualita neuromuscolare target
 * @param limit - Numero massimo di citazioni restituite
 * @returns Array deterministico di citazioni bibliografiche ancorate ai metadati
 */
export function groundPapersDeterministically(
  exerciseName: string,
  primaryMuscle: string,
  quality: string,
  limit: number = MAX_GROUNDED_CITATIONS
): GroundedPaperCitation[] {
  const tokens = `${exerciseName} ${primaryMuscle} ${quality}`
    .toLowerCase()
    .split(/[^a-z0-9àèéìòù]+/i)
    .filter((t) => t.length >= 4);

  const scored = scientificSources.map((src) => {
    const haystack = `${src.title} ${src.area} ${src.abstract} ${(src.keyFindings ?? []).join(' ')}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) {
        score += 2;
      }
    }
    if (haystack.includes('biomechan') || haystack.includes('strength') || haystack.includes('hypertrophy')) {
      score += 1;
    }
    return { src, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return b.src.year - a.src.year;
  });

  return scored.slice(0, Math.max(1, limit)).map(({ src }) => ({
    sourceId: src.id,
    title: src.title,
    authors: src.authors,
    journal: src.journal,
    year: src.year,
    pmid: src.pmid,
    summaryNote:
      (src.practicalTakeaways && src.practicalTakeaways[0]) ||
      (src.keyFindings && src.keyFindings[0]) ||
      src.area,
  }));
}

function buildLocalAiCoachDraft(req: AiCoachRationaleRequest): AiCoachRationaleResponse {
  const citations = groundPapersDeterministically(
    req.exerciseName,
    req.primaryMuscle,
    req.quality,
    MAX_GROUNDED_CITATIONS
  );
  const citationTag = citations
    .map((c) => `${c.authors.split(',')[0]} (${c.year})`)
    .join('; ');

  const trimmedStrengths = req.coachManualStrengths.trim();
  const trimmedWeaknesses = req.coachManualWeaknesses.trim();

  const suggestedStrengths = trimmedStrengths
    ? `${trimmedStrengths} [Grounding: controllo eccentrico mirato su ${req.primaryMuscle} — ${citationTag}]`
    : `Allineamento articolare controllato e attivazione selettiva di ${req.primaryMuscle} coerente con il profilo ${req.quality} (${citationTag}).`;

  const suggestedWeaknesses = trimmedWeaknesses
    ? `${trimmedWeaknesses} [Verifica cinematica: monitorare compensi distali e perdita di velocità oltre ROM ottimale]`
    : `Possibile perdita di stabilità scapolare/pelvica sotto fatica o accelerazione compensatoria nella fase di inversione.`;

  const suggestedRationale =
    `Bozza AI Coach 70% ancorata a metadati certificati (${citations.length} fonti, zero RAG vettoriale). ` +
    `Focus tecnico per ${req.exerciseName}: mantenere tempo sotto tensione controllato e traiettoria lineare per massimizzare ${req.quality} su ${req.primaryMuscle}.`;

  const diffEntries: AiCoachDiffEntry[] = [
    {
      field: 'strengths',
      label: 'Punti di Forza',
      coachManualValue: trimmedStrengths || '(Nessuna nota manuale inserita)',
      aiSuggestedValue: suggestedStrengths,
    },
    {
      field: 'weaknesses',
      label: 'Punti di Debolezza / Compensi',
      coachManualValue: trimmedWeaknesses || '(Nessuna nota manuale inserita)',
      aiSuggestedValue: suggestedWeaknesses,
    },
    {
      field: 'rationale',
      label: 'Razionale Scientifico (70% Grounded)',
      coachManualValue: 'Revisione manuale richiesta al preparatore',
      aiSuggestedValue: suggestedRationale,
    },
  ];

  return {
    draftRatio: AI_COACH_CONFIDENCE_RATIO,
    vectorRagUsed: false,
    siloPartition: SILO1_PRO,
    citations,
    suggestedStrengths,
    suggestedWeaknesses,
    suggestedRationale,
    diffEntries,
  };
}

/**
 * Client BFF per i flussi Video Pro 1080p, AI Coach 70% deterministico e condivisione 1:1 (Silo 1 Pro).
 */
export class ProVideoClient {
  private readonly baseUrl: string;
  private readonly cloudEnabled: boolean;
  private readonly timeoutMs: number;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly fetchImpl?: FetchLike;

  constructor(options: ProVideoClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = (options.baseUrl ?? env.apiBaseUrl).replace(/\/+$/, '');
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
  }

  private async postJson<TRequest, TResponse>(
    endpoint: string,
    payload: TRequest,
    siloPartition: DataSiloPartition
  ): Promise<EngineApiResponse<TResponse>> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Connessione di rete non disponibile per il servizio video.',
        retryable: true,
        endpoint,
      });
    }

    const requestId = generateUuidV4();
    const startMs = nowMs();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller !== null
        ? setTimeout(() => controller.abort(), this.timeoutMs)
        : null;

    try {
      const headers: Record<string, string> = {
        [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
        [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
        [HEADER_REQUEST_ID]: requestId,
        [HEADER_IDEMPOTENCY_KEY]: requestId,
        [HEADER_SILO_PARTITION]: siloPartition,
      };
      const token = this.getAuthToken ? await this.getAuthToken() : null;
      if (token) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token}`;
      }

      const response = await this.fetchImpl(`${this.baseUrl}${endpoint}`, {
        method: HTTP_METHOD_POST,
        headers,
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: mapped.defaultMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint,
        });
      }

      const data = (await response.json()) as TResponse;
      return {
        data,
        executionSource: EXECUTION_SOURCE_CLOUD,
        latencyMs: computeElapsedLatencyMs(startMs),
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
          message: `Timeout gateway dopo ${this.timeoutMs} ms`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: error instanceof Error ? error.message : 'Errore di rete durante il servizio video.',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  /**
   * Genera la bozza AI Coach (70%) ancorata deterministicamente ai metadati dei 322 studi.
   * Respinge con HTTP 403 qualunque richiesta provenienti da Tier 1 o con `useVectorRag: true`.
   *
   * @param request - Dati esercizio e note manuali del coach
   * @returns Risposta normalizzata con bozza Diff e citazioni scientifiche
   */
  async generateAiCoachRationale(
    request: AiCoachRationaleRequest
  ): Promise<EngineApiResponse<AiCoachRationaleResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier === TIER_LEVEL_CONSUMER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Studio AI Coach video personalizzati non disponibile nel piano Base.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_AI_COACH_RATIONALE,
        details: { errorCode: PRO_VIDEO_ERROR_TIER1_FORBIDDEN },
      });
    }

    if (request.useVectorRag === true) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Ricerca avanzata su archivio privato non disponibile nel piano Professionista: consentito solo riferimento deterministico alle fonti.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_AI_COACH_RATIONALE,
        details: { errorCode: PRO_VIDEO_ERROR_RAG_FORBIDDEN_TIER2 },
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<AiCoachRationaleRequest, AiCoachRationaleResponse>(
        ENDPOINT_PRO_AI_COACH_RATIONALE,
        request,
        SILO1_PRO
      );
    }

    const data = buildLocalAiCoachDraft(request);
    return {
      data,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Esegue l'assegnazione esclusiva 1:1 di un esercizio video su Silo 1 Pro.
   * Applica blocco HTTP 403 immediato in caso di tentativo broadcast (`recipients !== 1`)
   * o partizione non conforme, e HTTP 422 in assenza di consenso GDPR Art. 9.
   *
   * @param request - Parametri di condivisione 1:1 e consenso GDPR Art. 9
   * @returns Ricevuta con ID condivisione, atleta assegnatario e impronta audit SHA-256
   */
  async shareVideoOneToOne(
    request: ProOneToOneShareRequest
  ): Promise<EngineApiResponse<ProOneToOneShareReceipt>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    if (request.tier === TIER_LEVEL_CONSUMER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Condivisione video personalizzati riservata ai piani Professionista e Club Elite.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SHARE_1TO1,
        details: { errorCode: PRO_VIDEO_ERROR_TIER1_FORBIDDEN },
      });
    }

    if (request.siloPartition !== SILO1_PRO) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Il flusso video 1080p richiede salvataggio esclusivo nell\'area Professionista.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SHARE_1TO1,
        details: { errorCode: PRO_VIDEO_ERROR_BROADCAST_FORBIDDEN },
      });
    }

    if (request.recipientAthleteIds.length !== MAX_PRO_SHARE_RECIPIENTS) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Condivisione multipla non consentita nel piano Professionista: selezionare esattamente 1 singolo atleta destinatario.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SHARE_1TO1,
        details: { errorCode: PRO_VIDEO_ERROR_BROADCAST_FORBIDDEN },
      });
    }

    if (!request.gdprArt9ConsentAccepted) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Consenso esplicito GDPR Art. 9 obbligatorio prima dell\'assegnazione video 1:1.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PRO_SHARE_1TO1,
        details: { errorCode: PRO_VIDEO_ERROR_GDPR_CONSENT_REQUIRED },
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<ProOneToOneShareRequest, ProOneToOneShareReceipt>(
        ENDPOINT_PRO_SHARE_1TO1,
        request,
        SILO1_PRO
      );
    }

    const assignedAthleteId = request.recipientAthleteIds[0];
    const sharedAtIso = new Date().toISOString();
    const auditHashSha256 = await computeAuditSha256Hex(
      `${request.exerciseId}:${assignedAthleteId}:${SILO1_PRO}:${sharedAtIso}`
    );

    return {
      data: {
        shareId: `share1to1_${generateUuidV4().slice(0, 8)}`,
        exerciseId: request.exerciseId,
        assignedAthleteId,
        siloPartition: SILO1_PRO,
        gdprArt9ConsentAccepted: true,
        auditHashSha256,
        sharedAtIso,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Factory helper per istanziare `ProVideoClient`.
 * @param options - Opzioni opzionali di endpoint, timeout, fetch custom e auth provider
 * @returns Nuova istanza di `ProVideoClient`
 */
export function createProVideoClient(options: ProVideoClientOptions = {}): ProVideoClient {
  return new ProVideoClient(options);
}

export const proVideoClient = new ProVideoClient();
