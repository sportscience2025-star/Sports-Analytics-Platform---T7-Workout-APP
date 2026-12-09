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
        background: '#0b0e14',
        border: '1px solid #1f293d',
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#f8fafc', textTransform: 'uppercase' }}>
            Multi-Camera 4K &amp; Offset Sync (HLS-DRM)
          </h3>
          <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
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
              background: isMobileOrTablet ? 'rgba(245, 158, 11, 0.16)' : 'rgba(56, 189, 248, 0.16)',
              color: isMobileOrTablet ? '#fcd34d' : '#7dd3fc',
              border: isMobileOrTablet
                ? '1px solid rgba(245, 158, 11, 0.35)'
                : '1px solid rgba(56, 189, 248, 0.35)',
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
              background: '#111827',
              color: '#cbd5e1',
              border: '1px solid #1e293b',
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
                background: '#080c16',
                border: '1px solid #1e293b',
                borderRadius: '0.5rem',
                padding: '0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>
                  {stream.label} ({policy.resolutionLabel})
                </strong>
                <span style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#38bdf8' }}>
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
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  fontSize: '0.78rem',
                  color: '#cbd5e1',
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
                    minHeight: '36px',
                    background: '#0b0e14',
                    color: '#f8fafc',
                    border: '1px solid #334155',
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
