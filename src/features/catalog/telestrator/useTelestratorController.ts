/**
 * src/features/catalog/telestrator/useTelestratorController.ts
 * Scopo: Hook controller dello stato, caricamento/salvataggio cloud, coda offline,
 *        disegno vettoriale su draw pad e import/export JSON del Telestrator.
 * Usato da: src/features/catalog/VectorTelestratorOverlay.tsx.
 * Dipende da: React, useTier, useOptionalAuth, useAthleteContext,
 *             useVideoFrameStepper.ts, elite-club-collab-client.ts, contracts.ts,
 *             telestrator-config.ts.
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { SILO2_CLUB_BUNKER } from '../../../types/tier';
import { useTier } from '../../../hooks/useTier';
import { useOptionalAuth } from '../../../hooks/useAuth';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import type {
  TimelineEventMarker,
  VideoTimelineSeekRequest,
} from '../../../components/media/VideoTimelineCanvas';
import {
  computeJointAngleDeg,
  type NormalizedPoint2D,
} from '../../../hooks/useVideoFrameStepper';
import {
  DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC,
  TELESTRATOR_SCHEMA_VERSION,
  convertAnnotationsToCanvasStrokes,
  deserializeTelestratorDocument,
  eliteClubCollabClient,
  serializeTelestratorDocument,
  type TelestratorAnnotationDocument,
  type TelestratorAnnotationItem,
  type TelestratorToolType,
} from '../../../services/api/elite-club-collab-client';
import { isApiGatewayError } from '../../../services/api/contracts';
import {
  ANGLE_FORMAT_DECIMALS,
  DEFAULT_STROKE_WIDTH_PX,
  DEFAULT_TELESTRATOR_CLUB_ID,
  HUD_COLOR_SWATCHES,
  MAX_NORM,
  MIN_NORM,
  REQUIRED_POINTS_ANGLE,
  formatTelestratorToolLabel,
  formatTimestampSec,
  getRequiredPointsForTool,
} from './telestrator-config';

export interface UseTelestratorControllerParams {
  readonly exerciseId: string;
  readonly streamId: string;
  readonly clubId?: string;
  readonly onTelestratorStrokeAdd?: (annotation: TelestratorAnnotationItem) => void;
}

/**
 * Gestisce tutto il ciclo di vita operativo del layer Telestrator Vettoriale Non Distruttivo.
 *
 * @param params - Identificativi esercizio/stream/club e callback opzionale di aggiunta tratto
 * @returns Stato UI, dati derivati per `VideoTimelineCanvas` e handler delle azioni utente
 */
