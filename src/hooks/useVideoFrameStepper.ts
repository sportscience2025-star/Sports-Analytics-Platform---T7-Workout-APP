/**
 * src/hooks/useVideoFrameStepper.ts
 * Hook React e funzioni pure di geometria/timing per stepping video frame-accurate
 * con requestVideoFrameCallback (rVFC) e fallback requestAnimationFrame (iOS Safari PWA safe).
 * Conforme a Regola 02 (costanti in MAIUSCOLO, JSDoc completi) e ADR-04 (cap filmstrip <= 20).
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';

/** Frequenza fotogrammi predefinita per analisi video biomeccanica ad alta frequenza. */
export const DEFAULT_VIDEO_FPS = 60;

/** Frequenza fotogrammi minima accettata per i calcoli temporali. */
export const MIN_VIDEO_FPS = 15;

/** Frequenza fotogrammi massima accettata per i calcoli temporali. */
export const MAX_VIDEO_FPS = 120;

/** Limite massimo di miniature filmstrip per prevenire OOM su iOS/iPadOS Safari PWA. */
export const MAX_FILMSTRIP_FRAMES = 20;

/** Velocita di riproduzione supportate dal player di video analisi. */
export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

const MIN_NORMALIZED_COORD = 0;
const MAX_NORMALIZED_COORD = 1;
const MIN_VECTOR_MAGNITUDE = 1e-9;
const RAD_TO_DEG = 180 / Math.PI;
const MIN_COSINE = -1;
const MAX_COSINE = 1;
const MIN_ANGLE_DEG = 0;
const MAX_ANGLE_DEG = 180;
const DEFAULT_PLAYBACK_RATE: PlaybackRate = 1;
const HALF_DIVISOR = 2;
const TIMESTAMP_PRECISION_FACTOR = 10000;
const DEFAULT_STEP_FRAMES = 1;

/** Velocita di riproduzione valida appartenente a `PLAYBACK_RATES`. */
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

/** Punto bidimensionale in coordinate normalizzate `[0..1]` rispetto all'area utile del video. */
export interface NormalizedPoint2D {
  readonly x: number;
  readonly y: number;
}

/** Punto bidimensionale espresso in pixel CSS relativi al canvas overlay. */
export interface CanvasPoint2D {
  readonly x: number;
  readonly y: number;
}

/** Rettangolo effettivo occupato dal fotogramma video dentro un canvas con letterboxing/pillarboxing. */
export interface LetterboxRect {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly height: number;
}

/** Metadati minimi restituiti da `HTMLVideoElement.requestVideoFrameCallback`. */
export interface VideoFrameCallbackMetadataLike {
  readonly presentationTime: number;
  readonly expectedDisplayTime: number;
  readonly width: number;
  readonly height: number;
  readonly mediaTime: number;
  readonly presentedFrames: number;
  readonly processingDuration?: number;
}

/** Handle opaco restituito da `requestVideoFrameCallback`. */
export type VideoFrameCallbackHandle = number;

/** Estensione tipizzata di `HTMLVideoElement` con API `requestVideoFrameCallback` opzionale a runtime. */
export interface HTMLVideoElementWithRVFC
  extends Omit<HTMLVideoElement, 'requestVideoFrameCallback' | 'cancelVideoFrameCallback'> {
  requestVideoFrameCallback?: (
    callback: (now: number, metadata: VideoFrameCallbackMetadataLike) => void
  ) => VideoFrameCallbackHandle;
  cancelVideoFrameCallback?: (handle: VideoFrameCallbackHandle) => void;
}

/** Opzioni di configurazione per l'hook `useVideoFrameStepper`. */
export interface UseVideoFrameStepperOptions {
  /** Ref dell'elemento `<video>` da controllare. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Frame rate nominale del filmato (default: `DEFAULT_VIDEO_FPS` = 60). */
  fps?: number;
  /** Velocita di riproduzione iniziale (default: `1`). */
  initialPlaybackRate?: PlaybackRate;
  /** Callback opzionale notificata al cambio fotogramma. */
  onFrameChange?: (frameIndex: number, timeSec: number) => void;
}

