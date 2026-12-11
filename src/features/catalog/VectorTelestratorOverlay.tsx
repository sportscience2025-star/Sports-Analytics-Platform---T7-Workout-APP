/**
 * src/features/catalog/VectorTelestratorOverlay.tsx
 * Layer Telestrator Vettoriale Non Distruttivo su `VideoTimelineCanvas` per TASK-019B
 * (FLOW-2C #14 - Tier 3 Elite Bunker):
 * - Strumenti vettoriali: `line`, `arrow`, `angle` (con `computeJointAngleDeg`), `focus_zone`
 * - Layer vettoriale separato dai fotogrammi video (`separateFromVideoFrames: true`)
 * - Toolbar Dark Cockpit (colore HUD, timestamp ancorato, Undo, Clear, Export/Import JSON, Save Silo 2)
 * - Marker temporali su filmstrip ed elenco annotazioni ancorate per timestamp
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc),
 * ADR-01 (solo `src/services/api/`) e ADR-04 (touch target >= 44px).
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { SILO2_CLUB_BUNKER, TIER_LEVEL_ELITE } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  VideoTimelineCanvas,
  type TimelineEventMarker,
} from '../../components/media/VideoTimelineCanvas';
import {
  computeJointAngleDeg,
  type NormalizedPoint2D,
} from '../../hooks/useVideoFrameStepper';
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
} from '../../services/api/elite-club-collab-client';
import { isApiGatewayError } from '../../services/api/contracts';

export const MIN_TELESTRATOR_TOUCH_PX = 44;
export const DEFAULT_TELESTRATOR_STREAM_SRC = '/streams/elite/cam1_1080p.mp4';
export const DEFAULT_TELESTRATOR_STREAM_ID = 'cam_front_4k';
export const DEFAULT_TELESTRATOR_EXERCISE_ID = 'cli_01';
export const DEFAULT_TELESTRATOR_EXERCISE_NAME = 'Squat Biomeccanico Secret Vault 4K';
export const DEFAULT_TELESTRATOR_CLUB_ID = 'T7-CLUB-BUNKER';
export const DEFAULT_STROKE_WIDTH_PX = 3;
const REQUIRED_POINTS_TWO = 2;
const REQUIRED_POINTS_ANGLE = 3;
const MOBILE_FILMSTRIP_FRAMES = 10;
const DESKTOP_FILMSTRIP_FRAMES = 16;
const TIME_FORMAT_DECIMALS = 2;
const ANGLE_FORMAT_DECIMALS = 1;
const MIN_NORM = 0;
const MAX_NORM = 1;
const PERCENT_SCALE = 100;

const TELESTRATOR_TOOL_OPTIONS: readonly {
  readonly tool: TelestratorToolType;
  readonly label: string;
  readonly requiredPoints: number;
}[] = Object.freeze([
  { tool: 'line', label: 'Linea', requiredPoints: REQUIRED_POINTS_TWO },
  { tool: 'arrow', label: 'Freccia', requiredPoints: REQUIRED_POINTS_TWO },
  { tool: 'angle', label: 'Angolo (3 pt)', requiredPoints: REQUIRED_POINTS_ANGLE },
  { tool: 'focus_zone', label: 'Focus Zone', requiredPoints: REQUIRED_POINTS_TWO },
]);

const HUD_COLOR_SWATCHES: readonly { readonly hex: string; readonly label: string }[] =
  Object.freeze([
    { hex: '#fbbf24', label: 'Ambra HUD' },
    { hex: '#38bdf8', label: 'Ciano Biomec' },
    { hex: '#22c55e', label: 'Verde Valido' },
    { hex: '#ef4444', label: 'Rosso Rischio' },
    { hex: '#f8fafc', label: 'Bianco Neutro' },
  ]);

export interface VectorTelestratorOverlayProps {
  readonly exerciseId?: string;
  readonly exerciseName?: string;
  readonly streamSrc?: string;
  readonly streamId?: string;
  readonly clubId?: string;
  readonly poster?: string;
  readonly isMobileOrTablet?: boolean;
  readonly onTelestratorStrokeAdd?: (annotation: TelestratorAnnotationItem) => void;
}

/**
 * Restituisce il numero di vertici richiesti dallo strumento telestrator selezionato.
 *
 * @param tool - Tipo strumento vettoriale (`line`, `arrow`, `angle`, `focus_zone`)
 * @returns Numero di punti richiesti per chiudere la forma
 */
