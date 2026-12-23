/**
 * src/components/media/VideoTimelineCanvas.tsx
 * Componente Dark Cockpit riutilizzabile per video analisi biomeccanica frame-accurate:
 * viewport <video> + <canvas> su coordinate normalizzate [0..1], modalita split-screen
 * VIDEO | STICKMAN (clip-path 0..100%), goniometro interattivo a 3 punti ANGLE,
 * layer vettoriale telestrator, watermark UI non bloccante, filmstrip iOS-safe (<= 20 frame),
 * selettore velocita e stepper -1f / +1f.
 * Conforme a Regole 01/02/03, ADR-01 (zero import physics/logic) e ADR-04 (touch >= 44px).
 */

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  DEFAULT_VIDEO_FPS,
  MAX_FILMSTRIP_FRAMES,
  PLAYBACK_RATES,
  computeJointAngleDeg,
  computeLetterboxRect,
  computeSampledFilmstripTimestamps,
  projectCanvasToNormalized,
  projectNormalizedToCanvas,
  useVideoFrameStepper,
  type LetterboxRect,
  type NormalizedPoint2D,
  type PlaybackRate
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

const DEFAULT_SPLIT_PCT = 50;
const MIN_SPLIT_PCT = 0;
const MAX_SPLIT_PCT = 100;
const SPLIT_KEYBOARD_STEP_PCT = 2;
const PERCENT_MULTIPLIER = 100;
const MIN_TOUCH_TARGET_PX = 44;
const SPLIT_HANDLE_VISUAL_PX = 28;
const MAX_CANVAS_DPR = 2;
const GONIOMETER_MAX_POINTS = 3;
const GONIOMETER_HIT_RADIUS_PX = 22;
const GONIOMETER_VERTEX_RADIUS_PX = 6;
const GONIOMETER_ARC_RADIUS_PX = 28;
const GONIOMETER_LINE_WIDTH_PX = 2.5;
const STICKMAN_BONE_WIDTH_PX = 2.5;
const STICKMAN_JOINT_RADIUS_PX = 4;
const DEFAULT_TELESTRATOR_WIDTH_PX = 3;
const TIME_DECIMALS = 3;
const ANGLE_DECIMALS = 1;
const FILMSTRIP_TIME_DECIMALS = 1;
const FULL_CIRCLE_RAD = Math.PI * 2;
const LABEL_OFFSET_X_PX = 12;
const LABEL_OFFSET_Y_PX = -12;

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

/** Proprieta del componente `VideoTimelineCanvas`. */
export interface VideoTimelineCanvasProps {
  /** Sorgente URL o ObjectURL del filmato da analizzare. */
  src: string;
  /** Immagine poster opzionale prima del caricamento del primo fotogramma. */
  poster?: string;
  /** Frame rate nominale del video (default: 60). */
  fps?: number;
  /** Se true, avvia il video con audio disattivato (default: true). */
  muted?: boolean;
  /** Abilita inizialmente la modalita split-screen `VIDEO | STICKMAN` (default: false). */
  initialSplitMode?: boolean;
  /** Percentuale iniziale dello split `0..100` (default: 50). */
  initialSplitPct?: number;
  /** Abilita inizialmente la modalita goniometro a 3 punti `ANGLE` (default: false). */
  initialGoniometerActive?: boolean;
  /** Override opzionale dell'angolo mostrato su arco e pillola HUD (es. con correzione aspect-ratio/convenzione). */
  angleDisplayOverride?: number | null;
  /** Callback notificata al caricamento delle dimensioni intrinseche del media video. */
  onMediaDimensionsChange?: (dims: { readonly width: number; readonly height: number }) => void;
  /** Mostra il controllo toggle per split-screen `VIDEO | STICKMAN` (default: true). */
  showSplitToggle?: boolean;
  /** Mostra il controllo toggle per il goniometro a 3 punti `ANGLE` (default: true). */
  showGoniometerToggle?: boolean;
  /** Mostra la barra filmstrip campionata iOS-safe (default: true). */
  showFilmstrip?: boolean;
  /** Numero di frame campionati nella filmstrip (cappato a `MAX_FILMSTRIP_FRAMES = 20`). */
  filmstripFrameCount?: number;
  /** Miniature URL opzionali pre-generate server-side per i frame della filmstrip. */
  filmstripThumbnails?: readonly string[];
  /** Eventi temporali opzionali visualizzati sulla traccia filmstrip. */
  eventMarkers?: readonly TimelineEventMarker[];
  /** Landmark 2D opzionali in coordinate normalizzate `[0..1]` per lo scheletro Stickman. */
  stickmanLandmarks?: readonly StickmanLandmark2D[];
  /** Connessioni ossee opzionali per lo scheletro Stickman. */
  stickmanEdges?: readonly StickmanEdge[];
  /** Tratti vettoriali opzionali del layer telestrator in coordinate normalizzate `[0..1]`. */
  telestratorStrokes?: readonly TelestratorStroke[];
  /** Testo watermark UI opzionale (non bloccante, `pointer-events: none`). */
  watermarkText?: string;
  /** Rapporto d'aspetto CSS del viewport (default: `'16 / 9'`). */
  aspectRatio?: string;
  /** Callback notificata ad ogni cambio fotogramma. */
  onFrameChange?: (frameIndex: number, timeSec: number) => void;
  /** Callback notificata ad ogni aggiornamento del goniometro a 3 punti. */
  onAngleChange?: (angleDeg: number | null, points: readonly NormalizedPoint2D[]) => void;
  /** Classe CSS opzionale per il contenitore radice. */
  className?: string;
}

