/**
 * src/features/analysis/video-biomechanics/FilmstripTimelineScrubber.tsx
 * Fascia 3 Kinepose Cockpit: Filmstrip timeline alimentata da sprite/thumbnail generate server-side
 * (cap <= 20 frame per prevenire OOM su iOS/iPadOS Safari), marker eventi L/R, stepper -1f/+1f,
 * slow-motion 0.25x/0.5x/1x e Snapshot PNG con Dynamic Forensic Watermark obbligatorio.
 *
 * Conforme ad ADR-03 (tabular-nums), ADR-04 e Regole 01/02/03.
 */

import React from 'react';
import { MAX_FILMSTRIP_FRAMES } from '../../../hooks/useVideoFrameStepper';
import type {
  GaitEventMarker,
  HomographyMatrix3x3,
  KinematicBoneEdge,
  KinematicLandmark2D,
} from '../../../services/api/video-biomechanics-client';
import {
  GRID_TICK_METERS,
  TRACK_WIDTH_METERS,
  projectWorldToNormalized,
} from './GroundPerspectiveGridOverlay';

const MIN_TOUCH_TARGET_PX = 44;
const SNAPSHOT_WIDTH_PX = 1280;
const SNAPSHOT_HEIGHT_PX = 720;
const TIME_DECIMALS = 3;
const SLOW_MOTION_RATES: readonly number[] = Object.freeze([0.25, 0.5, 1]);

export interface ExportWatermarkedSnapshotOptions {
  readonly watermarkText: string;
  readonly landmarks: readonly KinematicLandmark2D[];
  readonly edges: readonly KinematicBoneEdge[];
  readonly homography: HomographyMatrix3x3 | null;
  readonly showGrid: boolean;
  readonly frameIndex: number;
  readonly timestampSec: number;
  readonly fileName?: string;
}

/**
 * Esporta uno snapshot PNG locale sovrapponendo stickman vettoriale, eventuale griglia 10m
 * calibrata e Dynamic Forensic Watermark (diagonale + corner) anti-leak.
 *
 * @param options Dati fotogramma, watermark forense, griglia e landmark
 * @returns true se la generazione del PNG e andata a buon fine
 */
