/**
 * src/components/media/overlayRenderers.ts
 * Scopo: Token visivi Dark Cockpit, tipi overlay, helper di formattazione/clamping
 *        e funzioni pure di disegno 2D su Canvas (Stickman, Telestrator, Goniometro 3-punti).
 * Usato da: src/components/media/VideoTimelineCanvas.tsx,
 *           src/components/media/FilmstripScrubber.tsx,
 *           src/components/media/TimelineTransportBar.tsx.
 * Dipende da: src/hooks/useVideoFrameStepper.
 */

import {
  projectNormalizedToCanvas,
  type LetterboxRect,
  type NormalizedPoint2D
} from '../../hooks/useVideoFrameStepper';

/** Token cromatici ufficiali Dark Cockpit + Biomeccanica HUD. */
export const COLOR_VIEWPORT_VOID = '#020408';
export const COLOR_BG_SHELL = '#0b0e14';
export const COLOR_BG_SURFACE = '#111827';
export const COLOR_BG_ELEVATED = '#1e293b';
export const COLOR_GLASS_HUD = 'rgba(11, 14, 20, 0.82)';
export const COLOR_ACCENT_AMBER = '#fbbf24';
export const COLOR_ACCENT_AMBER_GLOW = 'rgba(251, 191, 36, 0.22)';
export const COLOR_TEXT_PRIMARY = '#f8fafc';
export const COLOR_TEXT_SECONDARY = '#94a3b8';
export const COLOR_BORDER_SUBTLE = 'rgba(255, 255, 255, 0.1)';
export const COLOR_MARKER_RIGHT = '#22c55e';
export const COLOR_MARKER_LEFT = '#eab308';
export const COLOR_GONIOMETER_RAY = '#38bdf8';
export const COLOR_WATERMARK = 'rgba(248, 250, 252, 0.24)';

export const DEFAULT_SPLIT_PCT = 50;
export const MIN_SPLIT_PCT = 0;
export const MAX_SPLIT_PCT = 100;
export const PERCENT_MULTIPLIER = 100;
export const MIN_TOUCH_TARGET_PX = 44;
export const GONIOMETER_MAX_POINTS = 3;

const GONIOMETER_VERTEX_RADIUS_PX = 6;
const GONIOMETER_ARC_RADIUS_PX = 28;
const GONIOMETER_LINE_WIDTH_PX = 2.5;
const STICKMAN_BONE_WIDTH_PX = 2.5;
const STICKMAN_JOINT_RADIUS_PX = 4;
const DEFAULT_TELESTRATOR_WIDTH_PX = 3;
const TIME_DECIMALS = 3;
const ANGLE_DECIMALS = 1;
const FULL_CIRCLE_RAD = Math.PI * 2;
const LABEL_OFFSET_X_PX = 12;
const LABEL_OFFSET_Y_PX = -12;
const BADGE_PADDING_X_PX = 6;
const BADGE_HEIGHT_PX = 20;
const BADGE_BORDER_RADIUS_PX = 6;
const BADGE_TOP_OFFSET_PX = 4;
const BADGE_TEXT_BASELINE_OFFSET_PX = 1;
const GONIOMETER_VERTEX_STROKE_WIDTH_PX = 2;

/** Tratto vettoriale del layer telestrator in coordinate normalizzate `[0..1]`. */
export interface TelestratorStroke {
  readonly id: string;
  readonly points: readonly NormalizedPoint2D[];
  readonly color?: string;
  readonly widthPx?: number;
  readonly closed?: boolean;
}

/** Landmark articolare 2D normalizzato `[0..1]` per l'overlay Stickman. */
export interface StickmanLandmark2D {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly side?: 'R' | 'L' | 'C';
}

/** Collegamento osseo tra due landmark Stickman identificati per `id`. */
export interface StickmanEdge {
  readonly fromId: string;
  readonly toId: string;
}

/** Marker temporale sulla timeline filmstrip (es. contatto destro/sinistro). */
export interface TimelineEventMarker {
  readonly id: string;
  readonly timeSec: number;
  readonly label?: string;
  readonly side?: 'R' | 'L' | 'N';
}

/**
 * Formatta un valore numerico in secondi con 3 decimali sicuri, senza mai produrre `NaN`.
 * @param timeSec Timestamp in secondi
 * @returns Stringa formattata (es. `2.435`)
 */
export function formatSecondsReadout(timeSec: number): string {
  const safe = Number.isFinite(timeSec) && timeSec >= 0 ? timeSec : 0;
  return safe.toFixed(TIME_DECIMALS);
}

/**
 * Formatta un valore angolare in gradi con 1 decimale oppure `--°` se non disponibile.
 * @param angleDeg Angolo in gradi `[0..180]` oppure `null`
 * @returns Stringa formattata pronta per la UI
 */
export function formatAngleReadout(angleDeg: number | null): string {
  if (angleDeg === null || !Number.isFinite(angleDeg)) {
    return '--°';
  }
  return `${angleDeg.toFixed(ANGLE_DECIMALS)}°`;
}

