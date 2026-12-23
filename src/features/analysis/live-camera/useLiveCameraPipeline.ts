/**
 * src/features/analysis/live-camera/useLiveCameraPipeline.ts
 * Scopo: Hook pipeline WebRTC + Web Worker pose 2D + guardia ResizeObserver rAF (Block 0C) e valutazione AI 70%.
 * Usato da: `LiveCameraCorrectionView.tsx`.
 * Dipende da: `useAthleteContext`, `useTier`, `contracts`, `pro-analysis-client`, `tier`, `live-camera-constants.ts`.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import { useTier } from '../../../hooks/useTier';
import { ApiGatewayError } from '../../../services/api/contracts';
import {
  proAnalysisClient,
  type PoseLandmark2D,
  type ProLiveSessionResponse,
} from '../../../services/api/pro-analysis-client';
import { SILO1_PRO } from '../../../types/tier';
import {
  BASELINE_POSE_LANDMARKS,
  DEFAULT_ATHLETE_ID,
  DEFAULT_COACH_ID,
  DEFAULT_SESSION_DURATION_SEC,
  DEFAULT_VIDEO_RESOLUTION,
  DEFAULT_VIEWPORT_HEIGHT_PX,
  DEFAULT_VIEWPORT_WIDTH_PX,
  EXERCISE_OPTIONS,
  IDEAL_CAMERA_FPS_FALLBACK,
  IDEAL_CAMERA_FPS_HIGH,
  MAX_CANVAS_DPR,
  POSE_WORKER_SOURCE,
  WORKER_SAMPLE_INTERVAL_MS,
  buildLiveCameraConstraints,
  drawSkeletonPoseOverlay,
  type CameraMode,
} from './live-camera-constants';

export interface UseLiveCameraPipelineReturn {
  readonly viewportRef: React.RefObject<HTMLDivElement>;
  readonly videoRef: React.RefObject<HTMLVideoElement>;
  readonly overlayCanvasRef: React.RefObject<HTMLCanvasElement>;
  readonly exerciseName: string;
  readonly setExerciseName: React.Dispatch<React.SetStateAction<string>>;
  readonly facingMode: 'environment' | 'user';
  readonly toggleFacingMode: () => void;
  readonly cameraMode: CameraMode;
  readonly activeFps: number;
  readonly cameraError: string | null;
  readonly landmarks: readonly PoseLandmark2D[];
  readonly aiEvaluation: ProLiveSessionResponse | null;
  readonly isEvaluatingAi: boolean;
  readonly saveError: string | null;
  readonly isShareModalOpen: boolean;
  readonly setIsShareModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  readonly stopLivePipeline: () => void;
  readonly handleStartLiveCamera: (overrideFacingMode?: 'environment' | 'user') => Promise<void>;
  readonly handleStartSimulatedPoseWorker: () => void;
  readonly handleEvaluateAndSaveSession: () => Promise<void>;
}

/**
 * Gestisce acquisizione fotocamera WebRTC, Web Worker landmark 2D, overlay canvas e salvataggio Silo 1 Pro.
 *
 * @returns Ref DOM, stato pipeline live e azioni per la workstation Live Camera
 */
