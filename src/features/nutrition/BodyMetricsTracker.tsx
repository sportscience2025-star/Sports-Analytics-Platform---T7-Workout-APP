/**
 * src/features/nutrition/BodyMetricsTracker.tsx
 * Registro cronologico peso corporeo (kg) e circonferenze (cm) con raccolta esplicita
 * di `sex` e `ageYears` in `BodyMetricsEntry` e grafico evolutivo `Chart.js` SSR-safe.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { BiologicalSex, BodyMetricsEntry } from '../../types/nutrition';
import { asKilograms } from '../../types/physics';

if (typeof window !== 'undefined') {
  ChartJS.register(...registerables);
}

const MIN_TOUCH_TARGET_PX = 44;

export interface BodyMetricsTrackerProps {
  /** Storico delle rilevazioni antropometriche (più recente per prima). */
  readonly entries: readonly BodyMetricsEntry[];
  /** Callback aggiunta nuova rilevazione. */
  readonly onAddEntry: (entry: Omit<BodyMetricsEntry, 'id' | 'athleteId' | 'bmi'>) => void;
  /** Callback eliminazione rilevazione. */
  readonly onDeleteEntry: (id: string) => void;
}

/**
 * Calcola l'Indice di Massa Corporea (BMI) in kg/m².
 */
export function computeBmi(weightKg: number, heightCm: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm) || heightCm <= 0) {
    return 0;
  }
  const heightM = heightCm / 100;
  return Math.round((weightKg / (heightM * heightM)) * 10) / 10;
}

/**
 * Tracker cronologico delle misure corporee con grafico evolutivo `Chart.js`.
 */