/**
 * Vincola la percentuale dello split-screen nell'intervallo `[0..100]`.
 * @param pct Percentuale richiesta
 * @returns Percentuale finita compresa tra `0` e `100`
 */
export function clampSplitPct(pct: number): number {
  if (!Number.isFinite(pct)) {
    return DEFAULT_SPLIT_PCT;
  }
  return Math.min(MAX_SPLIT_PCT, Math.max(MIN_SPLIT_PCT, pct));
}

/**
 * Restituisce il colore associato al lato anatomico di un landmark o marker.
 * @param side Lato (`R`, `L`, `C` o `N`)
 * @returns Codice colore esadecimale del Design System
 */
export function resolveSideColor(side?: 'R' | 'L' | 'C' | 'N'): string {
  if (side === 'R') {
    return COLOR_MARKER_RIGHT;
  }
  if (side === 'L') {
    return COLOR_MARKER_LEFT;
  }
  return COLOR_TEXT_PRIMARY;
}

/**
 * Disegna i tratti vettoriali telestrator sul contesto 2D del canvas.
 * @param ctx Contesto 2D del canvas
 * @param strokes Tratti vettoriali in coordinate normalizzate
 * @param rect Rettangolo letterbox del video
 */
export function drawTelestratorLayer(
  ctx: CanvasRenderingContext2D,
  strokes: readonly TelestratorStroke[],
  rect: LetterboxRect
): void {
  for (const stroke of strokes) {
    if (stroke.points.length < 2) {
      continue;
    }
    ctx.save();
    ctx.strokeStyle = stroke.color ?? COLOR_ACCENT_AMBER;
    ctx.lineWidth = stroke.widthPx ?? DEFAULT_TELESTRATOR_WIDTH_PX;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    const first = projectNormalizedToCanvas(stroke.points[0], rect);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < stroke.points.length; i += 1) {
      const pt = projectNormalizedToCanvas(stroke.points[i], rect);
      ctx.lineTo(pt.x, pt.y);
    }
    if (stroke.closed) {
      ctx.closePath();
    }
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Disegna lo scheletro vettoriale Stickman sul contesto 2D del canvas.
 * @param ctx Contesto 2D del canvas
 * @param landmarks Landmark articolari in coordinate normalizzate
 * @param edges Connessioni ossee tra landmark
 * @param rect Rettangolo letterbox del video
 */
export function drawStickmanLayer(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly StickmanLandmark2D[],
  edges: readonly StickmanEdge[],
  rect: LetterboxRect
): void {
  if (landmarks.length === 0) {
    return;
  }

  const byId = new Map<string, StickmanLandmark2D>();
  for (const lm of landmarks) {
    byId.set(lm.id, lm);
  }

  ctx.save();
  ctx.strokeStyle = COLOR_TEXT_PRIMARY;
  ctx.lineWidth = STICKMAN_BONE_WIDTH_PX;
  ctx.lineCap = 'round';

  for (const edge of edges) {
    const startLm = byId.get(edge.fromId);
    const endLm = byId.get(edge.toId);
    if (!startLm || !endLm) {
      continue;
    }
    const p1 = projectNormalizedToCanvas(startLm, rect);
    const p2 = projectNormalizedToCanvas(endLm, rect);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  for (const lm of landmarks) {
    const pt = projectNormalizedToCanvas(lm, rect);
    ctx.fillStyle = resolveSideColor(lm.side);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, STICKMAN_JOINT_RADIUS_PX, 0, FULL_CIRCLE_RAD);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Disegna il goniometro interattivo a 3 punti (`A - Vertex - C`) con arco e lettura live in gradi.
 * @param ctx Contesto 2D del canvas
 * @param points Punti posizionati (da 0 a 3) in coordinate normalizzate
 * @param angleDeg Angolo calcolato in gradi o `null`
 * @param rect Rettangolo letterbox del video
 */
export function drawGoniometerLayer(
  ctx: CanvasRenderingContext2D,
  points: readonly NormalizedPoint2D[],
  angleDeg: number | null,
  rect: LetterboxRect
): void {
  if (points.length === 0) {
    return;
  }

  const canvasPts = points.map((pt) => projectNormalizedToCanvas(pt, rect));
  ctx.save();

  // Segmenti A -> Vertex e Vertex -> C
  if (canvasPts.length >= 2) {
    ctx.strokeStyle = COLOR_GONIOMETER_RAY;
    ctx.lineWidth = GONIOMETER_LINE_WIDTH_PX;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(canvasPts[0].x, canvasPts[0].y);
    ctx.lineTo(canvasPts[1].x, canvasPts[1].y);
    if (canvasPts.length === GONIOMETER_MAX_POINTS) {
      ctx.lineTo(canvasPts[2].x, canvasPts[2].y);
    }
    ctx.stroke();
  }

  // Arco angolare e badge numerico quando tutti e 3 i punti sono definiti
  if (canvasPts.length === GONIOMETER_MAX_POINTS && angleDeg !== null) {
    const [pA, pV, pC] = canvasPts;
    const angleA = Math.atan2(pA.y - pV.y, pA.x - pV.x);
    const angleC = Math.atan2(pC.y - pV.y, pC.x - pV.x);
    let delta = angleC - angleA;
    while (delta <= -Math.PI) delta += FULL_CIRCLE_RAD;
    while (delta > Math.PI) delta -= FULL_CIRCLE_RAD;

    ctx.strokeStyle = COLOR_ACCENT_AMBER;
    ctx.lineWidth = GONIOMETER_LINE_WIDTH_PX;
    ctx.beginPath();
    ctx.arc(pV.x, pV.y, GONIOMETER_ARC_RADIUS_PX, angleA, angleC, delta < 0);
    ctx.stroke();

    const label = formatAngleReadout(angleDeg);
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    const textWidth = ctx.measureText(label).width;
    const badgeX = pV.x + LABEL_OFFSET_X_PX;
    const badgeY = pV.y + LABEL_OFFSET_Y_PX;

    ctx.fillStyle = COLOR_GLASS_HUD;
    ctx.strokeStyle = COLOR_ACCENT_AMBER;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(
      badgeX,
      badgeY - BADGE_HEIGHT_PX + BADGE_TOP_OFFSET_PX,
      textWidth + BADGE_PADDING_X_PX * 2,
      BADGE_HEIGHT_PX,
      BADGE_BORDER_RADIUS_PX
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLOR_ACCENT_AMBER;
    ctx.fillText(label, badgeX + BADGE_PADDING_X_PX, badgeY - BADGE_TEXT_BASELINE_OFFSET_PX);
  }

  // Maniglie circolari dei vertici
  for (let i = 0; i < canvasPts.length; i += 1) {
    const pt = canvasPts[i];
    ctx.fillStyle = i === 1 ? COLOR_ACCENT_AMBER : COLOR_GONIOMETER_RAY;
    ctx.strokeStyle = COLOR_VIEWPORT_VOID;
    ctx.lineWidth = GONIOMETER_VERTEX_STROKE_WIDTH_PX;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, GONIOMETER_VERTEX_RADIUS_PX, 0, FULL_CIRCLE_RAD);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

const MAX_CANVAS_DPR = 2;

/** Parametri per il rendering completo dei layer overlay sul canvas 2D. */
export interface OverlayCanvasRenderParams {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly letterboxRect: LetterboxRect;
  readonly stickmanLandmarks: readonly StickmanLandmark2D[];
  readonly stickmanEdges: readonly StickmanEdge[];
  readonly telestratorStrokes: readonly TelestratorStroke[];
  readonly goniometerPoints: readonly NormalizedPoint2D[];
  readonly goniometerAngleDeg: number | null;
}

/**
 * Sincronizza il backing store HiDPI del canvas e disegna in sequenza
 * Stickman, Telestrator e Goniometro 3-punti.
 * @param canvas Elemento HTMLCanvasElement target
 * @param params Dimensioni viewport, letterbox e layer vettoriali da renderizzare
 */
export function renderVideoOverlayCanvas(
  canvas: HTMLCanvasElement,
  params: OverlayCanvasRenderParams
): void {
  const {
    viewportWidth,
    viewportHeight,
    letterboxRect,
    stickmanLandmarks,
    stickmanEdges,
    telestratorStrokes,
    goniometerPoints,
    goniometerAngleDeg
  } = params;
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return;
  }

  const dpr =
    typeof window !== 'undefined'
      ? Math.min(MAX_CANVAS_DPR, Math.max(1, window.devicePixelRatio || 1))
      : 1;
  const pixelW = Math.round(viewportWidth * dpr);
  const pixelH = Math.round(viewportHeight * dpr);
  if (canvas.width !== pixelW || canvas.height !== pixelH) {
    canvas.width = pixelW;
    canvas.height = pixelH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewportWidth, viewportHeight);

  drawStickmanLayer(ctx, stickmanLandmarks, stickmanEdges, letterboxRect);
  drawTelestratorLayer(ctx, telestratorStrokes, letterboxRect);
  drawGoniometerLayer(ctx, goniometerPoints, goniometerAngleDeg, letterboxRect);
}

/**
 * Individua l'indice del vertice del goniometro entro il raggio di hit-testing.
 * @param localPt Coordinate locali del puntatore in pixel CSS
 * @param points Vertici del goniometro in coordinate normalizzate `[0..1]`
 * @param letterboxRect Rettangolo letterbox del video
 * @param hitRadiusPx Raggio massimo di aggancio in pixel CSS
 * @returns Indice del vertice colpito oppure `-1` se nessuno e nel raggio
 */
export function findGoniometerHitVertexIndex(
  localPt: { readonly x: number; readonly y: number },
  points: readonly NormalizedPoint2D[],
  letterboxRect: LetterboxRect,
  hitRadiusPx: number
): number {
  for (let i = 0; i < points.length; i += 1) {
    const projected = projectNormalizedToCanvas(points[i], letterboxRect);
    if (Math.hypot(localPt.x - projected.x, localPt.y - projected.y) <= hitRadiusPx) {
      return i;
    }
  }
  return -1;
}
