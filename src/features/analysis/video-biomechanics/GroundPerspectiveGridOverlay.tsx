/**
 * src/features/analysis/video-biomechanics/GroundPerspectiveGridOverlay.tsx
 * Calibrazione omografica planare 3x3 obbligatoria a 4 punti e griglia metrica 10m..1m (FLOW-4C #16).
 * Risolve il sistema lineare 8x8 tramite eliminazione gaussiana con pivoting parziale;
 * restituisce `null` in caso di punti insufficienti (< 4) o collineari (determinante/pivot ~ 0).
 *
 * Conforme ad ADR-03 (metri SI), ADR-04 (zero metriche fittizie se non calibrato) e Regole 01/02/03.
 */

import React, { useRef, useState } from 'react';
import type {
  GroundCalibrationPoint,
  HomographyMatrix3x3,
} from '../../../services/api/video-biomechanics-client';

// ============================================================================
// COSTANTI OMOGRAFIA & GRIGLIA METRICA 10M..1M (REGOLA 02)
// ============================================================================

export const REQUIRED_CALIBRATION_POINTS = 4;
export const TRACK_LENGTH_METERS = 10;
export const TRACK_WIDTH_METERS = 2;
export const GRID_TICK_METERS: readonly number[] = Object.freeze([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);

const LINEAR_SYSTEM_DIM = 8;
const SINGULAR_PIVOT_EPSILON = 1e-9;
const HOMOGRAPHY_DENOM_EPSILON = 1e-7;
const SVG_VIEWBOX_WIDTH = 1000;
const SVG_VIEWBOX_HEIGHT = 562.5;
const HANDLE_RADIUS_PX = 9;
const COLOR_AMBER = '#fbbf24';
const COLOR_AMBER_GLASS = 'rgba(11, 14, 20, 0.85)';

/** Punti omografici di riferimento per pista sagittale 10m x 2m su viewport 16:9 */
export const DEFAULT_GROUND_CALIBRATION_POINTS: readonly GroundCalibrationPoint[] = Object.freeze([
  { id: 'cal_0_0', label: '0m Vicino', imageX: 0.14, imageY: 0.84, worldX: 0, worldY: 0 },
  { id: 'cal_10_0', label: '10m Vicino', imageX: 0.86, imageY: 0.84, worldX: 10, worldY: 0 },
  { id: 'cal_10_2', label: '10m Lontano', imageX: 0.74, imageY: 0.64, worldX: 10, worldY: 2 },
  { id: 'cal_0_2', label: '0m Lontano', imageX: 0.26, imageY: 0.64, worldX: 0, worldY: 2 },
]);

export interface GroundPerspectiveGridOverlayProps {
  readonly homography: HomographyMatrix3x3 | null;
  readonly calibrationPoints: readonly GroundCalibrationPoint[];
  readonly visible: boolean;
  readonly isCalibrating: boolean;
  readonly onCalibrationPointMove?: (pointId: string, imageX: number, imageY: number) => void;
}

/**
 * Risolve il sistema lineare `A * x = b` 8x8 tramite eliminazione gaussiana con pivoting parziale.
 * Restituisce `null` se la matrice e singolare o i punti risultano collineari.
 */
function solveLinearSystem8x8(matrix: number[][], rhs: number[]): number[] | null {
  const n = LINEAR_SYSTEM_DIM;
  const aug = matrix.map((row, idx) => [...row, rhs[idx]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const candidate = Math.abs(aug[r][col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = r;
      }
    }

    if (!Number.isFinite(maxAbs) || maxAbs < SINGULAR_PIVOT_EPSILON) {
      return null;
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivotVal = aug[col][col];
    for (let c = col; c <= n; c += 1) {
      aug[col][c] /= pivotVal;
    }

    for (let r = 0; r < n; r += 1) {
      if (r === col) {
        continue;
      }
      const factor = aug[r][col];
      if (factor === 0) {
        continue;
      }
      for (let c = col; c <= n; c += 1) {
        aug[r][c] -= factor * aug[col][c];
      }
    }
  }

  return aug.map((row) => row[n]);
}

/**
 * Calcola la matrice di omografia planare 3x3 (world metri -> immagine normalizzata [0..1])
 * a partire da esattamente 4 corrispondenze non collineari al suolo.
 *
 * @param points - 4 punti di calibrazione con coordinate mondo (m) e immagine [0..1]
 * @returns Matrice 3x3 row-major oppure null se i punti sono < 4 o collineari
 */
export function computePlanarHomography(
  points: readonly GroundCalibrationPoint[]
): HomographyMatrix3x3 | null {
  if (points.length !== REQUIRED_CALIBRATION_POINTS) {
    return null;
  }

  for (const pt of points) {
    if (
      !Number.isFinite(pt.imageX) ||
      !Number.isFinite(pt.imageY) ||
      !Number.isFinite(pt.worldX) ||
      !Number.isFinite(pt.worldY)
    ) {
      return null;
    }
  }

  const a: number[][] = [];
  const b: number[] = [];

  for (const pt of points) {
    const X = pt.worldX;
    const Y = pt.worldY;
    const u = pt.imageX;
    const v = pt.imageY;

    a.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y]);
    b.push(u);

    a.push([0, 0, 0, X, Y, 1, -v * X, -v * Y]);
    b.push(v);
  }

  const solved = solveLinearSystem8x8(a, b);
  if (!solved || solved.some((val) => !Number.isFinite(val))) {
    return null;
  }

  return [
    solved[0],
    solved[1],
    solved[2],
    solved[3],
    solved[4],
    solved[5],
    solved[6],
    solved[7],
    1,
  ];
}

/**
 * Proietta una coordinata metrica nota sul piano del suolo (in metri) nello spazio normalizzato [0..1].
 *
 * @param matrix - Matrice di omografia 3x3 valida
 * @param worldX - Coordinata longitudinale in metri [0..10]
 * @param worldY - Coordinata trasversale in metri [0..2]
 * @returns Coordinate normalizzate `{ x, y }` oppure null se la proiezione e singolare
 */
export function projectWorldToNormalized(
  matrix: HomographyMatrix3x3,
  worldX: number,
  worldY: number
): { readonly x: number; readonly y: number } | null {
  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    return null;
  }
  const denom = matrix[6] * worldX + matrix[7] * worldY + matrix[8];
  if (!Number.isFinite(denom) || Math.abs(denom) < HOMOGRAPHY_DENOM_EPSILON) {
    return null;
  }
  const x = (matrix[0] * worldX + matrix[1] * worldY + matrix[2]) / denom;
  const y = (matrix[3] * worldX + matrix[4] * worldY + matrix[5]) / denom;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

/**
 * Overlay SVG della griglia prospettica metrica 10m..1m e dei marker interattivi di calibrazione 4-punti.
 *
 * @param props - Matrice omografica, visibilita griglia, stato calibrazione e handler spostamento punti
 * @returns Overlay SVG non invasivo sopra il viewport video/stickman
 */
export const GroundPerspectiveGridOverlay: React.FC<GroundPerspectiveGridOverlayProps> = ({
  homography,
  calibrationPoints,
  visible,
  isCalibrating,
  onCalibrationPointMove,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingPointId, setDraggingPointId] = useState<string | null>(null);

  if (!visible && !isCalibrating) {
    return null;
  }

  const updatePointFromClient = (pointId: string, clientX: number, clientY: number): void => {
    const svg = svgRef.current;
    if (!svg || !onCalibrationPointMove) {
      return;
    }
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const normX = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const normY = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    onCalibrationPointMove(pointId, Number(normX.toFixed(4)), Number(normY.toFixed(4)));
  };

  const nearStart = homography ? projectWorldToNormalized(homography, 0, 0) : null;
  const nearEnd = homography ? projectWorldToNormalized(homography, TRACK_LENGTH_METERS, 0) : null;
  const farStart = homography ? projectWorldToNormalized(homography, 0, TRACK_WIDTH_METERS) : null;
  const farEnd = homography ? projectWorldToNormalized(homography, TRACK_LENGTH_METERS, TRACK_WIDTH_METERS) : null;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: isCalibrating ? 'auto' : 'none',
        zIndex: 2,
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_VIEWBOX_WIDTH} ${SVG_VIEWBOX_HEIGHT}`}
        preserveAspectRatio="none"
        onPointerMove={(event) => {
          if (isCalibrating && draggingPointId) {
            updatePointFromClient(draggingPointId, event.clientX, event.clientY);
          }
        }}
        onPointerUp={() => setDraggingPointId(null)}
        onPointerCancel={() => setDraggingPointId(null)}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: isCalibrating ? 'none' : 'auto',
        }}
      >
        {/* Binari longitudinali e tacche metriche 10m..1m */}
        {visible && homography && nearStart && nearEnd && farStart && farEnd ? (
          <g stroke={COLOR_AMBER} strokeOpacity={0.85}>
            <line
              x1={nearStart.x * SVG_VIEWBOX_WIDTH}
              y1={nearStart.y * SVG_VIEWBOX_HEIGHT}
              x2={nearEnd.x * SVG_VIEWBOX_WIDTH}
              y2={nearEnd.y * SVG_VIEWBOX_HEIGHT}
              strokeWidth={2.2}
            />
            <line
              x1={farStart.x * SVG_VIEWBOX_WIDTH}
              y1={farStart.y * SVG_VIEWBOX_HEIGHT}
              x2={farEnd.x * SVG_VIEWBOX_WIDTH}
              y2={farEnd.y * SVG_VIEWBOX_HEIGHT}
              strokeWidth={1.8}
              strokeDasharray="6 4"
            />
            {GRID_TICK_METERS.map((meter) => {
              const pNear = projectWorldToNormalized(homography, meter, 0);
              const pFar = projectWorldToNormalized(homography, meter, TRACK_WIDTH_METERS);
              if (!pNear || !pFar) {
                return null;
              }
              const x1 = pNear.x * SVG_VIEWBOX_WIDTH;
              const y1 = pNear.y * SVG_VIEWBOX_HEIGHT;
              const x2 = pFar.x * SVG_VIEWBOX_WIDTH;
              const y2 = pFar.y * SVG_VIEWBOX_HEIGHT;
              return (
                <g key={meter}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={1.3} strokeOpacity={0.65} />
                  <text
                    x={x1}
                    y={y1 + 16}
                    fill={COLOR_AMBER}
                    stroke="none"
                    fontSize="12"
                    fontWeight="700"
                    textAnchor="middle"
                  >
                    {`${meter}m`}
                  </text>
                </g>
              );
            })}
          </g>
        ) : null}

        {/* Maniglie interattive per la calibrazione omografica a 4 punti */}
        {isCalibrating
          ? calibrationPoints.map((pt) => {
              const cx = pt.imageX * SVG_VIEWBOX_WIDTH;
              const cy = pt.imageY * SVG_VIEWBOX_HEIGHT;
              return (
                <g
                  key={pt.id}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    setDraggingPointId(pt.id);
                    updatePointFromClient(pt.id, event.clientX, event.clientY);
                  }}
                  style={{ cursor: 'grab' }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={HANDLE_RADIUS_PX}
                    fill={COLOR_AMBER}
                    stroke="#020408"
                    strokeWidth={2.5}
                  />
                  <text
                    x={cx}
                    y={cy - 14}
                    fill="#f8fafc"
                    fontSize="11"
                    fontWeight="700"
                    textAnchor="middle"
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })
          : null}
      </svg>

      {isCalibrating ? (
        <div
          style={{
            position: 'absolute',
            top: 44,
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: COLOR_AMBER_GLASS,
            border: `1px solid ${COLOR_AMBER}`,
            color: COLOR_AMBER,
            borderRadius: '999px',
            padding: '4px 12px',
            fontSize: '0.72rem',
            fontWeight: 700,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          Calibrazione prospettica 4 punti: clicca o trascina i 4 riferimenti a terra
        </div>
      ) : null}
    </div>
  );
};

export default GroundPerspectiveGridOverlay;
