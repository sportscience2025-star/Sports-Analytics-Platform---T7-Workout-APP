/**
 * src/features/analysis/team-load/FusionResultsPanel.tsx
 * Scopo: Pannello risultati Engine 3 (stato fusione Z-Score, KPI HRV/GPS) e grafico Chart.js Lagged Coupling 24h-72h.
 * Usato da: `TeamLoadFusionView.tsx`.
 * Dipende da: `chart.js`, `team-load-fusion-client`, `number-format`, `team-load-constants.ts`.
 */

import React, { useEffect, useRef } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { TeamZScoreMicrocycleResponse } from '../../../services/api/team-load-fusion-client';
import { formatNumericValue } from '../../../utils/number-format';
import { ALERT_BADGE_MAP } from './team-load-constants';

ChartJS.register(...registerables);

export interface FusionResultsPanelProps {
  readonly fusionResult: TeamZScoreMicrocycleResponse;
}

/**
 * Mostra la scheda stato fusione Z-Score e il grafico a barre della correlazione ritardata 24h/48h/72h.
 *
 * @param props Risultato del microciclo calcolato dal server Engine 3
 * @returns Elemento React con griglia risultati e canvas Chart.js
 */
export function FusionResultsPanel({ fusionResult }: FusionResultsPanelProps): React.ReactElement {
  const couplingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const couplingChartRef = useRef<ChartJS | null>(null);
  const alertStyle = ALERT_BADGE_MAP[fusionResult.alertFlag];

  // Rendering Chart.js bar chart per Lagged Coupling 24h / 48h / 72h
  useEffect(() => {
    if (!couplingCanvasRef.current) {
      if (couplingChartRef.current) {
        couplingChartRef.current.destroy();
        couplingChartRef.current = null;
      }
      return;
    }

    if (couplingChartRef.current) {
      couplingChartRef.current.destroy();
      couplingChartRef.current = null;
    }

    const ctx = couplingCanvasRef.current.getContext('2d');
    if (!ctx) {
      return;
    }

    couplingChartRef.current = new ChartJS(ctx, {
      type: 'bar',
      data: {
        labels: ['Lag 24h', 'Lag 48h', 'Lag 72h'],
        datasets: [
          {
            label: 'Coupling GPS -> ln(rMSSD) (r)',
            data: [
              fusionResult.laggedCoupling24hR,
              fusionResult.laggedCoupling48hR,
              fusionResult.laggedCoupling72hR,
            ],
            backgroundColor: ['#38bdf8', '#fbbf24', '#34d399'],
            borderRadius: 6,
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
            ticks: { color: '#94a3b8', font: { size: 11 } },
          },
          y: {
            min: -1,
            max: 0,
            grid: { color: 'rgba(255, 255, 255, 0.08)' },
            ticks: { color: '#94a3b8', font: { size: 10 } },
          },
        },
      },
    });

    return () => {
      if (couplingChartRef.current) {
        couplingChartRef.current.destroy();
        couplingChartRef.current = null;
      }
    };
  }, [fusionResult]);

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
        gap: '1rem',
        alignItems: 'stretch',
      }}
    >
      <div
        style={{
          backgroundColor: alertStyle.bg,
          border: `1px solid ${alertStyle.border}`,
          borderRadius: '0.75rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: alertStyle.text }}>
            {`STATO FUSIONE: ${alertStyle.label}`}
          </span>
          <strong style={{ fontSize: '1.35rem', color: '#f8fafc' }}>
            {`Z = ${formatNumericValue(fusionResult.compositeReadinessZ, 2)}`}
          </strong>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem' }}>
          <div style={{ backgroundColor: '#0b0e14', borderRadius: '0.5rem', padding: '0.55rem' }}>
            <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>ln(rMSSD)</span>
            <strong style={{ display: 'block', fontSize: '0.95rem', color: '#34d399' }}>
              {formatNumericValue(fusionResult.lnRmssd, 2)}
            </strong>
          </div>
          <div style={{ backgroundColor: '#0b0e14', borderRadius: '0.5rem', padding: '0.55rem' }}>
            <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>HRV Z</span>
            <strong style={{ display: 'block', fontSize: '0.95rem', color: '#38bdf8' }}>
              {formatNumericValue(fusionResult.lnRmssdZ, 2)}
            </strong>
          </div>
          <div style={{ backgroundColor: '#0b0e14', borderRadius: '0.5rem', padding: '0.55rem' }}>
            <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>GPS Load Z</span>
            <strong style={{ display: 'block', fontSize: '0.95rem', color: '#fbbf24' }}>
              {formatNumericValue(fusionResult.externalLoadZ, 2)}
            </strong>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: '0.8rem', color: '#e2e8f0', lineHeight: 1.45 }}>
          {fusionResult.recommendedAction}
        </p>
      </div>

      <div
        style={{
          backgroundColor: '#0b0e14',
          border: '1px solid #1e293b',
          borderRadius: '0.75rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.55rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
          <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>
            Lagged Coupling GPS -&gt; ln(rMSSD) (24h-72h)
          </strong>
          <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            {`24h: ${formatNumericValue(fusionResult.laggedCoupling24hR, 2)} · 48h: ${formatNumericValue(fusionResult.laggedCoupling48hR, 2)} · 72h: ${formatNumericValue(fusionResult.laggedCoupling72hR, 2)}`}
          </span>
        </div>
        <div style={{ position: 'relative', height: '140px', width: '100%' }}>
          <canvas ref={couplingCanvasRef} />
        </div>
      </div>
    </div>
  );
}
