/**
 * src/features/analysis/goniometer/useGoniometerSession.ts
 * Scopo: Hook di stato e persistenza locale Silo 1 Consumer per la workstation goniometrica 2D.
 * Usato da: `DeterministGoniometerView.tsx`.
 * Dipende da: `useAthleteContext`, `useVideoFrameStepper`, `athlete-scoped-storage`, `tier`,
 *             `JointAngleReadoutCard`, `TrigonometricAngleEngine`, `goniometer-constants.ts`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import type { NormalizedPoint2D } from '../../../hooks/useVideoFrameStepper';
import { athleteScopedStorage } from '../../../services/storage/athlete-scoped-storage';
import { SILO1_CONSUMER } from '../../../types/tier';
import { ANGLE_READOUT_DECIMALS } from '../JointAngleReadoutCard';
import {
  GONIOMETER_HISTORY_STORAGE_KEY,
  MAX_SAVED_ANGLE_RECORDS,
  calculateTrigonometricAngle,
  getJointPresetMeta,
  type AngleConvention,
  type JointPresetMeta,
  type JointTargetId,
  type SavedAngleMeasurement,
  type TrigonometricAngleResult,
} from '../TrigonometricAngleEngine';
import {
  DEFAULT_REFERENCE_HEIGHT_PX,
  DEFAULT_REFERENCE_WIDTH_PX,
  GONIOMETER_POINTS_REQUIRED,
  SYNTHETIC_CALIBRATION_DATA_URL,
  toGoniometerPointSet,
  type MediaSourceState,
} from './goniometer-constants';

export interface UseGoniometerSessionReturn {
  readonly fileInputRef: React.RefObject<HTMLInputElement>;
  readonly selectedJoint: JointTargetId;
  readonly convention: AngleConvention;
  readonly setConvention: React.Dispatch<React.SetStateAction<AngleConvention>>;
  readonly jointMeta: JointPresetMeta;
  readonly mediaSource: MediaSourceState | null;
  readonly mediaError: string | null;
  readonly activePoints: readonly NormalizedPoint2D[];
  readonly imageDims: { readonly width: number; readonly height: number };
  readonly setImageDims: React.Dispatch<React.SetStateAction<{ width: number; height: number }>>;
  readonly imagePoints: readonly NormalizedPoint2D[];
  readonly setImagePoints: React.Dispatch<React.SetStateAction<NormalizedPoint2D[]>>;
  readonly angleResult: TrigonometricAngleResult | null;
  readonly videoAngleOverride: number | null | undefined;
  readonly savedMeasurements: readonly SavedAngleMeasurement[];
  readonly isSaving: boolean;
  readonly handleSelectJoint: (nextJoint: JointTargetId) => void;
  readonly handleFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  readonly handleLoadReferenceFrame: () => void;
  readonly handleMediaDimensionsChange: (dims: { readonly width: number; readonly height: number }) => void;
  readonly handleFrameChange: (frameIndex: number, timeSec: number) => void;
  readonly handleVideoAngleChange: (_angleDeg: number | null, points: readonly NormalizedPoint2D[]) => void;
  readonly handleSaveMeasurement: () => Promise<void>;
  readonly handleDeleteMeasurement: (recordId: string) => Promise<void>;
}

/**
 * Gestisce stato media locale, calcolo trigonometrico deterministico e storico Silo 1 Consumer.
 *
 * @returns Stato completo e handler memoizzati per la vista goniometrica
 */
export function useGoniometerSession(): UseGoniometerSessionReturn {
  const { selectedAthlete } = useAthleteContext();
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      if (
        mediaSource?.isObjectUrl &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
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
      setMediaError(
        'Formato non supportato: carica una clip video (.mp4/.mov/.webm) oppure un fermo immagine (.jpg/.png).'
      );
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
    setImageDims({ width: DEFAULT_REFERENCE_WIDTH_PX, height: DEFAULT_REFERENCE_HEIGHT_PX });
    setImagePoints([...jointMeta.defaultPoints]);
    setMediaSource({
      kind: 'image',
      url: SYNTHETIC_CALIBRATION_DATA_URL,
      name: 'Frame Riferimento Sagittale 16:9',
      isObjectUrl: false,
    });
  }, [jointMeta.defaultPoints]);

  /**
   * Aggiorna le dimensioni intrinseche del video caricato.
   *
   * @param dims Larghezza e altezza naturali del media video
   */
  const handleMediaDimensionsChange = useCallback(
    (dims: { readonly width: number; readonly height: number }): void => {
      setVideoDims({ width: dims.width, height: dims.height });
    },
    []
  );

  /**
   * Aggiorna indice e timestamp del fotogramma corrente del video.
   *
   * @param frameIndex Indice fotogramma corrente
   * @param timeSec Timestamp in secondi
   */
  const handleFrameChange = useCallback((frameIndex: number, timeSec: number): void => {
    setVideoFrameInfo({ frameIndex, timeSec });
  }, []);

  /**
   * Sincronizza i marker posizionati sulla timeline video.
   *
   * @param _angleDeg Angolo grezzo restituito dal player
   * @param points Coordinate normalizzate dei marker
   */
  const handleVideoAngleChange = useCallback(
    (_angleDeg: number | null, points: readonly NormalizedPoint2D[]): void => {
      setVideoPoints(points);
    },
    []
  );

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

  /**
   * Elimina una misurazione salvata dallo storico locale Silo 1 Consumer.
   *
   * @param recordId Identificativo del record da rimuovere
   */
  const handleDeleteMeasurement = useCallback(
    async (recordId: string): Promise<void> => {
      const nextList = savedMeasurements.filter((item) => item.id !== recordId);
      setSavedMeasurements(nextList);
      await athleteScopedStorage.setScopedValue(storageScope, GONIOMETER_HISTORY_STORAGE_KEY, nextList);
    },
    [savedMeasurements, storageScope]
  );

  return {
    fileInputRef,
    selectedJoint,
    convention,
    setConvention,
    jointMeta,
    mediaSource,
    mediaError,
    activePoints,
    imageDims,
    setImageDims,
    imagePoints,
    setImagePoints,
    angleResult,
    videoAngleOverride,
    savedMeasurements,
    isSaving,
    handleSelectJoint,
    handleFileChange,
    handleLoadReferenceFrame,
    handleMediaDimensionsChange,
    handleFrameChange,
    handleVideoAngleChange,
    handleSaveMeasurement,
    handleDeleteMeasurement,
  };
}
