/**
 * src/features/catalog/VideoEditorTrimmer.tsx
 * Editor video biomeccanico Pro basato su `VideoTimelineCanvas` (TASK-010D):
 * - Filmstrip scrubber, stepper fotogramma e velocita 0.25x..2.0x via requestVideoFrameCallback
 * - Trimming millimetrico con finestra [startMs, endMs] e barra percentuale accessibile
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useState, useMemo } from 'react';
import { VideoTimelineCanvas } from '../../components/media/VideoTimelineCanvas';

export const DEFAULT_PRO_VIDEO_DURATION_MS = 12000;
export const DEFAULT_PRO_VIDEO_FPS = 60;
export const MIN_TRIM_SPAN_MS = 100;
export const MS_PER_SECOND = 1000;

export interface TrimWindowResult {
  readonly startMs: number;
  readonly endMs: number;
  readonly clipDurationMs: number;
}

/**
 * Normalizza in modo sicuro la finestra di trimming [startMs, endMs] entro [0, durationMs]
 * garantendo una durata minima di `MIN_TRIM_SPAN_MS` e zero valori NaN/Infinity.
 *
 * @param rawStartMs - Istante iniziale richiesto (ms)
 * @param rawEndMs - Istante finale richiesto (ms)
 * @param rawDurationMs - Durata totale della clip sorgente (ms)
 * @returns Finestra normalizzata e durata netta del taglio
 */
export function clampTrimWindow(
  rawStartMs: number,
  rawEndMs: number,
  rawDurationMs: number
): TrimWindowResult {
  const safeDuration =
    Number.isFinite(rawDurationMs) && rawDurationMs >= MIN_TRIM_SPAN_MS
      ? Math.round(rawDurationMs)
      : MIN_TRIM_SPAN_MS;

  const startCandidate = Number.isFinite(rawStartMs) ? Math.round(rawStartMs) : 0;
  const maxStart = Math.max(0, safeDuration - MIN_TRIM_SPAN_MS);
  const startMs = Math.max(0, Math.min(maxStart, startCandidate));

  const endCandidate = Number.isFinite(rawEndMs) ? Math.round(rawEndMs) : safeDuration;
  const minEnd = Math.min(safeDuration, startMs + MIN_TRIM_SPAN_MS);
  const endMs = Math.max(minEnd, Math.min(safeDuration, endCandidate));

  return {
    startMs,
    endMs,
    clipDurationMs: Math.max(MIN_TRIM_SPAN_MS, endMs - startMs),
  };
}

export interface VideoEditorTrimmerProps {
  readonly src: string;
  readonly durationMs?: number;
  readonly fps?: number;
  readonly trimStartMs: number;
  readonly trimEndMs: number;
  readonly onTrimChange: (next: TrimWindowResult) => void;
  readonly watermarkText?: string;
}

/**
 * Player ed editor video con trimming millimetrico integrato sopra `VideoTimelineCanvas`.
 *
 * @param props - Sorgente video, durata, fps, finestra di taglio e callback di aggiornamento
 * @returns Sezione interattiva con viewport biomeccanico e controlli IN/OUT in millisecondi
 */
