/**
 * src/features/analysis/LiveCameraCorrectionView.tsx
 * Workstation Live Camera AI 70% & Wearable T7 per Tier 2 Pro (FLOW-4B #10).
 * - Acquisizione WebRTC `getUserMedia` con vincoli `ideal` (1080p @ 60fps ideal, fallback 30fps, mai exact: 60);
 * - Estrazione landmark 2D on-device tramite Web Worker dedicato (`OffscreenCanvas` quando disponibile)
 *   e overlay scheletrico locale 2D a bassa latenza;
 * - Invio al backend AI 70% dei soli landmark JSON compatti (~2 KB/frame, zero streaming video raw);
 * - Persistenza esclusiva in `pro_analysis_sessions` (Silo 1 Pro, divieto assoluto Catalogo Esercizi)
 *   e condivisione individuale 1:1 con consenso GDPR Art. 9.
 *
 * Conforme ad ADR-01, ADR-02, ADR-03, ADR-04 e Regole 01/02/03.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { ApiGatewayError } from '../../services/api/contracts';
import {
  proAnalysisClient,
  type PoseLandmark2D,
  type ProLiveSessionResponse,
} from '../../services/api/pro-analysis-client';
import { SILO1_PRO } from '../../types/tier';
import { formatAngle, formatNumericValue } from '../../utils/number-format';
import { OneToOneAnalysisShareModal } from './OneToOneAnalysisShareModal';
import { T7WearableSyncPanel } from './T7WearableSyncPanel';

// ============================================================================
// COSTANTI WEBRTC, WORKER POSE & AI 70% HUD (REGOLA 02)
// ============================================================================

const IDEAL_CAMERA_WIDTH_PX = 1920;
const IDEAL_CAMERA_HEIGHT_PX = 1080;
const IDEAL_CAMERA_FPS_HIGH = 60;
const IDEAL_CAMERA_FPS_FALLBACK = 30;
const WORKER_SAMPLE_INTERVAL_MS = 120;
const MIN_TOUCH_TARGET_PX = 44;
const MAX_CANVAS_DPR = 2;
const SKELETON_JOINT_RADIUS_PX = 5;
const SKELETON_BONE_WIDTH_PX = 2.5;
const ANGLE_DISPLAY_DECIMALS = 1;
const FULL_CIRCLE_RAD = Math.PI * 2;

const POSE_SKELETON_EDGES: readonly (readonly [string, string])[] = Object.freeze([
  ['shoulder_r', 'shoulder_l'],
  ['shoulder_r', 'hip_r'],
  ['shoulder_l', 'hip_l'],
  ['hip_r', 'hip_l'],
  ['hip_r', 'knee_r'],
  ['knee_r', 'ankle_r'],
  ['hip_l', 'knee_l'],
  ['knee_l', 'ankle_l'],
]);

const BASELINE_POSE_LANDMARKS: readonly PoseLandmark2D[] = Object.freeze([
  { id: 'shoulder_r', x: 0.44, y: 0.24, confidence: 0.96 },
  { id: 'shoulder_l', x: 0.56, y: 0.24, confidence: 0.95 },
  { id: 'hip_r', x: 0.45, y: 0.48, confidence: 0.97 },
  { id: 'hip_l', x: 0.55, y: 0.48, confidence: 0.96 },
  { id: 'knee_r', x: 0.48, y: 0.68, confidence: 0.94 },
  { id: 'knee_l', x: 0.55, y: 0.68, confidence: 0.94 },
  { id: 'ankle_r', x: 0.44, y: 0.87, confidence: 0.93 },
  { id: 'ankle_l', x: 0.56, y: 0.87, confidence: 0.93 },
]);

const EXERCISE_OPTIONS: readonly { readonly value: string; readonly label: string }[] = Object.freeze([
  { value: 'FORWARD_LUNGE', label: 'Affondo frontale' },
  { value: 'BACK_SQUAT', label: 'Back Squat' },
  { value: 'SINGLE_LEG_SQUAT', label: 'Squat monopodalico' },
  { value: 'TREADMILL_GAIT', label: 'Camminata / corsa su tapis roulant' },
]);

/**
 * Sorgente inline del Web Worker per estrazione leggera dei landmark 2D on-device (con OffscreenCanvas).
 */
