/**
 * src/features/analysis/goniometer/goniometer-constants.ts
 * Scopo: Costanti di configurazione, tipi locali e helper Canvas 2D deterministici per il goniometro video/foto.
 * Usato da: `useGoniometerSession.ts`, `GoniometerControlBar.tsx`, `StaticImageViewport.tsx`, `DeterministGoniometerView.tsx`.
 * Dipende da: `useVideoFrameStepper`, `TrigonometricAngleEngine`, `JointAngleReadoutCard`, `number-format`.
 */

import {
  projectNormalizedToCanvas,
  type LetterboxRect,
  type NormalizedPoint2D,
} from '../../../hooks/useVideoFrameStepper';
import { formatAngle } from '../../../utils/number-format';
import { ANGLE_READOUT_DECIMALS } from '../JointAngleReadoutCard';
import type { GoniometerPointSet } from '../TrigonometricAngleEngine';

export const MIN_TOUCH_TARGET_PX = 44;
export const MAX_CANVAS_DPR = 2;
export const GONIOMETER_POINTS_REQUIRED = 3;
export const IMAGE_HIT_RADIUS_PX = 24;
export const IMAGE_VERTEX_RADIUS_PX = 7;
export const IMAGE_ARC_RADIUS_PX = 32;
export const IMAGE_LINE_WIDTH_PX = 2.5;
export const FULL_CIRCLE_RAD = Math.PI * 2;
export const EXPORT_BADGE_OFFSET_X = 12;
export const EXPORT_BADGE_OFFSET_Y = -12;
export const SNAPSHOT_FILE_PREFIX = 't7-goniometro-2d';
export const DEFAULT_REFERENCE_WIDTH_PX = 1280;
export const DEFAULT_REFERENCE_HEIGHT_PX = 720;

export const COLOR_VOID = '#020408';
export const COLOR_SHELL = '#0b0e14';
export const COLOR_SURFACE = '#111827';
export const COLOR_ELEVATED = '#1e293b';
export const COLOR_AMBER = '#fbbf24';
export const COLOR_RAY = '#38bdf8';
export const COLOR_GLASS_HUD = 'rgba(11, 14, 20, 0.85)';

export const SYNTHETIC_CALIBRATION_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">',
  '<rect width="1280" height="720" fill="#020408"/>',
  '<g stroke="#1e293b" stroke-width="1">',
  '<line x1="0" y1="180" x2="1280" y2="180"/>',
  '<line x1="0" y1="360" x2="1280" y2="360"/>',
  '<line x1="0" y1="540" x2="1280" y2="540"/>',
  '<line x1="320" y1="0" x2="320" y2="720"/>',
  '<line x1="640" y1="0" x2="640" y2="720"/>',
  '<line x1="960" y1="0" x2="960" y2="720"/>',
  '</g>',
  '<line x1="160" y1="610" x2="1120" y2="610" stroke="#334155" stroke-width="3"/>',
  '<circle cx="620" cy="145" r="24" fill="none" stroke="#475569" stroke-width="3"/>',
  '<line x1="620" y1="170" x2="565" y2="305" stroke="#475569" stroke-width="5" stroke-linecap="round"/>',
  '<line x1="565" y1="305" x2="715" y2="435" stroke="#64748b" stroke-width="6" stroke-linecap="round"/>',
  '<line x1="715" y1="435" x2="565" y2="585" stroke="#64748b" stroke-width="6" stroke-linecap="round"/>',
  '<line x1="565" y1="585" x2="655" y2="605" stroke="#64748b" stroke-width="5" stroke-linecap="round"/>',
  '<text x="36" y="48" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="18" font-weight="700">RIFERIMENTO 16:9 · CALIBRAZIONE PIANO SAGITTALE</text>',
  '</svg>',
].join('');

