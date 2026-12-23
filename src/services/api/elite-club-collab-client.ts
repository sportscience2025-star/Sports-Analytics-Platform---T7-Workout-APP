/**
 * src/services/api/elite-club-collab-client.ts
 * Client BFF Thin-Client per TASK-019B (Club Workgroups, Batch Multi-Upload & Vector Telestrator - FLOW-2C #14 Tier 3):
 * - Workgroup per reparto club su partizione isolata Silo 2 (`silo2_club_bunker`)
 * - Upload batch multi-atleta fino a 30 clip per medesimo esercizio con blocco consenso GDPR Art. 9 e coda offline
 * - Documenti telestrator vettoriali separati dai fotogrammi video (`separateFromVideoFrames: true`)
 *   con validazione coordinate `[0..1]`, guardia anti-`NaN`/`Infinity` e conversione in `TelestratorStroke[]`.
 *
 * Conforme a ADR-01, ADR-02, ADR-04, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import type { NormalizedPoint2D } from '../../hooks/useVideoFrameStepper';
import type { TelestratorStroke } from '../../components/media/VideoTimelineCanvas';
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
  HEADER_CLUB_TENANT_ID,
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
import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';

// ============================================================================
// COSTANTI SUITE COLLABORAZIONE CLUB SILO 2, BATCH UPLOAD & TELESTRATOR
// ============================================================================

export const MAX_BATCH_ATHLETES_UPLOAD = 30;

export const ENDPOINT_CLUB_WORKGROUPS = `${API_BASE_PATH}/catalog/elite/workgroups`;
export const ENDPOINT_BATCH_ATHLETE_UPLOAD = `${API_BASE_PATH}/catalog/elite/batch-upload`;
export const ENDPOINT_TELESTRATOR_ANNOTATIONS = `${API_BASE_PATH}/catalog/elite/telestrator`;

export const ERR_COLLAB_TIER3_ONLY = 'ERR_COLLAB_TIER3_ONLY';
export const ERR_COLLAB_SILO2_REQUIRED = 'ERR_COLLAB_SILO2_REQUIRED';
export const ERR_BATCH_LIMIT_EXCEEDED = 'ERR_BATCH_LIMIT_EXCEEDED';
export const ERR_GDPR_CONSENT_REQUIRED = 'ERR_GDPR_CONSENT_REQUIRED';

export const TELESTRATOR_SCHEMA_VERSION = 1 as const;
export const DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC = 0.25;
export const MIN_NORMALIZED_COORD = 0;
export const MAX_NORMALIZED_COORD = 1;
export const FULL_PROGRESS_PCT = 100;
export const ZERO_PROGRESS_PCT = 0;

const ARROW_HEAD_LENGTH_NORM = 0.028;
const ARROW_HEAD_MAX_RATIO = 0.35;
const ARROW_HEAD_ANGLE_RAD = Math.PI / 6;
const MIN_VECTOR_EPSILON = 1e-6;
const MIN_STROKE_POINTS = 2;
const ANGLE_TOOL_POINT_COUNT = 3;
const DEFAULT_STROKE_WIDTH_PX = 3;
const DEFAULT_USER_ID = 'staff_elite_01';
const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
const ID_SLICE_LENGTH = 8;

const VALID_DEPARTMENTS: readonly ClubDepartment[] = [
  'prima_squadra',
  'primavera',
  'riabilitazione',
  'portieri',
  'performance_lab',
];

const VALID_TELESTRATOR_TOOLS: readonly TelestratorToolType[] = [
  'line',
  'arrow',
  'angle',
  'focus_zone',
];

const AI_BIOMECH_CUES: readonly string[] = [
  'Allineamento ginocchio-caviglia stabile; mantenere controllo eccentrico nella fase di discesa.',
  'Leggera anteriorizzazione del tronco al picco di carico; rafforzare stabilità lombopelvica.',
  'Simmetria spinta bilaterale entro soglia ottimale; ottimizzare estensione tripla in uscita.',
  'Traiettoria verticale regolare; ridurre rimbalzo al punto morto inferiore di 120 ms.',
];

// ============================================================================
// TIPI STRICT DOMINIO WORKGROUPS, BATCH MULTI-UPLOAD & VECTOR TELESTRATOR
// ============================================================================

export type ClubDepartment =
  | 'prima_squadra'
  | 'primavera'
  | 'riabilitazione'
  | 'portieri'
  | 'performance_lab';

/** Gruppo di lavoro tecnico-sanitario isolato su Silo 2 Bunker. */
export interface ClubWorkgroup {
  readonly id: string;
  readonly name: string;
  readonly department: ClubDepartment;
  readonly clubId: string;
  readonly siloPartition: 'silo2_club_bunker';
  readonly memberAthleteIds: readonly string[];
  readonly staffRoles: readonly UserRole[];
  readonly sharedExerciseIds: readonly string[];
  readonly technicalNotes: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export type BatchClipStatus =
  | 'queued'
  | 'uploading'
  | 'analyzing_ai'
  | 'completed'
  | 'failed'
  | 'consent_blocked';

/** Singolo elemento atleta/clip all'interno di un job batch multi-upload. */
export interface BatchAthleteClipItem {
  readonly clipId: string;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly fileName: string;
  readonly gdprArt9Consent: boolean;
  readonly status: BatchClipStatus;
  readonly progressPct: number;
  readonly aiCorrectionSummary: string | null;
  readonly retryCount: number;
  readonly errorMessage?: string;
}

/** Job di caricamento batch multi-atleta per singolo esercizio su Silo 2. */
export interface BatchUploadJob {
  readonly jobId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly clubId: string;
  readonly siloPartition: 'silo2_club_bunker';
  readonly items: readonly BatchAthleteClipItem[];
  readonly queuedOffline: boolean;
  readonly createdAtIso: string;
}

export type TelestratorToolType = 'line' | 'arrow' | 'angle' | 'focus_zone';

/** Singola annotazione vettoriale ancorata a timestamp video. */
export interface TelestratorAnnotationItem {
  readonly id: string;
  readonly tool: TelestratorToolType;
  readonly timestampSec: number;
  readonly points: readonly NormalizedPoint2D[];
  readonly color: string;
  readonly widthPx: number;
  readonly label?: string;
  readonly measuredAngleDeg?: number;
  readonly authorRole: UserRole;
  readonly createdAtIso: string;
}

/** Documento telestrator vettoriale persistito separatamente dai fotogrammi video. */
export interface TelestratorAnnotationDocument {
  readonly documentId: string;
  readonly exerciseId: string;
  readonly streamId: string;
  readonly clubId: string;
  readonly siloPartition: 'silo2_club_bunker';
  readonly separateFromVideoFrames: true;
  readonly schemaVersion: 1;
  readonly annotations: readonly TelestratorAnnotationItem[];
  readonly updatedAtIso: string;
}

export interface ListWorkgroupsRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly department?: ClubDepartment;
}

