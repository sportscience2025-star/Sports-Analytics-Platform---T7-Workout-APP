/**
 * src/features/catalog/DynamicWatermarkOverlay.tsx
 * Deterrente UI canvas non bloccante (`pointer-events: none`) complementare al
 * watermarking forense server-side / HLS-DRM (ID utente, ID club, timestamp).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useEffect, useRef } from 'react';

export const WATERMARK_CANVAS_WIDTH = 440;
export const WATERMARK_CANVAS_HEIGHT = 240;
export const WATERMARK_ROTATION_RAD = -0.35;
export const WATERMARK_ALPHA = 0.22;

export interface DynamicWatermarkOverlayProps {
  readonly userId: string;
  readonly clubId: string;
  readonly timestampIso: string;
  readonly forensicDrmToken?: string;
}

/**
 * Overlay watermark forense dinamico (canvas + etichetta identificativa non interattiva)
 * posizionato sopra i flussi 4K HLS-DRM / proxy 1080p su Silo 2 Bunker.
 *
 * @param props - Identificativi utente, club, timestamp ISO e token forense HLS-DRM
 * @returns Layer assoluto non bloccante (`pointer-events: none`)
 */
export const DynamicWatermarkOverlay: React.FC<DynamicWatermarkOverlayProps> = ({
  userId,
  clubId,
  timestampIso,
  forensicDrmToken,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const watermarkLabel = `${userId} | ${clubId} | ${timestampIso}`;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, WATERMARK_CANVAS_WIDTH, WATERMARK_CANVAS_HEIGHT);
    ctx.save();
    ctx.globalAlpha = WATERMARK_ALPHA;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 11px monospace';
    ctx.translate(WATERMARK_CANVAS_WIDTH / 2, WATERMARK_CANVAS_HEIGHT / 2);
    ctx.rotate(WATERMARK_ROTATION_RAD);

    for (let y = -120; y <= 120; y += 60) {
      ctx.fillText(watermarkLabel, -190, y);
    }
    ctx.restore();
  }, [watermarkLabel]);

  return (
    <div
      data-watermark-forensic="true"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '0.5rem',
        zIndex: 4,
      }}
    >
      <canvas
        ref={canvasRef}
        width={WATERMARK_CANVAS_WIDTH}
        height={WATERMARK_CANVAS_HEIGHT}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
        <span
          style={{
            fontSize: '0.68rem',
            fontFamily: 'monospace',
            background: 'rgba(2, 4, 8, 0.72)',
            color: 'rgba(248, 250, 252, 0.85)',
            padding: '0.15rem 0.45rem',
            borderRadius: '4px',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          {watermarkLabel}
        </span>
        {forensicDrmToken && (
          <span
            style={{
              fontSize: '0.66rem',
              fontFamily: 'monospace',
              background: 'rgba(16, 185, 129, 0.16)',
              color: '#6ee7b7',
              padding: '0.15rem 0.45rem',
              borderRadius: '4px',
              border: '1px solid rgba(16, 185, 129, 0.3)',
            }}
          >
            HLS-DRM: {forensicDrmToken}
          </span>
        )}
      </div>
    </div>
  );
};
