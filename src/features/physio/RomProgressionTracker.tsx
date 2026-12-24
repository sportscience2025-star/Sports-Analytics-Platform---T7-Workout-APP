/**
 * src/features/physio/RomProgressionTracker.tsx
 * Registro goniometrico ROM articolare pre/post seduta in gradi (°)
 * con collegamento diretto al goniometro in Data Analisi (`#analisi`).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useCallback } from 'react';
import {
  ROM_MAX_DEG,
  ROM_MIN_DEG,
  ROM_RED_FLAG_LOSS_DEG,
  type RomSessionEntry,
} from '../../services/api/physio-rehab-client';

const MIN_TOUCH_TARGET_PX = 44;

const MOVEMENT_PRESETS: ReadonlyArray<{ readonly joint: string; readonly movement: string }> =
  Object.freeze([
    { joint: 'Ginocchio', movement: 'Flessione ginocchio' },
    { joint: 'Ginocchio', movement: 'Estensione ginocchio' },
    { joint: 'Anca', movement: 'Flessione anca' },
    { joint: 'Caviglia', movement: 'Dorsiflessione caviglia' },
    { joint: 'Spalla', movement: 'Abduzione spalla' },
  ]);

export interface RomProgressionTrackerProps {
  /** Elenco cronologico inverso delle rilevazioni ROM. */
  readonly sessions: readonly RomSessionEntry[];
  /** Handler salvataggio nuova rilevazione ROM pre/post. */
  readonly onRecordRom: (input: {
    readonly jointLabel: string;
    readonly movementLabel: string;
    readonly romPreDeg: number;
    readonly romPostDeg: number;
    readonly source: 'goniometer' | 'manual';
  }) => Promise<void> | void;
}

/**
 * Modulo di acquisizione e confronto ROM pre/post seduta in gradi (°).
 */
export const RomProgressionTracker: React.FC<RomProgressionTrackerProps> = ({
  sessions,
  onRecordRom,
}) => {
  const [presetIndex, setPresetIndex] = useState<number>(0);
  const [romPre, setRomPre] = useState<string>('110');
  const [romPost, setRomPost] = useState<string>('118');
  const [source, setSource] = useState<'goniometer' | 'manual'>('goniometer');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const preVal = Number(romPre);
      const postVal = Number(romPost);
      if (
        !Number.isFinite(preVal) ||
        !Number.isFinite(postVal) ||
        preVal < ROM_MIN_DEG ||
        preVal > ROM_MAX_DEG ||
        postVal < ROM_MIN_DEG ||
        postVal > ROM_MAX_DEG
      ) {
        setErrorMessage('Inserisci angoli ROM compresi tra 0° e 180°.');
        return;
      }

      const preset = MOVEMENT_PRESETS[presetIndex] ?? MOVEMENT_PRESETS[0];
      setIsSubmitting(true);
      setErrorMessage(null);
      try {
        await onRecordRom({
          jointLabel: preset.joint,
          movementLabel: preset.movement,
          romPreDeg: preVal,
          romPostDeg: postVal,
          source,
        });
      } catch (error: unknown) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Errore nel salvataggio ROM.'
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [onRecordRom, presetIndex, romPost, romPre, source]
  );

  return (
    <section
      aria-label="Goniometria ROM pre e post seduta"
      style={{
        background: '#111827',
        border: '1px solid #1f293d',
        borderRadius: '0.75rem',
        padding: '1.1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
            Escursione articolare (ROM)
          </h3>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
            Confronta gli angoli in gradi (°) prima e dopo il trattamento riabilitativo.
          </p>
        </div>
        <a
          href="#analisi"
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.9rem',
            borderRadius: '0.5rem',
            border: '1px solid rgba(99, 102, 241, 0.5)',
            background: 'rgba(99, 102, 241, 0.16)',
            color: '#e0e7ff',
            fontSize: '0.78rem',
            fontWeight: 700,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            boxSizing: 'border-box',
          }}
        >
          Apri Goniometro
        </a>
      </div>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end' }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', color: '#cbd5e1', flex: '1 1 190px' }}>
          <span>Movimento</span>
          <select
            value={presetIndex}
            onChange={(e) => setPresetIndex(Number(e.target.value))}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.65rem',
              borderRadius: '0.45rem',
              border: '1px solid #334155',
              background: '#080c16',
              color: '#f1f5f9',
              fontSize: '0.84rem',
            }}
          >
            {MOVEMENT_PRESETS.map((p, idx) => (
              <option key={p.movement} value={idx}>
                {p.movement}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', color: '#cbd5e1', width: '105px' }}>
          <span>Pre (°)</span>
          <input
            type="number"
            min={ROM_MIN_DEG}
            max={ROM_MAX_DEG}
            value={romPre}
            onChange={(e) => setRomPre(e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.65rem',
              borderRadius: '0.45rem',
              border: '1px solid #334155',
              background: '#080c16',
              color: '#f1f5f9',
              fontSize: '0.86rem',
              boxSizing: 'border-box',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', color: '#cbd5e1', width: '105px' }}>
          <span>Post (°)</span>
          <input
            type="number"
            min={ROM_MIN_DEG}
            max={ROM_MAX_DEG}
            value={romPost}
            onChange={(e) => setRomPost(e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.65rem',
              borderRadius: '0.45rem',
              border: '1px solid #334155',
              background: '#080c16',
              color: '#f1f5f9',
              fontSize: '0.86rem',
              boxSizing: 'border-box',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', color: '#cbd5e1', width: '130px' }}>
          <span>Sorgente</span>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as 'goniometer' | 'manual')}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.65rem',
              borderRadius: '0.45rem',
              border: '1px solid #334155',
              background: '#080c16',
              color: '#f1f5f9',
              fontSize: '0.82rem',
            }}
          >
            <option value="goniometer">Goniometro</option>
            <option value="manual">Manuale</option>
          </select>
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 1rem',
            borderRadius: '0.5rem',
            border: '1px solid rgba(16, 185, 129, 0.5)',
            background: 'rgba(16, 185, 129, 0.16)',
            color: '#6ee7b7',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: isSubmitting ? 'wait' : 'pointer',
            boxSizing: 'border-box',
          }}
        >
          Registra ROM
        </button>
      </form>

      {errorMessage && (
        <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
          {errorMessage}
        </div>
      )}

      {sessions.length > 0 ? (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {sessions.slice(0, 6).map((s) => {
            const isLossAlert = s.deltaRomDeg <= -ROM_RED_FLAG_LOSS_DEG;
            return (
              <li
                key={s.sessionId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  padding: '0.55rem 0.75rem',
                  borderRadius: '0.45rem',
                  background: isLossAlert ? 'rgba(244, 63, 94, 0.12)' : 'rgba(255,255,255,0.03)',
                  border: isLossAlert ? '1px solid rgba(244, 63, 94, 0.35)' : '1px solid #1f293d',
                  fontSize: '0.8rem',
                  color: '#e2e8f0',
                }}
              >
                <span>
                  <strong>{s.dateIso}</strong> · {s.movementLabel}: {s.romPreDeg}° → {s.romPostDeg}° ({s.source === 'goniometer' ? 'Goniometro' : 'Manuale'})
                </span>
                <span style={{ fontWeight: 700, color: isLossAlert ? '#fda4af' : s.deltaRomDeg >= 0 ? '#6ee7b7' : '#fcd34d' }}>
                  {s.deltaRomDeg > 0 ? `+${s.deltaRomDeg}°` : `${s.deltaRomDeg}°`}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
          Nessuna rilevazione ROM registrata per questo atleta.
        </div>
      )}
    </section>
  );
};
