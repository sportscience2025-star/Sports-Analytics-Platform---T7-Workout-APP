/**
 * src/components/media/VideoTimelineCanvas.tsx
 * Scopo: Facade principale del componente video analisi biomeccanica frame-accurate
 *        (viewport <video> + <canvas>, split-screen VIDEO | STICKMAN, goniometro 3-punti,
 *        watermark non bloccante, filmstrip iOS-safe e barra transport).
 * Usato da: feature di video analisi, match analysis e suite test shared-primitives.
 * Dipende da: src/hooks/useVideoFrameStepper, src/components/media/overlayRenderers,
 *             src/components/media/FilmstripScrubber, src/components/media/TimelineTransportBar.
 */

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  DEFAULT_VIDEO_FPS, MAX_FILMSTRIP_FRAMES, computeJointAngleDeg, computeLetterboxRect,
  computeSampledFilmstripTimestamps, projectCanvasToNormalized, useVideoFrameStepper,
  type LetterboxRect, type NormalizedPoint2D
} from '../../hooks/useVideoFrameStepper';
import {
  COLOR_VIEWPORT_VOID, COLOR_BG_SHELL, COLOR_GLASS_HUD, COLOR_ACCENT_AMBER,
  COLOR_ACCENT_AMBER_GLOW, COLOR_TEXT_PRIMARY, COLOR_BORDER_SUBTLE, COLOR_WATERMARK,
  DEFAULT_SPLIT_PCT, MIN_SPLIT_PCT, MAX_SPLIT_PCT, PERCENT_MULTIPLIER,
  MIN_TOUCH_TARGET_PX, GONIOMETER_MAX_POINTS, clampSplitPct, formatAngleReadout,
  renderVideoOverlayCanvas, findGoniometerHitVertexIndex,
  type TelestratorStroke, type StickmanLandmark2D, type StickmanEdge, type TimelineEventMarker
} from './overlayRenderers';
import { FilmstripScrubber } from './FilmstripScrubber';
import { TimelineTransportBar, SplitArrowsIcon } from './TimelineTransportBar';

export {
  COLOR_VIEWPORT_VOID, COLOR_BG_SHELL, COLOR_BG_SURFACE, COLOR_BG_ELEVATED,
  COLOR_GLASS_HUD, COLOR_ACCENT_AMBER, COLOR_ACCENT_AMBER_GLOW, COLOR_TEXT_PRIMARY,
  COLOR_TEXT_SECONDARY, COLOR_BORDER_SUBTLE, COLOR_MARKER_RIGHT, COLOR_MARKER_LEFT,
  COLOR_GONIOMETER_RAY, COLOR_WATERMARK,
  type TelestratorStroke, type StickmanLandmark2D, type StickmanEdge, type TimelineEventMarker
} from './overlayRenderers';

const SPLIT_KEYBOARD_STEP_PCT = 2;
const SPLIT_HANDLE_VISUAL_PX = 28;
const GONIOMETER_HIT_RADIUS_PX = 22;

const SPLIT_BADGE_BASE_STYLE: React.CSSProperties = {
  position: 'absolute',
  top: 10,
  padding: '3px 8px',
  borderRadius: 6,
  backgroundColor: COLOR_GLASS_HUD,
  color: COLOR_ACCENT_AMBER,
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: '0.08em',
  pointerEvents: 'none'
};

/** Richiesta esterna di posizionamento temporale della testina video. */
export interface VideoTimelineSeekRequest {
  readonly id: number;
  readonly timeSec: number;
}

/** Proprieta del componente `VideoTimelineCanvas`. */
export interface VideoTimelineCanvasProps {
  src: string;
  poster?: string;
  fps?: number;
  muted?: boolean;
  initialSplitMode?: boolean;
  initialSplitPct?: number;
  initialGoniometerActive?: boolean;
  angleDisplayOverride?: number | null;
  seekRequest?: VideoTimelineSeekRequest | null;
  onMediaDimensionsChange?: (dims: { readonly width: number; readonly height: number }) => void;
  showSplitToggle?: boolean;
  showGoniometerToggle?: boolean;
  showFilmstrip?: boolean;
  filmstripFrameCount?: number;
  filmstripThumbnails?: readonly string[];
  eventMarkers?: readonly TimelineEventMarker[];
  stickmanLandmarks?: readonly StickmanLandmark2D[];
  stickmanEdges?: readonly StickmanEdge[];
  telestratorStrokes?: readonly TelestratorStroke[];
  watermarkText?: string;
  aspectRatio?: string;
  onFrameChange?: (frameIndex: number, timeSec: number) => void;
  onAngleChange?: (angleDeg: number | null, points: readonly NormalizedPoint2D[]) => void;
  className?: string;
}

