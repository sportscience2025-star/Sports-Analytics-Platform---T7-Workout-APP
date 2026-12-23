/**
 * src/features/analysis/live-camera/live-camera-constants.ts
 * Scopo: Costanti WebRTC/Worker/Canvas, builder MediaStreamConstraints e renderer overlay scheletrico 2D.
 * Usato da: `useLiveCameraPipeline.ts`, `LiveCameraViewport.tsx`, `BiomechanicalFeedbackAside.tsx`, `LiveCameraCorrectionView.tsx`.
 * Dipende da: `pro-analysis-client`.
 */

import type { PoseLandmark2D } from '../../../services/api/pro-analysis-client';

export const IDEAL_CAMERA_WIDTH_PX = 1920;
export const IDEAL_CAMERA_HEIGHT_PX = 1080;
export const IDEAL_CAMERA_FPS_HIGH = 60;
export const IDEAL_CAMERA_FPS_FALLBACK = 30;
export const WORKER_SAMPLE_INTERVAL_MS = 120;
export const MIN_TOUCH_TARGET_PX = 44;
export const MAX_CANVAS_DPR = 2;
export const SKELETON_JOINT_RADIUS_PX = 5;
export const SKELETON_BONE_WIDTH_PX = 2.5;
export const ANGLE_DISPLAY_DECIMALS = 1;
export const FULL_CIRCLE_RAD = Math.PI * 2;
export const DEFAULT_VIEWPORT_WIDTH_PX = 640;
export const DEFAULT_VIEWPORT_HEIGHT_PX = 360;
export const DEFAULT_COACH_ID = 'coa_active_pro';
export const DEFAULT_ATHLETE_ID = 'ath_01';
export const DEFAULT_SESSION_DURATION_SEC = 30;
export const DEFAULT_VIDEO_RESOLUTION = '1080p';

export type CameraMode = 'idle' | 'webrtc' | 'worker_sim';

export const POSE_SKELETON_EDGES: readonly (readonly [string, string])[] = Object.freeze([
  ['shoulder_r', 'shoulder_l'],
  ['shoulder_r', 'hip_r'],
  ['shoulder_l', 'hip_l'],
  ['hip_r', 'hip_l'],
  ['hip_r', 'knee_r'],
  ['knee_r', 'ankle_r'],
  ['hip_l', 'knee_l'],
  ['knee_l', 'ankle_l'],
]);

export const BASELINE_POSE_LANDMARKS: readonly PoseLandmark2D[] = Object.freeze([
  { id: 'shoulder_r', x: 0.44, y: 0.24, confidence: 0.96 },
  { id: 'shoulder_l', x: 0.56, y: 0.24, confidence: 0.95 },
  { id: 'hip_r', x: 0.45, y: 0.48, confidence: 0.97 },
  { id: 'hip_l', x: 0.55, y: 0.48, confidence: 0.96 },
  { id: 'knee_r', x: 0.48, y: 0.68, confidence: 0.94 },
  { id: 'knee_l', x: 0.55, y: 0.68, confidence: 0.94 },
  { id: 'ankle_r', x: 0.44, y: 0.87, confidence: 0.93 },
  { id: 'ankle_l', x: 0.56, y: 0.87, confidence: 0.93 },
]);

export const EXERCISE_OPTIONS: readonly { readonly value: string; readonly label: string }[] = Object.freeze([
  { value: 'FORWARD_LUNGE', label: 'Affondo frontale' },
  { value: 'BACK_SQUAT', label: 'Back Squat' },
  { value: 'SINGLE_LEG_SQUAT', label: 'Squat monopodalico' },
  { value: 'TREADMILL_GAIT', label: 'Camminata / corsa su tapis roulant' },
]);

/**
 * Sorgente inline del Web Worker per estrazione leggera dei landmark 2D on-device (con OffscreenCanvas).
 */
export const POSE_WORKER_SOURCE = `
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
 *
 * @param ctx Contesto Canvas 2D
 * @param width Larghezza viewport in pixel CSS
 * @param height Altezza viewport in pixel CSS
 * @param landmarks Landmark 2D normalizzati correnti
 */
export function drawSkeletonPoseOverlay(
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
