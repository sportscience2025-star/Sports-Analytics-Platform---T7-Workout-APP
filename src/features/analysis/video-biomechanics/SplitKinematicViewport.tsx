/**
 * src/features/analysis/video-biomechanics/SplitKinematicViewport.tsx
 * Fascia 1 Kinepose Cockpit: Split-Screen Kinematic Viewport (`VIDEO | STICKMAN`)
 * basato su `VideoTimelineCanvas` (`clip-path: inset`, handle `#fbbf24`, `requestVideoFrameCallback`),
 * con sovrimpressione `GroundPerspectiveGridOverlay` (griglia 10m..1m e calibrazione 4-punti)
 * e Dynamic Forensic Watermark.
 *
 * Conforme ad ADR-01, ADR-03, ADR-04 e Regole 01/02/03.
 */

import React from 'react';
import {
  VideoTimelineCanvas,
  type StickmanEdge,
  type StickmanLandmark2D,
} from '../../../components/media/VideoTimelineCanvas';
import type {
  GroundCalibrationPoint,
  HomographyMatrix3x3,
} from '../../../services/api/video-biomechanics-client';
import { GroundPerspectiveGridOverlay } from './GroundPerspectiveGridOverlay';

const DEFAULT_SPRINT_POSTER_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">',
  '<rect width="1280" height="720" fill="#020408"/>',
  '<line x1="120" y1="600" x2="1160" y2="600" stroke="#334155" stroke-width="3"/>',
  '<text x="640" y="650" text-anchor="middle" fill="#64748b" font-family="system-ui, sans-serif" font-size="16" font-weight="600">Analisi corsa e scatto · Vista divisa 16:9</text>',
  '</svg>',
].join('');

export const DEFAULT_SPRINT_POSTER_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  DEFAULT_SPRINT_POSTER_SVG
)}`;

export interface SplitKinematicViewportProps {
  readonly videoSrc: string;
  readonly fps: number;
  readonly stickmanLandmarks: readonly StickmanLandmark2D[];
  readonly stickmanEdges: readonly StickmanEdge[];
  readonly watermarkText: string;
  readonly homography: HomographyMatrix3x3 | null;
  readonly calibrationPoints: readonly GroundCalibrationPoint[];
  readonly showGrid: boolean;
  readonly isCalibrating: boolean;
  readonly onCalibrationPointMove?: (pointId: string, imageX: number, imageY: number) => void;
  readonly onFrameChange?: (frameIndex: number, timeSec: number) => void;
}

/**
 * Viewport Split-Screen `VIDEO | STICKMAN` con griglia omografica 10m..1m sovrapposta.
 *
 * @param props Sorgente video, landmark stickman, watermark forense e parametri omografia
 * @returns Viewport cinematico Kinepose 16:9
 */
export const SplitKinematicViewport: React.FC<SplitKinematicViewportProps> = ({
  videoSrc,
  fps,
  stickmanLandmarks,
  stickmanEdges,
  watermarkText,
  homography,
  calibrationPoints,
  showGrid,
  isCalibrating,
  onCalibrationPointMove,
  onFrameChange,
}) => {
  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <VideoTimelineCanvas
        src={videoSrc}
        poster={DEFAULT_SPRINT_POSTER_DATA_URL}
        fps={fps}
        initialSplitMode={true}
        initialSplitPct={50}
        showSplitToggle={true}
        showGoniometerToggle={true}
        showFilmstrip={false}
        stickmanLandmarks={stickmanLandmarks}
        stickmanEdges={stickmanEdges}
        watermarkText={watermarkText}
        onFrameChange={onFrameChange}
      />

      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          right: 12,
          aspectRatio: '16 / 9',
          pointerEvents: 'none',
        }}
      >
        <GroundPerspectiveGridOverlay
          homography={homography}
          calibrationPoints={calibrationPoints}
          visible={showGrid}
          isCalibrating={isCalibrating}
          onCalibrationPointMove={onCalibrationPointMove}
        />
      </div>
    </div>
  );
};

export default SplitKinematicViewport;