export interface CreateWorkgroupRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly name: string;
  readonly department: ClubDepartment;
  readonly memberAthleteIds: readonly string[];
  readonly staffRoles: readonly UserRole[];
  readonly technicalNotes?: string;
  readonly userId?: string;
}

export interface ShareExerciseToWorkgroupRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly workgroupId: string;
  readonly exerciseId: string;
  readonly technicalNotes: string;
  readonly userId?: string;
}

export interface BatchClipInputItem {
  readonly clipId?: string;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly fileName: string;
  readonly gdprArt9Consent: boolean;
}

export interface SubmitBatchUploadRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly userId?: string;
  readonly simulateOffline?: boolean;
  readonly items: readonly BatchClipInputItem[];
}

export interface RetryBatchClipRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly job: BatchUploadJob;
  readonly clipId: string;
  readonly gdprArt9ConsentOverride?: boolean;
  readonly userId?: string;
}

export interface SaveTelestratorDocumentRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly document: TelestratorAnnotationDocument;
  readonly userId?: string;
  readonly simulateOffline?: boolean;
}

export interface SaveTelestratorDocumentResult {
  readonly document: TelestratorAnnotationDocument;
  readonly queuedOffline: boolean;
  readonly queueTransactionId?: string;
}

export interface LoadTelestratorDocumentRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly exerciseId: string;
  readonly streamId: string;
}

export interface EliteClubCollabClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
  readonly syncQueue?: SyncQueueService;
}

// ============================================================================
// HELPER PURI DI VALIDAZIONE, SERIALIZZAZIONE & CONVERSIONE TELESTRATOR
// ============================================================================

/**
 * Verifica che una coordinata normalizzata sia un numero finito nell'intervallo `[0..1]`.
 *
 * @param value - Valore numerico da verificare
 * @param label - Nome campo per diagnostica errore
 * @returns Valore validato
 */
function assertValidNormalizedCoord(value: unknown, label: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < MIN_NORMALIZED_COORD ||
    value > MAX_NORMALIZED_COORD
  ) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: `Coordinata telestrator non valida (${label}): richiesto valore finito in [0..1].`,
      retryable: false,
      endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
    });
  }
  return value;
}

/**
 * Vincola una coordinata nell'intervallo normalizzato `[0..1]`.
 *
 * @param point - Punto 2D da vincolare
 * @returns Punto normalizzato finito in `[0..1]`
 */
function clampNormalizedPoint(point: NormalizedPoint2D): NormalizedPoint2D {
  const safeX = Number.isFinite(point.x)
    ? Math.min(MAX_NORMALIZED_COORD, Math.max(MIN_NORMALIZED_COORD, point.x))
    : MIN_NORMALIZED_COORD;
  const safeY = Number.isFinite(point.y)
    ? Math.min(MAX_NORMALIZED_COORD, Math.max(MIN_NORMALIZED_COORD, point.y))
    : MIN_NORMALIZED_COORD;
  return { x: safeX, y: safeY };
}

/**
 * Valida la struttura completa di un documento telestrator separato dai fotogrammi video.
 *
 * @param candidate - Oggetto documento telestrator da validare
 * @returns Documento validato e normalizzato
 */