/** Stato e azioni esposte dall'hook `useVideoFrameStepper`. */
export interface UseVideoFrameStepperReturn {
  readonly currentTimeSec: number;
  readonly durationSec: number;
  readonly currentFrame: number;
  readonly totalFrames: number;
  readonly isPlaying: boolean;
  readonly playbackRate: PlaybackRate;
  readonly isRvfcSupported: boolean;
  readonly play: () => Promise<void>;
  readonly pause: () => void;
  readonly togglePlay: () => Promise<void>;
  readonly seekToTime: (timeSec: number) => void;
  readonly seekToFrame: (frameIndex: number) => void;
  readonly stepForward: (frames?: number) => void;
  readonly stepBackward: (frames?: number) => void;
  readonly setPlaybackRate: (rate: PlaybackRate) => void;
}

/**
 * Normalizza un valore di FPS nell'intervallo valido `[MIN_VIDEO_FPS, MAX_VIDEO_FPS]`.
 * @param fps Frequenza fotogrammi richiesta
 * @returns Frequenza fotogrammi valida e finita
 */
export function sanitizeVideoFps(fps: number): number {
  if (!Number.isFinite(fps) || fps <= 0) {
    return DEFAULT_VIDEO_FPS;
  }
  return Math.min(MAX_VIDEO_FPS, Math.max(MIN_VIDEO_FPS, fps));
}

/**
 * Vincola un indice fotogramma nell'intervallo valido `[0, totalFrames - 1]`.
 * @param frameIndex Indice fotogramma richiesto
 * @param totalFrames Numero totale di fotogrammi del video
 * @returns Indice fotogramma intero sicuro, mai NaN ne negativo
 */
export function clampFrameIndex(frameIndex: number, totalFrames: number): number {
  if (!Number.isFinite(totalFrames) || totalFrames <= 1) {
    return 0;
  }
  if (!Number.isFinite(frameIndex)) {
    return 0;
  }
  const maxIndex = Math.max(0, Math.floor(totalFrames) - 1);
  return Math.min(maxIndex, Math.max(0, Math.round(frameIndex)));
}

/**
 * Converte un indice fotogramma in tempo in secondi dato il frame rate.
 * @param frameIndex Indice del fotogramma (base 0)
 * @param fps Frequenza fotogrammi al secondo
 * @returns Tempo in secondi >= 0
 */
export function frameToTimeSec(frameIndex: number, fps: number): number {
  if (!Number.isFinite(frameIndex) || frameIndex <= 0) {
    return 0;
  }
  const safeFps = sanitizeVideoFps(fps);
  return Math.max(0, Math.round(frameIndex)) / safeFps;
}

/**
 * Converte un timestamp in secondi nell'indice fotogramma corrispondente.
 * @param timeSec Tempo in secondi
 * @param fps Frequenza fotogrammi al secondo
 * @returns Indice fotogramma intero >= 0
 */
export function timeSecToFrame(timeSec: number, fps: number): number {
  if (!Number.isFinite(timeSec) || timeSec <= 0) {
    return 0;
  }
  const safeFps = sanitizeVideoFps(fps);
  return Math.max(0, Math.round(timeSec * safeFps));
}

/**
 * Calcola il rettangolo effettivo di proiezione `object-fit: contain` del video dentro un canvas.
 * @param videoW Larghezza intrinseca del video in pixel
 * @param videoH Altezza intrinseca del video in pixel
 * @param canvasW Larghezza del contenitore/canvas in pixel
 * @param canvasH Altezza del contenitore/canvas in pixel
 * @returns Rettangolo `LetterboxRect` con offset e dimensioni reali del contenuto video
 */
export function computeLetterboxRect(
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number
): LetterboxRect {
  if (!Number.isFinite(canvasW) || !Number.isFinite(canvasH) || canvasW <= 0 || canvasH <= 0) {
    return { offsetX: 0, offsetY: 0, width: 0, height: 0 };
  }
  if (!Number.isFinite(videoW) || !Number.isFinite(videoH) || videoW <= 0 || videoH <= 0) {
    return { offsetX: 0, offsetY: 0, width: canvasW, height: canvasH };
  }

  const videoAspect = videoW / videoH;
  const canvasAspect = canvasW / canvasH;

  if (videoAspect > canvasAspect) {
    const fittedHeight = canvasW / videoAspect;
    return {
      offsetX: 0,
      offsetY: (canvasH - fittedHeight) / HALF_DIVISOR,
      width: canvasW,
      height: fittedHeight
    };
  }

  const fittedWidth = canvasH * videoAspect;
  return {
    offsetX: (canvasW - fittedWidth) / HALF_DIVISOR,
    offsetY: 0,
    width: fittedWidth,
    height: canvasH
  };
}