/**
 * Viewport di video analisi biomeccanica con stepping frame-accurate,
 * split-screen `VIDEO | STICKMAN`, goniometro a 3 punti `ANGLE`, telestrator vettoriale,
 * watermark UI non bloccante e barra filmstrip iOS-safe (`<= 20` frame).
 * @param props Proprieta di configurazione e dati overlay normalizzati
 */
export function VideoTimelineCanvas(props: VideoTimelineCanvasProps): React.ReactElement {
  const {
    src, poster, fps = DEFAULT_VIDEO_FPS, muted = true,
    initialSplitMode = false, initialSplitPct = DEFAULT_SPLIT_PCT,
    initialGoniometerActive = false, angleDisplayOverride, seekRequest, onMediaDimensionsChange,
    showSplitToggle = true, showGoniometerToggle = true, showFilmstrip = true,
    filmstripFrameCount = MAX_FILMSTRIP_FRAMES, filmstripThumbnails,
    eventMarkers = [], stickmanLandmarks = [], stickmanEdges = [],
    telestratorStrokes = [], watermarkText, aspectRatio = '16 / 9',
    onFrameChange, onAngleChange, className
  } = props;

  const viewportRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingVertexIndexRef = useRef<number | null>(null);
  const lastHandledSeekIdRef = useRef<number | null>(null);

  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [videoDims, setVideoDims] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [splitMode, setSplitMode] = useState<boolean>(initialSplitMode);
  const [splitPct, setSplitPct] = useState<number>(() => clampSplitPct(initialSplitPct));
  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false);
  const [goniometerActive, setGoniometerActive] = useState<boolean>(initialGoniometerActive);
  const [goniometerPoints, setGoniometerPoints] = useState<NormalizedPoint2D[]>([]);

  const stepper = useVideoFrameStepper({ videoRef, fps, onFrameChange });

  // Resetta i punti del goniometro e le dimensioni intrinseche al cambio sorgente video
  useEffect(() => {
    draggingVertexIndexRef.current = null;
    setGoniometerPoints([]);
    setVideoDims({ width: 0, height: 0 });
  }, [src]);

  // Esegue il seek esterno sul tag <video> una sola volta per ogni seekRequest.id valido
  useEffect(() => {
    if (!seekRequest || !Number.isFinite(seekRequest.timeSec)) {
      return;
    }
    if (lastHandledSeekIdRef.current === seekRequest.id) {
      return;
    }
    lastHandledSeekIdRef.current = seekRequest.id;
    const safeTime = Math.max(0, seekRequest.timeSec);
    const video = videoRef.current;
    const clampedTime =
      video && Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(video.duration, safeTime)
        : safeTime;
    if (video) {
      try {
        video.currentTime = clampedTime;
      } catch {
        // Ignora eventuali errori di seek prima del caricamento metadati
      }
    }
    stepper.seekToTime(clampedTime);
  }, [seekRequest, stepper.seekToTime]);

  const letterboxRect = useMemo<LetterboxRect>(
    () => computeLetterboxRect(videoDims.width, videoDims.height, viewportSize.width, viewportSize.height),
    [videoDims.width, videoDims.height, viewportSize.width, viewportSize.height]
  );

  const goniometerAngleDeg = useMemo<number | null>(() => {
    if (goniometerPoints.length !== GONIOMETER_MAX_POINTS) return null;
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
    if (stepper.durationSec <= 0) return 0;
    return clampSplitPct((stepper.currentTimeSec / stepper.durationSec) * PERCENT_MULTIPLIER);
  }, [stepper.currentTimeSec, stepper.durationSec]);

  // Monitora le dimensioni reali del viewport con ResizeObserver protetto da requestAnimationFrame
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const updateSize = (): void => {
      const rect = node.getBoundingClientRect();
      const nextWidth = Math.max(0, Math.round(rect.width));
      const nextHeight = Math.max(0, Math.round(rect.height));
      setViewportSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight ? prev : { width: nextWidth, height: nextHeight }
      );
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;

    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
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
    if (!canvas) return;
    renderVideoOverlayCanvas(canvas, {
      viewportWidth: viewportSize.width,
      viewportHeight: viewportSize.height,
      letterboxRect,
      stickmanLandmarks,
      stickmanEdges,
      telestratorStrokes,
      goniometerPoints,
      goniometerAngleDeg: effectiveGoniometerDisplayDeg
    });
  }, [
    viewportSize.width, viewportSize.height, letterboxRect,
    stickmanLandmarks, stickmanEdges, telestratorStrokes,
    goniometerPoints, effectiveGoniometerDisplayDeg, stepper.currentFrame
  ]);

  /** Aggiorna le dimensioni intrinseche del video al caricamento dei metadati. */
  const handleLoadedMetadata = useCallback((): void => {
    const video = videoRef.current;
    if (!video) return;
    const nextDims = { width: video.videoWidth || 0, height: video.videoHeight || 0 };
    setVideoDims(nextDims);
    onMediaDimensionsChange?.(nextDims);
  }, [onMediaDimensionsChange]);

  /** Converte un evento Pointer sul viewport in coordinate locali del canvas. */
  const getLocalCanvasPoint = useCallback((event: React.PointerEvent<HTMLElement>): { x: number; y: number } => {
    const node = viewportRef.current;
    if (!node) return { x: 0, y: 0 };
    const rect = node.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }, []);

  /** Gestisce il click/drag del goniometro a 3 punti sul canvas overlay. */
  const handleCanvasPointerDown = useCallback((event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!goniometerActive) return;
    const localPt = getLocalCanvasPoint(event);
    const hitIdx = findGoniometerHitVertexIndex(localPt, goniometerPoints, letterboxRect, GONIOMETER_HIT_RADIUS_PX);
    if (hitIdx >= 0) {
      draggingVertexIndexRef.current = hitIdx;
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (goniometerPoints.length < GONIOMETER_MAX_POINTS) {
      const normalizedPt = projectCanvasToNormalized(localPt, letterboxRect);
      setGoniometerPoints((prev) => [...prev, normalizedPt]);
    }
  }, [goniometerActive, goniometerPoints, letterboxRect, getLocalCanvasPoint]);

  /** Aggiorna in tempo reale la posizione del vertice trascinato nel goniometro. */
  const handleCanvasPointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>): void => {
    const activeIdx = draggingVertexIndexRef.current;
    if (!goniometerActive || activeIdx === null) return;
    const normalizedPt = projectCanvasToNormalized(getLocalCanvasPoint(event), letterboxRect);
    setGoniometerPoints((prev) => prev.map((pt, idx) => (idx === activeIdx ? normalizedPt : pt)));
  }, [goniometerActive, letterboxRect, getLocalCanvasPoint]);

  /** Termina il trascinamento di un vertice del goniometro. */
  const handleCanvasPointerUp = useCallback((event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (draggingVertexIndexRef.current !== null) {
      draggingVertexIndexRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  }, []);

  /** Calcola la percentuale split-screen a partire dalla coordinata X del puntatore. */
  const updateSplitFromClientX = useCallback((clientX: number): void => {
    const node = viewportRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0) return;
    setSplitPct(clampSplitPct(((clientX - rect.left) / rect.width) * PERCENT_MULTIPLIER));
  }, []);

  /** Avvia il trascinamento della maniglia split-screen `VIDEO | STICKMAN`. */
  const handleSplitPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDraggingSplit(true);
    updateSplitFromClientX(event.clientX);
  }, [updateSplitFromClientX]);

  /** Aggiorna lo split-screen durante il trascinamento pointer/touch. */
  const handleSplitPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    if (!isDraggingSplit) return;
    updateSplitFromClientX(event.clientX);
  }, [isDraggingSplit, updateSplitFromClientX]);

  /** Termina il trascinamento della maniglia split-screen. */
  const handleSplitPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    if (!isDraggingSplit) return;
    setIsDraggingSplit(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, [isDraggingSplit]);

  /** Supporto tastiera WCAG per la maniglia split-screen (`ArrowLeft` / `ArrowRight`). */
  const handleSplitKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSplitPct((prev) => clampSplitPct(prev - SPLIT_KEYBOARD_STEP_PCT));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSplitPct((prev) => clampSplitPct(prev + SPLIT_KEYBOARD_STEP_PCT));
    }
  }, []);

  return (
    <div
      className={className}
      style={{
        display: 'flex', flexDirection: 'column', gap: 12, backgroundColor: COLOR_BG_SHELL,
        color: COLOR_TEXT_PRIMARY, borderRadius: 16, padding: 12, border: `1px solid ${COLOR_BORDER_SUBTLE}`
      }}
    >
      {/* Fascia 1: Viewport (<video> + <canvas> + Split VIDEO | STICKMAN + Watermark) */}
      <div
        ref={viewportRef}
        style={{
          position: 'relative', width: '100%', aspectRatio, backgroundColor: COLOR_VIEWPORT_VOID,
          borderRadius: 14, border: `1.5px solid ${splitMode ? COLOR_ACCENT_AMBER : COLOR_BORDER_SUBTLE}`,
          overflow: 'hidden', touchAction: goniometerActive || isDraggingSplit ? 'none' : 'manipulation'
        }}
      >
        <div style={{ position: 'absolute', inset: 0, clipPath: splitMode ? `inset(0 ${MAX_SPLIT_PCT - splitPct}% 0 0)` : undefined }}>
          <video
            ref={videoRef}
            src={src}
            poster={poster}
            muted={muted}
            playsInline
            preload="metadata"
            onLoadedMetadata={handleLoadedMetadata}
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', backgroundColor: COLOR_VIEWPORT_VOID }}
          />
        </div>

        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%',
            cursor: goniometerActive ? 'crosshair' : 'default',
            pointerEvents: goniometerActive ? 'auto' : 'none'
          }}
        />

        {watermarkText ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute', inset: 0, pointerEvents: 'none', userSelect: 'none',
              display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', padding: '10px 14px'
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: COLOR_WATERMARK }}>
              {watermarkText}
            </span>
          </div>
        ) : null}

        {splitMode ? (
          <>
            <span style={{ ...SPLIT_BADGE_BASE_STYLE, left: 12 }}>VIDEO</span>
            {' '}
            <span style={{ ...SPLIT_BADGE_BASE_STYLE, right: 12 }}>SCHELETRO</span>
            <div
              role="slider"
              tabIndex={0}
              aria-label="Maniglia divisione video e modello scheletrico"
              aria-valuemin={MIN_SPLIT_PCT}
              aria-valuemax={MAX_SPLIT_PCT}
              aria-valuenow={Math.round(splitPct)}
              onPointerDown={handleSplitPointerDown}
              onPointerMove={handleSplitPointerMove}
              onPointerUp={handleSplitPointerUp}
              onPointerCancel={handleSplitPointerUp}
              onKeyDown={handleSplitKeyDown}
              style={{
                position: 'absolute', top: 0, bottom: 0, left: `${splitPct}%`, transform: 'translateX(-50%)',
                width: MIN_TOUCH_TARGET_PX, display: 'flex', flexDirection: 'column', alignItems: 'center',
                cursor: 'ew-resize', touchAction: 'none', zIndex: 3
              }}
            >
              <div style={{ position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: COLOR_ACCENT_AMBER }} />
              <div
                style={{
                  marginTop: 14, width: SPLIT_HANDLE_VISUAL_PX, height: SPLIT_HANDLE_VISUAL_PX,
                  borderRadius: '50%', backgroundColor: COLOR_ACCENT_AMBER, display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  boxShadow: `0 0 0 4px ${COLOR_ACCENT_AMBER_GLOW}`, zIndex: 1
                }}
              >
                <SplitArrowsIcon />
              </div>
            </div>
          </>
        ) : null}

        <div style={{ position: 'absolute', left: 12, bottom: 10, display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'none' }}>
          <span
            style={{
              padding: '4px 8px', borderRadius: 999, backgroundColor: COLOR_GLASS_HUD,
              color: COLOR_TEXT_PRIMARY, fontSize: 11, fontWeight: 600, fontVariantNumeric: 'tabular-nums'
            }}
          >
            {`${Math.round(fps)} FPS`}
          </span>
          {goniometerActive ? (
            <span
              style={{
                padding: '4px 8px', borderRadius: 999, backgroundColor: COLOR_GLASS_HUD,
                border: `1px solid ${COLOR_ACCENT_AMBER}`, color: COLOR_ACCENT_AMBER,
                fontSize: 11, fontWeight: 700, fontVariantNumeric: 'tabular-nums'
              }}
            >
              {`ANGOLO ${formatAngleReadout(effectiveGoniometerDisplayDeg)}`}
            </span>
          ) : null}
        </div>
      </div>

      {/* Fascia 2: Barra Filmstrip Campionata iOS-Safe (<= 20 frame) */}
      {showFilmstrip ? (
        <FilmstripScrubber
          filmstripTimestamps={filmstripTimestamps}
          filmstripThumbnails={filmstripThumbnails}
          eventMarkers={eventMarkers}
          durationSec={stepper.durationSec}
          currentFrame={stepper.currentFrame}
          totalFrames={stepper.totalFrames}
          playheadPct={playheadPct}
          onSeekToTime={stepper.seekToTime}
        />
      ) : null}

      {/* Fascia 3: Precision Frame Stepper, Tabular Readout & Action Controls */}
      <TimelineTransportBar
        isPlaying={stepper.isPlaying}
        currentFrame={stepper.currentFrame}
        totalFrames={stepper.totalFrames}
        currentTimeSec={stepper.currentTimeSec}
        playbackRate={stepper.playbackRate}
        showSplitToggle={showSplitToggle}
        splitMode={splitMode}
        showGoniometerToggle={showGoniometerToggle}
        goniometerActive={goniometerActive}
        hasGoniometerPoints={goniometerPoints.length > 0}
        onStepBackward={() => stepper.stepBackward(1)}
        onTogglePlay={() => { void stepper.togglePlay(); }}
        onStepForward={() => stepper.stepForward(1)}
        onToggleSplitMode={() => setSplitMode((prev) => !prev)}
        onToggleGoniometer={() => setGoniometerActive((prev) => !prev)}
        onResetGoniometer={() => setGoniometerPoints([])}
        onPlaybackRateChange={stepper.setPlaybackRate}
      />
    </div>
  );
}

export default VideoTimelineCanvas;