export const VideoEditorTrimmer: React.FC<VideoEditorTrimmerProps> = ({
  src,
  durationMs = DEFAULT_PRO_VIDEO_DURATION_MS,
  fps = DEFAULT_PRO_VIDEO_FPS,
  trimStartMs,
  trimEndMs,
  onTrimChange,
  watermarkText = 'T7 PRO SILO1 - 1080p',
}) => {
  const [playheadMs, setPlayheadMs] = useState<number>(0);

  const normalized = useMemo(
    () => clampTrimWindow(trimStartMs, trimEndMs, durationMs),
    [trimStartMs, trimEndMs, durationMs]
  );

  const safeTotal = Math.max(MIN_TRIM_SPAN_MS, durationMs);
  const leftPct = Math.round((normalized.startMs / safeTotal) * 100);
  const widthPct = Math.max(2, Math.round((normalized.clipDurationMs / safeTotal) * 100));

  const updateStart = (nextStart: number): void => {
    onTrimChange(clampTrimWindow(nextStart, normalized.endMs, safeTotal));
  };

  const updateEnd = (nextEnd: number): void => {
    onTrimChange(clampTrimWindow(normalized.startMs, nextEnd, safeTotal));
  };

  const handleResetTrim = (): void => {
    onTrimChange(clampTrimWindow(0, safeTotal, safeTotal));
  };

  return (
    <section
      aria-label="Editor Video Biomeccanico e Trimmer Millimetrico"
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
            Editor Video &amp; Trimming Millimetrico
          </h3>
          <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
            Timeline `VideoTimelineCanvas` (0.25x..2.0x via requestVideoFrameCallback) e taglio frame-accurate.
          </p>
        </div>
        <span
          style={{
            fontSize: '0.75rem',
            fontFamily: 'monospace',
            color: '#fbbf24',
            background: 'rgba(251, 191, 36, 0.12)',
            border: '1px solid rgba(251, 191, 36, 0.35)',
            borderRadius: '4px',
            padding: '0.25rem 0.55rem',
          }}
        >
          Clip Selezionata: {(normalized.clipDurationMs / MS_PER_SECOND).toFixed(2)} s ({normalized.startMs}..{normalized.endMs} ms)
        </span>
      </div>

      <VideoTimelineCanvas
        src={src}
        fps={fps}
        showFilmstrip={true}
        showGoniometerToggle={true}
        showSplitToggle={false}
        watermarkText={watermarkText}
        onFrameChange={(_, timeSec) => {
          setPlayheadMs(Math.round(Math.max(0, timeSec) * MS_PER_SECOND));
        }}
      />

      {/* Barra visiva della finestra di taglio [startMs..endMs] */}
      <div
        aria-label="Finestra temporale di taglio video"
        style={{
          position: 'relative',
          height: '12px',
          borderRadius: '999px',
          background: '#111827',
          border: '1px solid #1e293b',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${leftPct}%`,
            width: `${Math.min(100 - leftPct, widthPct)}%`,
            background: '#fbbf24',
            borderRadius: '999px',
          }}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
          <span>Inizio Trim `startMs` ({normalized.startMs} ms)</span>
          <input
            type="number"
            min={0}
            max={Math.max(0, normalized.endMs - MIN_TRIM_SPAN_MS)}
            step={10}
            value={normalized.startMs}
            onChange={(e) => updateStart(Number(e.target.value))}
            style={{
              minHeight: '40px',
              background: '#080c16',
              color: '#f8fafc',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              padding: '0.35rem 0.6rem',
              fontFamily: 'monospace',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
          <span>Fine Trim `endMs` ({normalized.endMs} ms)</span>
          <input
            type="number"
            min={Math.min(safeTotal, normalized.startMs + MIN_TRIM_SPAN_MS)}
            max={safeTotal}
            step={10}
            value={normalized.endMs}
            onChange={(e) => updateEnd(Number(e.target.value))}
            style={{
              minHeight: '40px',
              background: '#080c16',
              color: '#f8fafc',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              padding: '0.35rem 0.6rem',
              fontFamily: 'monospace',
            }}
          />
        </label>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => updateStart(playheadMs)}
            style={{
              minHeight: '40px',
              padding: '0.4rem 0.7rem',
              background: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Imposta IN
          </button>
          <button
            type="button"
            onClick={() => updateEnd(Math.max(normalized.startMs + MIN_TRIM_SPAN_MS, playheadMs))}
            style={{
              minHeight: '40px',
              padding: '0.4rem 0.7rem',
              background: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Imposta OUT
          </button>
          <button
            type="button"
            onClick={handleResetTrim}
            style={{
              minHeight: '40px',
              padding: '0.4rem 0.7rem',
              background: '#080c16',
              color: '#94a3b8',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Ripristina
          </button>
        </div>
      </div>
    </section>
  );
};
