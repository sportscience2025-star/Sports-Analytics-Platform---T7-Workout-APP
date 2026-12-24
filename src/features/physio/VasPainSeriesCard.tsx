/**
 * src/features/physio/VasPainSeriesCard.tsx
 * Scheda di acquisizione e trend longitudinale della Scala VAS (0-10) pre/post seduta.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useCallback } from 'react';
import {
  VAS_MAX_SCORE,
  VAS_MIN_SCORE,
  VAS_RED_FLAG_ABSOLUTE,
  VAS_RED_FLAG_DELTA,
  type VasPainSessionEntry,
} from '../../services/api/physio-rehab-client';

const MIN_TOUCH_TARGET_PX = 44;
const CHART_WIDTH = 420;
const CHART_HEIGHT = 120;
const CHART_PADDING = 16;

export interface VasPainSeriesCardProps {
  /** Serie longitudinale delle misurazioni VAS (dalla più recente alla meno recente). */
  readonly sessions: readonly VasPainSessionEntry[];
  /** Handler salvataggio nuova seduta VAS pre/post. */
  readonly onRecordSession: (input: {
    readonly vasPre: number;
    readonly vasPost: number;
    readonly notes?: string;
  }) => Promise<void> | void;
}

/**
 * Renderizza il modulo scala VAS (0-10) con grafico SVG longitudinale e storico sedute.
 */