export const SYNTHETIC_CALIBRATION_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  SYNTHETIC_CALIBRATION_SVG
)}`;

export interface MediaSourceState {
  readonly kind: 'video' | 'image';
  readonly url: string;
  readonly name: string;
  readonly isObjectUrl: boolean;
}

/**
 * Converte un array di 0..3 punti normalizzati in GoniometerPointSet quando completo.
 *
 * @param points Array dei punti posizionati sul viewport
 * @returns GoniometerPointSet se presenti esattamente 3 punti, altrimenti null
 */
export function toGoniometerPointSet(
  points: readonly NormalizedPoint2D[]
): GoniometerPointSet | null {
  if (points.length !== GONIOMETER_POINTS_REQUIRED) {
    return null;
  }
  return {
    proximal: points[0],
    vertex: points[1],
    distal: points[2],
  };
}

/**
 * Disegna i 3 marker, i segmenti vettoriali, l'arco goniometrico e la quota in gradi
 * su un contesto Canvas 2D dato il rettangolo letterbox reale del media.
 *
 * @param ctx Contesto 2D di destinazione
 * @param points Punti posizionati [0..3] in coordinate normalizzate [0..1]
 * @param displayAngleDeg Angolo formattabile secondo la convenzione scelta oppure null
 * @param rect Rettangolo effettivo di proiezione del media sul canvas
 */
export function drawStaticGoniometerOverlay(
  ctx: CanvasRenderingContext2D,
  points: readonly NormalizedPoint2D[],
  displayAngleDeg: number | null,
  rect: LetterboxRect
): void {
  if (points.length === 0) {
    return;
  }

  const canvasPts = points.map((pt) => projectNormalizedToCanvas(pt, rect));
  ctx.save();

  if (canvasPts.length >= 2) {
    ctx.strokeStyle = COLOR_RAY;
    ctx.lineWidth = IMAGE_LINE_WIDTH_PX;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(canvasPts[0].x, canvasPts[0].y);
    ctx.lineTo(canvasPts[1].x, canvasPts[1].y);
    if (canvasPts.length === GONIOMETER_POINTS_REQUIRED) {
      ctx.lineTo(canvasPts[2].x, canvasPts[2].y);
    }
    ctx.stroke();
  }

  if (canvasPts.length === GONIOMETER_POINTS_REQUIRED && displayAngleDeg !== null) {
    const [pA, pV, pC] = canvasPts;
    const angleA = Math.atan2(pA.y - pV.y, pA.x - pV.x);
    const angleC = Math.atan2(pC.y - pV.y, pC.x - pV.x);
    let delta = angleC - angleA;
    while (delta <= -Math.PI) delta += FULL_CIRCLE_RAD;
    while (delta > Math.PI) delta -= FULL_CIRCLE_RAD;

    ctx.strokeStyle = COLOR_AMBER;
    ctx.lineWidth = IMAGE_LINE_WIDTH_PX;
    ctx.beginPath();
    ctx.arc(pV.x, pV.y, IMAGE_ARC_RADIUS_PX, angleA, angleC, delta < 0);
    ctx.stroke();

    const label = formatAngle(displayAngleDeg, ANGLE_READOUT_DECIMALS);
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    const textWidth = ctx.measureText(label).width;
    const badgeX = pV.x + EXPORT_BADGE_OFFSET_X;
    const badgeY = pV.y + EXPORT_BADGE_OFFSET_Y;
    const padX = 7;
    const badgeH = 22;

    ctx.fillStyle = COLOR_GLASS_HUD;
    ctx.strokeStyle = COLOR_AMBER;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(badgeX, badgeY - badgeH + 4, textWidth + padX * 2, badgeH, 6);
    } else {
      ctx.rect(badgeX, badgeY - badgeH + 4, textWidth + padX * 2, badgeH);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLOR_AMBER;
    ctx.fillText(label, badgeX + padX, badgeY - 2);
  }

  for (let i = 0; i < canvasPts.length; i += 1) {
    const pt = canvasPts[i];
    ctx.fillStyle = i === 1 ? COLOR_AMBER : COLOR_RAY;
    ctx.strokeStyle = COLOR_VOID;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, IMAGE_VERTEX_RADIUS_PX, 0, FULL_CIRCLE_RAD);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}
