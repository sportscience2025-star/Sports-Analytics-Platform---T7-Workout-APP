/**
 * src/features/analysis/video-biomechanics/SprintGaitCockpitView.tsx
 * Suite Kinepose Kinematic Viewport & Sprint Gait Cockpit per Club Tier 3 Elite (FLOW-4C #16).
 * Integra tutte e 5 le fasce Kinepose:
 * 1. SplitKinematicViewport (`VIDEO | STICKMAN` + omografia 4-punti 10m..1m);
 * 2. HeroKpiStrip (`10 M TIME`, `CONTACT`, `FLIGHT`, `STEP` con stato `--` prima della calibrazione);
 * 3. FilmstripTimelineScrubber (sprite server-side <= 20 frame + snapshot PNG watermarked);
 * 4. SprintProfileRadarCard (`DRIVER` vs `BOUNCER`) + StrideWaveformCard (`20%..100%` R/L);
 * 5. BilateralJointMatrix (`KNEE`, `HIP`, `ANKLE`, `ELBOW` x R/L in gradi interi).
 *
 * Conforme ad ADR-01, ADR-02 (Silo 2 KMS), ADR-03, ADR-04 e Regole 01/02/03.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FeatureGate } from '../../../components/common/FeatureGate';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import { useTier } from '../../../hooks/useTier';
import {
  DEFAULT_GAIT_FPS,
  videoBiomechanicsClient,
  type GroundCalibrationPoint,
  type VideoBiomechanicsResponse,
} from '../../../services/api/video-biomechanics-client';
import { sanitizeDisplayText } from '../../../components/common/ui-state-utils';
import { BilateralJointMatrix } from './BilateralJointMatrix';
import {
  FilmstripTimelineScrubber,
  exportWatermarkedSnapshot,
} from './FilmstripTimelineScrubber';
import {
  DEFAULT_GROUND_CALIBRATION_POINTS,
  computePlanarHomography,
} from './GroundPerspectiveGridOverlay';
import { HeroKpiStrip } from './HeroKpiStrip';
import { SplitKinematicViewport } from './SplitKinematicViewport';
import { SprintProfileRadarCard } from './SprintProfileRadarCard';
import { StrideWaveformCard } from './StrideWaveformCard';

const MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_CLUB_ID = 'CLUB_ELITE_01';
const DEFAULT_CLUB_DISPLAY_NAME = 'Club T7';

/**
 * Vista master del Sprint Gait Cockpit Tier 3 (`FLOW-4C #16`).
 *
 * @returns Dashboard cinematica Kinepose protetta da FeatureGate Tier 3
 */
