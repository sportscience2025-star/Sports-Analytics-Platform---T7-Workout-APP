/**
 * src/features/analysis/DeterministGoniometerView.tsx
 * Workstation goniometrica deterministica 2D per Data Analisi Tier 1 (FLOW-4A #04).
 * Supporta clip video locali (con VideoTimelineCanvas + requestVideoFrameCallback)
 * e fermi immagine statici (.jpg/.png/.webp) su coordinate normalizzate [0..1] con PointerEvents.
 *
 * Vincoli inviolabili Tier 1:
 * - Zero AI, Zero RAG, Zero BLE/Wearable, Zero correlazioni con la programmazione;
 * - Salvataggio opzionale su Silo 1 Consumer (solo coordinate e gradi, mai file media raw).
 * Conforme ad ADR-01, ADR-03, ADR-04 e Regole 01/02/03.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VideoTimelineCanvas } from '../../components/media/VideoTimelineCanvas';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import {
  DEFAULT_VIDEO_FPS,
  computeLetterboxRect,
  projectCanvasToNormalized,
  projectNormalizedToCanvas,
  type LetterboxRect,
  type NormalizedPoint2D,
} from '../../hooks/useVideoFrameStepper';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import { SILO1_CONSUMER } from '../../types/tier';
import { formatAngle } from '../../utils/number-format';
import { JointAngleReadoutCard, ANGLE_READOUT_DECIMALS } from './JointAngleReadoutCard';
import {
  GONIOMETER_HISTORY_STORAGE_KEY,
  JOINT_PRESETS,
  MAX_SAVED_ANGLE_RECORDS,
  calculateTrigonometricAngle,
  getJointPresetMeta,
  type AngleConvention,
  type GoniometerPointSet,
  type JointTargetId,
  type SavedAngleMeasurement,
  type TrigonometricAngleResult,
} from './TrigonometricAngleEngine';

// ============================================================================
// COSTANTI VIEWPORT, POINTER & SNAPSHOT (REGOLA 02)
// ============================================================================

const MIN_TOUCH_TARGET_PX = 44;
const MAX_CANVAS_DPR = 2;
const GONIOMETER_POINTS_REQUIRED = 3;
const IMAGE_HIT_RADIUS_PX = 24;
const IMAGE_VERTEX_RADIUS_PX = 7;
const IMAGE_ARC_RADIUS_PX = 32;
const IMAGE_LINE_WIDTH_PX = 2.5;
const FULL_CIRCLE_RAD = Math.PI * 2;
const EXPORT_BADGE_OFFSET_X = 12;
const EXPORT_BADGE_OFFSET_Y = -12;
const SNAPSHOT_FILE_PREFIX = 't7-goniometro-2d';

const COLOR_VOID = '#020408';
const COLOR_SHELL = '#0b0e14';
const COLOR_SURFACE = '#111827';
const COLOR_ELEVATED = '#1e293b';
const COLOR_AMBER = '#fbbf24';
const COLOR_RAY = '#38bdf8';
const COLOR_GLASS_HUD = 'rgba(11, 14, 20, 0.85)';

const SYNTHETIC_CALIBRATION_SVG = [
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

const SYNTHETIC_CALIBRATION_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  SYNTHETIC_CALIBRATION_SVG
)}`;

interface MediaSourceState {
  readonly kind: 'video' | 'image';
  readonly url: string;
  readonly name: string;
  readonly isObjectUrl: boolean;
}

/**
 * Icona SVG lineare di caricamento file media.
 */
function UploadMediaIcon(): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

/**
 * Icona SVG lineare di fotocamera per snapshot PNG locale.
 */
