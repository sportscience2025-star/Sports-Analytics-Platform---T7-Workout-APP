/**
 * src/features/analysis/DeterministGoniometerView.tsx
 * Scopo: Facade principale della workstation goniometrica deterministica 2D per Data Analisi Tier 1 (FLOW-4A #04).
 * Usato da: `AnalysisView.tsx`, `src/features/analysis/index.ts`, `tests/goniometer-task024.test.ts`.
 * Dipende da: `VideoTimelineCanvas`, `useVideoFrameStepper`, `JointAngleReadoutCard`, `goniometer/`.
 */

import React from 'react';
import { VideoTimelineCanvas } from '../../components/media/VideoTimelineCanvas';
import { DEFAULT_VIDEO_FPS } from '../../hooks/useVideoFrameStepper';
import { JointAngleReadoutCard } from './JointAngleReadoutCard';
import {
  GoniometerControlBar,
  GoniometerEmptyViewport,
  StaticImageViewport,
  useGoniometerSession,
} from './goniometer';

/**
 * Vista principale di Goniometria Deterministica 2D per Tier 1 Consumer (e disponibile come sub-tab nei Tier superiori).
 *
 * @returns Elemento React con caricamento media locale, player/canvas 2D, selettore articolazione e readout
 */
export function DeterministGoniometerView(): React.ReactElement {
  const {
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
  } = useGoniometerSession();

  return (
    <section
      aria-label="Goniometro video"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.15rem',
      }}
    >
      <GoniometerControlBar
        selectedJoint={selectedJoint}
        convention={convention}
        fileInputRef={fileInputRef}
        onSelectJoint={handleSelectJoint}
        onSelectConvention={setConvention}
        onFileChange={handleFileChange}
        onLoadReferenceFrame={handleLoadReferenceFrame}
      />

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
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {!mediaSource ? (
            <GoniometerEmptyViewport
              onSelectFile={() => fileInputRef.current?.click()}
              onLoadReferenceFrame={handleLoadReferenceFrame}
            />
          ) : mediaSource.kind === 'video' ? (
            <VideoTimelineCanvas
              key={mediaSource.url || 'goniometer-video'}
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
            <StaticImageViewport
              mediaSource={mediaSource}
              selectedJoint={selectedJoint}
              jointMeta={jointMeta}
              imageDims={imageDims}
              imagePoints={imagePoints}
              angleResult={angleResult}
              onImageDimsChange={setImageDims}
              onImagePointsChange={setImagePoints}
            />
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
