/**
 * src/features/analysis/live-camera/LiveCameraViewport.tsx
 * Scopo: Viewport 16:9 con stream video WebRTC, canvas overlay scheletrico 2D, badge HUD e controlli acquisizione.
 * Usato da: `LiveCameraCorrectionView.tsx`.
 * Dipende da: `pro-analysis-client`, `live-camera-constants.ts`.
 */

import React from 'react';
import type { PoseLandmark2D } from '../../../services/api/pro-analysis-client';
import { MIN_TOUCH_TARGET_PX, type CameraMode } from './live-camera-constants';

export interface LiveCameraViewportProps {
  readonly viewportRef: React.RefObject<HTMLDivElement>;
  readonly videoRef: React.RefObject<HTMLVideoElement>;
  readonly overlayCanvasRef: React.RefObject<HTMLCanvasElement>;
  readonly cameraMode: CameraMode;
  readonly activeFps: number;
  readonly landmarks: readonly PoseLandmark2D[];
  readonly isEvaluatingAi: boolean;
  readonly cameraError: string | null;
  readonly onStartLiveCamera: () => Promise<void>;
  readonly onStartSimulatedPoseWorker: () => void;
  readonly onStopLivePipeline: () => void;
  readonly onEvaluateAndSaveSession: () => Promise<void>;
}

/**
 * Colonna sinistra della workstation Live Camera con viewport video/canvas e barra comandi.
 *
 * @param props Ref DOM, stato fotocamera/landmark e callback di controllo
 * @returns Elemento React viewport live
 */
export function LiveCameraViewport({
  viewportRef,
  videoRef,
  overlayCanvasRef,
  cameraMode,
  activeFps,
  landmarks,
  isEvaluatingAi,
  cameraError,
  onStartLiveCamera,
  onStartSimulatedPoseWorker,
  onStopLivePipeline,
  onEvaluateAndSaveSession,
}: LiveCameraViewportProps): React.ReactElement {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div
        ref={viewportRef}
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          backgroundColor: '#020408',
          borderRadius: '14px',
          border: cameraMode !== 'idle' ? '1.5px solid #38bdf8' : '1.5px dashed #334155',
          overflow: 'hidden',
        }}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: cameraMode === 'webrtc' ? 'block' : 'none',
          }}
        />
        <canvas
          ref={overlayCanvasRef}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        />

        {cameraMode === 'idle' ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              padding: '1.25rem',
              gap: '0.6rem',
            }}
          >
            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase' }}>
              Elaborazione locale · Nessun video inviato all&apos;esterno
            </span>
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#94a3b8', maxWidth: '380px' }}>
              Avvia la fotocamera dal vivo oppure prova l&apos;anteprima simulata del movimento per
              rilevare i punti articolari principali e ricevere suggerimenti tecnici immediati.
            </p>
          </div>
        ) : (
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: 12,
              right: 12,
              display: 'flex',
              justifyContent: 'space-between',
              pointerEvents: 'none',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                padding: '4px 9px',
                borderRadius: '999px',
                backgroundColor: 'rgba(11, 14, 20, 0.85)',
                color: cameraMode === 'worker_sim' ? '#fbbf24' : '#34d399',
                fontSize: '0.72rem',
                fontWeight: 700,
              }}
            >
              {cameraMode === 'worker_sim'
                ? 'Anteprima simulata attiva (senza fotocamera reale)'
                : 'Rilevamento movimento dal vivo attivo'}
            </span>
            <span
              style={{
                padding: '4px 9px',
                borderRadius: '999px',
                backgroundColor: 'rgba(11, 14, 20, 0.85)',
                color: '#f8fafc',
                fontSize: '0.72rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {`${activeFps} FPS · ${landmarks.length} punti`}
            </span>
          </div>
        )}
      </div>

      {cameraMode === 'worker_sim' ? (
        <div
          role="status"
          style={{
            backgroundColor: 'rgba(251, 191, 36, 0.12)',
            border: '1px solid rgba(251, 191, 36, 0.4)',
            borderRadius: '0.6rem',
            padding: '0.65rem 0.85rem',
            fontSize: '0.78rem',
            color: '#fde68a',
          }}
        >
          Stai visualizzando una simulazione dimostrativa del movimento, non una ripresa reale da fotocamera.
        </div>
      ) : null}

      {/* Controlli Avvio Camera / Stop / Salva in Data Analysis */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
        {cameraMode === 'idle' ? (
          <>
            <button
              type="button"
              onClick={() => {
                void onStartLiveCamera();
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0 1rem',
                borderRadius: '0.55rem',
                border: 'none',
                backgroundColor: '#38bdf8',
                color: '#0b0e14',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Avvia fotocamera dal vivo
            </button>
            <button
              type="button"
              onClick={onStartSimulatedPoseWorker}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0 0.95rem',
                borderRadius: '0.55rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Avvia anteprima simulata
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onStopLivePipeline}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              boxSizing: 'border-box',
              padding: '0 1rem',
              borderRadius: '0.55rem',
              border: '1px solid rgba(244, 63, 94, 0.4)',
              backgroundColor: 'rgba(244, 63, 94, 0.14)',
              color: '#fda4af',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Ferma ripresa
          </button>
        )}

        <button
          type="button"
          disabled={isEvaluatingAi}
          onClick={() => {
            void onEvaluateAndSaveSession();
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            boxSizing: 'border-box',
            padding: '0 1rem',
            borderRadius: '0.55rem',
            border: 'none',
            backgroundColor: '#fbbf24',
            color: '#0b0e14',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: isEvaluatingAi ? 'wait' : 'pointer',
          }}
        >
          {isEvaluatingAi ? 'Valutazione in corso...' : 'Analizza e salva in Data Analysis'}
        </button>
      </div>

      {cameraError ? (
        <div
          role="alert"
          style={{
            backgroundColor: 'rgba(251, 191, 36, 0.12)',
            border: '1px solid rgba(251, 191, 36, 0.4)',
            borderRadius: '0.6rem',
            padding: '0.7rem 0.85rem',
            fontSize: '0.8rem',
            color: '#fde68a',
          }}
        >
          {cameraError}
        </div>
      ) : null}
    </div>
  );
}