/**
 * Formatta un valore numerico in secondi con 3 decimali sicuri, senza mai produrre `NaN`.
 * @param timeSec Timestamp in secondi
 * @returns Stringa formattata (es. `2.435`)
 */
function formatSecondsReadout(timeSec: number): string {
  const safe = Number.isFinite(timeSec) && timeSec >= 0 ? timeSec : 0;
  return safe.toFixed(TIME_DECIMALS);
}

/**
 * Formatta un valore angolare in gradi con 1 decimale oppure `--°` se non disponibile.
 * @param angleDeg Angolo in gradi `[0..180]` oppure `null`
 * @returns Stringa formattata pronta per la UI
 */
function formatAngleReadout(angleDeg: number | null): string {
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
function clampSplitPct(pct: number): number {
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
function resolveSideColor(side?: 'R' | 'L' | 'C' | 'N'): string {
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
function drawTelestratorLayer(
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
function drawStickmanLayer(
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
function drawGoniometerLayer(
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
    const padX = 6;
    const badgeH = 20;

    ctx.fillStyle = COLOR_GLASS_HUD;
    ctx.strokeStyle = COLOR_ACCENT_AMBER;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY - badgeH + 4, textWidth + padX * 2, badgeH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLOR_ACCENT_AMBER;
    ctx.fillText(label, badgeX + padX, badgeY - 1);
  }

  // Maniglie circolari dei vertici
  for (let i = 0; i < canvasPts.length; i += 1) {
    const pt = canvasPts[i];
    ctx.fillStyle = i === 1 ? COLOR_ACCENT_AMBER : COLOR_GONIOMETER_RAY;
    ctx.strokeStyle = COLOR_VIEWPORT_VOID;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, GONIOMETER_VERTEX_RADIUS_PX, 0, FULL_CIRCLE_RAD);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Icona SVG lineare Play / Pause.
 * @param props Stato di riproduzione
 */
function PlayPauseIcon({ isPlaying }: { readonly isPlaying: boolean }): React.ReactElement {
  if (isPlaying) {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="6" y="4" width="4" height="16" rx="1" />
        <rect x="14" y="4" width="4" height="16" rx="1" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polygon points="6,4 20,12 6,20" />
    </svg>
  );
}

/**
 * Icona SVG lineare Step Backward (`-1f`).
 */
function StepBackIcon(): React.ReactElement {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <line x1="6" y1="5" x2="6" y2="19" />
      <polygon points="18,6 9,12 18,18" />
    </svg>
  );
}

/**
 * Icona SVG lineare Step Forward (`+1f`).
 */
function StepForwardIcon(): React.ReactElement {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polygon points="6,6 15,12 6,18" />
      <line x1="18" y1="5" x2="18" y2="19" />
    </svg>
  );
}

/**
 * Icona SVG lineare doppia freccia orizzontale per la maniglia split-screen.
 */
function SplitArrowsIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={COLOR_BG_SHELL} strokeWidth="2.5" aria-hidden="true">
      <polyline points="9,6 3,12 9,18" />
      <polyline points="15,6 21,12 15,18" />
    </svg>
  );
}

/**
 * Icona SVG lineare goniometro (`ANGLE`).
 */
function AngleIcon(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polyline points="20,19 5,19 15,5" />
      <path d="M10.5 11.5 A 7 7 0 0 1 13 19" />
    </svg>
  );
}