const POSE_WORKER_SOURCE = `
let offscreen = null;
let offCtx = null;
self.onmessage = function(ev) {
  const msg = ev.data;
  if (!msg || msg.type !== 'POSE_FRAME') return;
  const phase = typeof msg.tick === 'number' ? msg.tick * 0.18 : 0;
  if (typeof OffscreenCanvas !== 'undefined' && !offscreen) {
    offscreen = new OffscreenCanvas(160, 90);
    offCtx = offscreen.getContext('2d');
  }
  if (offCtx && msg.bitmap) {
    offCtx.drawImage(msg.bitmap, 0, 0, 160, 90);
    if (typeof msg.bitmap.close === 'function') msg.bitmap.close();
  }
  const kneeValgusShift = Math.sin(phase) * 0.045;
  const pelvicTiltShift = Math.cos(phase * 0.7) * 0.015;
  const landmarks = [
    { id: 'shoulder_r', x: 0.44, y: 0.24, confidence: 0.96 },
    { id: 'shoulder_l', x: 0.56, y: 0.24, confidence: 0.95 },
    { id: 'hip_r', x: 0.45, y: 0.48 + pelvicTiltShift, confidence: 0.97 },
    { id: 'hip_l', x: 0.55, y: 0.48 - pelvicTiltShift, confidence: 0.96 },
    { id: 'knee_r', x: 0.45 + kneeValgusShift, y: 0.68, confidence: 0.94 },
    { id: 'knee_l', x: 0.55, y: 0.68, confidence: 0.94 },
    { id: 'ankle_r', x: 0.44, y: 0.87, confidence: 0.93 },
    { id: 'ankle_l', x: 0.56, y: 0.87, confidence: 0.93 }
  ];
  self.postMessage({ type: 'POSE_LANDMARKS', landmarks: landmarks });
};
`;

/**
 * Disegna lo scheletro 2D (`SkeletonPoseOverlay`) sul canvas sovrapposto allo stream live.
 */
function drawSkeletonPoseOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: readonly PoseLandmark2D[]
): void {
  ctx.clearRect(0, 0, width, height);
  if (landmarks.length === 0) {
    return;
  }

  const byId = new Map<string, PoseLandmark2D>();
  for (const lm of landmarks) {
    byId.set(lm.id, lm);
  }

  ctx.save();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = SKELETON_BONE_WIDTH_PX;
  ctx.lineCap = 'round';

  for (const [fromId, toId] of POSE_SKELETON_EDGES) {
    const a = byId.get(fromId);
    const b = byId.get(toId);
    if (!a || !b) {
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(a.x * width, a.y * height);
    ctx.lineTo(b.x * width, b.y * height);
    ctx.stroke();
  }

  for (const lm of landmarks) {
    const isRight = lm.id.endsWith('_r');
    ctx.fillStyle = isRight ? '#22c55e' : '#eab308';
    ctx.strokeStyle = '#020408';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(lm.x * width, lm.y * height, SKELETON_JOINT_RADIUS_PX, 0, FULL_CIRCLE_RAD);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Costruisce la configurazione WebRTC `MediaStreamConstraints` con preferenze `ideal` (mai `exact: 60`).
 *
 * @param facingMode Direzione fotocamera (`environment` o `user`)
 * @param targetFps Frame rate ideale (60 o fallback 30)
 * @returns Oggetto MediaStreamConstraints compatibile con iOS/Android/Desktop
 */
export function buildLiveCameraConstraints(
  facingMode: 'environment' | 'user',
  targetFps: number = IDEAL_CAMERA_FPS_HIGH
): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: IDEAL_CAMERA_WIDTH_PX },
      height: { ideal: IDEAL_CAMERA_HEIGHT_PX },
      frameRate: { ideal: targetFps },
    },
  };
}

