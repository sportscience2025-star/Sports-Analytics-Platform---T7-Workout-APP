/**
 * src/features/analysis/LiveCameraCorrectionView.tsx
 * Scopo: Facade principale della workstation Live Camera AI 70% & Wearable T7 per Tier 2 Pro (FLOW-4B #10).
 * Usato da: `AnalysisView.tsx`, `src/features/analysis/index.ts`, `tests/live-camera-t7-ble-task025.test.ts`.
 * Dipende da: `OneToOneAnalysisShareModal`, `T7WearableSyncPanel`, `live-camera/`.
 */

import React from 'react';
import { OneToOneAnalysisShareModal } from './OneToOneAnalysisShareModal';
import { T7WearableSyncPanel } from './T7WearableSyncPanel';
import {
  BiomechanicalFeedbackAside,
  EXERCISE_OPTIONS,
  LiveCameraViewport,
  MIN_TOUCH_TARGET_PX,
  buildLiveCameraConstraints,
  useLiveCameraPipeline,
} from './live-camera';

export { buildLiveCameraConstraints };

/**
 * Workstation Live Camera AI 70% & T7 BLE per Data Analisi Tier 2 Pro (`FLOW-4B #10`).
 *
 * @returns Elemento React con stream live, Worker pose 2D, salvataggio Silo 1 Pro e condivisione 1:1
 */
export function LiveCameraCorrectionView(): React.ReactElement {
  const {
    viewportRef,
    videoRef,
    overlayCanvasRef,
    exerciseName,
    setExerciseName,
    facingMode,
    toggleFacingMode,
    cameraMode,
    activeFps,
    cameraError,
    landmarks,
    aiEvaluation,
    isEvaluatingAi,
    saveError,
    isShareModalOpen,
    setIsShareModalOpen,
    stopLivePipeline,
    handleStartLiveCamera,
    handleStartSimulatedPoseWorker,
    handleEvaluateAndSaveSession,
  } = useLiveCameraPipeline();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Sezione 1: Live Camera AI 70% + Overlay Scheletrico + Salvataggio Silo 1 Pro */}
      <section
        aria-label="Fotocamera dal vivo e sensori T7"
        style={{
          backgroundColor: '#111827',
          border: '1px solid #1f293d',
          borderRadius: '0.85rem',
          padding: '1.15rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          color: '#f8fafc',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.55rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(56, 189, 248, 0.14)',
                  color: '#38bdf8',
                }}
              >
                Fotocamera dal vivo
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  color: '#34d399',
                }}
              >
                Sessione privata separata dal catalogo esercizi
              </span>
            </div>
            <h3 style={{ margin: '0.3rem 0 0', fontSize: '1.15rem', color: '#f8fafc' }}>
              Fotocamera dal vivo e sensori T7
            </h3>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label="Esercizio da analizzare con la fotocamera"
              value={exerciseName}
              onChange={(e) => setExerciseName(e.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0 0.75rem',
                borderRadius: '0.55rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.82rem',
                fontWeight: 600,
              }}
            >
              {EXERCISE_OPTIONS.map((ex) => (
                <option key={ex.value} value={ex.value}>
                  {ex.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleFacingMode}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0 0.85rem',
                borderRadius: '0.55rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#cbd5e1',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {facingMode === 'environment' ? 'Camera Posteriore' : 'Camera Frontale'}
            </button>
          </div>
        </div>

        {/* Griglia Viewport Live + Pannello Correzioni AI 70% */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
            gap: '1rem',
            alignItems: 'start',
          }}
        >
          <LiveCameraViewport
            viewportRef={viewportRef}
            videoRef={videoRef}
            overlayCanvasRef={overlayCanvasRef}
            cameraMode={cameraMode}
            activeFps={activeFps}
            landmarks={landmarks}
            isEvaluatingAi={isEvaluatingAi}
            cameraError={cameraError}
            onStartLiveCamera={handleStartLiveCamera}
            onStartSimulatedPoseWorker={handleStartSimulatedPoseWorker}
            onStopLivePipeline={stopLivePipeline}
            onEvaluateAndSaveSession={handleEvaluateAndSaveSession}
          />

          <BiomechanicalFeedbackAside
            aiEvaluation={aiEvaluation}
            saveError={saveError}
            onOpenShareModal={() => setIsShareModalOpen(true)}
          />
        </div>
      </section>

      {/* Sezione 2: Wearable Proprietari T7 & Analisi Sommaria Lattato */}
      <T7WearableSyncPanel />

      {aiEvaluation ? (
        <OneToOneAnalysisShareModal
          isOpen={isShareModalOpen}
          analysisSessionId={aiEvaluation.analysisSessionId}
          exerciseName={exerciseName}
          onClose={() => setIsShareModalOpen(false)}
        />
      ) : null}
    </div>
  );
}

export default LiveCameraCorrectionView;