/**
 * Icona SVG lineare split-screen (`VIDEO | STICKMAN`).
 */
function SplitModeIcon(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1="12" y1="4" x2="12" y2="20" />
    </svg>
  );
}

/**
 * Viewport di video analisi biomeccanica Dark Cockpit con stepping frame-accurate,
 * split-screen `VIDEO | STICKMAN`, goniometro a 3 punti `ANGLE`, telestrator vettoriale,
 * watermark UI non bloccante e barra filmstrip iOS-safe (`<= 20` frame).
 * @param props Proprieta di configurazione e dati overlay normalizzati
 */
export function VideoTimelineCanvas(props: VideoTimelineCanvasProps): React.ReactElement {
  const {
    src,
    poster,
    fps = DEFAULT_VIDEO_FPS,
    muted = true,
    initialSplitMode = false,
    initialSplitPct = DEFAULT_SPLIT_PCT,
    initialGoniometerActive = false,
    angleDisplayOverride,
    onMediaDimensionsChange,
    showSplitToggle = true,
    showGoniometerToggle = true,
    showFilmstrip = true,
    filmstripFrameCount = MAX_FILMSTRIP_FRAMES,
    filmstripThumbnails,
    eventMarkers = [],
    stickmanLandmarks = [],
    stickmanEdges = [],
    telestratorStrokes = [],
    watermarkText,
    aspectRatio = '16 / 9',
    onFrameChange,
    onAngleChange,
    className
  } = props;

  const viewportRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const filmstripRef = useRef<HTMLDivElement>(null);

  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0
  });
  const [videoDims, setVideoDims] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0
  });
  const [splitMode, setSplitMode] = useState<boolean>(initialSplitMode);
  const [splitPct, setSplitPct] = useState<number>(() => clampSplitPct(initialSplitPct));
  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false);

  const [goniometerActive, setGoniometerActive] = useState<boolean>(initialGoniometerActive);
  const [goniometerPoints, setGoniometerPoints] = useState<NormalizedPoint2D[]>([]);
  const draggingVertexIndexRef = useRef<number | null>(null);

  const stepper = useVideoFrameStepper({
    videoRef,
    fps,
    onFrameChange
  });

  const letterboxRect = useMemo<LetterboxRect>(
    () =>
      computeLetterboxRect(
        videoDims.width,
        videoDims.height,
        viewportSize.width,
        viewportSize.height
      ),
    [videoDims.width, videoDims.height, viewportSize.width, viewportSize.height]
  );

  const goniometerAngleDeg = useMemo<number | null>(() => {
    if (goniometerPoints.length !== GONIOMETER_MAX_POINTS) {
      return null;
    }
    return computeJointAngleDeg(goniometerPoints[0], goniometerPoints[1], goniometerPoints[2]);
  }, [goniometerPoints]);

  const effectiveGoniometerDisplayDeg =
    angleDisplayOverride !== undefined ? angleDisplayOverride : goniometerAngleDeg;

  useEffect(() => {
    onAngleChange?.(goniometerAngleDeg, goniometerPoints);
  }, [goniometerAngleDeg, goniometerPoints, onAngleChange]);

  const filmstripTimestamps = useMemo<readonly number[]>(
    () => computeSampledFilmstripTimestamps(stepper.durationSec, filmstripFrameCount),
    [stepper.durationSec, filmstripFrameCount]
  );

  const playheadPct = useMemo<number>(() => {
    if (stepper.durationSec <= 0) {
      return 0;
    }
    const rawPct = (stepper.currentTimeSec / stepper.durationSec) * PERCENT_MULTIPLIER;
    return clampSplitPct(rawPct);
  }, [stepper.currentTimeSec, stepper.durationSec]);

  // Monitora le dimensioni reali del viewport per allineare il canvas overlay
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) {
      return;
    }

    const updateSize = (): void => {
      const rect = node.getBoundingClientRect();
      const nextWidth = Math.max(0, Math.round(rect.width));
      const nextHeight = Math.max(0, Math.round(rect.height));
      setViewportSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updateSize();
      });
    });
    observer.observe(node);
    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      observer.disconnect();
    };
  }, []);

  // Rendering del canvas overlay (Stickman + Telestrator + Goniometro)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || viewportSize.width <= 0 || viewportSize.height <= 0) {
      return;
    }

    const dpr =
      typeof window !== 'undefined'
        ? Math.min(MAX_CANVAS_DPR, Math.max(1, window.devicePixelRatio || 1))
        : 1;
    const pixelW = Math.round(viewportSize.width * dpr);
    const pixelH = Math.round(viewportSize.height * dpr);

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewportSize.width, viewportSize.height);

    drawStickmanLayer(ctx, stickmanLandmarks, stickmanEdges, letterboxRect);
    drawTelestratorLayer(ctx, telestratorStrokes, letterboxRect);
    drawGoniometerLayer(ctx, goniometerPoints, effectiveGoniometerDisplayDeg, letterboxRect);
  }, [
    viewportSize.width,
    viewportSize.height,
    letterboxRect,
    stickmanLandmarks,
    stickmanEdges,
    telestratorStrokes,
    goniometerPoints,
    effectiveGoniometerDisplayDeg,
    stepper.currentFrame
  ]);

  /**
   * Aggiorna le dimensioni intrinseche del video al caricamento dei metadati.
   */
  const handleLoadedMetadata = useCallback((): void => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const nextDims = {
      width: video.videoWidth || 0,
      height: video.videoHeight || 0
    };
    setVideoDims(nextDims);
    onMediaDimensionsChange?.(nextDims);
  }, [onMediaDimensionsChange]);

  /**
   * Converte un evento Pointer sul viewport in coordinate locali del canvas.
   * @param event Evento pointer React
   * @returns Coordinate pixel CSS relative al viewport
   */
  const getLocalCanvasPoint = useCallback(
    (event: React.PointerEvent<HTMLElement>): { x: number; y: number } => {
      const node = viewportRef.current;
      if (!node) {
        return { x: 0, y: 0 };
      }
      const rect = node.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top
      };
    },
    []
  );

  /**
   * Gestisce il click/drag del goniometro a 3 punti sul canvas overlay.
   * @param event Evento pointerdown sul canvas
   */
  const handleCanvasPointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>): void => {
      if (!goniometerActive) {
        return;
      }

      const localPt = getLocalCanvasPoint(event);

      // Verifica se l'utente ha afferrato uno dei vertici gia posizionati
      for (let i = 0; i < goniometerPoints.length; i += 1) {
        const projected = projectNormalizedToCanvas(goniometerPoints[i], letterboxRect);
        const dist = Math.hypot(localPt.x - projected.x, localPt.y - projected.y);
        if (dist <= GONIOMETER_HIT_RADIUS_PX) {
          draggingVertexIndexRef.current = i;
          event.currentTarget.setPointerCapture(event.pointerId);
          return;
        }
      }

      // Aggiunta di un nuovo vertice (fino a 3 punti: A -> Vertex -> C)
      if (goniometerPoints.length < GONIOMETER_MAX_POINTS) {
        const normalizedPt = projectCanvasToNormalized(localPt, letterboxRect);
        setGoniometerPoints((prev) => [...prev, normalizedPt]);
      }
    },
    [goniometerActive, goniometerPoints, letterboxRect, getLocalCanvasPoint]
  );

  /**
   * Aggiorna in tempo reale la posizione del vertice trascinato nel goniometro.
   * @param event Evento pointermove sul canvas
   */
  const handleCanvasPointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>): void => {
      const activeIdx = draggingVertexIndexRef.current;
      if (!goniometerActive || activeIdx === null) {
        return;
      }
      const localPt = getLocalCanvasPoint(event);
      const normalizedPt = projectCanvasToNormalized(localPt, letterboxRect);
      setGoniometerPoints((prev) =>
        prev.map((pt, idx) => (idx === activeIdx ? normalizedPt : pt))
      );
    },
    [goniometerActive, letterboxRect, getLocalCanvasPoint]
  );

  /**
   * Termina il trascinamento di un vertice del goniometro.
   * @param event Evento pointerup/pointercancel sul canvas
   */
  const handleCanvasPointerUp = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>): void => {
      if (draggingVertexIndexRef.current !== null) {
        draggingVertexIndexRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }
    },
    []
  );

  /**
   * Calcola la percentuale split-screen a partire dalla coordinata X del puntatore.
   * @param clientX Coordinata X globale del puntatore
   */
  const updateSplitFromClientX = useCallback((clientX: number): void => {
    const node = viewportRef.current;
    if (!node) {
      return;
    }
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const nextPct = ((clientX - rect.left) / rect.width) * PERCENT_MULTIPLIER;
    setSplitPct(clampSplitPct(nextPct));
  }, []);

  /**
   * Avvia il trascinamento della maniglia split-screen `VIDEO | STICKMAN`.
   * @param event Evento pointerdown sulla maniglia
   */
  const handleSplitPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      setIsDraggingSplit(true);
      updateSplitFromClientX(event.clientX);
    },
    [updateSplitFromClientX]
  );

  /**
   * Aggiorna lo split-screen durante il trascinamento pointer/touch.
   * @param event Evento pointermove sulla maniglia
   */
  const handleSplitPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      if (!isDraggingSplit) {
        return;
      }
      updateSplitFromClientX(event.clientX);
    },
    [isDraggingSplit, updateSplitFromClientX]
  );

  /**
   * Termina il trascinamento della maniglia split-screen.
   * @param event Evento pointerup/pointercancel sulla maniglia
   */
  const handleSplitPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      if (!isDraggingSplit) {
        return;
      }
      setIsDraggingSplit(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
    [isDraggingSplit]
  );

  /**
   * Supporto tastiera WCAG per la maniglia split-screen (`ArrowLeft` / `ArrowRight`).
   * @param event Evento tastiera
   */
  const handleSplitKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSplitPct((prev) => clampSplitPct(prev - SPLIT_KEYBOARD_STEP_PCT));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSplitPct((prev) => clampSplitPct(prev + SPLIT_KEYBOARD_STEP_PCT));
    }
  }, []);

  /**
   * Esegue lo scrubbing diretto sulla barra filmstrip tramite PointerEvents.
   * @param event Evento pointerdown sulla barra filmstrip
   */
  const handleFilmstripPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      const node = filmstripRef.current;
      if (!node || stepper.durationSec <= 0) {
        return;
      }
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0) {
        return;
      }
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      stepper.seekToTime(ratio * stepper.durationSec);
    },
    [stepper]
  );

  /**
   * Gestisce il cambio velocita di riproduzione dal selettore.
   * @param event Evento change della select
   */
  const handlePlaybackRateChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>): void => {
      const parsed = Number(event.target.value);
      const matched = PLAYBACK_RATES.find((rate) => rate === parsed);
      if (matched !== undefined) {
        stepper.setPlaybackRate(matched);
      }
    },
    [stepper]
  );

  const buttonBaseStyle: React.CSSProperties = {
    minWidth: MIN_TOUCH_TARGET_PX,
    minHeight: MIN_TOUCH_TARGET_PX,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '0 12px',
    borderRadius: 10,
    border: `1px solid ${COLOR_BORDER_SUBTLE}`,
    backgroundColor: COLOR_BG_ELEVATED,
    color: COLOR_TEXT_PRIMARY,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: '0.04em',
    cursor: 'pointer'
  };

  return (
    <div
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        backgroundColor: COLOR_BG_SHELL,
        color: COLOR_TEXT_PRIMARY,
        borderRadius: 16,
        padding: 12,
        border: `1px solid ${COLOR_BORDER_SUBTLE}`
      }}
    >
      {/* Fascia 1: Viewport Dark Cockpit (<video> + <canvas> + Split VIDEO | STICKMAN + Watermark) */}
      <div
        ref={viewportRef}
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio,
          backgroundColor: COLOR_VIEWPORT_VOID,
          borderRadius: 14,
          border: `1.5px solid ${splitMode ? COLOR_ACCENT_AMBER : COLOR_BORDER_SUBTLE}`,
          overflow: 'hidden',
          touchAction: goniometerActive || isDraggingSplit ? 'none' : 'manipulation'
        }}
      >
        {/* Layer Video con clip-path dinamico in modalita Split VIDEO | STICKMAN */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: splitMode ? `inset(0 ${MAX_SPLIT_PCT - splitPct}% 0 0)` : undefined
          }}
        >
          <video
            ref={videoRef}
            src={src}
            poster={poster}
            muted={muted}
            playsInline
            preload="metadata"
            onLoadedMetadata={handleLoadedMetadata}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              display: 'block',
              backgroundColor: COLOR_VIEWPORT_VOID
            }}
          />
        </div>

        {/* Canvas Overlay (Stickman, Telestrator, Goniometro 3-punti) */}
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            cursor: goniometerActive ? 'crosshair' : 'default',
            pointerEvents: goniometerActive ? 'auto' : 'none'
          }}
        />

        {/* Watermark UI non bloccante (deterrente visivo conforme a ADR-04) */}
        {watermarkText ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              userSelect: 'none',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'flex-end',
              padding: '10px 14px'
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: COLOR_WATERMARK
              }}
            >
              {watermarkText}
            </span>
          </div>
        ) : null}

        {/* Micro-etichette e Maniglia Draggabile Split-Screen VIDEO | STICKMAN */}
        {splitMode ? (
          <>
            <span
              style={{
                position: 'absolute',
                top: 10,
                left: 12,
                padding: '3px 8px',
                borderRadius: 6,
                backgroundColor: COLOR_GLASS_HUD,
                color: COLOR_ACCENT_AMBER,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                pointerEvents: 'none'
              }}
            >
              VIDEO
            </span>
            <span
              style={{
                position: 'absolute',
                top: 10,
                right: 12,
                padding: '3px 8px',
                borderRadius: 6,
                backgroundColor: COLOR_GLASS_HUD,
                color: COLOR_ACCENT_AMBER,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                pointerEvents: 'none'
              }}
            >
              STICKMAN
            </span>

            {/* Linea verticale ambra + area touch >= 44px */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="VIDEO STICKMAN split handle"
              aria-valuemin={MIN_SPLIT_PCT}
              aria-valuemax={MAX_SPLIT_PCT}
              aria-valuenow={Math.round(splitPct)}
              onPointerDown={handleSplitPointerDown}
              onPointerMove={handleSplitPointerMove}
              onPointerUp={handleSplitPointerUp}
              onPointerCancel={handleSplitPointerUp}
              onKeyDown={handleSplitKeyDown}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${splitPct}%`,
                transform: 'translateX(-50%)',
                width: MIN_TOUCH_TARGET_PX,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                cursor: 'ew-resize',
                touchAction: 'none',
                zIndex: 3
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  width: 2,
                  backgroundColor: COLOR_ACCENT_AMBER
                }}
              />
              <div
                style={{
                  marginTop: 14,
                  width: SPLIT_HANDLE_VISUAL_PX,
                  height: SPLIT_HANDLE_VISUAL_PX,
                  borderRadius: '50%',
                  backgroundColor: COLOR_ACCENT_AMBER,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: `0 0 0 4px ${COLOR_ACCENT_AMBER_GLOW}`,
                  zIndex: 1
                }}
              >
                <SplitArrowsIcon />
              </div>
            </div>
          </>
        ) : null}

        {/* Pillola HUD telemetrica FPS + angolo live quando il goniometro e attivo */}
        <div
          style={{
            position: 'absolute',
            left: 12,
            bottom: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            pointerEvents: 'none'
          }}
        >
          <span
            style={{
              padding: '4px 8px',
              borderRadius: 999,
              backgroundColor: COLOR_GLASS_HUD,
              color: COLOR_TEXT_PRIMARY,
              fontSize: 11,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            {`${Math.round(fps)} FPS`}
          </span>
          {goniometerActive ? (
            <span
              style={{
                padding: '4px 8px',
                borderRadius: 999,
                backgroundColor: COLOR_GLASS_HUD,
                border: `1px solid ${COLOR_ACCENT_AMBER}`,
                color: COLOR_ACCENT_AMBER,
                fontSize: 11,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums'
              }}
            >
              {`ANGLE ${formatAngleReadout(effectiveGoniometerDisplayDeg)}`}
            </span>
          ) : null}
        </div>
      </div>

      {/* Fascia 2: Barra Filmstrip Campionata iOS-Safe (<= 20 frame) */}
      {showFilmstrip ? (
        <div
          ref={filmstripRef}
          role="slider"
          aria-label="Video timeline filmstrip"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, stepper.totalFrames - 1)}
          aria-valuenow={stepper.currentFrame}
          onPointerDown={handleFilmstripPointerDown}
          style={{
            position: 'relative',
            minHeight: MIN_TOUCH_TARGET_PX,
            backgroundColor: COLOR_BG_SURFACE,
            borderRadius: 10,
            border: `1px solid ${COLOR_BORDER_SUBTLE}`,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'stretch',
            cursor: 'pointer',
            touchAction: 'none'
          }}
        >
          {filmstripTimestamps.length > 0 ? (
            filmstripTimestamps.map((ts, index) => {
              const thumbUrl = filmstripThumbnails?.[index];
              return (
                <div
                  key={`${index}-${ts}`}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    borderRight:
                      index < filmstripTimestamps.length - 1
                        ? `1px solid ${COLOR_BORDER_SUBTLE}`
                        : 'none',
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'center',
                    padding: '4px 2px',
                    backgroundImage: thumbUrl ? `url(${thumbUrl})` : undefined,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center'
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      color: COLOR_TEXT_SECONDARY,
                      backgroundColor: COLOR_GLASS_HUD,
                      padding: '1px 3px',
                      borderRadius: 4,
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    {`${ts.toFixed(FILMSTRIP_TIME_DECIMALS)}s`}
                  </span>
                </div>
              );
            })
          ) : (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
                color: COLOR_TEXT_SECONDARY
              }}
            >
              TIMELINE READY
            </div>
          )}

          {/* Event markers (es. contatto destro/sinistro) */}
          {stepper.durationSec > 0
            ? eventMarkers.map((marker) => {
                const pct = clampSplitPct(
                  (marker.timeSec / stepper.durationSec) * PERCENT_MULTIPLIER
                );
                return (
                  <span
                    key={marker.id}
                    title={marker.label}
                    style={{
                      position: 'absolute',
                      top: 6,
                      left: `${pct}%`,
                      transform: 'translateX(-50%)',
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: resolveSideColor(marker.side),
                      pointerEvents: 'none'
                    }}
                  />
                );
              })
            : null}

          {/* Playhead verticale ambra */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${playheadPct}%`,
              width: 2,
              backgroundColor: COLOR_ACCENT_AMBER,
              pointerEvents: 'none'
            }}
          />
        </div>
      ) : null}

      {/* Fascia 3: Precision Frame Stepper, Tabular Readout & Action Controls */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          backgroundColor: COLOR_BG_SURFACE,
          borderRadius: 12,
          padding: '8px 10px',
          border: `1px solid ${COLOR_BORDER_SUBTLE}`
        }}
      >
        {/* Controlli Transport & Frame Stepper (-1f / Play / +1f) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            aria-label="Step backward 1 frame"
            onClick={() => stepper.stepBackward(1)}
            style={buttonBaseStyle}
          >
            <StepBackIcon />
            <span>-1f</span>
          </button>

          <button
            type="button"
            aria-label={stepper.isPlaying ? 'Pause video' : 'Play video'}
            onClick={() => {
              void stepper.togglePlay();
            }}
            style={{
              ...buttonBaseStyle,
              backgroundColor: COLOR_ACCENT_AMBER,
              color: COLOR_BG_SHELL,
              borderColor: COLOR_ACCENT_AMBER
            }}
          >
            <PlayPauseIcon isPlaying={stepper.isPlaying} />
          </button>

          <button
            type="button"
            aria-label="Step forward 1 frame"
            onClick={() => stepper.stepForward(1)}
            style={buttonBaseStyle}
          >
            <span>+1f</span>
            <StepForwardIcon />
          </button>
        </div>

        {/* Readout Centrale Tabular-Nums: FRAME N / T.TTT s */}
        <div
          aria-live="off"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            minWidth: 140,
            fontVariantNumeric: 'tabular-nums'
          }}
        >
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: COLOR_TEXT_SECONDARY
            }}
          >
            {`FRAME ${stepper.currentFrame} / ${formatSecondsReadout(stepper.currentTimeSec)} s`}
          </span>
          <span
            style={{
              fontSize: 12,
              color: COLOR_TEXT_PRIMARY,
              fontWeight: 600
            }}
          >
            {`${stepper.currentFrame} / ${Math.max(0, stepper.totalFrames - 1)}`}
          </span>
        </div>

        {/* Controlli Modalita (SPLIT, ANGLE, Reset, Speed Selector) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {showSplitToggle ? (
            <button
              type="button"
              aria-pressed={splitMode}
              onClick={() => setSplitMode((prev) => !prev)}
              style={{
                ...buttonBaseStyle,
                borderColor: splitMode ? COLOR_ACCENT_AMBER : COLOR_BORDER_SUBTLE,
                color: splitMode ? COLOR_ACCENT_AMBER : COLOR_TEXT_PRIMARY
              }}
            >
              <SplitModeIcon />
              <span>SPLIT</span>
            </button>
          ) : null}

          {showGoniometerToggle ? (
            <button
              type="button"
              aria-pressed={goniometerActive}
              onClick={() => setGoniometerActive((prev) => !prev)}
              style={{
                ...buttonBaseStyle,
                borderColor: goniometerActive ? COLOR_ACCENT_AMBER : COLOR_BORDER_SUBTLE,
                color: goniometerActive ? COLOR_ACCENT_AMBER : COLOR_TEXT_PRIMARY
              }}
            >
              <AngleIcon />
              <span>ANGLE</span>
            </button>
          ) : null}

          {goniometerActive && goniometerPoints.length > 0 ? (
            <button
              type="button"
              aria-label="Reset goniometer points"
              onClick={() => setGoniometerPoints([])}
              style={buttonBaseStyle}
            >
              RESET
            </button>
          ) : null}

          <label style={{ display: 'inline-flex', alignItems: 'center' }}>
            <span
              style={{
                position: 'absolute',
                width: 1,
                height: 1,
                overflow: 'hidden',
                clip: 'rect(0, 0, 0, 0)'
              }}
            >
              Playback speed
            </span>
            <select
              aria-label="Playback speed"
              value={stepper.playbackRate}
              onChange={handlePlaybackRateChange}
              style={{
                minWidth: MIN_TOUCH_TARGET_PX,
                minHeight: MIN_TOUCH_TARGET_PX,
                padding: '0 10px',
                borderRadius: 10,
                border: `1px solid ${COLOR_BORDER_SUBTLE}`,
                backgroundColor: COLOR_BG_ELEVATED,
                color: COLOR_TEXT_PRIMARY,
                fontSize: 12,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                cursor: 'pointer'
              }}
            >
              {PLAYBACK_RATES.map((rate: PlaybackRate) => (
                <option key={rate} value={rate}>
                  {`${rate}x`}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}

export default VideoTimelineCanvas;