export const SprintGaitCockpitView: React.FC = () => {
  const { tier, dataSilo, isTier3 } = useTier();
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [videoObjectUrl, setVideoObjectUrl] = useState<string>('');
  const [clipLabel, setClipLabel] = useState<string>('Sprint 10 m — Campione server 60 fps');
  const [fps, setFps] = useState<number>(DEFAULT_GAIT_FPS);
  const [playbackRate, setPlaybackRate] = useState<number>(0.5);

  const [calibrationPoints, setCalibrationPoints] = useState<GroundCalibrationPoint[]>(() => [
    ...DEFAULT_GROUND_CALIBRATION_POINTS,
  ]);
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [isCalibrated, setIsCalibrated] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);

  const [currentSampleIdx, setCurrentSampleIdx] = useState<number>(0);
  const [analysisData, setAnalysisData] = useState<VideoBiomechanicsResponse | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const homography = useMemo(
    () => (isCalibrated || isCalibrating ? computePlanarHomography(calibrationPoints) : null),
    [isCalibrated, isCalibrating, calibrationPoints]
  );

  // Pulizia ObjectURL video locale al cambio file o unmount
  useEffect(() => {
    return () => {
      if (videoObjectUrl.startsWith('blob:') && typeof URL !== 'undefined') {
        URL.revokeObjectURL(videoObjectUrl);
      }
    };
  }, [videoObjectUrl]);

  // Chiamata server-side POST /api/v1/video/analyze-biomechanics quando attivo in Tier 3
  useEffect(() => {
    if (!isTier3) {
      return;
    }

    let cancelled = false;
    setAnalysisError(null);

    const run = async (): Promise<void> => {
      try {
        const response = await videoBiomechanicsClient.analyzeBiomechanics({
          tier,
          siloPartition: dataSilo,
          clubId: DEFAULT_CLUB_ID,
          athleteId: selectedAthlete?.id ?? 'ath_01',
          fps,
          isCalibrated,
          calibrationPoints: isCalibrated ? calibrationPoints : undefined,
          homographyMatrix: isCalibrated ? homography : null,
          clipLabel,
        });
        if (!cancelled) {
          setAnalysisData(response.data);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setAnalysisError(
            err instanceof Error ? err.message : 'Errore durante il caricamento dell\'analisi corsa e scatto.'
          );
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [isTier3, tier, dataSilo, selectedAthlete?.id, fps, isCalibrated, homography, calibrationPoints, clipLabel]);

  const handleVideoFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith('video/')) {
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    setVideoObjectUrl(nextUrl);
    setClipLabel(file.name);
    event.target.value = '';
  }, []);

  const handleCalibrationPointMove = useCallback(
    (pointId: string, imageX: number, imageY: number): void => {
      setCalibrationPoints((prev) =>
        prev.map((pt) => (pt.id === pointId ? { ...pt, imageX, imageY } : pt))
      );
    },
    []
  );

  const handleConfirmCalibration = useCallback((): void => {
    const solved = computePlanarHomography(calibrationPoints);
    if (solved) {
      setIsCalibrated(true);
      setIsCalibrating(false);
    }
  }, [calibrationPoints]);

  const activeSample = useMemo(() => {
    if (!analysisData || analysisData.frames.length === 0) {
      return null;
    }
    const clampedIdx = Math.min(
      analysisData.frames.length - 1,
      Math.max(0, currentSampleIdx)
    );
    return analysisData.frames[clampedIdx];
  }, [analysisData, currentSampleIdx]);

  const handleViewportFrameChange = useCallback(
    (frameIndex: number): void => {
      if (!analysisData || analysisData.frames.length === 0) {
        return;
      }
      const mapped = Math.min(
        analysisData.frames.length - 1,
        Math.max(0, frameIndex % analysisData.frames.length)
      );
      setCurrentSampleIdx(mapped);
    },
    [analysisData]
  );

  const handleExportSnapshot = useCallback((): void => {
    if (!analysisData || !activeSample) {
      return;
    }
    exportWatermarkedSnapshot({
      watermarkText: analysisData.forensicWatermark,
      landmarks: activeSample.landmarks,
      edges: analysisData.edges,
      homography,
      showGrid: showGrid && isCalibrated,
      frameIndex: activeSample.frameIndex,
      timestampSec: activeSample.timestampSec,
    });
  }, [analysisData, activeSample, homography, showGrid, isCalibrated]);

  const safeAthleteWatermarkName = sanitizeDisplayText(athleteFullName, 'Atleta selezionato');

  return (
    <FeatureGate
      requiredTier="tier3"
      featureKey="canAccessMultiStaffBunker"
      title="Analisi corsa e scatto"
      description="Il confronto video e modello scheletrico a 60/120 fotogrammi al secondo, la calibrazione prospettica su 10 metri e il profilo di sprint sono riservati al Piano Elite."
    >
      <div
        data-testid="kinepose-cockpit-root"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          backgroundColor: '#0b0e14',
          borderRadius: '14px',
          padding: '1rem',
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        {/* Header Analisi corsa e scatto & Stato Calibrazione Omografica */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(251, 191, 36, 0.16)',
                  color: '#fbbf24',
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                }}
              >
                Analisi corsa e scatto
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor: isCalibrated
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(251, 191, 36, 0.12)',
                  color: isCalibrated ? '#34d399' : '#fbbf24',
                }}
              >
                {isCalibrated ? 'Calibrazione 4 punti attiva (10 m)' : 'Non calibrato (10 m e passo non disponibili)'}
              </span>
            </div>
            <h3 style={{ margin: '0.25rem 0 0', fontSize: '1.15rem', color: '#f8fafc' }}>
              {`${safeAthleteWatermarkName} · ${clipLabel}`}
            </h3>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              onChange={handleVideoFileChange}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.9rem',
                borderRadius: '8px',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Carica clip 60/120 fps
            </button>

            <select
              aria-label="Frequenza nominale clip"
              value={fps}
              onChange={(event) => setFps(Number(event.target.value))}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.65rem',
                borderRadius: '8px',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.78rem',
                fontWeight: 700,
              }}
            >
              <option value={60}>60 fps</option>
              <option value={120}>120 fps (rallentatore)</option>
            </select>

            {!isCalibrated ? (
              <button
                type="button"
                onClick={handleConfirmCalibration}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#34d399',
                  color: '#0b0e14',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Applica calibrazione 4 punti
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsCalibrated(false);
                  setIsCalibrating(false);
                }}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 0.85rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  backgroundColor: '#1e293b',
                  color: '#cbd5e1',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Azzera calibrazione
              </button>
            )}
          </div>
        </div>

        {isCalibrating ? (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              backgroundColor: 'rgba(52, 211, 153, 0.12)',
              border: '1px solid rgba(52, 211, 153, 0.35)',
              borderRadius: '10px',
              padding: '0.65rem 0.9rem',
              fontSize: '0.8rem',
              color: '#6ee7b7',
            }}
          >
            <span>
              Trascina i 4 vertici dorati sui coni 0 m e 10 m della pista e conferma per calcolare{' '}
              <strong>Tempo 10 m</strong> e <strong>Lunghezza passo (m)</strong>.
            </span>
            <button
              type="button"
              onClick={handleConfirmCalibration}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.85rem',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#34d399',
                color: '#0b0e14',
                fontWeight: 800,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              Conferma Omografia
            </button>
          </div>
        ) : null}

        {analysisError ? (
          <div
            role="alert"
            style={{
              backgroundColor: 'rgba(244, 63, 94, 0.14)',
              border: '1px solid rgba(244, 63, 94, 0.4)',
              borderRadius: '10px',
              padding: '0.75rem 1rem',
              color: '#fda4af',
              fontSize: '0.82rem',
            }}
          >
            {analysisError}
          </div>
        ) : null}

        {/* Fascia 1: Split-Screen Kinematic Viewport (VIDEO | STICKMAN) */}
        <SplitKinematicViewport
          videoSrc={videoObjectUrl}
          fps={fps}
          stickmanLandmarks={activeSample?.landmarks ?? []}
          stickmanEdges={analysisData?.edges ?? []}
          watermarkText={`${DEFAULT_CLUB_DISPLAY_NAME} | ${safeAthleteWatermarkName}`}
          homography={homography}
          calibrationPoints={calibrationPoints}
          showGrid={showGrid && (isCalibrated || isCalibrating)}
          isCalibrating={isCalibrating}
          onCalibrationPointMove={handleCalibrationPointMove}
          onFrameChange={handleViewportFrameChange}
        />

        {/* Fascia 2: Hero KPI Strip */}
        <HeroKpiStrip kpis={analysisData?.kpis ?? null} isCalibrated={isCalibrated} />

        {/* Fascia 3: Precision Filmstrip Timeline & Action Bar */}
        <FilmstripTimelineScrubber
          thumbnails={analysisData?.filmstripThumbnails ?? []}
          durationSec={analysisData?.durationSec ?? 0}
          currentFrameIndex={currentSampleIdx}
          totalFrames={analysisData?.frames.length ?? 1}
          currentTimeSec={activeSample?.timestampSec ?? 0}
          playbackRate={playbackRate}
          events={analysisData?.events ?? []}
          showGrid={showGrid}
          isCalibrating={isCalibrating}
          isCalibrated={isCalibrated}
          onSelectFrameIndex={setCurrentSampleIdx}
          onChangePlaybackRate={setPlaybackRate}
          onToggleGrid={() => setShowGrid((prev) => !prev)}
          onToggleCalibration={() => setIsCalibrating((prev) => !prev)}
          onExportSnapshot={handleExportSnapshot}
        />

        {/* Fascia 4: Sprint Profile Radar & Stride Waveform (affiancate) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
            gap: '12px',
          }}
        >
          <SprintProfileRadarCard profile={analysisData?.sprintProfile ?? null} />
          <StrideWaveformCard waveform={analysisData?.strideWaveform ?? null} />
        </div>

        {/* Fascia 5: Bilateral Joint Angles Matrix 4x2 */}
        <BilateralJointMatrix angles={activeSample?.jointAngles ?? null} />
      </div>
    </FeatureGate>
  );
};

export default SprintGaitCockpitView;
