/**
 * src/features/analysis/goniometer/StaticImageViewport.tsx
 * Scopo: Viewport per immagine statica con overlay Canvas 2D goniometrico, guardia ResizeObserver rAF (Block 0C),
 *        export snapshot PNG locale e stato vuoto del goniometro.
 * Usato da: `DeterministGoniometerView.tsx`.
 * Dipende da: `useVideoFrameStepper`, `TrigonometricAngleEngine`, `goniometer-constants.ts`, `GoniometerControlBar.tsx`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeLetterboxRect,
  projectCanvasToNormalized,
  projectNormalizedToCanvas,
  type LetterboxRect,
  type NormalizedPoint2D,
} from '../../../hooks/useVideoFrameStepper';
import type {
  JointPresetMeta,
  JointTargetId,
  TrigonometricAngleResult,
} from '../TrigonometricAngleEngine';
import {
  COLOR_AMBER,
  COLOR_ELEVATED,
  COLOR_SHELL,
  COLOR_SURFACE,
  COLOR_VOID,
  DEFAULT_REFERENCE_HEIGHT_PX,
  DEFAULT_REFERENCE_WIDTH_PX,
  GONIOMETER_POINTS_REQUIRED,
  IMAGE_HIT_RADIUS_PX,
  MAX_CANVAS_DPR,
  MIN_TOUCH_TARGET_PX,
  SNAPSHOT_FILE_PREFIX,
  drawStaticGoniometerOverlay,
  type MediaSourceState,
} from './goniometer-constants';
import { SnapshotCameraIcon } from './GoniometerControlBar';

export interface GoniometerEmptyViewportProps {
  readonly onSelectFile: () => void;
  readonly onLoadReferenceFrame: () => void;
}

export interface StaticImageViewportProps {
  readonly mediaSource: MediaSourceState;
  readonly selectedJoint: JointTargetId;
  readonly jointMeta: JointPresetMeta;
  readonly imageDims: { readonly width: number; readonly height: number };
  readonly imagePoints: readonly NormalizedPoint2D[];
  readonly angleResult: TrigonometricAngleResult | null;
  readonly onImageDimsChange: (dims: { width: number; height: number }) => void;
  readonly onImagePointsChange: React.Dispatch<React.SetStateAction<NormalizedPoint2D[]>>;
}

/**
 * Placeholder iniziale del viewport 16:9 quando nessun video o immagine e ancora stato caricato.
 *
 * @param props Callback di selezione file locale e caricamento frame di prova
 * @returns Elemento React con stato vuoto guidato
 */
export function GoniometerEmptyViewport({
  onSelectFile,
  onLoadReferenceFrame,
}: GoniometerEmptyViewportProps): React.ReactElement {
  return (
    <div
      style={{
        backgroundColor: COLOR_VOID,
        border: '1.5px dashed #334155',
        borderRadius: '14px',
        aspectRatio: '16 / 9',
        padding: '1.75rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: '0.85rem',
      }}
    >
      <span
        style={{
          fontSize: '0.72rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: COLOR_AMBER,
        }}
      >
        Goniometro video
      </span>
      <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc' }}>
        Carica un video o una foto per misurare gli angoli articolari
      </h3>
      <p style={{ margin: 0, maxWidth: '460px', fontSize: '0.85rem', color: '#94a3b8' }}>
        Elaborazione 100% locale sul tuo dispositivo. Posiziona i 3 marker su Prossimale,
        Vertice e Distale per ottenere la misura geometrica esatta in gradi sessagesimali.
      </p>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          type="button"
          onClick={onSelectFile}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1rem',
            borderRadius: '0.6rem',
            border: 'none',
            backgroundColor: COLOR_AMBER,
            color: COLOR_SHELL,
            fontSize: '0.84rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Seleziona File dal Dispositivo
        </button>
        <button
          type="button"
          onClick={onLoadReferenceFrame}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1rem',
            borderRadius: '0.6rem',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            backgroundColor: COLOR_ELEVATED,
            color: '#f8fafc',
            fontSize: '0.84rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Apri Frame di Prova
        </button>
      </div>
    </div>
  );
}

/**
 * Viewport interattivo per fermo immagine statico con canvas goniometrico 2D, drag PointerEvents e export PNG.
 *
 * @param props Sorgente media, stato punti/dimensioni, risultato angolare e callback di aggiornamento
 * @returns Elemento React con viewport immagine e barra azioni locale
 */