/**
 * Proietta un punto normalizzato `[0..1]` nello spazio pixel del canvas tramite `LetterboxRect`.
 * @param point Coordinate normalizzate `[0..1]`
 * @param rect Rettangolo letterbox del video sul canvas
 * @returns Coordinate in pixel relative al canvas
 */
export function projectNormalizedToCanvas(
  point: NormalizedPoint2D,
  rect: LetterboxRect
): CanvasPoint2D {
  const safeX = Number.isFinite(point.x)
    ? Math.min(MAX_NORMALIZED_COORD, Math.max(MIN_NORMALIZED_COORD, point.x))
    : MIN_NORMALIZED_COORD;
  const safeY = Number.isFinite(point.y)
    ? Math.min(MAX_NORMALIZED_COORD, Math.max(MIN_NORMALIZED_COORD, point.y))
    : MIN_NORMALIZED_COORD;

  const canvasX = rect.offsetX + safeX * rect.width;
  const canvasY = rect.offsetY + safeY * rect.height;

  return {
    x: Number.isFinite(canvasX) ? canvasX : 0,
    y: Number.isFinite(canvasY) ? canvasY : 0
  };
}

/**
 * Converte un punto in pixel del canvas in coordinate normalizzate `[0..1]` rispetto al video.
 * @param point Coordinate in pixel del canvas
 * @param rect Rettangolo letterbox del video sul canvas
 * @returns Coordinate normalizzate vincolate in `[0..1]`
 */
export function projectCanvasToNormalized(
  point: CanvasPoint2D,
  rect: LetterboxRect
): NormalizedPoint2D {
  if (
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return { x: MIN_NORMALIZED_COORD, y: MIN_NORMALIZED_COORD };
  }

  const rawX = Number.isFinite(point.x) ? (point.x - rect.offsetX) / rect.width : 0;
  const rawY = Number.isFinite(point.y) ? (point.y - rect.offsetY) / rect.height : 0;

  return {
    x: Math.min(MAX_NORMALIZED_COORD, Math.max(MIN_NORMALIZED_COORD, rawX)),
    y: Math.min(MAX_NORMALIZED_COORD, Math.max(MIN_NORMALIZED_COORD, rawY))
  };
}

/**
 * Calcola l'angolo articolare in gradi `[0..180]` formato dai segmenti `vertex -> a` e `vertex -> c`
 * tramite prodotto scalare normalizzato e arcocoseno.
 * @param a Primo punto distale in coordinate normalizzate
 * @param vertex Vertice articolare in coordinate normalizzate
 * @param c Secondo punto distale in coordinate normalizzate
 * @returns Angolo in gradi `[0..180]` oppure `null` se uno dei due vettori e degenere (lunghezza zero)
 */
export function computeJointAngleDeg(
  a: NormalizedPoint2D,
  vertex: NormalizedPoint2D,
  c: NormalizedPoint2D
): number | null {
  if (
    !Number.isFinite(a.x) ||
    !Number.isFinite(a.y) ||
    !Number.isFinite(vertex.x) ||
    !Number.isFinite(vertex.y) ||
    !Number.isFinite(c.x) ||
    !Number.isFinite(c.y)
  ) {
    return null;
  }

  const v1x = a.x - vertex.x;
  const v1y = a.y - vertex.y;
  const v2x = c.x - vertex.x;
  const v2y = c.y - vertex.y;

  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);

  // Protezione contro vettori degeneri di lunghezza nulla (previene divisione per zero / NaN)
  if (mag1 <= MIN_VECTOR_MAGNITUDE || mag2 <= MIN_VECTOR_MAGNITUDE) {
    return null;
  }

  const dotProduct = v1x * v2x + v1y * v2y;
  const clampedCos = Math.min(MAX_COSINE, Math.max(MIN_COSINE, dotProduct / (mag1 * mag2)));
  const angleDeg = Math.acos(clampedCos) * RAD_TO_DEG;

  if (!Number.isFinite(angleDeg)) {
    return null;
  }

  return Math.min(MAX_ANGLE_DEG, Math.max(MIN_ANGLE_DEG, angleDeg));
}

/**
 * Genera i timestamp campionati per la barra filmstrip rispettando rigorosamente il cap iOS Safari (`<= 20` frame).
 * @param durationSec Durata totale del video in secondi
 * @param maxFrames Numero massimo desiderato di miniature (cappato a `MAX_FILMSTRIP_FRAMES`)
 * @returns Array ordinato di timestamp in secondi compresi in `[0, durationSec]`
 */