export function exportWatermarkedSnapshot(options: ExportWatermarkedSnapshotOptions): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const canvas = document.createElement('canvas');
  canvas.width = SNAPSHOT_WIDTH_PX;
  canvas.height = SNAPSHOT_HEIGHT_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return false;
  }

  ctx.fillStyle = '#020408';
  ctx.fillRect(0, 0, SNAPSHOT_WIDTH_PX, SNAPSHOT_HEIGHT_PX);

  // Griglia metrica calibrata 10m..1m
  if (options.showGrid && options.homography) {
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 2;
    for (const meter of GRID_TICK_METERS) {
      const p1 = projectWorldToNormalized(options.homography, meter, 0);
      const p2 = projectWorldToNormalized(options.homography, meter, TRACK_WIDTH_METERS);
      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1.x * SNAPSHOT_WIDTH_PX, p1.y * SNAPSHOT_HEIGHT_PX);
        ctx.lineTo(p2.x * SNAPSHOT_WIDTH_PX, p2.y * SNAPSHOT_HEIGHT_PX);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Stickman vettoriale
  const byId = new Map<string, KinematicLandmark2D>();
  for (const lm of options.landmarks) {
    byId.set(lm.id, lm);
  }
  ctx.save();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  for (const edge of options.edges) {
    const a = byId.get(edge.fromId);
    const b = byId.get(edge.toId);
    if (!a || !b) {
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(a.x * SNAPSHOT_WIDTH_PX, a.y * SNAPSHOT_HEIGHT_PX);
    ctx.lineTo(b.x * SNAPSHOT_WIDTH_PX, b.y * SNAPSHOT_HEIGHT_PX);
    ctx.stroke();
  }
  for (const lm of options.landmarks) {
    ctx.fillStyle = lm.side === 'R' ? '#22c55e' : lm.side === 'L' ? '#eab308' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(lm.x * SNAPSHOT_WIDTH_PX, lm.y * SNAPSHOT_HEIGHT_PX, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Dynamic Forensic Watermark (diagonale + footer HUD)
  ctx.save();
  ctx.translate(SNAPSHOT_WIDTH_PX / 2, SNAPSHOT_HEIGHT_PX / 2);
  ctx.rotate(-Math.PI / 10);
  ctx.font = '700 26px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
  ctx.textAlign = 'center';
  ctx.fillText(options.watermarkText, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(
    `FRAME ${options.frameIndex} | ${options.timestampSec.toFixed(TIME_DECIMALS)} s`,
    24,
    SNAPSHOT_HEIGHT_PX - 24
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
  ctx.fillText(options.watermarkText, SNAPSHOT_WIDTH_PX - 24, SNAPSHOT_HEIGHT_PX - 24);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = options.fileName ?? `kinepose-snapshot-f${options.frameIndex}.png`;
  link.click();
  return true;
}

export interface FilmstripTimelineScrubberProps {
  readonly thumbnails: readonly string[];
  readonly durationSec: number;
  readonly currentFrameIndex: number;
  readonly totalFrames: number;
  readonly currentTimeSec: number;
  readonly playbackRate: number;
  readonly events: readonly GaitEventMarker[];
  readonly showGrid: boolean;
  readonly isCalibrating: boolean;
  readonly isCalibrated: boolean;
  readonly onSelectFrameIndex: (nextIndex: number) => void;
  readonly onChangePlaybackRate: (rate: number) => void;
  readonly onToggleGrid: () => void;
  readonly onToggleCalibration: () => void;
  readonly onExportSnapshot: () => void;
}

/**
 * Fascia 3 Kinepose: filmstrip server-side (<= 20 miniature), stepper frame e action bar.
 *
 * @param props Proprieta della timeline e callback di navigazione/calibrazione/snapshot
 * @returns Elemento React Dark Cockpit
 */
export const FilmstripTimelineScrubber: React.FC<FilmstripTimelineScrubberProps> = ({
  thumbnails,
  durationSec,
  currentFrameIndex,
  totalFrames,
  currentTimeSec,
  playbackRate,
  events,
  showGrid,
  isCalibrating,
  isCalibrated,
  onSelectFrameIndex,
  onChangePlaybackRate,
  onToggleGrid,
  onToggleCalibration,
  onExportSnapshot,
}) => {
  const safeThumbs = thumbnails.slice(0, MAX_FILMSTRIP_FRAMES);
  const safeTotal = Math.max(1, totalFrames);
  const playheadPct =
    safeTotal > 1 ? Math.min(100, Math.max(0, (currentFrameIndex / (safeTotal - 1)) * 100)) : 0;

  return (
    <section
      aria-label="Sequenza fotogrammi e controlli video"
      style={{
        backgroundColor: '#111827',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '12px',
        padding: '0.85rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        color: '#f8fafc',
        fontVariantNumeric: 'tabular-nums',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Sequenza miniature con scorrimento orizzontale accessibile (<= 20 frame iOS-safe) */}
      <div
        style={{
          overflowX: 'auto',
          borderRadius: '8px',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          backgroundColor: '#020408',
        }}
      >
        <div
          style={{
            position: 'relative',
            minHeight: '56px',
            minWidth: '100%',
            display: 'flex',
          }}
        >
          {safeThumbs.map((thumb, idx) => {
            const mappedFrame =
              safeThumbs.length > 1
                ? Math.round((idx / (safeThumbs.length - 1)) * (safeTotal - 1))
                : 0;
            return (
              <button
                key={`thumb-${idx}`}
                type="button"
                aria-label={`Vai al fotogramma ${idx + 1}`}
                onClick={() => onSelectFrameIndex(mappedFrame)}
                style={{
                  flex: '1 0 44px',
                  minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  height: '56px',
                  border: 'none',
                  borderRight: idx < safeThumbs.length - 1 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none',
                  padding: 0,
                  backgroundColor: '#020408',
                  backgroundImage: `url("${thumb}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  cursor: 'pointer',
                }}
              />
            );
          })}

          {/* Marker Eventi Appoggio / Stacco */}
          {durationSec > 0
            ? events.map((evt) => {
                const leftPct = Math.min(100, Math.max(0, (evt.timeSec / durationSec) * 100));
                return (
                  <span
                    key={evt.id}
                    title={evt.label}
                    style={{
                      position: 'absolute',
                      top: 6,
                      left: `${leftPct}%`,
                      transform: 'translateX(-50%)',
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: evt.side === 'R' ? '#22c55e' : '#eab308',
                      pointerEvents: 'none',
                    }}
                  />
                );
              })
            : null}

          {/* Cursore temporale */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${playheadPct}%`,
              width: 2,
              backgroundColor: '#fbbf24',
              pointerEvents: 'none',
            }}
          />
        </div>
      </div>

      {/* Stepper & Action Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.6rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <button
            type="button"
            onClick={() => onSelectFrameIndex(Math.max(0, currentFrameIndex - 1))}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.85rem',
              borderRadius: '8px',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            -1f
          </button>

          <div
            style={{
              minWidth: '140px',
              textAlign: 'center',
              backgroundColor: '#0b0e14',
              borderRadius: '8px',
              padding: '0.4rem 0.75rem',
              border: '1px solid #1e293b',
            }}
          >
            <div style={{ fontSize: '0.66rem', color: '#94a3b8', fontWeight: 700 }}>
              {`FOTOGRAMMA ${currentFrameIndex + 1} / ${safeTotal}`}
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#fbbf24' }}>
              {`${currentTimeSec.toFixed(TIME_DECIMALS)} s`}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectFrameIndex(Math.min(safeTotal - 1, currentFrameIndex + 1))}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.85rem',
              borderRadius: '8px',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            +1f
          </button>

          <select
            aria-label="Velocità rallentatore"
            value={playbackRate}
            onChange={(event) => onChangePlaybackRate(Number(event.target.value))}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.65rem',
              borderRadius: '8px',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              fontSize: '0.78rem',
              fontWeight: 700,
            }}
          >
            {SLOW_MOTION_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {`${rate}x`}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          <button
            type="button"
            aria-pressed={showGrid}
            onClick={onToggleGrid}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.85rem',
              borderRadius: '8px',
              border: `1px solid ${showGrid ? '#fbbf24' : 'rgba(255, 255, 255, 0.14)'}`,
              backgroundColor: showGrid ? 'rgba(251, 191, 36, 0.14)' : '#1e293b',
              color: showGrid ? '#fbbf24' : '#f8fafc',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Griglia 10 m
          </button>

          <button
            type="button"
            aria-pressed={isCalibrating}
            onClick={onToggleCalibration}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.85rem',
              borderRadius: '8px',
              border: `1px solid ${isCalibrating || isCalibrated ? '#34d399' : '#fbbf24'}`,
              backgroundColor: isCalibrating ? 'rgba(52, 211, 153, 0.16)' : '#1e293b',
              color: isCalibrating ? '#34d399' : '#fbbf24',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {isCalibrating ? 'Chiudi calibrazione' : isCalibrated ? 'Ricalibra 4 punti' : 'Calibra 4 punti'}
          </button>

          <button
            type="button"
            onClick={onExportSnapshot}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.9rem',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: '#fbbf24',
              color: '#0b0e14',
              fontSize: '0.76rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Salva immagine PNG
          </button>
        </div>
      </div>
    </section>
  );
};

export default FilmstripTimelineScrubber;
