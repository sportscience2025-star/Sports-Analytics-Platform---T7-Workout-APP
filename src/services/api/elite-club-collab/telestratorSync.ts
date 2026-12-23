/**
 * src/services/api/elite-club-collab/telestratorSync.ts
 *
 * Scopo:
 * Validazione strict anti-`NaN`/`Infinity` su coordinate normalizzate `[0..1]`, serializzazione/
 * deserializzazione JSON separata dai fotogrammi video, conversione in `TelestratorStroke[]`
 * e gestione chiavi documento per la sincronizzazione Telestrator Silo 2.
 *
 * Usato da:
 * - `src/services/api/elite-club-collab-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/hooks/useVideoFrameStepper.ts`
 * - `src/components/media/VideoTimelineCanvas.tsx`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/elite-club-collab/constants.ts`
 * - `src/services/api/elite-club-collab/types.ts`
 */

import { SILO2_CLUB_BUNKER, type UserRole } from '../../../types/tier';
import type { NormalizedPoint2D } from '../../../hooks/useVideoFrameStepper';
import type { TelestratorStroke } from '../../../components/media/VideoTimelineCanvas';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
} from '../contracts';
import { generateUuidV4 } from '../engine-adapter';
import {
  ANGLE_TOOL_POINT_COUNT,
  ARROW_HEAD_ANGLE_RAD,
  ARROW_HEAD_LENGTH_NORM,
  ARROW_HEAD_MAX_RATIO,
  DEFAULT_CLUB_ID,
  DEFAULT_STROKE_WIDTH_PX,
  DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC,
  ENDPOINT_TELESTRATOR_ANNOTATIONS,
  ERR_COLLAB_SILO2_REQUIRED,
  ID_SLICE_LENGTH,
  MAX_NORMALIZED_COORD,
  MIN_NORMALIZED_COORD,
  MIN_STROKE_POINTS,
  MIN_VECTOR_EPSILON,
  TELESTRATOR_SCHEMA_VERSION,
  VALID_TELESTRATOR_TOOLS,
} from './constants';
import type {
  TelestratorAnnotationDocument,
  TelestratorAnnotationItem,
  TelestratorToolType,
} from './types';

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
 * Crea la chiave univoca di deposito locale per documenti telestrator per club/esercizio/stream.
 *
 * @param clubId - Identificativo club tenant
 * @param exerciseId - Identificativo esercizio
 * @param streamId - Identificativo camera stream
 * @returns Chiave normalizzata
 */
export function buildTelestratorDocKey(
  clubId: string,
  exerciseId: string,
  streamId: string
): string {
  return `${clubId.trim() || DEFAULT_CLUB_ID}::${exerciseId.trim() || 'cli_01'}::${streamId.trim() || 'cam_front_4k'}`;
}

/**
 * Restituisce un documento telestrator vuoto conforme a schema Silo 2 separato dai fotogrammi video.
 *
 * @param clubId - Identificativo club
 * @param exerciseId - Identificativo esercizio
 * @param streamId - Identificativo camera stream
 * @returns Documento telestrator vuoto
 */
export function createEmptyTelestratorDocument(
  clubId: string,
  exerciseId: string,
  streamId: string
): TelestratorAnnotationDocument {
  return {
    documentId: `tel_${exerciseId}_${streamId}`,
    exerciseId: exerciseId || 'cli_01',
    streamId: streamId || 'cam_front_4k',
    clubId: clubId.trim() || DEFAULT_CLUB_ID,
    siloPartition: 'silo2_club_bunker',
    separateFromVideoFrames: true,
    schemaVersion: TELESTRATOR_SCHEMA_VERSION,
    annotations: [],
    updatedAtIso: new Date().toISOString(),
  };
}
