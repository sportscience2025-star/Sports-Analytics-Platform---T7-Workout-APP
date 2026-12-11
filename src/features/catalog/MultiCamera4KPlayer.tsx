/**
 * src/features/catalog/MultiCamera4KPlayer.tsx
 * Player multi-camera sincronizzato fino a 4K HLS-DRM (desktop) o max 2 stream
 * simultanei con fallback proxy 1080p (mobile/tablet) e offset temporale via
 * `requestVideoFrameCallback` (`VideoTimelineCanvas`).
 *
 * Conforme a Regola 01 (zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e ADR-04.
 */

import React, { useState, useMemo } from 'react';
import { VideoTimelineCanvas } from '../../components/media/VideoTimelineCanvas';
import {
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
} from '../../components/common/ui-state-utils';
import {
  resolveStreamPlaybackPolicy,
  computeSyncedFrameTimestampMs,
  MAX_SYNC_OFFSET_MS,
  MIN_SYNC_OFFSET_MS,
  ELITE_VIDEO_RES_4K,
  type CameraStreamDescriptor,
} from '../../services/api/elite-video-fea-client';
import { DynamicWatermarkOverlay } from './DynamicWatermarkOverlay';
import { MS_PER_SECOND } from './VideoEditorTrimmer';

export const DEFAULT_ELITE_CAMERA_FPS = 60;

export interface MultiCamera4KPlayerProps {
  readonly streams: readonly CameraStreamDescriptor[];
  readonly userId: string;
  readonly clubId: string;
  readonly isMobileOrTablet?: boolean;
  readonly timestampIso?: string;
}

/**
 * Griglia multi-camera 4K con limitazione iOS/Mobile a max 2 stream proxy 1080p,
 * controllo offset per camera (-5000..+5000 ms) e watermark forense dinamico.
 *
 * @param props - Elenco stream camera, identificativi utente/club e flag dispositivo mobile
 * @returns Griglia player multi-stream sincronizzata e accessibile
 */
export const MultiCamera4KPlayer: React.FC<MultiCamera4KPlayerProps> = ({
  streams,
  userId,
  clubId,
  isMobileOrTablet = false,
  timestampIso = '2026-12-09T21:00:00Z',
}) => {
  const [masterTimeMs, setMasterTimeMs] = useState<number>(0);
  const [offsetsByCameraId, setOffsetsByCameraId] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const s of streams) {
      initial[s.id] = s.offsetMs;
    }
    return initial;
  });

  const policy = useMemo(
    () => resolveStreamPlaybackPolicy(streams.length, isMobileOrTablet),
    [streams.length, isMobileOrTablet]
  );

  const visibleStreams = useMemo(
    () => streams.slice(0, policy.activeStreamCount),
    [streams, policy.activeStreamCount]
  );

  const handleOffsetChange = (cameraId: string, nextOffsetMs: number): void => {
    const clamped = Math.max(
      MIN_SYNC_OFFSET_MS,
      Math.min(MAX_SYNC_OFFSET_MS, Number.isFinite(nextOffsetMs) ? Math.round(nextOffsetMs) : 0)
    );
    setOffsetsByCameraId((prev) => ({
      ...prev,
      [cameraId]: clamped,
    }));
  };

  return (
    <section
      aria-label="Player Multi-Camera 4K Sincronizzato"
      style={{
        background: SURFACE_DARK_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST, textTransform: 'uppercase' }}>
            Multi-Camera 4K &amp; Offset Sync (HLS-DRM)
          </h3>
          <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            Sincronizzazione sub-frame via requestVideoFrameCallback; downgrade automatico 1080p su mobile/tablet.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.22rem 0.55rem',
              borderRadius: '4px',
              background: isMobileOrTablet ? WARNING_SURFACE_BG : INFO_SURFACE_BG,
              color: isMobileOrTablet ? WARNING_TEXT_SAFE : INFO_TEXT_SAFE,
              border: isMobileOrTablet
                ? `1px solid ${WARNING_BORDER_COLOR}`
                : `1px solid ${INFO_BORDER_COLOR}`,
            }}
          >
            {policy.transportLabel}
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontFamily: 'monospace',
              padding: '0.22rem 0.55rem',
              borderRadius: '4px',
              background: SURFACE_CARD_BG,
              color: TEXT_SECONDARY_CONTRAST,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            Stream Attivi: {visibleStreams.length}/{streams.length}
          </span>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))',
          gap: '0.9rem',
        }}
      >
        {visibleStreams.map((stream, index) => {
          const offsetMs = offsetsByCameraId[stream.id] ?? stream.offsetMs;
          const syncedTimeMs = computeSyncedFrameTimestampMs(masterTimeMs, offsetMs);
          const effectiveUrl =
            policy.resolutionLabel === ELITE_VIDEO_RES_4K
              ? stream.hlsManifestUrl
              : stream.proxy1080pUrl;

          return (
            <article
              key={stream.id}
              data-camera-stream-id={stream.id}
              style={{
                background: SURFACE_CARD_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '0.5rem',
                padding: '0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <strong style={{ fontSize: '0.84rem', color: TEXT_PRIMARY_CONTRAST }}>
                  {stream.label} ({policy.resolutionLabel})
                </strong>
                <span style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: INFO_TEXT_SAFE }}>
                  Sync T: {(syncedTimeMs / MS_PER_SECOND).toFixed(3)} s ({offsetMs >= 0 ? `+${offsetMs}` : offsetMs} ms)
                </span>
              </div>

              <div style={{ position: 'relative' }}>
                <VideoTimelineCanvas
                  src={effectiveUrl}
                  fps={DEFAULT_ELITE_CAMERA_FPS}
                  showFilmstrip={index === 0}
                  showGoniometerToggle={true}
                  showSplitToggle={false}
                  watermarkText={`${clubId} | ${stream.label}`}
                  onFrameChange={
                    index === 0
                      ? (_, timeSec) => setMasterTimeMs(Math.round(Math.max(0, timeSec) * MS_PER_SECOND))
                      : undefined
                  }
                />
                <DynamicWatermarkOverlay
                  userId={userId}
                  clubId={clubId}
                  timestampIso={timestampIso}
                  forensicDrmToken={stream.forensicDrmWatermarkToken}
                />
              </div>

              <label
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  fontSize: '0.78rem',
                  color: TEXT_SECONDARY_CONTRAST,
                }}
              >
                <span>Offset Temporale Camera (ms):</span>
                <input
                  type="number"
                  min={MIN_SYNC_OFFSET_MS}
                  max={MAX_SYNC_OFFSET_MS}
                  step={16}
                  value={offsetMs}
                  onChange={(e) => handleOffsetChange(stream.id, Number(e.target.value))}
                  style={{
                    width: '100px',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    background: SURFACE_SUBTLE_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    borderRadius: '0.375rem',
                    padding: '0.25rem 0.5rem',
                    fontFamily: 'monospace',
                  }}
                />
              </label>
            </article>
          );
        })}
      </div>
    </section>
  );
};
