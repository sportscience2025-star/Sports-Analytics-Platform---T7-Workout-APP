/**
 * src/features/analysis/video-biomechanics/SprintProfileRadarCard.tsx
 * Fascia 4 (Sinistra) Kinepose Cockpit: Card Profilo Sprint `DRIVER` vs `BOUNCER`
 * con grafico polare/radar Chart.js (`Step Length`, `Frequency`, `Horizontal Force`, `Stiffness`)
 * e duty factor `% GROUND`.
 *
 * Conforme ad ADR-01, ADR-03 e Regole 01/02/03.
 */

import React, { useEffect, useRef } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import type { SprintProfileSummary } from '../../../services/api/video-biomechanics-client';
import { formatNumericValue } from '../../../utils/number-format';

ChartJS.register(...registerables);

const RADAR_AXIS_MAX = 100;
const RADAR_AXIS_STEP = 25;

const SPRINT_ARCHETYPE_LABELS: Readonly<Record<SprintProfileSummary['archetype'], string>> =
  Object.freeze({
    DRIVER: 'DRIVER (spinta)',
    BOUNCER: 'BOUNCER (reattivo)',
    BALANCED: 'BILANCIATO',
  });

/**
 * Converte etichette di intensità sprint in italiano leggibile preservando eventuali valori già tradotti.
 * @param raw Etichetta grezza dal client biomeccanico
 * @returns Etichetta localizzata in italiano
 */
function formatSprintIntensityLabel(raw: string): string {
  const normalized = raw.trim().toUpperCase();
  if (normalized === 'RED: STRONG (> 8.0)') {
    return 'Forte (> 8,0)';
  }
  return raw.replace(/^RED:\s*/i, '').replace(/STRONG/i, 'Forte').replace(/\./g, ',');
}

/**
 * Converte la nota media di contatto a terra in italiano leggibile.
 * @param raw Nota grezza dal client biomeccanico
 * @returns Etichetta localizzata in italiano
 */
function formatAvgGroundNote(raw: string): string {
  if (/AVG\s+\d+%\s+GROUND\s*·\s*LENGTH\s+VS\s+FREQUENCY/i.test(raw)) {
    const pctMatch = /(\d+%)/.exec(raw);
    const pct = pctMatch ? pctMatch[1] : '5%';
    return `MEDIA ${pct} A TERRA · LUNGHEZZA VS FREQUENZA`;
  }
  return raw;
}

export interface SprintProfileRadarCardProps {
  readonly profile: SprintProfileSummary | null;
}

/**
 * Card Dark Cockpit per il profilo cinematico sprint (DRIVER vs BOUNCER) con Chart.js Radar.
 *
 * @param props Riepilogo profilo sprint calcolato dal server
 * @returns Card analitica con radar polare e badge duty factor
 */
export const SprintProfileRadarCard: React.FC<SprintProfileRadarCardProps> = ({ profile }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<ChartJS | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !profile) {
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
      type: 'radar',
      data: {
        labels: ['Lunghezza passo', 'Frequenza', 'Forza orizzontale', 'Rigidità'],
        datasets: [
          {
            label: profile.archetype,
            data: [
              profile.radarScores.stepLengthScore,
              profile.radarScores.frequencyScore,
              profile.radarScores.horizontalForceScore,
              profile.radarScores.stiffnessScore,
            ],
            backgroundColor: 'rgba(251, 191, 36, 0.22)',
            borderColor: '#fbbf24',
            borderWidth: 2,
            pointBackgroundColor: '#fbbf24',
            pointBorderColor: '#020408',
            pointRadius: 4,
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
          r: {
            min: 0,
            max: RADAR_AXIS_MAX,
            ticks: {
              stepSize: RADAR_AXIS_STEP,
              display: false,
            },
            grid: { color: 'rgba(255, 255, 255, 0.12)' },
            angleLines: { color: 'rgba(255, 255, 255, 0.12)' },
            pointLabels: {
              color: '#94a3b8',
              font: { size: 10, weight: 700 },
            },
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
  }, [profile]);

  return (
    <section
      aria-label="Profilo sprint"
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
            {profile ? formatAvgGroundNote(profile.avgGroundNote) : 'PROFILO SPRINT · LUNGHEZZA VS FREQUENZA'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '1.35rem', fontWeight: 800, color: '#f8fafc' }}>
              {profile ? SPRINT_ARCHETYPE_LABELS[profile.archetype] : '--'}
            </strong>
            {profile ? (
              <>
                {' '}
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '0.18rem 0.5rem',
                    borderRadius: '999px',
                    backgroundColor: 'rgba(244, 63, 94, 0.16)',
                    color: '#fda4af',
                    border: '1px solid rgba(244, 63, 94, 0.35)',
                  }}
                >
                  {formatSprintIntensityLabel(profile.intensityLabel)}
                </span>
              </>
            ) : null}
          </div>
        </div>

        <span
          style={{
            fontSize: '0.76rem',
            fontWeight: 700,
            padding: '0.25rem 0.6rem',
            borderRadius: '999px',
            backgroundColor: '#0b0e14',
            border: '1px solid rgba(251, 191, 36, 0.35)',
            color: '#fbbf24',
          }}
        >
          {profile ? `${formatNumericValue(profile.dutyFactorPct, 0)}% a terra` : '--% a terra'}
        </span>
      </div>

      <div style={{ position: 'relative', height: '210px', width: '100%' }}>
        <canvas ref={canvasRef} />
      </div>

      <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.45 }}>
        {profile
          ? profile.rationale
          : 'Esegui l\'analisi per classificare il profilo di corsa (spinta vs rimbalzo).'}
      </p>
    </section>
  );
};

export default SprintProfileRadarCard;
