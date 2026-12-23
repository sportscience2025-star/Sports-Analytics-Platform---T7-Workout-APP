/**
 * src/features/catalog/telestrator/TelestratorDrawPad.tsx
 * Scopo: Superficie interattiva sovrapposta a `VideoTimelineCanvas` per acquisire
 *        i vertici normalizzati [0..1] delle annotazioni vettoriali e mostrare i punti pendenti.
 * Usato da: src/features/catalog/VectorTelestratorOverlay.tsx.
 * Dipende da: React, ui-state-utils.ts, useVideoFrameStepper.ts (NormalizedPoint2D),
 *             telestrator-config.ts.
 */

import React from 'react';
import {
  SURFACE_DARK_BG,
  WARNING_BORDER_COLOR,
} from '../../../components/common/ui-state-utils';
import type { NormalizedPoint2D } from '../../../hooks/useVideoFrameStepper';
import { PERCENT_SCALE } from './telestrator-config';

export interface TelestratorDrawPadProps {
  readonly drawPadRef: React.RefObject<HTMLDivElement>;
  readonly canDrawOnCanvas: boolean;
  readonly activeColor: string;
  readonly pendingPoints: readonly NormalizedPoint2D[];
  readonly onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
}

const DRAW_PAD_OVERLAY_BG = 'rgba(2, 4, 8, 0.12)';
const PENDING_MARKER_SIZE_PX = 12;

/**
 * Overlay di cattura puntatore per il disegno vettoriale frame-accurate non distruttivo.
 * Renderizza `null` quando la modalità di disegno non è attiva.
 *
 * @param props - Ref contenitore, stato di disegno, colore attivo, punti pendenti e handler puntatore
 * @returns Layer `role="application"` sovrapposto al video oppure `null`
 */
export const TelestratorDrawPad: React.FC<TelestratorDrawPadProps> = ({
  drawPadRef,
  canDrawOnCanvas,
  activeColor,
  pendingPoints,
  onPointerDown,
}) => {
  if (!canDrawOnCanvas) {
    return null;
  }

  return (
    <div
      ref={drawPadRef}
      role="application"
      aria-label="Superficie interattiva disegno vettoriale"
      onPointerDown={onPointerDown}
      style={{
        position: 'absolute',
        top: 12,
        left: 12,
        right: 12,
        aspectRatio: '16 / 9',
        maxHeight: 'calc(100% - 24px)',
        overflow: 'hidden',
        pointerEvents: canDrawOnCanvas ? 'auto' : 'none',
        cursor: 'crosshair',
        zIndex: 5,
        borderRadius: 14,
        border: `2px dashed ${WARNING_BORDER_COLOR}`,
        background: DRAW_PAD_OVERLAY_BG,
      }}
    >
      {pendingPoints.map((pt, idx) => (
        <span
          key={`pending_${idx}`}
          style={{
            position: 'absolute',
            left: `${pt.x * PERCENT_SCALE}%`,
            top: `${pt.y * PERCENT_SCALE}%`,
            transform: 'translate(-50%, -50%)',
            width: PENDING_MARKER_SIZE_PX,
            height: PENDING_MARKER_SIZE_PX,
            borderRadius: '50%',
            backgroundColor: activeColor,
            border: `2px solid ${SURFACE_DARK_BG}`,
            pointerEvents: 'none',
          }}
        />
      ))}
    </div>
  );
};
