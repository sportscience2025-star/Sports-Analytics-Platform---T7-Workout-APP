/**
 * src/components/media/FilmstripScrubber.tsx
 * Scopo: Sottocomponente barra filmstrip campionata iOS-safe (<= 20 frame) con scrubbing
 *        PointerEvents, miniature opzionali, marker temporali e playhead verticale ambra.
 * Usato da: src/components/media/VideoTimelineCanvas.tsx.
 * Dipende da: src/components/media/overlayRenderers.
 */

import React, { useRef, useCallback } from 'react';
import {
  COLOR_ACCENT_AMBER,
  COLOR_BG_SURFACE,
  COLOR_BORDER_SUBTLE,
  COLOR_GLASS_HUD,
  COLOR_TEXT_SECONDARY,
  MIN_TOUCH_TARGET_PX,
  PERCENT_MULTIPLIER,
  clampSplitPct,
  resolveSideColor,
  type TimelineEventMarker
} from './overlayRenderers';

const FILMSTRIP_TIME_DECIMALS = 1;

/** Proprieta del sottocomponente `FilmstripScrubber`. */
export interface FilmstripScrubberProps {
  readonly filmstripTimestamps: readonly number[];
  readonly filmstripThumbnails?: readonly string[];
  readonly eventMarkers: readonly TimelineEventMarker[];
  readonly durationSec: number;
  readonly currentFrame: number;
  readonly totalFrames: number;
  readonly playheadPct: number;
  readonly onSeekToTime: (timeSec: number) => void;
}

/**
 * Barra filmstrip interattiva con scrubbing diretto, marker di evento e playhead live.
 * @param props Dati timeline campionati, marker e callback di seek temporale
 * @returns Elemento React slider accessibile (WAI-ARIA)
 */
export function FilmstripScrubber(props: FilmstripScrubberProps): React.ReactElement {
  const {
    filmstripTimestamps,
    filmstripThumbnails,
    eventMarkers,
    durationSec,
    currentFrame,
    totalFrames,
    playheadPct,
    onSeekToTime
  } = props;

  const filmstripRef = useRef<HTMLDivElement>(null);

  /**
   * Esegue lo scrubbing diretto sulla barra filmstrip tramite PointerEvents.
   * @param event Evento pointerdown sulla barra filmstrip
   */
  const handleFilmstripPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      const node = filmstripRef.current;
      if (!node || durationSec <= 0) {
        return;
      }
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0) {
        return;
      }
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      onSeekToTime(ratio * durationSec);
    },
    [durationSec, onSeekToTime]
  );

  return (
    <div
      ref={filmstripRef}
      role="slider"
      aria-label="Video timeline filmstrip"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, totalFrames - 1)}
      aria-valuenow={currentFrame}
      onPointerDown={handleFilmstripPointerDown}
      style={{
        position: 'relative',
        minHeight: MIN_TOUCH_TARGET_PX,
        backgroundColor: COLOR_BG_SURFACE,
        borderRadius: 10,
        border: `1px solid ${COLOR_BORDER_SUBTLE}`,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'stretch',
        cursor: 'pointer',
        touchAction: 'none'
      }}
    >
      {filmstripTimestamps.length > 0 ? (
        filmstripTimestamps.map((ts, index) => {
          const thumbUrl = filmstripThumbnails?.[index];
          return (
            <div
              key={`${index}-${ts}`}
              style={{
                flex: 1,
                minWidth: 0,
                borderRight:
                  index < filmstripTimestamps.length - 1
                    ? `1px solid ${COLOR_BORDER_SUBTLE}`
                    : 'none',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center',
                padding: '4px 2px',
                backgroundImage: thumbUrl ? `url(${thumbUrl})` : undefined,
                backgroundSize: 'cover',
                backgroundPosition: 'center'
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  color: COLOR_TEXT_SECONDARY,
                  backgroundColor: COLOR_GLASS_HUD,
                  padding: '1px 3px',
                  borderRadius: 4,
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                {`${ts.toFixed(FILMSTRIP_TIME_DECIMALS)}s`}
              </span>
            </div>
          );
        })
      ) : (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            color: COLOR_TEXT_SECONDARY
          }}
        >
          TIMELINE READY
        </div>
      )}

      {/* Event markers (es. contatto destro/sinistro) */}
      {durationSec > 0
        ? eventMarkers.map((marker) => {
            const pct = clampSplitPct((marker.timeSec / durationSec) * PERCENT_MULTIPLIER);
            return (
              <span
                key={marker.id}
                title={marker.label}
                style={{
                  position: 'absolute',
                  top: 6,
                  left: `${pct}%`,
                  transform: 'translateX(-50%)',
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: resolveSideColor(marker.side),
                  pointerEvents: 'none'
                }}
              />
            );
          })
        : null}

      {/* Playhead verticale ambra */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: `${playheadPct}%`,
          width: 2,
          backgroundColor: COLOR_ACCENT_AMBER,
          pointerEvents: 'none'
        }}
      />
    </div>
  );
}
