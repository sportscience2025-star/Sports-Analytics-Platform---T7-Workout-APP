/**
 * src/components/media/TimelineTransportBar.tsx
 * Scopo: Barra di controllo transport (-1f / Play / +1f), readout frame/tempo tabellare,
 *        toggle SPLIT e ANGLE, reset goniometro e selettore velocita di riproduzione.
 * Usato da: src/components/media/VideoTimelineCanvas.tsx.
 * Dipende da: src/hooks/useVideoFrameStepper, src/components/media/overlayRenderers.
 */

import React, { useCallback } from 'react';
import { PLAYBACK_RATES, type PlaybackRate } from '../../hooks/useVideoFrameStepper';
import {
  COLOR_ACCENT_AMBER,
  COLOR_BG_ELEVATED,
  COLOR_BG_SHELL,
  COLOR_BG_SURFACE,
  COLOR_BORDER_SUBTLE,
  COLOR_TEXT_PRIMARY,
  COLOR_TEXT_SECONDARY,
  MIN_TOUCH_TARGET_PX,
  formatSecondsReadout
} from './overlayRenderers';

/** Proprieta del sottocomponente `TimelineTransportBar`. */
export interface TimelineTransportBarProps {
  readonly isPlaying: boolean;
  readonly currentFrame: number;
  readonly totalFrames: number;
  readonly currentTimeSec: number;
  readonly playbackRate: PlaybackRate;
  readonly showSplitToggle: boolean;
  readonly splitMode: boolean;
  readonly showGoniometerToggle: boolean;
  readonly goniometerActive: boolean;
  readonly hasGoniometerPoints: boolean;
  readonly onStepBackward: () => void;
  readonly onTogglePlay: () => void;
  readonly onStepForward: () => void;
  readonly onToggleSplitMode: () => void;
  readonly onToggleGoniometer: () => void;
  readonly onResetGoniometer: () => void;
  readonly onPlaybackRateChange: (rate: PlaybackRate) => void;
}

/**
 * Icona SVG lineare Play / Pause.
 * @param props Stato di riproduzione
 */
function PlayPauseIcon({ isPlaying }: { readonly isPlaying: boolean }): React.ReactElement {
  if (isPlaying) {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="6" y="4" width="4" height="16" rx="1" />
        <rect x="14" y="4" width="4" height="16" rx="1" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polygon points="6,4 20,12 6,20" />
    </svg>
  );
}

/**
 * Icona SVG lineare Step Backward (`-1f`).
 */
function StepBackIcon(): React.ReactElement {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <line x1="6" y1="5" x2="6" y2="19" />
      <polygon points="18,6 9,12 18,18" />
    </svg>
  );
}

/**
 * Icona SVG lineare Step Forward (`+1f`).
 */
function StepForwardIcon(): React.ReactElement {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polygon points="6,6 15,12 6,18" />
      <line x1="18" y1="5" x2="18" y2="19" />
    </svg>
  );
}

/**
 * Icona SVG lineare doppia freccia orizzontale per la maniglia split-screen.
 */
export function SplitArrowsIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={COLOR_BG_SHELL} strokeWidth="2.5" aria-hidden="true">
      <polyline points="9,6 3,12 9,18" />
      <polyline points="15,6 21,12 15,18" />
    </svg>
  );
}

/**
 * Icona SVG lineare goniometro (`ANGLE`).
 */
function AngleIcon(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <polyline points="20,19 5,19 15,5" />
      <path d="M10.5 11.5 A 7 7 0 0 1 13 19" />
    </svg>
  );
}

/**
 * Icona SVG lineare split-screen (`VIDEO | STICKMAN`).
 */
function SplitModeIcon(): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1="12" y1="4" x2="12" y2="20" />
    </svg>
  );
}

const BUTTON_BASE_STYLE: React.CSSProperties = {
  minWidth: MIN_TOUCH_TARGET_PX,
  minHeight: MIN_TOUCH_TARGET_PX,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '0 12px',
  borderRadius: 10,
  border: `1px solid ${COLOR_BORDER_SUBTLE}`,
  backgroundColor: COLOR_BG_ELEVATED,
  color: COLOR_TEXT_PRIMARY,
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '0.04em',
  cursor: 'pointer'
};

/**
 * Barra inferiore con controlli di trasporto frame-by-frame, lettura temporale tabellare,
 * toggle SPLIT/ANGLE e selettore velocita di riproduzione.
 * @param props Stato playback, frame corrente e handler di controllo
 * @returns Elemento React barra controlli
 */