export function useLiveCameraPipeline(): UseLiveCameraPipelineReturn {
  const { tier } = useTier();
  const { selectedAthlete } = useAthleteContext();

  const viewportRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const workerUrlRef = useRef<string | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickCountRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const cameraRequestIdRef = useRef<number>(0);

  const [exerciseName, setExerciseName] = useState<string>(EXERCISE_OPTIONS[0].value);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraMode, setCameraMode] = useState<CameraMode>('idle');
  const [activeFps, setActiveFps] = useState<number>(IDEAL_CAMERA_FPS_HIGH);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [landmarks, setLandmarks] = useState<readonly PoseLandmark2D[]>([]);
  const [aiEvaluation, setAiEvaluation] = useState<ProLiveSessionResponse | null>(null);
  const [isEvaluatingAi, setIsEvaluatingAi] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: DEFAULT_VIEWPORT_WIDTH_PX,
    height: DEFAULT_VIEWPORT_HEIGHT_PX,
  });

  /**
   * Interrompe stream WebRTC, timer campionamento e Web Worker liberando tutte le risorse locali.
   */
  const stopLivePipeline = useCallback((): void => {
    cameraRequestIdRef.current += 1;
    if (tickTimerRef.current !== null) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (workerUrlRef.current && typeof URL !== 'undefined') {
      URL.revokeObjectURL(workerUrlRef.current);
      workerUrlRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraMode('idle');
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopLivePipeline();
    };
  }, [stopLivePipeline]);

  // Monitoraggio dimensioni viewport con guardia requestAnimationFrame (Block 0C)
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) {
      return;
    }
    const updateSize = (): void => {
      const rect = node.getBoundingClientRect();
      const nextWidth = Math.round(rect.width);
      const nextHeight = Math.round(rect.height);
      if (nextWidth > 0 && nextHeight > 0) {
        setViewportSize((prev) =>
          prev.width === nextWidth && prev.height === nextHeight
            ? prev
            : { width: nextWidth, height: nextHeight }
        );
      }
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

  useEffect(() => {
    const canvas = overlayCanvasRef.current;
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
    drawSkeletonPoseOverlay(ctx, viewportSize.width, viewportSize.height, landmarks);
  }, [landmarks, viewportSize.height, viewportSize.width]);

  /**
   * Avvia il Web Worker on-device per produrre landmark 2D compatti senza bloccare la UI.
   *
   * @param useVideoBitmap Se true campiona fotogrammi reali dal tag `<video>` tramite `createImageBitmap`
   */
  const startPoseWorkerLoop = useCallback((useVideoBitmap: boolean): void => {
    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      try {
        const blob = new Blob([POSE_WORKER_SOURCE], { type: 'application/javascript' });
        const workerUrl = URL.createObjectURL(blob);
        workerUrlRef.current = workerUrl;
        const worker = new Worker(workerUrl);
        worker.onmessage = (ev: MessageEvent<{ type?: string; landmarks?: PoseLandmark2D[] }>): void => {
          if (ev.data?.type === 'POSE_LANDMARKS' && Array.isArray(ev.data.landmarks)) {
            setLandmarks(ev.data.landmarks);
          }
        };
        workerRef.current = worker;
      } catch {
        workerRef.current = null;
      }
    }

    tickTimerRef.current = setInterval(() => {
      tickCountRef.current += 1;
      const tick = tickCountRef.current;

      if (workerRef.current) {
        if (
          useVideoBitmap &&
          videoRef.current &&
          videoRef.current.readyState >= 2 &&
          typeof createImageBitmap === 'function'
        ) {
          void createImageBitmap(videoRef.current)
            .then((bitmap) => {
              const activeWorker = workerRef.current;
              if (!activeWorker) {
                bitmap.close();
                return;
              }
              try {
                activeWorker.postMessage({ type: 'POSE_FRAME', tick, bitmap }, [bitmap]);
              } catch {
                bitmap.close();
              }
            })
            .catch(() => {
              workerRef.current?.postMessage({ type: 'POSE_FRAME', tick });
            });
        } else {
          workerRef.current.postMessage({ type: 'POSE_FRAME', tick });
        }
      } else {
        const shift = Math.sin(tick * 0.18) * 0.04;
        setLandmarks(
          BASELINE_POSE_LANDMARKS.map((lm) =>
            lm.id === 'knee_r' ? { ...lm, x: lm.x + shift } : lm
          )
        );
      }
    }, WORKER_SAMPLE_INTERVAL_MS);
  }, []);

  /**
   * Avvia lo stream live WebRTC (`ideal` 60fps -> fallback 30fps) o segnala assenza fotocamera.
   *
   * @param overrideFacingMode Direzione fotocamera opzionale da usare al posto dello stato corrente
   */
  const handleStartLiveCamera = useCallback(
    async (overrideFacingMode?: 'environment' | 'user'): Promise<void> => {
      const targetFacingMode: 'environment' | 'user' =
        overrideFacingMode === 'environment' || overrideFacingMode === 'user'
          ? overrideFacingMode
          : facingMode;

      stopLivePipeline();
      const requestId = cameraRequestIdRef.current;
      setCameraError(null);
      setSaveError(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Fotocamera dal vivo non disponibile in questo browser: puoi avviare l\'anteprima simulata del movimento.'
        );
        return;
      }

      const stopStreamTracks = (target: MediaStream): void => {
        for (const track of target.getTracks()) {
          track.stop();
        }
      };

      let stream: MediaStream | null = null;
      let resolvedFps = IDEAL_CAMERA_FPS_HIGH;

      try {
        stream = await navigator.mediaDevices.getUserMedia(
          buildLiveCameraConstraints(targetFacingMode, IDEAL_CAMERA_FPS_HIGH)
        );
      } catch {
        try {
          resolvedFps = IDEAL_CAMERA_FPS_FALLBACK;
          stream = await navigator.mediaDevices.getUserMedia(
            buildLiveCameraConstraints(targetFacingMode, IDEAL_CAMERA_FPS_FALLBACK)
          );
        } catch (fallbackErr: unknown) {
          if (!isMountedRef.current || requestId !== cameraRequestIdRef.current) {
            return;
          }
          setCameraError(
            fallbackErr instanceof Error
              ? `Accesso alla fotocamera negato o non disponibile: ${fallbackErr.message}`
              : 'Accesso alla fotocamera non disponibile.'
          );
          return;
        }
      }

      if (!isMountedRef.current || requestId !== cameraRequestIdRef.current) {
        stopStreamTracks(stream);
        return;
      }

      mediaStreamRef.current = stream;
      setActiveFps(resolvedFps);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        try {
          await videoRef.current.play();
        } catch {
          // Ignora blocchi autoplay su mobile se playsInline è gestito dal browser
        }
      }

      if (!isMountedRef.current || requestId !== cameraRequestIdRef.current) {
        stopStreamTracks(stream);
        if (mediaStreamRef.current === stream) {
          mediaStreamRef.current = null;
        }
        return;
      }

      setCameraMode('webrtc');
      startPoseWorkerLoop(true);
    },
    [facingMode, startPoseWorkerLoop, stopLivePipeline]
  );

  /**
   * Avvia la pipeline Pose Worker on-device in modalita simulata senza fotocamera fisica.
   */
  const handleStartSimulatedPoseWorker = (): void => {
    stopLivePipeline();
    setCameraError(null);
    setSaveError(null);
    setActiveFps(IDEAL_CAMERA_FPS_FALLBACK);
    setLandmarks(BASELINE_POSE_LANDMARKS);
    setCameraMode('worker_sim');
    startPoseWorkerLoop(false);
  };

  /**
   * Invia i soli landmark JSON compatti al backend AI 70% e salva in `pro_analysis_sessions` (Silo 1 Pro).
   */
  const handleEvaluateAndSaveSession = async (): Promise<void> => {
    setSaveError(null);
    const activeLandmarks = landmarks.length > 0 ? landmarks : BASELINE_POSE_LANDMARKS;

    setIsEvaluatingAi(true);
    try {
      const response = await proAnalysisClient.evaluateLivePoseAndSaveSession({
        tier,
        coachId: DEFAULT_COACH_ID,
        athleteId: selectedAthlete?.id ?? DEFAULT_ATHLETE_ID,
        exerciseName,
        videoMetadata: {
          durationSec: DEFAULT_SESSION_DURATION_SEC,
          resolution: DEFAULT_VIDEO_RESOLUTION,
          fps: activeFps,
        },
        landmarksSample: activeLandmarks,
        catalogSync: false,
        siloPartition: SILO1_PRO,
      });
      setAiEvaluation(response.data);
    } catch (err: unknown) {
      if (err instanceof ApiGatewayError) {
        setSaveError(err.message);
      } else {
        setSaveError('Errore durante la valutazione assistita o il salvataggio in Data Analysis.');
      }
    } finally {
      setIsEvaluatingAi(false);
    }
  };

  /**
   * Alterna tra fotocamera posteriore (`environment`) e frontale (`user`).
   * Se lo stream WebRTC è attivo, lo riavvia chiudendo prima le tracce correnti.
   */
  const toggleFacingMode = useCallback((): void => {
    const nextFacingMode: 'environment' | 'user' =
      facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacingMode);
    if (cameraMode === 'webrtc' || mediaStreamRef.current !== null) {
      void handleStartLiveCamera(nextFacingMode);
    }
  }, [cameraMode, facingMode, handleStartLiveCamera]);

  return {
    viewportRef,
    videoRef,
    overlayCanvasRef,
    exerciseName,
    setExerciseName,
    facingMode,
    toggleFacingMode,
    cameraMode,
    activeFps,
    cameraError,
    landmarks,
    aiEvaluation,
    isEvaluatingAi,
    saveError,
    isShareModalOpen,
    setIsShareModalOpen,
    stopLivePipeline,
    handleStartLiveCamera,
    handleStartSimulatedPoseWorker,
    handleEvaluateAndSaveSession,
  };
}