function SnapshotCameraIcon(): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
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
function drawStaticGoniometerOverlay(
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

/**
 * Converte un array di 0..3 punti normalizzati in GoniometerPointSet quando completo.
 *
 * @param points Array dei punti posizionati sul viewport
 * @returns GoniometerPointSet se presenti esattamente 3 punti, altrimenti null
 */
function toGoniometerPointSet(points: readonly NormalizedPoint2D[]): GoniometerPointSet | null {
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
 * Vista principale di Goniometria Deterministica 2D per Tier 1 Consumer (e disponibile come sub-tab nei Tier superiori).
 *
 * @returns Elemento React con caricamento media locale, player/canvas 2D, selettore articolazione e readout
 */
export function DeterministGoniometerView(): React.ReactElement {
  const { selectedAthlete } = useAthleteContext();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageViewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const imageCanvasRef = useRef<HTMLCanvasElement>(null);
  const draggingImageVertexRef = useRef<number | null>(null);

  const [selectedJoint, setSelectedJoint] = useState<JointTargetId>('KNEE');
  const [convention, setConvention] = useState<AngleConvention>('INCLUDED_ANGLE');
  const [mediaSource, setMediaSource] = useState<MediaSourceState | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [videoDims, setVideoDims] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [videoPoints, setVideoPoints] = useState<readonly NormalizedPoint2D[]>([]);
  const [videoFrameInfo, setVideoFrameInfo] = useState<{ frameIndex: number; timeSec: number }>({
    frameIndex: 0,
    timeSec: 0,
  });

  const [imageViewportSize, setImageViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [imageDims, setImageDims] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [imagePoints, setImagePoints] = useState<NormalizedPoint2D[]>([]);

  const [savedMeasurements, setSavedMeasurements] = useState<SavedAngleMeasurement[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const jointMeta = useMemo(() => getJointPresetMeta(selectedJoint), [selectedJoint]);

  const storageScope = useMemo(
    () => ({
      athleteId: selectedAthlete?.id ?? null,
      siloPartition: SILO1_CONSUMER,
    }),
    [selectedAthlete?.id]
  );

  // Pulizia ObjectURL quando il media cambia o il componente si smonta
  useEffect(() => {
    return () => {
      if (mediaSource?.isObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(mediaSource.url);
      }
    };
  }, [mediaSource]);

  // Caricamento storico locale Silo 1 Consumer scoped su atleta
  useEffect(() => {
    let active = true;
    const loadHistory = async (): Promise<void> => {
      const stored = await athleteScopedStorage.getScopedValue<SavedAngleMeasurement[]>(
        storageScope,
        GONIOMETER_HISTORY_STORAGE_KEY
      );
      if (active) {
        setSavedMeasurements(Array.isArray(stored) ? stored : []);
      }
    };
    void loadHistory();
    return () => {
      active = false;
    };
  }, [storageScope]);

  // Monitoraggio dimensioni viewport per il canvas immagine statica
  useEffect(() => {
    if (mediaSource?.kind !== 'image') {
      return;
    }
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
  }, [mediaSource?.kind]);

  const activePoints = mediaSource?.kind === 'video' ? videoPoints : imagePoints;
  const activeDims = mediaSource?.kind === 'video' ? videoDims : imageDims;

  const activeAspectRatio = useMemo<number | undefined>(() => {
    if (activeDims.width > 0 && activeDims.height > 0) {
      return activeDims.width / activeDims.height;
    }
    return undefined;
  }, [activeDims.width, activeDims.height]);

  const angleResult = useMemo<TrigonometricAngleResult | null>(() => {
    const pointSet = toGoniometerPointSet(activePoints);
    if (!pointSet) {
      return null;
    }
    return calculateTrigonometricAngle(pointSet, {
      convention,
      aspectRatio: activeAspectRatio,
    });
  }, [activePoints, convention, activeAspectRatio]);

  const videoAngleOverride = useMemo<number | null | undefined>(() => {
    if (videoPoints.length !== GONIOMETER_POINTS_REQUIRED) {
      return undefined;
    }
    if (!angleResult || !angleResult.isValid) {
      return null;
    }
    return angleResult.displayAngleDeg;
  }, [videoPoints.length, angleResult]);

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
    if (mediaSource?.kind !== 'image') {
      return;
    }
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
  }, [mediaSource?.kind, imageViewportSize.width, imageViewportSize.height, imagePoints, angleResult, imageLetterboxRect]);

  /**
   * Gestisce il cambio articolazione target aggiornando anche la convenzione consigliata.
   *
   * @param nextJoint Nuovo distretto articolare
   */
  const handleSelectJoint = useCallback((nextJoint: JointTargetId): void => {
    setSelectedJoint(nextJoint);
    const meta = getJointPresetMeta(nextJoint);
    setConvention(meta.defaultConvention);
  }, []);

  /**
   * Carica un file video o immagine locale senza mai trasmettere byte a server esterni.
   *
   * @param event Evento change dell'input file nascosto
   */
  const handleFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setMediaError('Formato non supportato: carica una clip video (.mp4/.mov/.webm) oppure un fermo immagine (.jpg/.png).');
      return;
    }

    setMediaError(null);
    const objectUrl = URL.createObjectURL(file);
    setVideoPoints([]);
    setImagePoints([]);
    setVideoDims({ width: 0, height: 0 });
    setImageDims({ width: 0, height: 0 });
    setVideoFrameInfo({ frameIndex: 0, timeSec: 0 });

    setMediaSource({
      kind: isVideo ? 'video' : 'image',
      url: objectUrl,
      name: file.name,
      isObjectUrl: true,
    });
    event.target.value = '';
  }, []);

  /**
   * Carica un frame di riferimento anatomico 16:9 integrato per test rapido offline.
   */
  const handleLoadReferenceFrame = useCallback((): void => {
    setMediaError(null);
    setVideoPoints([]);
    setVideoDims({ width: 0, height: 0 });
    setImageDims({ width: 1280, height: 720 });
    setImagePoints([...jointMeta.defaultPoints]);
    setMediaSource({
      kind: 'image',
      url: SYNTHETIC_CALIBRATION_DATA_URL,
      name: 'Frame Riferimento Sagittale 16:9',
      isObjectUrl: false,
    });
  }, [jointMeta.defaultPoints]);

  const handleMediaDimensionsChange = useCallback(
    (dims: { readonly width: number; readonly height: number }): void => {
      setVideoDims({ width: dims.width, height: dims.height });
    },
    []
  );

  const handleFrameChange = useCallback((frameIndex: number, timeSec: number): void => {
    setVideoFrameInfo({ frameIndex, timeSec });
  }, []);

  const handleVideoAngleChange = useCallback(
    (_angleDeg: number | null, points: readonly NormalizedPoint2D[]): void => {
      setVideoPoints(points);
    },
    []
  );

  const handleImageLoad = useCallback((): void => {
    const img = imageRef.current;
    if (!img) {
      return;
    }
    setImageDims({
      width: img.naturalWidth || 1280,
      height: img.naturalHeight || 720,
    });
  }, []);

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
        setImagePoints((prev) => [...prev, normalizedPt]);
      }
    },
    [getLocalImageCanvasPoint, imageLetterboxRect, imagePoints]
  );

  const handleImagePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>): void => {
      const activeIdx = draggingImageVertexRef.current;
      if (activeIdx === null) {
        return;
      }
      const localPt = getLocalImageCanvasPoint(event);
      const normalizedPt = projectCanvasToNormalized(localPt, imageLetterboxRect);
      setImagePoints((prev) => prev.map((pt, idx) => (idx === activeIdx ? normalizedPt : pt)));
    },
    [getLocalImageCanvasPoint, imageLetterboxRect]
  );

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
    if (mediaSource?.kind !== 'image' || !imageRef.current || !angleResult || !angleResult.isValid) {
      return;
    }
    const img = imageRef.current;
    const width = img.naturalWidth || 1280;
    const height = img.naturalHeight || 720;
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
  }, [mediaSource?.kind, angleResult, imagePoints, selectedJoint]);

  /**
   * Salva su Silo 1 Consumer esclusivamente coordinate normalizzate e gradi calcolati (mai media raw).
   */
  const handleSaveMeasurement = useCallback(async (): Promise<void> => {
    const pointSet = toGoniometerPointSet(activePoints);
    if (!mediaSource || !pointSet || !angleResult || !angleResult.isValid) {
      return;
    }

    setIsSaving(true);
    try {
      const nextRecord: SavedAngleMeasurement = {
        id: `ang_${Date.now().toString(36)}`,
        jointTarget: selectedJoint,
        jointLabel: jointMeta.label,
        convention,
        includedAngleDeg: Number(angleResult.includedAngleDeg.toFixed(ANGLE_READOUT_DECIMALS)),
        displayAngleDeg: Number(angleResult.displayAngleDeg.toFixed(ANGLE_READOUT_DECIMALS)),
        points: pointSet,
        mediaKind: mediaSource.kind,
        frameIndex: mediaSource.kind === 'video' ? videoFrameInfo.frameIndex : null,
        timestampSec: mediaSource.kind === 'video' ? Number(videoFrameInfo.timeSec.toFixed(3)) : null,
        savedAt: new Date().toISOString(),
      };

      const nextList = [nextRecord, ...savedMeasurements].slice(0, MAX_SAVED_ANGLE_RECORDS);
      setSavedMeasurements(nextList);
      await athleteScopedStorage.setScopedValue(storageScope, GONIOMETER_HISTORY_STORAGE_KEY, nextList);
    } finally {
      setIsSaving(false);
    }
  }, [
    activePoints,
    angleResult,
    convention,
    jointMeta.label,
    mediaSource,
    savedMeasurements,
    selectedJoint,
    storageScope,
    videoFrameInfo.frameIndex,
    videoFrameInfo.timeSec,
  ]);

  const handleDeleteMeasurement = useCallback(
    async (recordId: string): Promise<void> => {
      const nextList = savedMeasurements.filter((item) => item.id !== recordId);
      setSavedMeasurements(nextList);
      await athleteScopedStorage.setScopedValue(storageScope, GONIOMETER_HISTORY_STORAGE_KEY, nextList);
    },
    [savedMeasurements, storageScope]
  );

  return (
    <section
      aria-label="Goniometro video"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.15rem',
      }}
    >
      {/* Barra Controlli Articolazione, Convenzione e Caricamento Media Locale */}
      <div
        style={{
          backgroundColor: COLOR_SURFACE,
          border: '1px solid #1f293d',
          borderRadius: '0.85rem',
          padding: '1rem 1.15rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
              Articolazione
            </span>
            <select
              aria-label="Seleziona articolazione"
              value={selectedJoint}
              onChange={(event) => handleSelectJoint(event.target.value as JointTargetId)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.8rem',
                borderRadius: '0.55rem',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                backgroundColor: COLOR_ELEVATED,
                color: '#f8fafc',
                fontSize: '0.85rem',
                fontWeight: 600,
              }}
            >
              {JOINT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>

          {/* Selettore Convenzione Angolare */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
              Convenzione Angolare
            </span>
            <div
              role="group"
              aria-label="Convenzione calcolo angolo"
              style={{
                display: 'inline-flex',
                gap: '0.3rem',
                backgroundColor: COLOR_SHELL,
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '0.55rem',
                padding: '0.2rem',
              }}
            >
              <button
                type="button"
                aria-pressed={convention === 'INCLUDED_ANGLE'}
                onClick={() => setConvention('INCLUDED_ANGLE')}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 0.75rem',
                  borderRadius: '0.4rem',
                  border: 'none',
                  backgroundColor: convention === 'INCLUDED_ANGLE' ? COLOR_AMBER : 'transparent',
                  color: convention === 'INCLUDED_ANGLE' ? COLOR_SHELL : '#cbd5e1',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Interno (0-180°)
              </button>
              <button
                type="button"
                aria-pressed={convention === 'FLEXION_COMPLEMENT'}
                onClick={() => setConvention('FLEXION_COMPLEMENT')}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 0.75rem',
                  borderRadius: '0.4rem',
                  border: 'none',
                  backgroundColor: convention === 'FLEXION_COMPLEMENT' ? COLOR_AMBER : 'transparent',
                  color: convention === 'FLEXION_COMPLEMENT' ? COLOR_SHELL : '#cbd5e1',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Flessione (180° - θ)
              </button>
            </div>
          </div>
        </div>

        {/* Caricamento Clip Video o Fermo Immagine Locale */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.55rem' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1rem',
              borderRadius: '0.6rem',
              border: 'none',
              backgroundColor: COLOR_AMBER,
              color: COLOR_SHELL,
              fontSize: '0.84rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              cursor: 'pointer',
            }}
          >
            <UploadMediaIcon />
            <span>Carica Video o Foto Locale</span>
          </button>

          <button
            type="button"
            onClick={handleLoadReferenceFrame}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.9rem',
              borderRadius: '0.6rem',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              backgroundColor: COLOR_ELEVATED,
              color: '#f8fafc',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Frame Calibrazione Demo
          </button>
        </div>
      </div>

      {mediaError ? (
        <div
          role="alert"
          style={{
            backgroundColor: 'rgba(244, 63, 94, 0.12)',
            border: '1px solid rgba(244, 63, 94, 0.35)',
            borderRadius: '0.65rem',
            padding: '0.8rem 1rem',
            fontSize: '0.85rem',
            color: '#fda4af',
          }}
        >
          {mediaError}
        </div>
      ) : null}

      {/* Griglia Responsive: Viewport 2D + Card Readout */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        {/* Colonna Viewport */}
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {!mediaSource ? (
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
                  onClick={() => fileInputRef.current?.click()}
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
                  onClick={handleLoadReferenceFrame}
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
          ) : mediaSource.kind === 'video' ? (
            <VideoTimelineCanvas
              src={mediaSource.url}
              fps={DEFAULT_VIDEO_FPS}
              showSplitToggle={false}
              showGoniometerToggle={true}
              initialGoniometerActive={true}
              showFilmstrip={true}
              angleDisplayOverride={videoAngleOverride}
              onMediaDimensionsChange={handleMediaDimensionsChange}
              onFrameChange={handleFrameChange}
              onAngleChange={handleVideoAngleChange}
            />
          ) : (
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
                    onClick={() => setImagePoints([...jointMeta.defaultPoints])}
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
                      onClick={() => setImagePoints([])}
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
          )}
        </div>

        {/* Colonna Destra: Readout Angolare Deterministico + Storico Silo 1 */}
        <aside style={{ minWidth: 0 }}>
          <JointAngleReadoutCard
            jointMeta={jointMeta}
            convention={convention}
            angleResult={angleResult}
            placedPointsCount={activePoints.length}
            savedMeasurements={savedMeasurements}
            onSaveMeasurement={handleSaveMeasurement}
            onDeleteMeasurement={handleDeleteMeasurement}
            isSaving={isSaving}
          />
        </aside>
      </div>
    </section>
  );
}

export default DeterministGoniometerView;