export function computeSampledFilmstripTimestamps(
  durationSec: number,
  maxFrames: number = MAX_FILMSTRIP_FRAMES
): readonly number[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return [];
  }

  const requestedCount = Number.isFinite(maxFrames) ? Math.floor(maxFrames) : MAX_FILMSTRIP_FRAMES;
  const cappedCount = Math.min(MAX_FILMSTRIP_FRAMES, Math.max(0, requestedCount));

  if (cappedCount === 0) {
    return [];
  }
  if (cappedCount === 1) {
    return [0];
  }

  const timestamps: number[] = [];
  const lastStepIndex = cappedCount - 1;
  for (let i = 0; i < cappedCount; i += 1) {
    const rawTime = (i / lastStepIndex) * durationSec;
    const roundedTime = Math.round(rawTime * TIMESTAMP_PRECISION_FACTOR) / TIMESTAMP_PRECISION_FACTOR;
    timestamps.push(Math.min(durationSec, Math.max(0, roundedTime)));
  }

  return timestamps;
}

/**
 * Rileva in modo sicuro per SSR se il browser supporta `HTMLVideoElement.requestVideoFrameCallback`.
 * @param video Elemento video opzionale gia montato nel DOM
 * @returns `true` se `requestVideoFrameCallback` e disponibile
 */
function detectRvfcSupport(video: HTMLVideoElementWithRVFC | null): boolean {
  if (video && typeof video.requestVideoFrameCallback === 'function') {
    return true;
  }
  if (
    typeof HTMLVideoElement !== 'undefined' &&
    typeof (HTMLVideoElement.prototype as HTMLVideoElementWithRVFC).requestVideoFrameCallback ===
      'function'
  ) {
    return true;
  }
  return false;
}

/**
 * Calcola il numero totale di fotogrammi a partire dalla durata e dal frame rate.
 * @param durationSec Durata in secondi
 * @param safeFps Frame rate sanitizzato
 * @returns Numero totale di fotogrammi (>= 0)
 */
function computeTotalFrames(durationSec: number, safeFps: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  return Math.max(1, Math.floor(durationSec * safeFps) + 1);
}

/**
 * Hook React per controllo frame-accurate di un elemento `<video>` con supporto nativo
 * `requestVideoFrameCallback` e fallback automatico a `requestAnimationFrame`.
 * @param options Opzioni di configurazione (`videoRef`, `fps`, `initialPlaybackRate`, `onFrameChange`)
 * @returns Stato temporale sincronizzato e comandi di riproduzione/stepping
 */