function getRequiredPointsForTool(tool: TelestratorToolType): number {
  return tool === 'angle' ? REQUIRED_POINTS_ANGLE : REQUIRED_POINTS_TWO;
}

/**
 * Formatta un timestamp video in secondi con 2 decimali sicuri.
 *
 * @param timeSec - Timestamp in secondi
 * @returns Stringa formattata (es. `1.25 s`)
 */
function formatTimestampSec(timeSec: number): string {
  const safe = Number.isFinite(timeSec) && timeSec >= 0 ? timeSec : 0;
  return `${safe.toFixed(TIME_FORMAT_DECIMALS)} s`;
}

/**
 * Overlay Telestrator Vettoriale Non Distruttivo integrato con `VideoTimelineCanvas`
 * e salvataggio JSON separato dai fotogrammi video su Silo 2 Club Bunker (Tier 3).
 *
 * @param props - Configurazione stream, esercizio, club e callback aggiunta tratto
 * @returns Workspace completo video player + toolbar vettoriale + gestione JSON Silo 2
 */
export const VectorTelestratorOverlay: React.FC<VectorTelestratorOverlayProps> = ({
  exerciseId = DEFAULT_TELESTRATOR_EXERCISE_ID,
  exerciseName = DEFAULT_TELESTRATOR_EXERCISE_NAME,
  streamSrc = DEFAULT_TELESTRATOR_STREAM_SRC,
  streamId = DEFAULT_TELESTRATOR_STREAM_ID,
  clubId,
  poster,
  isMobileOrTablet = false,
  onTelestratorStrokeAdd,
}) => {
  const { tier, role, isTier3 } = useTier();
  const { selectedTeam, selectedAthlete } = useAthleteContext();

  const resolvedClubId = clubId ?? selectedTeam?.clubCode ?? DEFAULT_TELESTRATOR_CLUB_ID;
  const resolvedUserId = selectedAthlete ? `staff_${selectedAthlete.id}` : 'staff_elite_01';

  const drawPadRef = useRef<HTMLDivElement | null>(null);

  const [activeTool, setActiveTool] = useState<TelestratorToolType>('arrow');
  const [activeColor, setActiveColor] = useState<string>(HUD_COLOR_SWATCHES[0].hex);
  const [annotationLabel, setAnnotationLabel] = useState<string>('');
  const [isDrawModeActive, setIsDrawModeActive] = useState<boolean>(false);
  const [filterByTimestamp, setFilterByTimestamp] = useState<boolean>(false);
  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);

  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [pendingPoints, setPendingPoints] = useState<readonly NormalizedPoint2D[]>([]);
  const [goniometerLivePoints, setGoniometerLivePoints] = useState<readonly NormalizedPoint2D[]>([]);
  const [goniometerLiveAngle, setGoniometerLiveAngle] = useState<number | null>(null);

  const [annotations, setAnnotations] = useState<readonly TelestratorAnnotationItem[]>([]);
  const [jsonBuffer, setJsonBuffer] = useState<string>('');
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isTier3) {
      return;
    }
    let active = true;
    eliteClubCollabClient
      .loadTelestratorDocument({
        tier,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: resolvedClubId,
        exerciseId,
        streamId,
      })
      .then((res) => {
        if (active && res.data.annotations.length > 0) {
          setAnnotations(res.data.annotations);
        }
      })
      .catch(() => {
        // Stato iniziale vuoto gia pronto
      });

    return () => {
      active = false;
    };
  }, [isTier3, tier, resolvedClubId, exerciseId, streamId]);

  const currentDocument = useMemo<TelestratorAnnotationDocument>(
    () => ({
      documentId: `tel_${exerciseId}_${streamId}`,
      exerciseId,
      streamId,
      clubId: resolvedClubId,
      siloPartition: 'silo2_club_bunker',
      separateFromVideoFrames: true,
      schemaVersion: TELESTRATOR_SCHEMA_VERSION,
      annotations,
      updatedAtIso: new Date().toISOString(),
    }),
    [exerciseId, streamId, resolvedClubId, annotations]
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
        label: ann.label ?? `${ann.tool.toUpperCase()} #${idx + 1}`,
        side: 'N',
      })),
    [annotations]
  );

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
          ? `Annotazione ANGLE (${measuredAngleDeg.toFixed(ANGLE_FORMAT_DECIMALS)} deg) ancorata a ${formatTimestampSec(targetTime)}.`
          : `Annotazione ${tool.toUpperCase()} ancorata a ${formatTimestampSec(targetTime)}.`
      );
    },
    [
      currentTimeSec,
      annotations.length,
      activeColor,
      annotationLabel,
      role,
      onTelestratorStrokeAdd,
    ]
  );

  const handleDrawPadPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!isDrawModeActive || !drawPadRef.current) {
      return;
    }
    const rect = drawPadRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const normX = Math.min(MAX_NORM, Math.max(MIN_NORM, (event.clientX - rect.left) / rect.width));
    const normY = Math.min(MAX_NORM, Math.max(MIN_NORM, (event.clientY - rect.top) / rect.height));
    const nextPoints = [...pendingPoints, { x: normX, y: normY }];
    const required = getRequiredPointsForTool(activeTool);

    if (nextPoints.length >= required) {
      commitNewAnnotation(activeTool, nextPoints);
    } else {
      setPendingPoints(nextPoints);
    }
  };

  const handleCaptureGoniometerAngle = (): void => {
    if (goniometerLivePoints.length < REQUIRED_POINTS_ANGLE) {
      setErrorMessage('Posizionare prima 3 punti con lo strumento ANGLE sul player.');
      return;
    }
    setErrorMessage(null);
    commitNewAnnotation('angle', goniometerLivePoints);
  };

  const handleUndo = (): void => {
    if (pendingPoints.length > 0) {
      setPendingPoints((prev) => prev.slice(0, -1));
      return;
    }
    setAnnotations((prev) => prev.slice(0, -1));
    setStatusMessage('Ultima annotazione vettoriale rimossa (Undo).');
  };

  const handleClear = (): void => {
    setPendingPoints([]);
    setAnnotations([]);
    setStatusMessage('Layer vettoriale svuotato; fotogrammi video intatti.');
  };

  const handleJumpToTimestamp = (timestampSec: number): void => {
    setCurrentTimeSec(Math.max(0, timestampSec));
    setFilterByTimestamp(true);
    setStatusMessage(`Focus ancorato al timestamp ${formatTimestampSec(timestampSec)}.`);
  };

  const handleSaveSilo2 = async (): Promise<void> => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    try {
      const response = await eliteClubCollabClient.saveTelestratorDocument({
        tier,
        siloPartition: SILO2_CLUB_BUNKER,
        document: currentDocument,
        userId: resolvedUserId,
        simulateOffline,
      });
      setStatusMessage(
        response.data.queuedOffline
          ? `Documento telestrator accodato offline su SyncQueue Silo 2 (tx ${response.data.queueTransactionId ?? 'n/d'}).`
          : `Documento telestrator salvato su ${SILO2_CLUB_BUNKER} (${response.data.document.annotations.length} annotazioni, separateFromVideoFrames: true).`
      );
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore salvataggio telestrator su Silo 2.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportJson = (): void => {
    setErrorMessage(null);
    try {
      const serialized = serializeTelestratorDocument(currentDocument);
      setJsonBuffer(serialized);
      setStatusMessage(
        'JSON vettoriale esportato con separateFromVideoFrames: true (zero alterazione fotogrammi).'
      );
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Impossibile serializzare il documento telestrator.'
      );
    }
  };

  const handleImportJson = (): void => {
    setErrorMessage(null);
    if (!jsonBuffer.trim()) {
      setErrorMessage('Incollare prima un payload JSON telestrator valido nell area sottostante.');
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
        isApiGatewayError(err) ? err.message : 'JSON telestrator non valido o coordinate fuori [0..1].'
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

  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      title="Vector Telestrator Non Distruttivo (Silo 2)"
      description="Annotazione vettoriale frame-anchored (line, arrow, angle, focus_zone) separata dai fotogrammi video riservata a Tier 3 Elite Bunker."
    >
      <section
        aria-label="Vector Telestrator Overlay Non Distruttivo"
        style={{
          background: '#0b0e14',
          border: '1px solid #1f293d',
          borderRadius: '0.75rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
          color: '#f8fafc',
        }}
      >
        {/* Header & Info Non Distruttiva */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.65rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, textTransform: 'uppercase' }}>
              Vector Telestrator Overlay (Silo 2)
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
              {exerciseName} | Stream: <code>{streamId}</code> | Frame: <strong>{currentFrame}</strong> | Timestamp: <strong>{formatTimestampSec(currentTimeSec)}</strong>
            </p>
          </div>

          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.25rem 0.6rem',
              borderRadius: '4px',
              background: 'rgba(56, 189, 248, 0.14)',
              color: '#7dd3fc',
              border: '1px solid rgba(56, 189, 248, 0.35)',
            }}
          >
            separateFromVideoFrames: true | Coordinate [0..1]
          </span>
        </header>

        {/* Toolbar Vettoriale Superiore */}
        <div
          role="toolbar"
          aria-label="Strumenti Telestrator Vettoriale"
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.5rem',
            padding: '0.75rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.55rem',
          }}
        >
          {TELESTRATOR_TOOL_OPTIONS.map((item) => {
            const active = activeTool === item.tool;
            return (
              <button
                key={item.tool}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setActiveTool(item.tool);
                  setPendingPoints([]);
                }}
                style={{
                  minHeight: MIN_TELESTRATOR_TOUCH_PX,
                  padding: '0.4rem 0.85rem',
                  borderRadius: '0.5rem',
                  border: active ? '1px solid #fbbf24' : '1px solid #334155',
                  background: active ? 'rgba(251, 191, 36, 0.18)' : '#080c16',
                  color: active ? '#fbbf24' : '#cbd5e1',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {item.label}
              </button>
            );
          })}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginLeft: '0.25rem' }}>
            {HUD_COLOR_SWATCHES.map((swatch) => {
              const selected = activeColor === swatch.hex;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  aria-label={`Colore HUD ${swatch.label}`}
                  aria-pressed={selected}
                  onClick={() => setActiveColor(swatch.hex)}
                  style={{
                    minWidth: MIN_TELESTRATOR_TOUCH_PX,
                    minHeight: MIN_TELESTRATOR_TOUCH_PX,
                    borderRadius: '0.5rem',
                    border: selected ? '2px solid #f8fafc' : '1px solid #334155',
                    background: '#080c16',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      backgroundColor: swatch.hex,
                    }}
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={isDrawModeActive}
            onClick={() => {
              setIsDrawModeActive((prev) => !prev);
              setPendingPoints([]);
            }}
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              padding: '0.4rem 0.9rem',
              borderRadius: '0.5rem',
              border: isDrawModeActive ? '1px solid #22c55e' : '1px solid #38bdf8',
              background: isDrawModeActive
                ? 'rgba(34, 197, 94, 0.2)'
                : 'rgba(56, 189, 248, 0.14)',
              color: isDrawModeActive ? '#86efac' : '#7dd3fc',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {isDrawModeActive
              ? `Disegno Attivo (${pendingPoints.length}/${getRequiredPointsForTool(activeTool)} pt)`
              : 'Attiva Disegno su Frame'}
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={annotations.length === 0 && pendingPoints.length === 0}
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              padding: '0.4rem 0.8rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#f8fafc',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Undo
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={annotations.length === 0 && pendingPoints.length === 0}
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              padding: '0.4rem 0.8rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              background: '#1e293b',
              color: '#fca5a5',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Clear
          </button>
        </div>

        {/* Input etichetta opzionale + Cattura da Goniometro + Filtro Timestamp */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.65rem',
          }}
        >
          <input
            type="text"
            aria-label="Etichetta tecnica annotazione"
            value={annotationLabel}
            onChange={(e) => setAnnotationLabel(e.target.value)}
            placeholder="Etichetta opzionale (es. Valgo ginocchio sx)"
            style={{
              flex: '1 1 220px',
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              background: '#080c16',
              color: '#f8fafc',
              border: '1px solid #334155',
              borderRadius: '0.5rem',
              padding: '0 0.75rem',
              fontSize: '0.8rem',
            }}
          />

          <button
            type="button"
            disabled={goniometerLivePoints.length < REQUIRED_POINTS_ANGLE}
            onClick={handleCaptureGoniometerAngle}
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              padding: '0.4rem 0.85rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              background: '#1e293b',
              color: goniometerLiveAngle !== null ? '#fbbf24' : '#94a3b8',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: goniometerLivePoints.length >= REQUIRED_POINTS_ANGLE ? 'pointer' : 'not-allowed',
            }}
          >
            {goniometerLiveAngle !== null
              ? `Salva Angolo Goniometro (${goniometerLiveAngle.toFixed(ANGLE_FORMAT_DECIMALS)} deg)`
              : 'Cattura Goniometro 3-Pt'}
          </button>

          <label
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontSize: '0.78rem',
              color: '#cbd5e1',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={filterByTimestamp}
              onChange={(e) => setFilterByTimestamp(e.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            <span>Mostra solo annotazioni vicine al frame attivo</span>
          </label>
        </div>

        {/* Viewport VideoTimelineCanvas + Layer Interattivo Cattura Punti Disegno */}
        <div style={{ position: 'relative' }}>
          <VideoTimelineCanvas
            src={streamSrc}
            poster={poster}
            showSplitToggle={true}
            showGoniometerToggle={true}
            showFilmstrip={true}
            filmstripFrameCount={
              isMobileOrTablet ? MOBILE_FILMSTRIP_FRAMES : DESKTOP_FILMSTRIP_FRAMES
            }
            telestratorStrokes={canvasStrokes}
            eventMarkers={eventMarkers}
            watermarkText={`${resolvedClubId} | SILO 2 TELESTRATOR | ${streamId}`}
            onFrameChange={handleFrameChange}
            onAngleChange={handleAngleChange}
          />

          {isDrawModeActive && (
            <div
              ref={drawPadRef}
              role="application"
              aria-label="Superficie interattiva disegno vettoriale"
              onPointerDown={handleDrawPadPointerDown}
              style={{
                position: 'absolute',
                top: 12,
                left: 12,
                right: 12,
                aspectRatio: '16 / 9',
                cursor: 'crosshair',
                zIndex: 5,
                borderRadius: 14,
                border: '2px dashed rgba(251, 191, 36, 0.7)',
                background: 'rgba(2, 4, 8, 0.12)',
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
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    backgroundColor: activeColor,
                    border: '2px solid #020408',
                    pointerEvents: 'none',
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Elenco Annotazioni Ancorate al Timestamp */}
        <div
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.5rem',
            padding: '0.8rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <strong style={{ fontSize: '0.82rem', color: '#f8fafc' }}>
            Annotazioni Vettoriali Ancorate ({annotations.length})
          </strong>
          {annotations.length === 0 ? (
            <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
              Nessuna annotazione registrata. Attiva "Disegno su Frame" o importa un JSON vettoriale.
            </span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {annotations.map((ann) => (
                <div
                  key={ann.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    background: '#080c16',
                    border: '1px solid #1f293d',
                    borderRadius: '0.375rem',
                    padding: '0.5rem 0.7rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: '50%',
                        backgroundColor: ann.color,
                        display: 'inline-block',
                      }}
                    />
                    <strong style={{ fontSize: '0.78rem', color: '#f8fafc' }}>
                      {ann.tool.toUpperCase()}
                    </strong>
                    <span style={{ fontSize: '0.76rem', fontFamily: 'monospace', color: '#fbbf24' }}>
                      @ {formatTimestampSec(ann.timestampSec)}
                    </span>
                    {ann.measuredAngleDeg !== undefined && (
                      <span style={{ fontSize: '0.76rem', color: '#7dd3fc' }}>
                        {ann.measuredAngleDeg.toFixed(ANGLE_FORMAT_DECIMALS)} deg
                      </span>
                    )}
                    {ann.label && (
                      <span style={{ fontSize: '0.76rem', color: '#cbd5e1' }}>{ann.label}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleJumpToTimestamp(ann.timestampSec)}
                    style={{
                      minHeight: MIN_TELESTRATOR_TOUCH_PX,
                      padding: '0.35rem 0.75rem',
                      borderRadius: '0.375rem',
                      border: '1px solid #334155',
                      background: '#1e293b',
                      color: '#f8fafc',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Vai al Timestamp
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Salvataggio Silo 2 & Export/Import JSON Separato */}
        <div
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.5rem',
            padding: '0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <label
              style={{
                minHeight: MIN_TELESTRATOR_TOUCH_PX,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontSize: '0.78rem',
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={simulateOffline}
                onChange={(e) => setSimulateOffline(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <span>Simula offline (accoda JSON su SyncQueue Silo 2)</span>
            </label>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleExportJson}
                style={{
                  minHeight: MIN_TELESTRATOR_TOUCH_PX,
                  padding: '0.4rem 0.85rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #334155',
                  background: '#1e293b',
                  color: '#f8fafc',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Esporta JSON Vettoriale
              </button>
              <button
                type="button"
                onClick={handleImportJson}
                style={{
                  minHeight: MIN_TELESTRATOR_TOUCH_PX,
                  padding: '0.4rem 0.85rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #38bdf8',
                  background: 'rgba(56, 189, 248, 0.14)',
                  color: '#7dd3fc',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Importa JSON Vettoriale
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSaveSilo2()}
                style={{
                  minHeight: MIN_TELESTRATOR_TOUCH_PX,
                  padding: '0.4rem 1rem',
                  borderRadius: '0.5rem',
                  border: 'none',
                  background: '#fbbf24',
                  color: '#0b0e14',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: isBusy ? 'wait' : 'pointer',
                }}
              >
                Salva su Silo 2
              </button>
            </div>
          </div>

          <textarea
            aria-label="Payload JSON Telestrator separato dai fotogrammi video"
            rows={4}
            value={jsonBuffer}
            onChange={(e) => setJsonBuffer(e.target.value)}
            placeholder="JSON vettoriale separato dai fotogrammi video (separateFromVideoFrames: true)..."
            style={{
              background: '#080c16',
              color: '#cbd5e1',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              padding: '0.55rem 0.7rem',
              fontFamily: 'monospace',
              fontSize: '0.74rem',
              resize: 'vertical',
            }}
          />
        </div>

        {statusMessage && (
          <div
            role="status"
            style={{
              background: 'rgba(34, 197, 94, 0.14)',
              border: '1px solid rgba(34, 197, 94, 0.4)',
              color: '#86efac',
              borderRadius: '0.5rem',
              padding: '0.65rem 0.85rem',
              fontSize: '0.8rem',
            }}
          >
            {statusMessage}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            style={{
              background: 'rgba(239, 68, 68, 0.14)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              color: '#fca5a5',
              borderRadius: '0.5rem',
              padding: '0.65rem 0.85rem',
              fontSize: '0.8rem',
            }}
          >
            {errorMessage}
          </div>
        )}
      </section>
    </FeatureGate>
  );
};

export default VectorTelestratorOverlay;