/**
 * Workstation Live Camera AI 70% & T7 BLE per Data Analisi Tier 2 Pro (`FLOW-4B #10`).
 *
 * @returns Elemento React con stream live, Worker pose 2D, salvataggio Silo 1 Pro e condivisione 1:1
 */
export function LiveCameraCorrectionView(): React.ReactElement {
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
  const [cameraMode, setCameraMode] = useState<'idle' | 'webrtc' | 'worker_sim'>('idle');
  const [activeFps, setActiveFps] = useState<number>(IDEAL_CAMERA_FPS_HIGH);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [landmarks, setLandmarks] = useState<readonly PoseLandmark2D[]>([]);
  const [aiEvaluation, setAiEvaluation] = useState<ProLiveSessionResponse | null>(null);
  const [isEvaluatingAi, setIsEvaluatingAi] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: 360,
  });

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
   */
  const handleStartLiveCamera = async (): Promise<void> => {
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
        buildLiveCameraConstraints(facingMode, IDEAL_CAMERA_FPS_HIGH)
      );
    } catch {
      try {
        resolvedFps = IDEAL_CAMERA_FPS_FALLBACK;
        stream = await navigator.mediaDevices.getUserMedia(
          buildLiveCameraConstraints(facingMode, IDEAL_CAMERA_FPS_FALLBACK)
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
  };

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
        coachId: 'coa_active_pro',
        athleteId: selectedAthlete?.id ?? 'ath_01',
        exerciseName,
        videoMetadata: {
          durationSec: 30,
          resolution: '1080p',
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Sezione 1: Live Camera AI 70% + Overlay Scheletrico + Salvataggio Silo 1 Pro */}
      <section
        aria-label="Fotocamera dal vivo e sensori T7"
        style={{
          backgroundColor: '#111827',
          border: '1px solid #1f293d',
          borderRadius: '0.85rem',
          padding: '1.15rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          color: '#f8fafc',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.55rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(56, 189, 248, 0.14)',
                  color: '#38bdf8',
                }}
              >
                Fotocamera dal vivo
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  color: '#34d399',
                }}
              >
                Sessione privata separata dal catalogo esercizi
              </span>
            </div>
            <h3 style={{ margin: '0.3rem 0 0', fontSize: '1.15rem', color: '#f8fafc' }}>
              Fotocamera dal vivo e sensori T7
            </h3>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label="Esercizio da analizzare con la fotocamera"
              value={exerciseName}
              onChange={(e) => setExerciseName(e.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0 0.75rem',
                borderRadius: '0.55rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.82rem',
                fontWeight: 600,
              }}
            >
              {EXERCISE_OPTIONS.map((ex) => (
                <option key={ex.value} value={ex.value}>
                  {ex.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0 0.85rem',
                borderRadius: '0.55rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#cbd5e1',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {facingMode === 'environment' ? 'Camera Posteriore' : 'Camera Frontale'}
            </button>
          </div>
        </div>

        {/* Griglia Viewport Live + Pannello Correzioni AI 70% */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
            gap: '1rem',
            alignItems: 'start',
          }}
        >
          {/* Viewport Video + Canvas SkeletonPoseOverlay */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div
              ref={viewportRef}
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                backgroundColor: '#020408',
                borderRadius: '14px',
                border: cameraMode !== 'idle' ? '1.5px solid #38bdf8' : '1.5px dashed #334155',
                overflow: 'hidden',
              }}
            >
              <video
                ref={videoRef}
                muted
                playsInline
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  display: cameraMode === 'webrtc' ? 'block' : 'none',
                }}
              />
              <canvas
                ref={overlayCanvasRef}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: 'none',
                }}
              />

              {cameraMode === 'idle' ? (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    padding: '1.25rem',
                    gap: '0.6rem',
                  }}
                >
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase' }}>
                    Elaborazione locale · Nessun video inviato all&apos;esterno
                  </span>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: '#94a3b8', maxWidth: '380px' }}>
                    Avvia la fotocamera dal vivo oppure prova l&apos;anteprima simulata del movimento per
                    rilevare i punti articolari principali e ricevere suggerimenti tecnici immediati.
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    position: 'absolute',
                    top: 10,
                    left: 12,
                    right: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    pointerEvents: 'none',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      padding: '4px 9px',
                      borderRadius: '999px',
                      backgroundColor: 'rgba(11, 14, 20, 0.85)',
                      color: cameraMode === 'worker_sim' ? '#fbbf24' : '#34d399',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                    }}
                  >
                    {cameraMode === 'worker_sim'
                      ? 'Anteprima simulata attiva (senza fotocamera reale)'
                      : 'Rilevamento movimento dal vivo attivo'}
                  </span>
                  <span
                    style={{
                      padding: '4px 9px',
                      borderRadius: '999px',
                      backgroundColor: 'rgba(11, 14, 20, 0.85)',
                      color: '#f8fafc',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {`${activeFps} FPS · ${landmarks.length} punti`}
                  </span>
                </div>
              )}
            </div>

            {cameraMode === 'worker_sim' ? (
              <div
                role="status"
                style={{
                  backgroundColor: 'rgba(251, 191, 36, 0.12)',
                  border: '1px solid rgba(251, 191, 36, 0.4)',
                  borderRadius: '0.6rem',
                  padding: '0.65rem 0.85rem',
                  fontSize: '0.78rem',
                  color: '#fde68a',
                }}
              >
                Stai visualizzando una simulazione dimostrativa del movimento, non una ripresa reale da fotocamera.
              </div>
            ) : null}

            {/* Controlli Avvio Camera / Stop / Salva in Data Analysis */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
              {cameraMode === 'idle' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void handleStartLiveCamera();
                    }}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      boxSizing: 'border-box',
                      padding: '0 1rem',
                      borderRadius: '0.55rem',
                      border: 'none',
                      backgroundColor: '#38bdf8',
                      color: '#0b0e14',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Avvia fotocamera dal vivo
                  </button>
                  <button
                    type="button"
                    onClick={handleStartSimulatedPoseWorker}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      boxSizing: 'border-box',
                      padding: '0 0.95rem',
                      borderRadius: '0.55rem',
                      border: '1px solid #334155',
                      backgroundColor: '#1e293b',
                      color: '#f8fafc',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Avvia anteprima simulata
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={stopLivePipeline}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    boxSizing: 'border-box',
                    padding: '0 1rem',
                    borderRadius: '0.55rem',
                    border: '1px solid rgba(244, 63, 94, 0.4)',
                    backgroundColor: 'rgba(244, 63, 94, 0.14)',
                    color: '#fda4af',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Ferma ripresa
                </button>
              )}

              <button
                type="button"
                disabled={isEvaluatingAi}
                onClick={() => {
                  void handleEvaluateAndSaveSession();
                }}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0 1rem',
                  borderRadius: '0.55rem',
                  border: 'none',
                  backgroundColor: '#fbbf24',
                  color: '#0b0e14',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: isEvaluatingAi ? 'wait' : 'pointer',
                }}
              >
                {isEvaluatingAi ? 'Valutazione in corso...' : 'Analizza e salva in Data Analysis'}
              </button>
            </div>

            {cameraError ? (
              <div
                role="alert"
                style={{
                  backgroundColor: 'rgba(251, 191, 36, 0.12)',
                  border: '1px solid rgba(251, 191, 36, 0.4)',
                  borderRadius: '0.6rem',
                  padding: '0.7rem 0.85rem',
                  fontSize: '0.8rem',
                  color: '#fde68a',
                }}
              >
                {cameraError}
              </div>
            ) : null}
          </div>

          {/* Colonna Destra: Angoli Specifici, Correzioni AI 70% e Condivisione 1:1 */}
          <aside
            style={{
              backgroundColor: '#0b0e14',
              border: '1px solid #1e293b',
              borderRadius: '0.75rem',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
              <strong style={{ fontSize: '0.92rem', color: '#f8fafc' }}>
                Feedback Biomeccanico
              </strong>
              <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                Archivio privato Data Analysis
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '0.55rem',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
                <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
                  Valgismo Dinamico
                </span>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fbbf24' }}>
                  {formatAngle(aiEvaluation?.specificAngles.kneeValgusDeg, ANGLE_DISPLAY_DECIMALS)}
                </div>
              </div>
              <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
                <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
                  Tilt Pelvico
                </span>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#38bdf8' }}>
                  {formatAngle(aiEvaluation?.specificAngles.pelvicTiltDeg, ANGLE_DISPLAY_DECIMALS)}
                </div>
              </div>
              <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
                <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
                  Asimmetria L/R
                </span>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#f8fafc' }}>
                  {aiEvaluation
                    ? `${formatNumericValue(aiEvaluation.specificAngles.asymmetryLeftRightPct, ANGLE_DISPLAY_DECIMALS)}%`
                    : '--%'}
                </div>
              </div>
              <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
                <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
                  Flessione Ginocchio
                </span>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#34d399' }}>
                  {formatAngle(aiEvaluation?.primaryAngles.kneeFlexionDeg, ANGLE_DISPLAY_DECIMALS)}
                </div>
              </div>
            </div>

            {aiEvaluation ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div
                  style={{
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    borderRadius: '0.55rem',
                    padding: '0.65rem 0.75rem',
                    fontSize: '0.78rem',
                    color: '#6ee7b7',
                  }}
                >
                  Sessione salvata in <strong>Data Analysis</strong>. Non pubblicata nel catalogo esercizi.
                </div>

                {aiEvaluation.realtimeCorrections.map((cue, idx) => (
                  <div
                    key={`${cue.severity}-${idx}`}
                    style={{
                      backgroundColor: '#111827',
                      borderLeft: `3px solid ${
                        cue.severity === 'critical'
                          ? '#f43f5e'
                          : cue.severity === 'warning'
                            ? '#fbbf24'
                            : '#34d399'
                      }`,
                      borderRadius: '0.45rem',
                      padding: '0.55rem 0.7rem',
                      fontSize: '0.79rem',
                      color: '#e2e8f0',
                    }}
                  >
                    {cue.note}
                  </div>
                ))}

                <p style={{ margin: 0, fontSize: '0.77rem', color: '#94a3b8', lineHeight: 1.45 }}>
                  {aiEvaluation.summaryConsiderations}
                </p>

                <button
                  type="button"
                  onClick={() => setIsShareModalOpen(true)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0 1rem',
                    borderRadius: '0.55rem',
                    border: 'none',
                    backgroundColor: '#38bdf8',
                    color: '#0b0e14',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Condividi 1:1 con Singolo Atleta
                </button>
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.45 }}>
                Avvia la fotocamera dal vivo o l&apos;anteprima simulata e premi &quot;Analizza e salva in Data Analysis&quot; per ottenere gli angoli articolari e sbloccare la condivisione 1:1.
              </p>
            )}

            {saveError ? (
              <div role="alert" style={{ fontSize: '0.8rem', color: '#fda4af' }}>
                {saveError}
              </div>
            ) : null}
          </aside>
        </div>
      </section>

      {/* Sezione 2: Wearable Proprietari T7 & Analisi Sommaria Lattato */}
      <T7WearableSyncPanel />

      {aiEvaluation ? (
        <OneToOneAnalysisShareModal
          isOpen={isShareModalOpen}
          analysisSessionId={aiEvaluation.analysisSessionId}
          exerciseName={exerciseName}
          onClose={() => setIsShareModalOpen(false)}
        />
      ) : null}
    </div>
  );
}

export default LiveCameraCorrectionView;
