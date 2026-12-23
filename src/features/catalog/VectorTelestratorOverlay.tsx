/**
 * src/features/catalog/VectorTelestratorOverlay.tsx
 * Scopo: Facade sottile del layer Telestrator Vettoriale Non Distruttivo su `VideoTimelineCanvas`
 *        (strumenti line/arrow/angle/focus_zone, salvataggio JSON separato dai fotogrammi video).
 * Usato da: src/features/catalog/index.ts, src/features/catalog/EliteVideoFeaSuiteView.tsx,
 *           tests/club-collab-telestrator.test.ts.
 * Dipende da: React, FeatureGate, VideoTimelineCanvas, ui-state-utils.ts, telestrator/.
 */

import React from 'react';
import { TIER_LEVEL_ELITE } from '../../types/tier';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_DARK_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import { VideoTimelineCanvas } from '../../components/media/VideoTimelineCanvas';
import type { TelestratorAnnotationItem } from '../../services/api/elite-club-collab-client';
import {
  BUNKER_BLOCKED_ROLES,
  DEFAULT_STROKE_WIDTH_PX,
  DEFAULT_TELESTRATOR_CLUB_ID,
  DEFAULT_TELESTRATOR_EXERCISE_ID,
  DEFAULT_TELESTRATOR_EXERCISE_NAME,
  DEFAULT_TELESTRATOR_STREAM_ID,
  DEFAULT_TELESTRATOR_STREAM_SRC,
  DESKTOP_FILMSTRIP_FRAMES,
  MIN_TELESTRATOR_TOUCH_PX,
  MOBILE_FILMSTRIP_FRAMES,
  TelestratorAnnotationsList,
  TelestratorDrawPad,
  TelestratorJsonPanel,
  TelestratorToolbar,
  formatTimestampSec,
  useTelestratorController,
} from './telestrator';