function validateTelestratorDocument(candidate: unknown): TelestratorAnnotationDocument {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Documento telestrator JSON non valido.',
      retryable: false,
      endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
    });
  }

  const raw = candidate as Record<string, unknown>;
  if (raw.separateFromVideoFrames !== true) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Il documento telestrator deve dichiarare separateFromVideoFrames: true.',
      retryable: false,
      endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
    });
  }

  if (raw.siloPartition !== SILO2_CLUB_BUNKER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Documento telestrator riservato all\'area protetta del club.',
      retryable: false,
      endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
      details: { errorCode: ERR_COLLAB_SILO2_REQUIRED },
    });
  }

  if (raw.schemaVersion !== TELESTRATOR_SCHEMA_VERSION) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Versione schema telestrator non supportata.',
      retryable: false,
      endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
    });
  }

  if (!Array.isArray(raw.annotations)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Campo annotations mancante o non valido nel documento telestrator.',
      retryable: false,
      endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
    });
  }

  const validatedAnnotations: TelestratorAnnotationItem[] = raw.annotations.map(
    (entry: unknown, index: number) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
          message: `Annotazione telestrator #${index} non valida.`,
          retryable: false,
          endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
        });
      }
      const item = entry as Record<string, unknown>;
      const tool = item.tool as TelestratorToolType;
      if (!VALID_TELESTRATOR_TOOLS.includes(tool)) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
          message: `Strumento telestrator non supportato all'indice ${index}.`,
          retryable: false,
          endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
        });
      }

      if (
        typeof item.timestampSec !== 'number' ||
        !Number.isFinite(item.timestampSec) ||
        item.timestampSec < 0
      ) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
          message: `Timestamp non valido all'indice ${index}.`,
          retryable: false,
          endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
        });
      }

      if (!Array.isArray(item.points) || item.points.length === 0) {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_VALIDATION,
          status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
          message: `Punti vettoriali mancanti all'indice ${index}.`,
          retryable: false,
          endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
        });
      }

      const points: NormalizedPoint2D[] = item.points.map((ptRaw: unknown, ptIdx: number) => {
        if (!ptRaw || typeof ptRaw !== 'object' || Array.isArray(ptRaw)) {
          throw new ApiGatewayError({
            code: API_ERROR_CODE_VALIDATION,
            status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
            message: `Punto #${ptIdx} annotazione #${index} non valido.`,
            retryable: false,
            endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
          });
        }
        const ptObj = ptRaw as Record<string, unknown>;
        return {
          x: assertValidNormalizedCoord(ptObj.x, `annotations[${index}].points[${ptIdx}].x`),
          y: assertValidNormalizedCoord(ptObj.y, `annotations[${index}].points[${ptIdx}].y`),
        };
      });

      const widthPx =
        typeof item.widthPx === 'number' && Number.isFinite(item.widthPx) && item.widthPx > 0
          ? item.widthPx
          : DEFAULT_STROKE_WIDTH_PX;

      const measuredAngleDeg =
        typeof item.measuredAngleDeg === 'number' && Number.isFinite(item.measuredAngleDeg)
          ? item.measuredAngleDeg
          : undefined;

      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `ann_${index}`,
        tool,
        timestampSec: item.timestampSec,
        points,
        color: typeof item.color === 'string' && item.color.trim() ? item.color.trim() : '#fbbf24',
        widthPx,
        label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : undefined,
        measuredAngleDeg,
        authorRole:
          typeof item.authorRole === 'string' && item.authorRole.trim()
            ? (item.authorRole as UserRole)
            : 'sc_coach',
        createdAtIso:
          typeof item.createdAtIso === 'string' && item.createdAtIso.trim()
            ? item.createdAtIso
            : new Date().toISOString(),
      };
    }
  );

  return {
    documentId:
      typeof raw.documentId === 'string' && raw.documentId.trim()
        ? raw.documentId.trim()
        : `tel_doc_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
    exerciseId: typeof raw.exerciseId === 'string' && raw.exerciseId.trim() ? raw.exerciseId.trim() : 'cli_01',
    streamId: typeof raw.streamId === 'string' && raw.streamId.trim() ? raw.streamId.trim() : 'cam_front_4k',
    clubId: typeof raw.clubId === 'string' && raw.clubId.trim() ? raw.clubId.trim() : DEFAULT_CLUB_ID,
    siloPartition: 'silo2_club_bunker',
    separateFromVideoFrames: true,
    schemaVersion: TELESTRATOR_SCHEMA_VERSION,
    annotations: validatedAnnotations,
    updatedAtIso:
      typeof raw.updatedAtIso === 'string' && raw.updatedAtIso.trim()
        ? raw.updatedAtIso
        : new Date().toISOString(),
  };
}

/**
 * Serializza un documento telestrator in JSON assicurando coordinate normalizzate `[0..1]`,
 * assenza di `NaN`/`Infinity` e flag `separateFromVideoFrames: true`.
 *
 * @param doc - Documento di annotazioni vettoriali
 * @returns Stringa JSON formattata e validata
 */
export function serializeTelestratorDocument(doc: TelestratorAnnotationDocument): string {
  const validated = validateTelestratorDocument(doc);
  return JSON.stringify(validated, null, 2);
}

/**
 * Deserializza e valida un JSON telestrator verificando schema, partizione Silo 2,
 * separazione dai fotogrammi video e guardia anti-`NaN`/`Infinity` su coordinate `[0..1]`.
 *
 * @param json - Stringa JSON da deserializzare
 * @returns Documento `TelestratorAnnotationDocument` validato
 */
export function deserializeTelestratorDocument(json: string): TelestratorAnnotationDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'JSON telestrator malformato: impossibile eseguire il parsing.',
      retryable: false,
      endpoint: ENDPOINT_TELESTRATOR_ANNOTATIONS,
    });
  }
  return validateTelestratorDocument(parsed);
}

/**
 * Converte le annotazioni vettoriali del telestrator in `TelestratorStroke[]` renderizzabili
 * da `VideoTimelineCanvas`, filtrando opzionalmente attorno al timestamp attivo.
 *
 * @param annotations - Elenco annotazioni vettoriali salvate
 * @param activeTimestampSec - Timestamp corrente del player (opzionale; se omesso include tutte)
 * @param toleranceSec - Tolleranza temporale in secondi per mostrare le annotazioni sul frame
 * @returns Array di `TelestratorStroke` pronti per il canvas overlay
 */
export function convertAnnotationsToCanvasStrokes(
  annotations: readonly TelestratorAnnotationItem[],
  activeTimestampSec?: number,
  toleranceSec: number = DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC
): readonly TelestratorStroke[] {
  const safeTolerance =
    Number.isFinite(toleranceSec) && toleranceSec >= 0
      ? toleranceSec
      : DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC;
  const shouldFilterByTime =
    activeTimestampSec !== undefined && Number.isFinite(activeTimestampSec);

  const strokes: TelestratorStroke[] = [];

  for (const ann of annotations) {
    if (shouldFilterByTime && activeTimestampSec !== undefined) {
      if (Math.abs(ann.timestampSec - activeTimestampSec) > safeTolerance) {
        continue;
      }
    }

    const validPoints = ann.points
      .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))
      .map(clampNormalizedPoint);

    if (validPoints.length < MIN_STROKE_POINTS) {
      continue;
    }

    if (ann.tool === 'line') {
      strokes.push({
        id: `${ann.id}_line`,
        points: validPoints,
        color: ann.color,
        widthPx: ann.widthPx,
        closed: false,
      });
      continue;
    }

    if (ann.tool === 'arrow') {
      const start = validPoints[0];
      const end = validPoints[validPoints.length - 1];
      strokes.push({
        id: `${ann.id}_shaft`,
        points: [start, end],
        color: ann.color,
        widthPx: ann.widthPx,
        closed: false,
      });

      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = Math.hypot(dx, dy);
      if (length > MIN_VECTOR_EPSILON) {
        const baseAngle = Math.atan2(dy, dx);
        const wingLen = Math.min(ARROW_HEAD_LENGTH_NORM, length * ARROW_HEAD_MAX_RATIO);
        const leftWing = clampNormalizedPoint({
          x: end.x - wingLen * Math.cos(baseAngle - ARROW_HEAD_ANGLE_RAD),
          y: end.y - wingLen * Math.sin(baseAngle - ARROW_HEAD_ANGLE_RAD),
        });
        const rightWing = clampNormalizedPoint({
          x: end.x - wingLen * Math.cos(baseAngle + ARROW_HEAD_ANGLE_RAD),
          y: end.y - wingLen * Math.sin(baseAngle + ARROW_HEAD_ANGLE_RAD),
        });
        strokes.push({
          id: `${ann.id}_head`,
          points: [leftWing, end, rightWing],
          color: ann.color,
          widthPx: ann.widthPx,
          closed: false,
        });
      }
      continue;
    }

    if (ann.tool === 'angle') {
      const anglePoints =
        validPoints.length >= ANGLE_TOOL_POINT_COUNT
          ? validPoints.slice(0, ANGLE_TOOL_POINT_COUNT)
          : validPoints;
      strokes.push({
        id: `${ann.id}_angle`,
        points: anglePoints,
        color: ann.color,
        widthPx: ann.widthPx,
        closed: false,
      });
      continue;
    }

    if (ann.tool === 'focus_zone') {
      if (validPoints.length === MIN_STROKE_POINTS) {
        const [p0, p1] = validPoints;
        const minX = Math.min(p0.x, p1.x);
        const maxX = Math.max(p0.x, p1.x);
        const minY = Math.min(p0.y, p1.y);
        const maxY = Math.max(p0.y, p1.y);
        strokes.push({
          id: `${ann.id}_zone`,
          points: [
            { x: minX, y: minY },
            { x: maxX, y: minY },
            { x: maxX, y: maxY },
            { x: minX, y: maxY },
          ],
          color: ann.color,
          widthPx: ann.widthPx,
          closed: true,
        });
      } else {
        strokes.push({
          id: `${ann.id}_zone`,
          points: validPoints,
          color: ann.color,
          widthPx: ann.widthPx,
          closed: true,
        });
      }
    }
  }

  return strokes;
}

/**
 * Genera una correzione biomeccanica AI deterministica lato server per un singolo atleta del batch.
 *
 * @param athleteName - Nome dell'atleta
 * @param exerciseName - Nome dell'esercizio
 * @param fileName - Nome della clip analizzata
 * @param index - Indice deterministico nel batch
 * @returns Sintesi testuale della correzione AI individualizzata
 */
function buildDeterministicAiCorrection(
  athleteName: string,
  exerciseName: string,
  fileName: string,
  index: number
): string {
  const safeName = athleteName.trim() || 'Atleta';
  const safeExercise = exerciseName.trim() || 'Esercizio';
  const safeFile = fileName.trim() || 'clip.mp4';
  const cueIndex = Math.abs(index + safeName.length + safeFile.length) % AI_BIOMECH_CUES.length;
  return `[Analisi club] ${safeName} (${safeExercise} - ${safeFile}): ${AI_BIOMECH_CUES[cueIndex]}`;
}

/**
 * Crea la chiave univoca di deposito locale per documenti telestrator per club/esercizio/stream.
 *
 * @param clubId - Identificativo club tenant
 * @param exerciseId - Identificativo esercizio
 * @param streamId - Identificativo camera stream
 * @returns Chiave normalizzata
 */
function buildTelestratorDocKey(clubId: string, exerciseId: string, streamId: string): string {
  return `${clubId.trim() || DEFAULT_CLUB_ID}::${exerciseId.trim() || 'cli_01'}::${streamId.trim() || 'cam_front_4k'}`;
}

/**
 * Crea i workgroup iniziali deterministici per un club su Silo 2 Club Bunker.
 *
 * @param clubId - Identificativo del club
 * @returns Elenco iniziale di workgroup per reparto
 */
function buildInitialClubWorkgroups(clubId: string): ClubWorkgroup[] {
  const normalizedClub = clubId.trim() || DEFAULT_CLUB_ID;
  const nowIso = '2026-12-10T09:00:00.000Z';
  return [
    {
      id: `wg_${normalizedClub.toLowerCase()}_prima_squadra`,
      name: 'Prima Squadra - Forza & Potenza',
      department: 'prima_squadra',
      clubId: normalizedClub,
      siloPartition: 'silo2_club_bunker',
      memberAthleteIds: ['ath_01', 'ath_02'],
      staffRoles: ['head_coach', 'sc_coach', 'match_analyst'],
      sharedExerciseIds: ['cli_01'],
      technicalNotes: 'Focus controllo valgo dinamico e tempo eccentrico 3s.',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: `wg_${normalizedClub.toLowerCase()}_riabilitazione`,
      name: 'Area Clinica & Return-to-Play',
      department: 'riabilitazione',
      clubId: normalizedClub,
      siloPartition: 'silo2_club_bunker',
      memberAthleteIds: ['ath_03', 'ath_04'],
      staffRoles: ['team_doctor', 'physiotherapist', 'sc_coach'],
      sharedExerciseIds: [],
      technicalNotes: 'Monitoraggio asimmetria forza/stress durante progressione RTP.',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];
}

// ============================================================================
// CLIENT BFF ELITE CLUB COLLABORATION & VECTOR TELESTRATOR
// ============================================================================

/**
 * Client BFF per collaborazione staff per reparto, batch multi-upload (<= 30)
 * con consenso GDPR Art. 9 e salvataggio documenti telestrator su Silo 2 Bunker.
 */
export class EliteClubCollabClient {
  private readonly baseUrl: string;
  private readonly cloudEnabled: boolean;
  private readonly timeoutMs: number;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly fetchImpl?: FetchLike;
  private readonly syncQueue: SyncQueueService;
  private readonly workgroupsByClub: Map<string, ClubWorkgroup[]> = new Map();
  private readonly telestratorDocs: Map<string, TelestratorAnnotationDocument> = new Map();

  /**
   * Inizializza il client collaborazione Club Bunker Tier 3.
   *
   * @param options - Opzioni di endpoint, timeout, fetch e coda offline
   */
  constructor(options: EliteClubCollabClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = (options.baseUrl ?? env.apiBaseUrl).replace(/\/+$/, '');
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.fetchImpl =
      options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.syncQueue = options.syncQueue ?? syncQueueService;
  }

  /**
   * Verifica i vincoli obbligatori Tier 3 Elite e partizione Silo 2 Club Bunker.
   *
   * @param tier - Piano attivo del chiamante
   * @param siloPartition - Partizione Silo dichiarata
   * @param endpoint - Endpoint target per tracciamento errore
   * @param requestId - Identificativo richiesta
   */
  private assertTier3Silo2(
    tier: TierLevel,
    siloPartition: DataSiloPartition,
    endpoint: string,
    requestId: string
  ): void {
    if (tier !== TIER_LEVEL_ELITE) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Gruppi di lavoro del club, caricamento multiplo fino a 30 atleti e annotazioni video sono riservati al piano Club Elite.',
        retryable: false,
        requestId,
        endpoint,
        details: { errorCode: ERR_COLLAB_TIER3_ONLY },
      });
    }

    if (siloPartition !== SILO2_CLUB_BUNKER) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Accesso riservato all\'area protetta del club per la collaborazione di squadra.',
        retryable: false,
        requestId,
        endpoint,
        details: { errorCode: ERR_COLLAB_SILO2_REQUIRED },
      });
    }
  }

  /**
   * Esegue una richiesta HTTP POST JSON con timeout controllato ed header Silo 2 / tenant.
   *
   * @param endpoint - Percorso endpoint REST
   * @param payload - Corpo JSON tipizzato
   * @param clubId - Tenant club opzionale
   * @returns Risposta envelope Cloud Run
   */
  private async postJson<TRequest, TResponse>(
    endpoint: string,
    payload: TRequest,
    clubId?: string
  ): Promise<EngineApiResponse<TResponse>> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Connessione di rete non disponibile per la collaborazione del club.',
        retryable: true,
        endpoint,
      });
    }

    const requestId = generateUuidV4();
    const startMs = nowMs();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller !== null ? setTimeout(() => controller.abort(), this.timeoutMs) : null;

    try {
      const headers: Record<string, string> = {
        [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
        [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
        [HEADER_REQUEST_ID]: requestId,
        [HEADER_IDEMPOTENCY_KEY]: requestId,
        [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
      };
      if (clubId && clubId.trim()) {
        headers[HEADER_CLUB_TENANT_ID] = clubId.trim();
      }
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
        message: error instanceof Error ? error.message : 'Errore di rete durante la comunicazione con il servizio di collaborazione.',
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
   * Determina se il client risulta offline nel contesto runtime corrente.
   *
   * @param simulateOffline - Override esplicito per simulazione offline / test
   * @returns true se offline
   */
  private isRuntimeOffline(simulateOffline?: boolean): boolean {
    if (simulateOffline === true) {
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return true;
    }
    return false;
  }

  /**
   * Elenca i workgroup per reparto del club su partizione Silo 2 Club Bunker.
   *
   * @param request - Filtro club, reparto opzionale, tier e partizione Silo 2
   * @returns Elenco dei workgroup filtrati
   */
  public async listWorkgroups(
    request: ListWorkgroupsRequest
  ): Promise<EngineApiResponse<readonly ClubWorkgroup[]>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertTier3Silo2(
      request.tier,
      request.siloPartition,
      ENDPOINT_CLUB_WORKGROUPS,
      requestId
    );

    if (this.cloudEnabled) {
      return this.postJson<
        ListWorkgroupsRequest & { readonly action: 'list' },
        readonly ClubWorkgroup[]
      >(ENDPOINT_CLUB_WORKGROUPS, { ...request, action: 'list' }, request.clubId);
    }

    const list = this.getOrSeedClubWorkgroups(request.clubId);
    const filtered = request.department
      ? list.filter((wg) => wg.department === request.department)
      : [...list];

    return {
      data: filtered,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Crea un nuovo workgroup di reparto su Silo 2 Club Bunker associando atleti e ruoli staff.
   *
   * @param request - Dati del nuovo gruppo, reparto e membri
   * @returns Workgroup creato e persistito
   */
  public async createWorkgroup(
    request: CreateWorkgroupRequest
  ): Promise<EngineApiResponse<ClubWorkgroup>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertTier3Silo2(
      request.tier,
      request.siloPartition,
      ENDPOINT_CLUB_WORKGROUPS,
      requestId
    );

    const normalizedName = request.name.trim();
    if (!normalizedName) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Nome del gruppo di lavoro obbligatorio.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_WORKGROUPS,
      });
    }

    if (!VALID_DEPARTMENTS.includes(request.department)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Reparto del club non riconosciuto.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_WORKGROUPS,
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<
        CreateWorkgroupRequest & { readonly action: 'create' },
        ClubWorkgroup
      >(ENDPOINT_CLUB_WORKGROUPS, { ...request, action: 'create' }, request.clubId);
    }

    const nowIso = new Date().toISOString();
    const created: ClubWorkgroup = {
      id: `wg_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
      name: normalizedName,
      department: request.department,
      clubId: request.clubId.trim() || DEFAULT_CLUB_ID,
      siloPartition: 'silo2_club_bunker',
      memberAthleteIds: Array.from(new Set(request.memberAthleteIds)),
      staffRoles: Array.from(new Set(request.staffRoles)),
      sharedExerciseIds: [],
      technicalNotes: (request.technicalNotes ?? '').trim(),
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    const clubList = this.getOrSeedClubWorkgroups(created.clubId);
    clubList.push(created);

    return {
      data: created,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Condivide un esercizio e relative note tecniche con un workgroup di reparto su Silo 2.
   *
   * @param request - Workgroup target, ID esercizio e note tecniche
   * @returns Workgroup aggiornato
   */
  public async shareExerciseToWorkgroup(
    request: ShareExerciseToWorkgroupRequest
  ): Promise<EngineApiResponse<ClubWorkgroup>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertTier3Silo2(
      request.tier,
      request.siloPartition,
      ENDPOINT_CLUB_WORKGROUPS,
      requestId
    );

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
        return await this.postJson<
          ShareExerciseToWorkgroupRequest & { readonly action: 'share' },
          ClubWorkgroup
        >(ENDPOINT_CLUB_WORKGROUPS, { ...request, action: 'share' }, request.clubId);
      } catch (err) {
        if (isNetworkOrTimeoutGatewayError(err)) {
          await this.syncQueue.enqueue({
            idempotencyKey: requestId,
            endpoint: ENDPOINT_CLUB_WORKGROUPS,
            method: HTTP_METHOD_POST,
            payload: { ...request, action: 'share' },
            siloPartition: SILO2_CLUB_BUNKER,
            clubId: request.clubId.trim() || DEFAULT_CLUB_ID,
            userId: request.userId?.trim() || DEFAULT_USER_ID,
          });
        } else {
          throw err;
        }
      }
    }

    const clubList = this.getOrSeedClubWorkgroups(request.clubId);
    const targetIdx = clubList.findIndex((wg) => wg.id === request.workgroupId);
    if (targetIdx < 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: `Gruppo di lavoro ${request.workgroupId} non trovato nell'area del club.`,
        retryable: false,
        requestId,
        endpoint: ENDPOINT_CLUB_WORKGROUPS,
      });
    }

    const current = clubList[targetIdx];
    const nextSharedIds = current.sharedExerciseIds.includes(normalizedExerciseId)
      ? current.sharedExerciseIds
      : [...current.sharedExerciseIds, normalizedExerciseId];
    const updated: ClubWorkgroup = {
      ...current,
      sharedExerciseIds: nextSharedIds,
      technicalNotes: request.technicalNotes.trim() || current.technicalNotes,
      updatedAtIso: new Date().toISOString(),
    };
    clubList[targetIdx] = updated;

    return {
      data: updated,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Invia un upload batch multi-atleta (fino a 30 atleti per esercizio) con enforcement GDPR Art. 9
   * per singola clip, generazione correzioni AI server-side e coda offline su `SyncQueueService`.
   *
   * @param request - Elenco clip atleti con flag consenso GDPR Art. 9
   * @returns Job batch con stati individuali e correzioni AI
   */
  public async submitBatchAthleteUpload(
    request: SubmitBatchUploadRequest
  ): Promise<EngineApiResponse<BatchUploadJob>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertTier3Silo2(
      request.tier,
      request.siloPartition,
      ENDPOINT_BATCH_ATHLETE_UPLOAD,
      requestId
    );

    if (request.items.length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Selezionare almeno una clip atleta prima di avviare il caricamento multiplo.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
      });
    }

    if (request.items.length > MAX_BATCH_ATHLETES_UPLOAD) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: `Limite batch superato: massimo ${MAX_BATCH_ATHLETES_UPLOAD} atleti per upload (ricevuti ${request.items.length}).`,
        retryable: false,
        requestId,
        endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
        details: {
          errorCode: ERR_BATCH_LIMIT_EXCEEDED,
          maxBatch: MAX_BATCH_ATHLETES_UPLOAD,
          receivedCount: request.items.length,
        },
      });
    }

    const clubId = request.clubId.trim() || DEFAULT_CLUB_ID;
    const userId = request.userId?.trim() || DEFAULT_USER_ID;
    const offline = this.isRuntimeOffline(request.simulateOffline);

    if (this.cloudEnabled && !offline) {
      try {
        return await this.postJson<SubmitBatchUploadRequest, BatchUploadJob>(
          ENDPOINT_BATCH_ATHLETE_UPLOAD,
          request,
          clubId
        );
      } catch (err) {
        if (!isNetworkOrTimeoutGatewayError(err)) {
          throw err;
        }
        // Fallback alla coda offline sotto se errore rete/timeout
      }
    }

    const willQueueOffline = offline || this.cloudEnabled;
    const items: BatchAthleteClipItem[] = request.items.map((rawItem, idx) => {
      const clipId =
        rawItem.clipId?.trim() ||
        `clip_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}_${idx + 1}`;
      if (!rawItem.gdprArt9Consent) {
        return {
          clipId,
          athleteId: rawItem.athleteId,
          athleteName: rawItem.athleteName,
          fileName: rawItem.fileName,
          gdprArt9Consent: false,
          status: 'consent_blocked',
          progressPct: ZERO_PROGRESS_PCT,
          aiCorrectionSummary: null,
          retryCount: 0,
          errorMessage: `${ERR_GDPR_CONSENT_REQUIRED}: Consenso esplicito GDPR Art. 9 mancante per ${rawItem.athleteName}.`,
        };
      }

      if (willQueueOffline) {
        return {
          clipId,
          athleteId: rawItem.athleteId,
          athleteName: rawItem.athleteName,
          fileName: rawItem.fileName,
          gdprArt9Consent: true,
          status: 'queued',
          progressPct: ZERO_PROGRESS_PCT,
          aiCorrectionSummary: null,
          retryCount: 0,
        };
      }

      return {
        clipId,
        athleteId: rawItem.athleteId,
        athleteName: rawItem.athleteName,
        fileName: rawItem.fileName,
        gdprArt9Consent: true,
        status: 'completed',
        progressPct: FULL_PROGRESS_PCT,
        aiCorrectionSummary: buildDeterministicAiCorrection(
          rawItem.athleteName,
          request.exerciseName,
          rawItem.fileName,
          idx
        ),
        retryCount: 0,
      };
    });

    const job: BatchUploadJob = {
      jobId: `batch_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
      exerciseId: request.exerciseId,
      exerciseName: request.exerciseName,
      clubId,
      siloPartition: 'silo2_club_bunker',
      items,
      queuedOffline: willQueueOffline,
      createdAtIso: new Date().toISOString(),
    };

    if (willQueueOffline) {
      const consentedItems = items.filter((item) => item.gdprArt9Consent);
      if (consentedItems.length > 0) {
        await this.syncQueue.enqueue({
          idempotencyKey: requestId,
          endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
          method: HTTP_METHOD_POST,
          payload: {
            jobId: job.jobId,
            exerciseId: job.exerciseId,
            exerciseName: job.exerciseName,
            clubId,
            items: consentedItems,
          },
          siloPartition: SILO2_CLUB_BUNKER,
          clubId,
          userId,
        });
      }
    }

    return {
      data: job,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Ritenta l'elaborazione di una singola clip all'interno di un job batch multi-atleta,
   * verificando il consenso GDPR Art. 9 aggiornato e incrementando `retryCount`.
   *
   * @param request - Job corrente, ID clip target ed eventuale override consenso GDPR Art. 9
   * @returns Job aggiornato con il nuovo stato della clip
   */
  public async retryBatchClipItem(
    request: RetryBatchClipRequest
  ): Promise<EngineApiResponse<BatchUploadJob>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertTier3Silo2(
      request.tier,
      request.siloPartition,
      ENDPOINT_BATCH_ATHLETE_UPLOAD,
      requestId
    );

    const targetIndex = request.job.items.findIndex((item) => item.clipId === request.clipId);
    if (targetIndex < 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: `Clip ${request.clipId} non trovata nel job ${request.job.jobId}.`,
        retryable: false,
        requestId,
        endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<
        RetryBatchClipRequest & { readonly action: 'retry_clip' },
        BatchUploadJob
      >(
        ENDPOINT_BATCH_ATHLETE_UPLOAD,
        { ...request, action: 'retry_clip' },
        request.job.clubId
      );
    }

    const currentItem = request.job.items[targetIndex];
    const effectiveConsent =
      request.gdprArt9ConsentOverride !== undefined
        ? request.gdprArt9ConsentOverride
        : currentItem.gdprArt9Consent;

    const nextItem: BatchAthleteClipItem = !effectiveConsent
      ? {
          ...currentItem,
          gdprArt9Consent: false,
          status: 'consent_blocked',
          progressPct: ZERO_PROGRESS_PCT,
          aiCorrectionSummary: null,
          retryCount: currentItem.retryCount + 1,
          errorMessage: `${ERR_GDPR_CONSENT_REQUIRED}: Consenso esplicito GDPR Art. 9 mancante per ${currentItem.athleteName}.`,
        }
      : {
          ...currentItem,
          gdprArt9Consent: true,
          status: 'completed',
          progressPct: FULL_PROGRESS_PCT,
          aiCorrectionSummary: buildDeterministicAiCorrection(
            currentItem.athleteName,
            request.job.exerciseName,
            currentItem.fileName,
            targetIndex + currentItem.retryCount + 1
          ),
          retryCount: currentItem.retryCount + 1,
          errorMessage: undefined,
        };

    const nextItems = request.job.items.map((item, idx) =>
      idx === targetIndex ? nextItem : item
    );

    return {
      data: {
        ...request.job,
        queuedOffline: false,
        items: nextItems,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Persiste un documento telestrator vettoriale su Silo 2 Club Bunker (separato dai fotogrammi video)
   * con accodamento resiliente su `SyncQueueService` in caso di assenza rete.
   *
   * @param request - Documento telestrator validato, tier e partizione Silo 2
   * @returns Risultato salvataggio e flag accodamento offline
   */
  public async saveTelestratorDocument(
    request: SaveTelestratorDocumentRequest
  ): Promise<EngineApiResponse<SaveTelestratorDocumentResult>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertTier3Silo2(
      request.tier,
      request.siloPartition,
      ENDPOINT_TELESTRATOR_ANNOTATIONS,
      requestId
    );

    // Verifica e normalizza tramite round-trip strict anti-NaN / [0..1]
    const validatedDoc = deserializeTelestratorDocument(
      serializeTelestratorDocument(request.document)
    );
    const updatedDoc: TelestratorAnnotationDocument = {
      ...validatedDoc,
      updatedAtIso: new Date().toISOString(),
    };

    const docKey = buildTelestratorDocKey(
      updatedDoc.clubId,
      updatedDoc.exerciseId,
      updatedDoc.streamId
    );
    this.telestratorDocs.set(docKey, updatedDoc);

    const offline = this.isRuntimeOffline(request.simulateOffline);
    const userId = request.userId?.trim() || DEFAULT_USER_ID;

    if (this.cloudEnabled && !offline) {
      try {
        const cloudRes = await this.postJson<
          SaveTelestratorDocumentRequest,
          SaveTelestratorDocumentResult
        >(
          ENDPOINT_TELESTRATOR_ANNOTATIONS,
          { ...request, document: updatedDoc },
          updatedDoc.clubId
        );
        return cloudRes;
      } catch (err) {
        if (!isNetworkOrTimeoutGatewayError(err)) {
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
        userId,
      });

      return {
        data: {
          document: updatedDoc,
          queuedOffline: true,
          queueTransactionId: txId,
        },
        executionSource: EXECUTION_SOURCE_LOCAL,
        latencyMs: computeElapsedLatencyMs(startMs),
        requestId,
      };
    }

    return {
      data: {
        document: updatedDoc,
        queuedOffline: false,
      },
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Carica il documento telestrator vettoriale associato a club/esercizio/stream su Silo 2.
   *
   * @param request - Identificativi club, esercizio, stream, tier e Silo 2
   * @returns Documento esistente oppure nuovo documento vuoto separato dai frame video
   */
  public async loadTelestratorDocument(
    request: LoadTelestratorDocumentRequest
  ): Promise<EngineApiResponse<TelestratorAnnotationDocument>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    this.assertTier3Silo2(
      request.tier,
      request.siloPartition,
      ENDPOINT_TELESTRATOR_ANNOTATIONS,
      requestId
    );

    if (this.cloudEnabled) {
      return this.postJson<
        LoadTelestratorDocumentRequest & { readonly action: 'load' },
        TelestratorAnnotationDocument
      >(
        ENDPOINT_TELESTRATOR_ANNOTATIONS,
        { ...request, action: 'load' },
        request.clubId
      );
    }

    const docKey = buildTelestratorDocKey(
      request.clubId,
      request.exerciseId,
      request.streamId
    );
    const existing = this.telestratorDocs.get(docKey);
    const resolved: TelestratorAnnotationDocument = existing ?? {
      documentId: `tel_${request.exerciseId}_${request.streamId}`,
      exerciseId: request.exerciseId || 'cli_01',
      streamId: request.streamId || 'cam_front_4k',
      clubId: request.clubId.trim() || DEFAULT_CLUB_ID,
      siloPartition: 'silo2_club_bunker',
      separateFromVideoFrames: true,
      schemaVersion: TELESTRATOR_SCHEMA_VERSION,
      annotations: [],
      updatedAtIso: new Date().toISOString(),
    };

    return {
      data: resolved,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Verifica se un errore catturato rappresenta un problema di rete o timeout idoneo al fallback offline.
 *
 * @param error - Eccezione catturata
 * @returns true se l'errore e di rete o timeout
 */
function isNetworkOrTimeoutGatewayError(error: unknown): boolean {
  return (
    error instanceof ApiGatewayError &&
    (error.code === API_ERROR_CODE_NETWORK || error.code === API_ERROR_CODE_TIMEOUT)
  );
}

/**
 * Factory helper per istanziare `EliteClubCollabClient`.
 *
 * @param options - Opzioni opzionali di endpoint, timeout, fetch e syncQueue
 * @returns Nuova istanza di `EliteClubCollabClient`
 */
export function createEliteClubCollabClient(
  options: EliteClubCollabClientOptions = {}
): EliteClubCollabClient {
  return new EliteClubCollabClient(options);
}

export const eliteClubCollabClient = new EliteClubCollabClient();
