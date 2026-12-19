/**
 * src/features/analysis/video-biomechanics/StrideWaveformCard.tsx
 * Fascia 4 (Destra) Kinepose Cockpit: Grafico Stride Waveform bilaterale R/L (Chart.js dual-line)
 * sull'intero ciclo del passo (`20%..100%`) con medie aggregate in gradi interi `°`.
 *
 * Conforme ad ADR-01, ADR-03 e Regole 01/02/03.
 */

import React, { useEffect, useRef } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { StrideWaveformSeries } from '../../../services/api/video-biomechanics-client';
import { formatAngle } from '../../../utils/number-format';

ChartJS.register(...registerables);

const COLOR_RIGHT_LINE = '#22c55e';
const COLOR_LEFT_LINE = '#eab308';
const WAVEFORM_Y_MIN_DEG = 60;
const WAVEFORM_Y_MAX_DEG = 180;

export interface StrideWaveformCardProps {
  readonly waveform: StrideWaveformSeries | null;
}

/**
 * Card Dark Cockpit per la curva bilaterale di estensione del passo R/L (`20%..100%`).
 *
 * @param props Serie temporale bilaterale del ciclo del passo
 * @returns Card con legenda bilaterale, medie in gradi e grafico dual-line Chart.js
 */
export const StrideWaveformCard: React.FC<StrideWaveformCardProps> = ({ waveform }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<ChartJS | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !waveform) {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
      return;
    }

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) {
      return;
    }

    chartRef.current = new ChartJS(ctx, {
      type: 'line',
      data: {
        labels: [...waveform.cycleLabelsPct],
        datasets: [
          {
            label: 'Destra (D)',
            data: [...waveform.rightKneeDeg],
            borderColor: COLOR_RIGHT_LINE,
            backgroundColor: 'rgba(34, 197, 94, 0.14)',
            borderWidth: 2.5,
            pointRadius: 3,
            tension: 0.35,
          },
          {
            label: 'Sinistra (S)',
            data: [...waveform.leftKneeDeg],
            borderColor: COLOR_LEFT_LINE,
            backgroundColor: 'rgba(234, 179, 8, 0.14)',
            borderWidth: 2.5,
            pointRadius: 3,
            tension: 0.35,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255, 255, 255, 0.08)' },
            ticks: { color: '#94a3b8', font: { size: 10 } },
          },
          y: {
            min: WAVEFORM_Y_MIN_DEG,
            max: WAVEFORM_Y_MAX_DEG,
            grid: { color: 'rgba(255, 255, 255, 0.08)' },
            ticks: { color: '#94a3b8', font: { size: 10 } },
          },
        },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [waveform]);

  return (
    <section
      aria-label="Andamento angolare del passo"
      style={{
        backgroundColor: '#111827',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '12px',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        color: '#f8fafc',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em', color: '#94a3b8' }}>
            PASSO · FINO ALL&apos;APPOGGIO · 180° ESTESO
          </span>
          <div style={{ display: 'flex', gap: '0.9rem', marginTop: '0.25rem', flexWrap: 'wrap', fontSize: '0.8rem', fontWeight: 700 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: COLOR_RIGHT_LINE }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: COLOR_RIGHT_LINE }} />
              {`${formatAngle(waveform?.rightAverageDeg ?? null, 0)} destra, media`}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: COLOR_LEFT_LINE }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: COLOR_LEFT_LINE }} />
              {`${formatAngle(waveform?.leftAverageDeg ?? null, 0)} sinistra, media`}
            </span>
          </div>
        </div>
      </div>

      <div style={{ position: 'relative', height: '210px', width: '100%' }}>
        <canvas ref={canvasRef} />
      </div>

      <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.45 }}>
        {waveform
          ? `Confronto bilaterale sull'intero ciclo del passo (appoggio al ${waveform.touchdownCyclePct}%).`
          : 'Curva del passo disponibile dopo la sincronizzazione dell\'analisi.'}
      </p>
    </section>
  );
};

export default StrideWaveformCard;