export const BodyMetricsTracker: React.FC<BodyMetricsTrackerProps> = ({
  entries,
  onAddEntry,
  onDeleteEntry,
}) => {
  const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [sex, setSex] = useState<BiologicalSex>('male');
  const [ageYears, setAgeYears] = useState<string>('28');
  const [weightKg, setWeightKg] = useState<string>('74');
  const [heightCm, setHeightCm] = useState<string>('178');
  const [waistCm, setWaistCm] = useState<string>('');
  const [hipCm, setHipCm] = useState<string>('');
  const [armCm, setArmCm] = useState<string>('');
  const [thighCm, setThighCm] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<ChartJS | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !canvasRef.current) {
      return;
    }
    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
      chartInstanceRef.current = null;
    }
    if (entries.length === 0) {
      return;
    }

    const ordered = entries.slice().reverse();
    chartInstanceRef.current = new ChartJS(canvasRef.current, {
      type: 'line',
      data: {
        labels: ordered.map((item) => item.date),
        datasets: [
          {
            label: 'Peso (kg)',
            data: ordered.map((item) => item.weightKg),
            borderColor: '#38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.16)',
            tension: 0.3,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#cbd5e1' } },
        },
        scales: {
          x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.06)' } },
          y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.06)' } },
        },
      },
    });

    return () => {
      chartInstanceRef.current?.destroy();
      chartInstanceRef.current = null;
    };
  }, [entries]);

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      const w = Number(weightKg);
      const h = Number(heightCm);
      const age = Number(ageYears);

      if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) {
        setErrorMessage('Inserisci peso (kg) e altezza (cm) maggiori di zero.');
        return;
      }
      if (!Number.isFinite(age) || age <= 0 || age > 120) {
        setErrorMessage("Inserisci un'età valida in anni.");
        return;
      }

      setErrorMessage(null);
      onAddEntry({
        date,
        sex,
        ageYears: Math.round(age),
        weightKg: asKilograms(Math.round(w * 10) / 10),
        heightCm: Math.round(h * 10) / 10,
        waistCircumferenceCm: waistCm.trim() ? Number(waistCm) : undefined,
        hipCircumferenceCm: hipCm.trim() ? Number(hipCm) : undefined,
        armCircumferenceCm: armCm.trim() ? Number(armCm) : undefined,
        thighCircumferenceCm: thighCm.trim() ? Number(thighCm) : undefined,
      });
      setWaistCm('');
      setHipCm('');
      setArmCm('');
      setThighCm('');
    },
    [ageYears, armCm, date, heightCm, hipCm, onAddEntry, sex, thighCm, waistCm, weightKg]
  );

  const fieldStyle: React.CSSProperties = {
    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
    padding: '0 0.65rem',
    borderRadius: '0.45rem',
    border: '1px solid #334155',
    background: '#080c16',
    color: '#f1f5f9',
    fontSize: '0.84rem',
    boxSizing: 'border-box',
  };

  return (
    <section
      aria-label="Monitoraggio misure corporee"
      style={{
        background: '#111827',
        border: '1px solid #1f293d',
        borderRadius: '0.75rem',
        padding: '1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      <div>
        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f8fafc' }}>
          Peso corporeo e circonferenze
        </h3>
        <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
          Registra sesso biologico, età, peso, altezza e circonferenze per seguire i progressi nel tempo.
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '0.6rem' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Data</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Sesso biologico</span>
            <select value={sex} onChange={(e) => setSex(e.target.value as BiologicalSex)} style={fieldStyle}>
              <option value="male">Maschio</option>
              <option value="female">Femmina</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Età (anni)</span>
            <input type="number" min={1} max={120} value={ageYears} onChange={(e) => setAgeYears(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Peso (kg)</span>
            <input type="number" step="0.1" min={20} max={300} value={weightKg} onChange={(e) => setWeightKg(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Altezza (cm)</span>
            <input type="number" step="0.5" min={100} max={250} value={heightCm} onChange={(e) => setHeightCm(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Vita (cm)</span>
            <input type="number" step="0.5" value={waistCm} onChange={(e) => setWaistCm(e.target.value)} placeholder="Opzionale" style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Fianchi (cm)</span>
            <input type="number" step="0.5" value={hipCm} onChange={(e) => setHipCm(e.target.value)} placeholder="Opzionale" style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Braccio (cm)</span>
            <input type="number" step="0.5" value={armCm} onChange={(e) => setArmCm(e.target.value)} placeholder="Opzionale" style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Coscia (cm)</span>
            <input type="number" step="0.5" value={thighCm} onChange={(e) => setThighCm(e.target.value)} placeholder="Opzionale" style={fieldStyle} />
          </label>
        </div>

        {errorMessage && (
          <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
            {errorMessage}
          </div>
        )}

        <div>
          <button
            type="submit"
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 1.05rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(56, 189, 248, 0.55)',
              background: 'rgba(56, 189, 248, 0.16)',
              color: '#e0f2fe',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Salva rilevazione
          </button>
        </div>
      </form>

      {entries.length > 0 && (
        <>
          <div style={{ height: '210px', width: '100%', background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.75rem', boxSizing: 'border-box' }}>
            <canvas ref={canvasRef} aria-label="Grafico andamento peso corporeo" />
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', color: '#e2e8f0' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #1f293d', textAlign: 'left', color: '#94a3b8' }}>
                  <th style={{ padding: '0.5rem' }}>Data</th>
                  <th style={{ padding: '0.5rem' }}>Profilo</th>
                  <th style={{ padding: '0.5rem' }}>Peso</th>
                  <th style={{ padding: '0.5rem' }}>Altezza</th>
                  <th style={{ padding: '0.5rem' }}>BMI</th>
                  <th style={{ padding: '0.5rem' }}>Vita / Fianchi</th>
                  <th style={{ padding: '0.5rem' }}>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <td style={{ padding: '0.5rem' }}>{entry.date}</td>
                    <td style={{ padding: '0.5rem' }}>
                      {entry.sex === 'female' ? 'F' : entry.sex === 'male' ? 'M' : '-'}
                      {entry.ageYears ? ` · ${entry.ageYears} anni` : ''}
                    </td>
                    <td style={{ padding: '0.5rem' }}>{entry.weightKg} kg</td>
                    <td style={{ padding: '0.5rem' }}>{entry.heightCm} cm</td>
                    <td style={{ padding: '0.5rem' }}>{entry.bmi}</td>
                    <td style={{ padding: '0.5rem' }}>
                      {entry.waistCircumferenceCm ?? '-'} / {entry.hipCircumferenceCm ?? '-'} cm
                    </td>
                    <td style={{ padding: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(entry.id)}
                        style={{
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0.25rem 0.7rem',
                          borderRadius: '0.4rem',
                          border: '1px solid rgba(244, 63, 94, 0.4)',
                          background: 'transparent',
                          color: '#fda4af',
                          fontSize: '0.74rem',
                          cursor: 'pointer',
                          boxSizing: 'border-box',
                        }}
                      >
                        Elimina
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