export function TimelineTransportBar(props: TimelineTransportBarProps): React.ReactElement {
  const {
    isPlaying,
    currentFrame,
    totalFrames,
    currentTimeSec,
    playbackRate,
    showSplitToggle,
    splitMode,
    showGoniometerToggle,
    goniometerActive,
    hasGoniometerPoints,
    onStepBackward,
    onTogglePlay,
    onStepForward,
    onToggleSplitMode,
    onToggleGoniometer,
    onResetGoniometer,
    onPlaybackRateChange
  } = props;

  /**
   * Gestisce il cambio velocita di riproduzione dal selettore.
   * @param event Evento change della select
   */
  const handleSelectChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>): void => {
      const parsed = Number(event.target.value);
      const matched = PLAYBACK_RATES.find((rate) => rate === parsed);
      if (matched !== undefined) {
        onPlaybackRateChange(matched);
      }
    },
    [onPlaybackRateChange]
  );

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        backgroundColor: COLOR_BG_SURFACE,
        borderRadius: 12,
        padding: '8px 10px',
        border: `1px solid ${COLOR_BORDER_SUBTLE}`
      }}
    >
      {/* Controlli Transport & Frame Stepper (-1f / Play / +1f) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          aria-label="Indietro di 1 fotogramma"
          onClick={onStepBackward}
          style={BUTTON_BASE_STYLE}
        >
          <StepBackIcon />
          <span>-1f</span>
        </button>

        <button
          type="button"
          aria-label={isPlaying ? 'Metti in pausa' : 'Riproduci video'}
          onClick={onTogglePlay}
          style={{
            ...BUTTON_BASE_STYLE,
            backgroundColor: COLOR_ACCENT_AMBER,
            color: COLOR_BG_SHELL,
            borderColor: COLOR_ACCENT_AMBER
          }}
        >
          <PlayPauseIcon isPlaying={isPlaying} />
        </button>

        <button
          type="button"
          aria-label="Avanti di 1 fotogramma"
          onClick={onStepForward}
          style={BUTTON_BASE_STYLE}
        >
          <span>+1f</span>
          <StepForwardIcon />
        </button>
      </div>

      {/* Readout Centrale Tabular-Nums: FRAME N / T.TTT s */}
      <div
        aria-live="off"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          minWidth: 140,
          fontVariantNumeric: 'tabular-nums'
        }}
      >
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: '0.08em',
            color: COLOR_TEXT_SECONDARY
          }}
        >
          {`FOTOGRAMMA ${currentFrame} / ${formatSecondsReadout(currentTimeSec)} s`}
        </span>
        <span
          style={{
            fontSize: 12,
            color: COLOR_TEXT_PRIMARY,
            fontWeight: 600
          }}
        >
          {`${currentFrame} / ${Math.max(0, totalFrames - 1)}`}
        </span>
      </div>

      {/* Controlli Modalita (SPLIT, ANGLE, Reset, Speed Selector) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {showSplitToggle ? (
          <button
            type="button"
            aria-pressed={splitMode}
            onClick={onToggleSplitMode}
            style={{
              ...BUTTON_BASE_STYLE,
              borderColor: splitMode ? COLOR_ACCENT_AMBER : COLOR_BORDER_SUBTLE,
              color: splitMode ? COLOR_ACCENT_AMBER : COLOR_TEXT_PRIMARY
            }}
          >
            <SplitModeIcon />
            <span>Dividi</span>
          </button>
        ) : null}
        {' '}
        {showGoniometerToggle ? (
          <button
            type="button"
            aria-pressed={goniometerActive}
            onClick={onToggleGoniometer}
            style={{
              ...BUTTON_BASE_STYLE,
              borderColor: goniometerActive ? COLOR_ACCENT_AMBER : COLOR_BORDER_SUBTLE,
              color: goniometerActive ? COLOR_ACCENT_AMBER : COLOR_TEXT_PRIMARY
            }}
          >
            <AngleIcon />
            <span>Angolo</span>
          </button>
        ) : null}
        {' '}
        {goniometerActive && hasGoniometerPoints ? (
          <button
            type="button"
            aria-label="Azzera punti goniometro"
            onClick={onResetGoniometer}
            style={BUTTON_BASE_STYLE}
          >
            Azzera
          </button>
        ) : null}

        <label style={{ display: 'inline-flex', alignItems: 'center' }}>
          <span
            style={{
              position: 'absolute',
              width: 1,
              height: 1,
              overflow: 'hidden',
              clip: 'rect(0, 0, 0, 0)'
            }}
          >
            Velocità di riproduzione
          </span>
          <select
            aria-label="Velocità di riproduzione"
            value={playbackRate}
            onChange={handleSelectChange}
            style={{
              minWidth: MIN_TOUCH_TARGET_PX,
              minHeight: MIN_TOUCH_TARGET_PX,
              padding: '0 10px',
              borderRadius: 10,
              border: `1px solid ${COLOR_BORDER_SUBTLE}`,
              backgroundColor: COLOR_BG_ELEVATED,
              color: COLOR_TEXT_PRIMARY,
              fontSize: 12,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              cursor: 'pointer'
            }}
          >
            {PLAYBACK_RATES.map((rate: PlaybackRate) => (
              <option key={rate} value={rate}>
                {`${rate}x`}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