export {
  MIN_TELESTRATOR_TOUCH_PX,
  DEFAULT_TELESTRATOR_STREAM_SRC,
  DEFAULT_TELESTRATOR_STREAM_ID,
  DEFAULT_TELESTRATOR_EXERCISE_ID,
  DEFAULT_TELESTRATOR_EXERCISE_NAME,
  DEFAULT_TELESTRATOR_CLUB_ID,
  DEFAULT_STROKE_WIDTH_PX,
};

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
 * Overlay Telestrator Vettoriale Non Distruttivo integrato con `VideoTimelineCanvas`
 * e salvataggio JSON separato dai fotogrammi video sul server protetto (piano Elite).
 *
 * @param props - Configurazione stream, esercizio, club e callback aggiunta tratto
 * @returns Workspace completo video player, toolbar vettoriale e gestione JSON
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
  const ctrl = useTelestratorController({ exerciseId, streamId, clubId, onTelestratorStrokeAdd });

  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      blockedRoles={BUNKER_BLOCKED_ROLES}
      title="Annotazioni video"
      description="Annotazione vettoriale ancorata al fotogramma (linea, freccia, angolo, area focus) separata dai fotogrammi video, riservata allo staff autorizzato del piano Elite."
    >
      <section
        aria-label="Annotazioni video non distruttive"
        style={{ background: SURFACE_DARK_BG, border: `1px solid ${SURFACE_BORDER_SUBTLE}`, borderRadius: '0.75rem', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem', color: TEXT_PRIMARY_CONTRAST }}
      >
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, textTransform: 'uppercase', color: TEXT_PRIMARY_CONTRAST }}>Annotazioni video</h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              {exerciseName} | Fotogramma: <strong>{ctrl.currentFrame}</strong> | Timestamp: <strong>{formatTimestampSec(ctrl.currentTimeSec)}</strong>
            </p>
          </div>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.25rem 0.6rem', borderRadius: '4px', background: INFO_SURFACE_BG, color: INFO_TEXT_SAFE, border: `1px solid ${INFO_BORDER_COLOR}` }}>
            Livello vettoriale non distruttivo
          </span>
        </header>

        <TelestratorToolbar
          activeTool={ctrl.activeTool}
          activeColor={ctrl.activeColor}
          canDrawOnCanvas={ctrl.canDrawOnCanvas}
          isDrawModeActive={ctrl.isDrawModeActive}
          pendingPointsCount={ctrl.pendingPoints.length}
          annotationsCount={ctrl.annotations.length}
          annotationLabel={ctrl.annotationLabel}
          goniometerLivePointsCount={ctrl.goniometerLivePoints.length}
          goniometerLiveAngle={ctrl.goniometerLiveAngle}
          filterByTimestamp={ctrl.filterByTimestamp}
          onSelectTool={ctrl.handleSelectTool}
          onSelectColor={ctrl.setActiveColor}
          onToggleDrawMode={ctrl.handleToggleDrawMode}
          onUndo={ctrl.handleUndo}
          onClear={ctrl.handleClear}
          onAnnotationLabelChange={ctrl.setAnnotationLabel}
          onCaptureGoniometerAngle={ctrl.handleCaptureGoniometerAngle}
          onFilterByTimestampChange={ctrl.setFilterByTimestamp}
        />

        <div style={{ position: 'relative' }}>
          <VideoTimelineCanvas
            src={streamSrc}
            poster={poster}
            seekRequest={ctrl.seekRequest}
            showSplitToggle={true}
            showGoniometerToggle={true}
            showFilmstrip={true}
            filmstripFrameCount={isMobileOrTablet ? MOBILE_FILMSTRIP_FRAMES : DESKTOP_FILMSTRIP_FRAMES}
            telestratorStrokes={ctrl.canvasStrokes}
            eventMarkers={ctrl.eventMarkers}
            watermarkText={`${ctrl.resolvedClubId} | ANNOTAZIONI VIDEO`}
            onFrameChange={ctrl.handleFrameChange}
            onAngleChange={ctrl.handleAngleChange}
          />
          <TelestratorDrawPad
            drawPadRef={ctrl.drawPadRef}
            canDrawOnCanvas={ctrl.canDrawOnCanvas}
            activeColor={ctrl.activeColor}
            pendingPoints={ctrl.pendingPoints}
            onPointerDown={ctrl.handleDrawPadPointerDown}
          />
        </div>

        <TelestratorAnnotationsList annotations={ctrl.annotations} onJumpToTimestamp={ctrl.handleJumpToTimestamp} />

        <TelestratorJsonPanel
          simulateOffline={ctrl.simulateOffline}
          isBusy={ctrl.isBusy}
          jsonBuffer={ctrl.jsonBuffer}
          onSimulateOfflineChange={ctrl.setSimulateOffline}
          onExportJson={ctrl.handleExportJson}
          onImportJson={ctrl.handleImportJson}
          onSave={() => void ctrl.handleSaveSilo2()}
          onJsonBufferChange={ctrl.setJsonBuffer}
        />

        {ctrl.statusMessage && (
          <div role="status" style={{ background: SUCCESS_SURFACE_BG, border: `1px solid ${SUCCESS_BORDER_COLOR}`, color: SUCCESS_TEXT_SAFE, borderRadius: '0.5rem', padding: '0.65rem 0.85rem', fontSize: '0.8rem' }}>
            {ctrl.statusMessage}
          </div>
        )}
        {ctrl.errorMessage && (
          <div role="alert" style={{ background: ERROR_SURFACE_BG, border: `1px solid ${ERROR_BORDER_COLOR}`, color: ERROR_TEXT_SAFE, borderRadius: '0.5rem', padding: '0.65rem 0.85rem', fontSize: '0.8rem' }}>
            {ctrl.errorMessage}
          </div>
        )}
      </section>
    </FeatureGate>
  );
};

export default VectorTelestratorOverlay;