export function StaticImageViewport({
  mediaSource,
  selectedJoint,
  jointMeta,
  imageDims,
  imagePoints,
  angleResult,
  onImageDimsChange,
  onImagePointsChange,
}: StaticImageViewportProps): React.ReactElement {
  const imageViewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const imageCanvasRef = useRef<HTMLCanvasElement>(null);
  const draggingImageVertexRef = useRef<number | null>(null);

  const [imageViewportSize, setImageViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Monitoraggio dimensioni viewport con guardia requestAnimationFrame (Block 0C)
  useEffect(() => {
    const node = imageViewportRef.current;
    if (!node) {
      return;
    }

    const updateSize = (): void => {
      const rect = node.getBoundingClientRect();
      const nextWidth = Math.max(0, Math.round(rect.width));
      const nextHeight = Math.max(0, Math.round(rect.height));
      setImageViewportSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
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

  const imageLetterboxRect = useMemo<LetterboxRect>(
    () =>
      computeLetterboxRect(
        imageDims.width,
        imageDims.height,
        imageViewportSize.width,
        imageViewportSize.height
      ),
    [imageDims.width, imageDims.height, imageViewportSize.width, imageViewportSize.height]
  );

  // Disegno goniometro sul canvas dell'immagine statica
  useEffect(() => {
    const canvas = imageCanvasRef.current;
    if (!canvas || imageViewportSize.width <= 0 || imageViewportSize.height <= 0) {
      return;
    }

    const dpr =
      typeof window !== 'undefined'
        ? Math.min(MAX_CANVAS_DPR, Math.max(1, window.devicePixelRatio || 1))
        : 1;
    const pixelW = Math.round(imageViewportSize.width * dpr);
    const pixelH = Math.round(imageViewportSize.height * dpr);

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, imageViewportSize.width, imageViewportSize.height);

    const displayDeg = angleResult && angleResult.isValid ? angleResult.displayAngleDeg : null;
    drawStaticGoniometerOverlay(ctx, imagePoints, displayDeg, imageLetterboxRect);
  }, [imageViewportSize.width, imageViewportSize.height, imagePoints, angleResult, imageLetterboxRect]);

  /**
   * Aggiorna le dimensioni naturali dell'immagine al completamento del caricamento.
   */
  const handleImageLoad = useCallback((): void => {
    const img = imageRef.current;
    if (!img) {
      return;
    }
    onImageDimsChange({
      width: img.naturalWidth || DEFAULT_REFERENCE_WIDTH_PX,
      height: img.naturalHeight || DEFAULT_REFERENCE_HEIGHT_PX,
    });
  }, [onImageDimsChange]);

  /**
   * Calcola le coordinate locali del puntatore rispetto al contenitore del canvas.
   *
   * @param event Evento puntatore React sul canvas
   * @returns Coordinate `{ x, y }` locali in pixel CSS
   */
  const getLocalImageCanvasPoint = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
      const node = imageViewportRef.current;
      if (!node) {
        return { x: 0, y: 0 };
      }
      const rect = node.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    },
    []
  );

  /**
   * Gestisce la selezione o il posizionamento di un marker goniometrico sul canvas statico.
   *
   * @param event Evento pointerdown sul canvas
   */
  const handleImagePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>): void => {
      const localPt = getLocalImageCanvasPoint(event);

      for (let i = 0; i < imagePoints.length; i += 1) {
        const projected = projectNormalizedToCanvas(imagePoints[i], imageLetterboxRect);
        const dist = Math.hypot(localPt.x - projected.x, localPt.y - projected.y);
        if (dist <= IMAGE_HIT_RADIUS_PX) {
          draggingImageVertexRef.current = i;
          event.currentTarget.setPointerCapture(event.pointerId);
          return;
        }
      }

      if (imagePoints.length < GONIOMETER_POINTS_REQUIRED) {
        const normalizedPt = projectCanvasToNormalized(localPt, imageLetterboxRect);
        onImagePointsChange((prev) => [...prev, normalizedPt]);
      }
    },
    [getLocalImageCanvasPoint, imageLetterboxRect, imagePoints, onImagePointsChange]
  );

  /**
   * Aggiorna la posizione del marker attualmente trascinato sul canvas statico.
   *
   * @param event Evento pointermove sul canvas
   */
  const handleImagePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>): void => {
      const activeIdx = draggingImageVertexRef.current;
      if (activeIdx === null) {
        return;
      }
      const localPt = getLocalImageCanvasPoint(event);
      const normalizedPt = projectCanvasToNormalized(localPt, imageLetterboxRect);
      onImagePointsChange((prev) => prev.map((pt, idx) => (idx === activeIdx ? normalizedPt : pt)));
    },
    [getLocalImageCanvasPoint, imageLetterboxRect, onImagePointsChange]
  );

  /**
   * Rilascia il trascinamento attivo del marker e la cattura del puntatore.
   *
   * @param event Evento pointerup o pointercancel sul canvas
   */
  const handleImagePointerUp = useCallback((event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (draggingImageVertexRef.current !== null) {
      draggingImageVertexRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  }, []);

  /**
   * Esporta in locale uno snapshot PNG del fermo immagine con arco goniometrico sovrimpresso.
   */
  const handleExportStaticSnapshot = useCallback((): void => {
    if (!imageRef.current || !angleResult || !angleResult.isValid) {
      return;
    }
    const img = imageRef.current;
    const width = img.naturalWidth || DEFAULT_REFERENCE_WIDTH_PX;
    const height = img.naturalHeight || DEFAULT_REFERENCE_HEIGHT_PX;
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.drawImage(img, 0, 0, width, height);
    drawStaticGoniometerOverlay(ctx, imagePoints, angleResult.displayAngleDeg, {
      offsetX: 0,
      offsetY: 0,
      width,
      height,
    });

    const dataUrl = offscreen.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${SNAPSHOT_FILE_PREFIX}-${selectedJoint.toLowerCase()}.png`;
    link.click();
  }, [angleResult, imagePoints, selectedJoint]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        backgroundColor: COLOR_SHELL,
        borderRadius: 16,
        padding: 12,
        border: '1px solid rgba(255, 255, 255, 0.1)',
      }}
    >
      <div
        ref={imageViewportRef}
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          backgroundColor: COLOR_VOID,
          borderRadius: 14,
          border: '1.5px solid rgba(251, 191, 36, 0.45)',
          overflow: 'hidden',
          touchAction: 'none',
        }}
      >
        <img
          ref={imageRef}
          src={mediaSource.url}
          alt={`Fermo immagine analisi ${jointMeta.label}`}
          onLoad={handleImageLoad}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
            userSelect: 'none',
            pointerEvents: 'none',
          }}
        />
        <canvas
          ref={imageCanvasRef}
          onPointerDown={handleImagePointerDown}
          onPointerMove={handleImagePointerMove}
          onPointerUp={handleImagePointerUp}
          onPointerCancel={handleImagePointerUp}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            cursor: 'crosshair',
            touchAction: 'none',
          }}
        />
      </div>

      {/* Barra Azioni Fermo Immagine */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.6rem',
          backgroundColor: COLOR_SURFACE,
          borderRadius: 12,
          padding: '8px 10px',
          border: '1px solid rgba(255, 255, 255, 0.1)',
        }}
      >
        <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
          {mediaSource.name}
        </span>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => onImagePointsChange([...jointMeta.defaultPoints])}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.85rem',
              borderRadius: 10,
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: COLOR_ELEVATED,
              color: '#f8fafc',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Posiziona Marker Predefiniti
          </button>

          {imagePoints.length > 0 ? (
            <button
              type="button"
              onClick={() => onImagePointsChange([])}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.85rem',
                borderRadius: 10,
                border: '1px solid rgba(255, 255, 255, 0.14)',
                backgroundColor: COLOR_ELEVATED,
                color: '#cbd5e1',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Azzera Marker
            </button>
          ) : null}

          <button
            type="button"
            disabled={!angleResult || !angleResult.isValid}
            onClick={handleExportStaticSnapshot}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.85rem',
              borderRadius: 10,
              border: 'none',
              backgroundColor:
                angleResult && angleResult.isValid ? COLOR_AMBER : COLOR_ELEVATED,
              color: angleResult && angleResult.isValid ? COLOR_SHELL : '#64748b',
              fontSize: '0.78rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              cursor: angleResult && angleResult.isValid ? 'pointer' : 'not-allowed',
            }}
          >
            <SnapshotCameraIcon />
            <span>Esporta PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