export const VasPainSeriesCard: React.FC<VasPainSeriesCardProps> = ({
  sessions,
  onRecordSession,
}) => {
  const [vasPre, setVasPre] = useState<string>('2');
  const [vasPost, setVasPost] = useState<string>('2');
  const [notes, setNotes] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const preNum = Number(vasPre);
      const postNum = Number(vasPost);
      if (
        !Number.isFinite(preNum) ||
        !Number.isFinite(postNum) ||
        preNum < VAS_MIN_SCORE ||
        preNum > VAS_MAX_SCORE ||
        postNum < VAS_MIN_SCORE ||
        postNum > VAS_MAX_SCORE
      ) {
        setErrorMessage('Inserisci valori compresi tra 0 e 10 per la scala VAS.');
        return;
      }

      setIsSubmitting(true);
      setErrorMessage(null);
      try {
        await onRecordSession({
          vasPre: preNum,
          vasPost: postNum,
          notes: notes.trim() || undefined,
        });
        setNotes('');
      } catch (error: unknown) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Errore nel salvataggio della seduta VAS.'
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [notes, onRecordSession, vasPost, vasPre]
  );

  // Ordine cronologico per grafico
  const ordered = sessions.slice(0, 12).reverse();
  const plotW = CHART_WIDTH - CHART_PADDING * 2;
  const plotH = CHART_HEIGHT - CHART_PADDING * 2;

  const toX = (idx: number, total: number): number =>
    total <= 1 ? CHART_WIDTH / 2 : CHART_PADDING + (idx / (total - 1)) * plotW;
  const toY = (val: number): number =>
    CHART_PADDING + (1 - Math.max(0, Math.min(10, val)) / 10) * plotH;

  const postPoints = ordered.map((s, idx) => `${toX(idx, ordered.length).toFixed(1)},${toY(s.vasPost).toFixed(1)}`).join(' ');
  const prePoints = ordered.map((s, idx) => `${toX(idx, ordered.length).toFixed(1)},${toY(s.vasPre).toFixed(1)}`).join(' ');

  return (
    <section
      aria-label="Scala VAS e trend longitudinale dolore"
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
      <div>
        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
          Scala VAS (0-10)
        </h3>
        <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
          Registra il dolore percepito prima e dopo la seduta riabilitativa per monitorare il trend nel tempo.
        </p>
      </div>

      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end' }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', color: '#cbd5e1', width: '110px' }}>
          <span>VAS pre (0-10)</span>
          <input
            type="number"
            min={VAS_MIN_SCORE}
            max={VAS_MAX_SCORE}
            step={0.5}
            value={vasPre}
            onChange={(e) => setVasPre(e.target.value)}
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

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', color: '#cbd5e1', width: '110px' }}>
          <span>VAS post (0-10)</span>
          <input
            type="number"
            min={VAS_MIN_SCORE}
            max={VAS_MAX_SCORE}
            step={0.5}
            value={vasPost}
            onChange={(e) => setVasPost(e.target.value)}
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

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem', color: '#cbd5e1', flex: '1 1 180px' }}>
          <span>Nota clinica breve</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Es. Fastidio lieve in discesa eccentrica"
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.7rem',
              borderRadius: '0.45rem',
              border: '1px solid #334155',
              background: '#080c16',
              color: '#f1f5f9',
              fontSize: '0.84rem',
              boxSizing: 'border-box',
            }}
          />
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 1rem',
            borderRadius: '0.5rem',
            border: '1px solid rgba(56, 189, 248, 0.55)',
            background: 'rgba(56, 189, 248, 0.16)',
            color: '#e0f2fe',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: isSubmitting ? 'wait' : 'pointer',
            boxSizing: 'border-box',
          }}
        >
          Registra seduta VAS
        </button>
      </form>

      {errorMessage && (
        <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
          {errorMessage}
        </div>
      )}

      {/* Grafico trend longitudinale SVG */}
      {ordered.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.6rem' }}>
            <svg
              role="img"
              aria-label={`Andamento longitudinale scala VAS su ${ordered.length} sedute`}
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              style={{ width: '100%', height: 'auto', display: 'block' }}
            >
              {/* Soglia allerta assoluta VAS 7 */}
              <line
                x1={CHART_PADDING}
                y1={toY(VAS_RED_FLAG_ABSOLUTE)}
                x2={CHART_WIDTH - CHART_PADDING}
                y2={toY(VAS_RED_FLAG_ABSOLUTE)}
                stroke="rgba(244, 63, 94, 0.45)"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <polyline
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2"
                points={prePoints}
              />
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.5"
                points={postPoints}
              />
              {ordered.map((s, idx) => (
                <circle
                  key={s.sessionId}
                  cx={toX(idx, ordered.length)}
                  cy={toY(s.vasPost)}
                  r="4"
                  fill={s.vasPost >= VAS_RED_FLAG_ABSOLUTE || s.deltaVas >= VAS_RED_FLAG_DELTA ? '#fb7185' : '#38bdf8'}
                />
              ))}
            </svg>
            <div style={{ display: 'flex', gap: '1rem', fontSize: '0.72rem', color: '#94a3b8', marginTop: '0.35rem' }}>
              <span>Linea grigia: VAS pre-seduta</span>
              <span style={{ color: '#38bdf8' }}>Linea azzurra: VAS post-seduta</span>
              <span style={{ color: '#fb7185' }}>Tratteggiata: soglia allerta (7/10)</span>
            </div>
          </div>

          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {sessions.slice(0, 6).map((s) => {
              const isAlert = s.vasPost >= VAS_RED_FLAG_ABSOLUTE || s.deltaVas >= VAS_RED_FLAG_DELTA;
              return (
                <li
                  key={s.sessionId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    padding: '0.5rem 0.7rem',
                    borderRadius: '0.45rem',
                    background: isAlert ? 'rgba(244, 63, 94, 0.12)' : 'rgba(255,255,255,0.03)',
                    border: isAlert ? '1px solid rgba(244, 63, 94, 0.35)' : '1px solid #1f293d',
                    fontSize: '0.8rem',
                    color: '#e2e8f0',
                  }}
                >
                  <span>
                    <strong>{s.dateIso}</strong> · Pre {s.vasPre} / Post {s.vasPost}
                    {s.notes ? ` — ${s.notes}` : ''}
                  </span>
                  <span style={{ fontWeight: 700, color: isAlert ? '#fda4af' : s.deltaVas <= 0 ? '#6ee7b7' : '#fcd34d' }}>
                    {s.deltaVas > 0 ? `+${s.deltaVas}` : s.deltaVas} pt
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
          Nessuna rilevazione VAS registrata per questo atleta.
        </div>
      )}
    </section>
  );
};