export function useTelestratorController({
  exerciseId,
  streamId,
  clubId,
  onTelestratorStrokeAdd,
}: UseTelestratorControllerParams) {
  const { tier, role, dataSilo, isTier3 } = useTier();
  const auth = useOptionalAuth();
  const { selectedTeam } = useAthleteContext();

  const resolvedClubId = clubId ?? selectedTeam?.clubCode ?? DEFAULT_TELESTRATOR_CLUB_ID;
  const resolvedUserId = auth?.claims?.sub ?? `staff_${role}`;

  const drawPadRef = useRef<HTMLDivElement | null>(null);
  const isFirstDocMountRef = useRef<boolean>(true);
  const seekRequestSeqRef = useRef<number>(0);

  const [activeTool, setActiveTool] = useState<TelestratorToolType | null>('arrow');
  const [activeColor, setActiveColor] = useState<string>(HUD_COLOR_SWATCHES[0].hex);
  const [annotationLabel, setAnnotationLabel] = useState<string>('');
  const [isDrawModeActive, setIsDrawModeActive] = useState<boolean>(false);
  const [filterByTimestamp, setFilterByTimestamp] = useState<boolean>(false);
  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);

  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [seekRequest, setSeekRequest] = useState<VideoTimelineSeekRequest | null>(null);
  const [pendingPoints, setPendingPoints] = useState<readonly NormalizedPoint2D[]>([]);
  const [goniometerLivePoints, setGoniometerLivePoints] = useState<readonly NormalizedPoint2D[]>([]);
  const [goniometerLiveAngle, setGoniometerLiveAngle] = useState<number | null>(null);

  const [annotations, setAnnotations] = useState<readonly TelestratorAnnotationItem[]>([]);
  const [jsonBuffer, setJsonBuffer] = useState<string>('');
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Resetta buffer e stato locale al cambio esercizio, stream o club
  useEffect(() => {
    if (isFirstDocMountRef.current) {
      isFirstDocMountRef.current = false;
      return;
    }
    setAnnotations([]);
    setPendingPoints([]);
    setSeekRequest(null);
    setJsonBuffer('');
    setStatusMessage(null);
    setErrorMessage(null);
  }, [exerciseId, streamId, resolvedClubId]);

  useEffect(() => {
    if (!isTier3 || dataSilo !== SILO2_CLUB_BUNKER) {
      return;
    }
    let active = true;
    eliteClubCollabClient
      .loadTelestratorDocument({
        tier,
        siloPartition: dataSilo,
        clubId: resolvedClubId,
        exerciseId,
        streamId,
      })
      .then((res) => {
        if (active) {
          setAnnotations(res.data.annotations);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setErrorMessage(
            isApiGatewayError(err)
              ? err.message
              : 'Impossibile caricare il documento delle annotazioni video.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [isTier3, tier, dataSilo, resolvedClubId, exerciseId, streamId]);

  const resolvedBunkerSilo: TelestratorAnnotationDocument['siloPartition'] =
    dataSilo === 'silo2_club_bunker' ? dataSilo : 'silo2_club_bunker';

  const currentDocument = useMemo<TelestratorAnnotationDocument>(
    () => ({
      documentId: `tel_${exerciseId}_${streamId}`,
      exerciseId,
      streamId,
      clubId: resolvedClubId,
      siloPartition: resolvedBunkerSilo,
      separateFromVideoFrames: true,
      schemaVersion: TELESTRATOR_SCHEMA_VERSION,
      annotations,
      updatedAtIso: new Date().toISOString(),
    }),
    [exerciseId, streamId, resolvedClubId, resolvedBunkerSilo, annotations]
  );

  const canvasStrokes = useMemo(
    () =>
      convertAnnotationsToCanvasStrokes(
        annotations,
        filterByTimestamp ? currentTimeSec : undefined,
        DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC
      ),
    [annotations, filterByTimestamp, currentTimeSec]
  );

  const eventMarkers = useMemo<readonly TimelineEventMarker[]>(
    () =>
      annotations.map((ann, idx) => ({
        id: `m_${ann.id}`,
        timeSec: ann.timestampSec,
        label: ann.label ?? `${formatTelestratorToolLabel(ann.tool)} #${idx + 1}`,
        side: 'N',
      })),
    [annotations]
  );

  /** Registra una nuova annotazione vettoriale ancorata al timestamp attivo o esplicito. */
  const commitNewAnnotation = useCallback(
    (
      tool: TelestratorToolType,
      points: readonly NormalizedPoint2D[],
      explicitTimestampSec?: number
    ): void => {
      const targetTime =
        explicitTimestampSec !== undefined && Number.isFinite(explicitTimestampSec)
          ? Math.max(0, explicitTimestampSec)
          : currentTimeSec;
      const measuredAngleDeg =
        tool === 'angle' && points.length >= REQUIRED_POINTS_ANGLE
          ? computeJointAngleDeg(points[0], points[1], points[2]) ?? undefined
          : undefined;

      const newItem: TelestratorAnnotationItem = {
        id: `ann_${Date.now()}_${annotations.length + 1}`,
        tool,
        timestampSec: targetTime,
        points,
        color: activeColor,
        widthPx: DEFAULT_STROKE_WIDTH_PX,
        label: annotationLabel.trim() || undefined,
        measuredAngleDeg,
        authorRole: role,
        createdAtIso: new Date().toISOString(),
      };

      setAnnotations((prev) => [...prev, newItem]);
      setPendingPoints([]);
      setAnnotationLabel('');
      onTelestratorStrokeAdd?.(newItem);
      setStatusMessage(
        measuredAngleDeg !== undefined
          ? `Annotazione Angolo (${measuredAngleDeg.toFixed(ANGLE_FORMAT_DECIMALS)}°) ancorata a ${formatTimestampSec(targetTime)}.`
          : `Annotazione ${formatTelestratorToolLabel(tool)} ancorata a ${formatTimestampSec(targetTime)}.`
      );
    },
    [currentTimeSec, annotations.length, activeColor, annotationLabel, role, onTelestratorStrokeAdd]
  );

  const canDrawOnCanvas = isDrawModeActive && activeTool !== null;

  /** Acquisisce un punto normalizzato [0..1] dal click/tocco sul draw pad sovrapposto al video. */
  const handleDrawPadPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!canDrawOnCanvas || !activeTool || !drawPadRef.current) return;
    const rect = drawPadRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      return;
    }
    const normX = Math.min(MAX_NORM, Math.max(MIN_NORM, (event.clientX - rect.left) / rect.width));
    const normY = Math.min(MAX_NORM, Math.max(MIN_NORM, (event.clientY - rect.top) / rect.height));
    const nextPoints = [...pendingPoints, { x: normX, y: normY }];
    if (nextPoints.length >= getRequiredPointsForTool(activeTool)) {
      commitNewAnnotation(activeTool, nextPoints);
    } else {
      setPendingPoints(nextPoints);
    }
  };

  /** Cattura i 3 punti correnti del goniometro live come annotazione angolare salvabile. */
  const handleCaptureGoniometerAngle = (): void => {
    if (goniometerLivePoints.length < REQUIRED_POINTS_ANGLE) {
      setErrorMessage('Posizionare prima 3 punti con lo strumento Angolo sul video.');
      return;
    }
    setErrorMessage(null);
    commitNewAnnotation('angle', goniometerLivePoints);
  };

  /** Rimuove l'ultimo punto pendente oppure l'ultima annotazione confermata. */
  const handleUndo = (): void => {
    if (pendingPoints.length > 0) {
      setPendingPoints((prev) => prev.slice(0, -1));
      return;
    }
    setAnnotations((prev) => prev.slice(0, -1));
    setStatusMessage('Ultima annotazione vettoriale rimossa.');
  };

  /** Svuota il livello vettoriale lasciando intatti i fotogrammi video. */
  const handleClear = (): void => {
    setPendingPoints([]);
    setAnnotations([]);
    setStatusMessage('Livello annotazioni svuotato; fotogrammi video intatti.');
  };

  /** Ancora la riproduzione video e il filtro temporale al timestamp selezionato. */
  const handleJumpToTimestamp = (timestampSec: number): void => {
    const safeTime = Math.max(0, timestampSec);
    seekRequestSeqRef.current += 1;
    setCurrentTimeSec(safeTime);
    setSeekRequest({ id: seekRequestSeqRef.current, timeSec: safeTime });
    setFilterByTimestamp(true);
    setStatusMessage(`Focus ancorato al timestamp ${formatTimestampSec(safeTime)}.`);
  };

  /** Salva il documento vettoriale corrente nel repository cloud protetto o in coda offline. */
  const handleSaveSilo2 = async (): Promise<void> => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      const response = await eliteClubCollabClient.saveTelestratorDocument({
        tier,
        siloPartition: dataSilo,
        document: currentDocument,
        userId: resolvedUserId,
        simulateOffline,
      });
      setStatusMessage(
        response.data.queuedOffline
          ? 'Annotazioni video accodate offline per la sincronizzazione automatica.'
          : `Annotazioni video salvate (${response.data.document.annotations.length} annotazioni non distruttive).`
      );
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err)
          ? err.message
          : 'Errore durante il salvataggio delle annotazioni video.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  /** Serializza il documento corrente nel buffer JSON separato dai fotogrammi video. */
  const handleExportJson = (): void => {
    setErrorMessage(null);
    try {
      setJsonBuffer(serializeTelestratorDocument(currentDocument));
      setStatusMessage('JSON vettoriale esportato senza alterare i fotogrammi video.');
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err)
          ? err.message
          : 'Impossibile serializzare il documento di annotazione.'
      );
    }
  };

  /** Valida e importa nel layer corrente il payload JSON incollato dall'utente. */
  const handleImportJson = (): void => {
    setErrorMessage(null);
    if (!jsonBuffer.trim()) {
      setErrorMessage("Incollare prima un payload JSON valido nell'area sottostante.");
      return;
    }
    try {
      const parsed = deserializeTelestratorDocument(jsonBuffer);
      setAnnotations(parsed.annotations);
      setStatusMessage(
        `Importate ${parsed.annotations.length} annotazioni vettoriali validate (schema v${parsed.schemaVersion}).`
      );
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err)
          ? err.message
          : 'Dati JSON annotazioni non validi o coordinate fuori intervallo [0..1].'
      );
    }
  };

  const handleFrameChange = useCallback((frameIndex: number, timeSec: number): void => {
    setCurrentFrame(frameIndex);
    setCurrentTimeSec(timeSec);
  }, []);

  const handleAngleChange = useCallback(
    (angleDeg: number | null, points: readonly NormalizedPoint2D[]): void => {
      setGoniometerLiveAngle(angleDeg);
      setGoniometerLivePoints(points);
    },
    []
  );

  const handleSelectTool = (tool: TelestratorToolType): void => {
    setActiveTool((prev) => (prev === tool ? null : tool));
    setPendingPoints([]);
  };

  const handleToggleDrawMode = (): void => {
    setIsDrawModeActive((prev) => !prev);
    setPendingPoints([]);
  };

  return {
    resolvedClubId,
    drawPadRef,
    activeTool,
    activeColor,
    annotationLabel,
    isDrawModeActive,
    canDrawOnCanvas,
    filterByTimestamp,
    simulateOffline,
    currentTimeSec,
    currentFrame,
    seekRequest,
    pendingPoints,
    goniometerLivePoints,
    goniometerLiveAngle,
    annotations,
    jsonBuffer,
    isBusy,
    statusMessage,
    errorMessage,
    canvasStrokes,
    eventMarkers,
    setActiveColor,
    setAnnotationLabel,
    setFilterByTimestamp,
    setSimulateOffline,
    setJsonBuffer,
    handleSelectTool,
    handleToggleDrawMode,
    handleDrawPadPointerDown,
    handleCaptureGoniometerAngle,
    handleUndo,
    handleClear,
    handleJumpToTimestamp,
    handleSaveSilo2,
    handleExportJson,
    handleImportJson,
    handleFrameChange,
    handleAngleChange,
  };
}