export function useVideoFrameStepper(
  options: UseVideoFrameStepperOptions
): UseVideoFrameStepperReturn {
  const { videoRef, fps = DEFAULT_VIDEO_FPS, initialPlaybackRate = DEFAULT_PLAYBACK_RATE, onFrameChange } = options;

  const safeFps = sanitizeVideoFps(fps);
  const onFrameChangeRef = useRef<UseVideoFrameStepperOptions['onFrameChange']>(onFrameChange);
  onFrameChangeRef.current = onFrameChange;

  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRateState] = useState<PlaybackRate>(initialPlaybackRate);
  const [isRvfcSupported, setIsRvfcSupported] = useState<boolean>(() => detectRvfcSupport(null));

  const lastNotifiedFrameRef = useRef<number>(-1);

  const totalFrames = computeTotalFrames(durationSec, safeFps);

  /**
   * Aggiorna lo stato di tempo e fotogramma corrente notificando `onFrameChange` solo su variazione effettiva.
   * @param nextTimeSec Timestamp corrente in secondi
   * @param nextDurationSec Durata corrente in secondi
   */
  const commitTimeState = useCallback(
    (nextTimeSec: number, nextDurationSec: number): void => {
      const safeDuration = Number.isFinite(nextDurationSec) && nextDurationSec > 0 ? nextDurationSec : 0;
      const safeTime = Number.isFinite(nextTimeSec) && nextTimeSec >= 0 ? nextTimeSec : 0;
      const clampedTime = safeDuration > 0 ? Math.min(safeDuration, safeTime) : safeTime;
      const computedTotal = computeTotalFrames(safeDuration, safeFps);
      const rawFrame = timeSecToFrame(clampedTime, safeFps);
      const nextFrame = computedTotal > 0 ? clampFrameIndex(rawFrame, computedTotal) : rawFrame;

      setDurationSec(safeDuration);
      setCurrentTimeSec(clampedTime);
      setCurrentFrame(nextFrame);

      if (lastNotifiedFrameRef.current !== nextFrame) {
        lastNotifiedFrameRef.current = nextFrame;
        onFrameChangeRef.current?.(nextFrame, clampedTime);
      }
    },
    [safeFps]
  );

  /**
   * Avvia la riproduzione video gestendo eventuali blocchi autoplay del browser.
   */
  const play = useCallback(async (): Promise<void> => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    try {
      await video.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [videoRef]);

  /**
   * Mette in pausa la riproduzione video sincronizzando il fotogramma corrente.
   */
  const pause = useCallback((): void => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.pause();
    setIsPlaying(false);
    commitTimeState(video.currentTime, video.duration);
  }, [videoRef, commitTimeState]);

  /**
   * Alterna tra play e pause.
   */
  const togglePlay = useCallback(async (): Promise<void> => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    if (video.paused || video.ended) {
      await play();
    } else {
      pause();
    }
  }, [videoRef, play, pause]);

  /**
   * Sposta la testina di riproduzione al timestamp specificato in secondi.
   * @param timeSec Timestamp target in secondi
   */
  const seekToTime = useCallback(
    (timeSec: number): void => {
      const video = videoRef.current;
      const safeTarget = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
      const activeDuration =
        video && Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : durationSec;
      const clampedTarget = activeDuration > 0 ? Math.min(activeDuration, safeTarget) : safeTarget;

      if (video) {
        video.currentTime = clampedTarget;
      }
      commitTimeState(clampedTarget, activeDuration);
    },
    [videoRef, durationSec, commitTimeState]
  );

  /**
   * Sposta la testina di riproduzione esattamente sull'indice fotogramma richiesto.
   * @param frameIndex Indice fotogramma target (base 0)
   */
  const seekToFrame = useCallback(
    (frameIndex: number): void => {
      const video = videoRef.current;
      const activeDuration =
        video && Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : durationSec;
      const computedTotal = computeTotalFrames(activeDuration, safeFps);
      const clampedFrame = computedTotal > 0 ? clampFrameIndex(frameIndex, computedTotal) : Math.max(0, Math.round(frameIndex));
      const targetTimeSec = frameToTimeSec(clampedFrame, safeFps);
      const clampedTime = activeDuration > 0 ? Math.min(activeDuration, targetTimeSec) : targetTimeSec;

      if (video) {
        video.currentTime = clampedTime;
      }
      commitTimeState(clampedTime, activeDuration);
    },
    [videoRef, durationSec, safeFps, commitTimeState]
  );

  /**
   * Avanza di un numero discreto di fotogrammi mettendo prima in pausa il video.
   * @param frames Numero di fotogrammi da avanzare (default: 1)
   */
  const stepForward = useCallback(
    (frames: number = DEFAULT_STEP_FRAMES): void => {
      const video = videoRef.current;
      if (video && !video.paused) {
        video.pause();
        setIsPlaying(false);
      }
      const delta = Number.isFinite(frames) ? Math.max(DEFAULT_STEP_FRAMES, Math.round(frames)) : DEFAULT_STEP_FRAMES;
      const baseFrame = video ? timeSecToFrame(video.currentTime, safeFps) : currentFrame;
      seekToFrame(baseFrame + delta);
    },
    [videoRef, safeFps, currentFrame, seekToFrame]
  );

  /**
   * Arretra di un numero discreto di fotogrammi mettendo prima in pausa il video.
   * @param frames Numero di fotogrammi da arretrare (default: 1)
   */
  const stepBackward = useCallback(
    (frames: number = DEFAULT_STEP_FRAMES): void => {
      const video = videoRef.current;
      if (video && !video.paused) {
        video.pause();
        setIsPlaying(false);
      }
      const delta = Number.isFinite(frames) ? Math.max(DEFAULT_STEP_FRAMES, Math.round(frames)) : DEFAULT_STEP_FRAMES;
      const baseFrame = video ? timeSecToFrame(video.currentTime, safeFps) : currentFrame;
      seekToFrame(baseFrame - delta);
    },
    [videoRef, safeFps, currentFrame, seekToFrame]
  );

  /**
   * Imposta la velocita di riproduzione del video scegliendo tra i preset consentiti.
   * @param rate Velocita di riproduzione target
   */
  const setPlaybackRate = useCallback(
    (rate: PlaybackRate): void => {
      if (!PLAYBACK_RATES.includes(rate)) {
        return;
      }
      setPlaybackRateState(rate);
      if (videoRef.current) {
        videoRef.current.playbackRate = rate;
      }
    },
    [videoRef]
  );

  // Sincronizzazione iniziale, listener eventi HTMLVideoElement e loop rVFC / rAF
  useEffect(() => {
    const video = videoRef.current as HTMLVideoElementWithRVFC | null;
    const rvfcAvailable = detectRvfcSupport(video);
    setIsRvfcSupported(rvfcAvailable);

    if (!video) {
      return;
    }

    video.playbackRate = playbackRate;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      commitTimeState(video.currentTime, video.duration);
    }

    let rvfcHandle: VideoFrameCallbackHandle | null = null;
    let rafHandle: number | null = null;
    let activeLoop = false;

    /** Cancella qualsiasi loop frame attivo (rVFC o rAF). */
    const stopFrameLoop = (): void => {
      activeLoop = false;
      if (rvfcHandle !== null && typeof video.cancelVideoFrameCallback === 'function') {
        video.cancelVideoFrameCallback(rvfcHandle);
        rvfcHandle = null;
      }
      if (rafHandle !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafHandle);
        rafHandle = null;
      }
    };

    /** Avvia il loop di sincronizzazione frame-accurate durante la riproduzione. */
    const startFrameLoop = (): void => {
      if (activeLoop) {
        return;
      }
      activeLoop = true;

      if (typeof video.requestVideoFrameCallback === 'function') {
        const onVideoFrame = (_now: number, metadata: VideoFrameCallbackMetadataLike): void => {
          if (!activeLoop) {
            return;
          }
          commitTimeState(metadata.mediaTime, video.duration);
          if (!video.paused && !video.ended && typeof video.requestVideoFrameCallback === 'function') {
            rvfcHandle = video.requestVideoFrameCallback(onVideoFrame);
          } else {
            activeLoop = false;
            rvfcHandle = null;
          }
        };
        rvfcHandle = video.requestVideoFrameCallback(onVideoFrame);
        return;
      }

      // Fallback graceful via requestAnimationFrame quando rVFC non e supportato
      const onAnimationTick = (): void => {
        if (!activeLoop) {
          return;
        }
        commitTimeState(video.currentTime, video.duration);
        if (!video.paused && !video.ended && typeof requestAnimationFrame === 'function') {
          rafHandle = requestAnimationFrame(onAnimationTick);
        } else {
          activeLoop = false;
          rafHandle = null;
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        rafHandle = requestAnimationFrame(onAnimationTick);
      }
    };

    const handleMetadataOrTime = (): void => {
      commitTimeState(video.currentTime, video.duration);
    };

    const handlePlay = (): void => {
      setIsPlaying(true);
      startFrameLoop();
    };

    const handlePauseOrEnd = (): void => {
      setIsPlaying(false);
      stopFrameLoop();
      commitTimeState(video.currentTime, video.duration);
    };

    const handleRateChange = (): void => {
      const matched = PLAYBACK_RATES.find((candidate) => candidate === video.playbackRate);
      if (matched !== undefined) {
        setPlaybackRateState(matched);
      }
    };

    video.addEventListener('loadedmetadata', handleMetadataOrTime);
    video.addEventListener('durationchange', handleMetadataOrTime);
    video.addEventListener('timeupdate', handleMetadataOrTime);
    video.addEventListener('seeked', handleMetadataOrTime);
    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePauseOrEnd);
    video.addEventListener('ended', handlePauseOrEnd);
    video.addEventListener('ratechange', handleRateChange);

    if (!video.paused && !video.ended) {
      setIsPlaying(true);
      startFrameLoop();
    }

    return () => {
      stopFrameLoop();
      video.removeEventListener('loadedmetadata', handleMetadataOrTime);
      video.removeEventListener('durationchange', handleMetadataOrTime);
      video.removeEventListener('timeupdate', handleMetadataOrTime);
      video.removeEventListener('seeked', handleMetadataOrTime);
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePauseOrEnd);
      video.removeEventListener('ended', handlePauseOrEnd);
      video.removeEventListener('ratechange', handleRateChange);
    };
  }, [videoRef, playbackRate, commitTimeState]);

  return {
    currentTimeSec,
    durationSec,
    currentFrame,
    totalFrames,
    isPlaying,
    playbackRate,
    isRvfcSupported,
    play,
    pause,
    togglePlay,
    seekToTime,
    seekToFrame,
    stepForward,
    stepBackward,
    setPlaybackRate
  };
}

export default useVideoFrameStepper;
