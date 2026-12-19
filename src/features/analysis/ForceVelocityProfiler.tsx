/**
 * src/features/analysis/ForceVelocityProfiler.tsx
 * Profiler Forza-Velocita (F-V) & Potenza Meccanica P(L) = F * v per TASK-026 (CAPITOLATO M05).
 * Supporta regressione lineare OLS e polinomiale quadratica 2° grado da DTO server (`ADR-01`),
 * visualizza il conteggio outlier IQR filtrati, l'equazione della curva e la sorgente di esecuzione.
 *
 * Conforme ad ADR-01, ADR-03 (kg, m/s, N, W in tabular-nums) e Regole 01/02/03.
 */

import React, { useEffect, useRef } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import {
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  type EngineExecutionSource,
} from '../../services/api/contracts';
import type { LoadVelocityPoint } from '../../types/physics';
import { formatNumericValue } from '../../utils/number-format';
import type { VbtCalculatedResults } from './useVbtAnalysis';

ChartJS.register(...registerables);

const CURVE_POINTS_STEP_COUNT = 50;
const GRAVITY_MPS2 = 9.81;
const MIN_POINTS_FOR_CHART = 2;
const LOAD_STEP_ROUNDING_KG = 20;

const CHART_SERIES_MODEL_COLOR = '#6E7BF2';
const CHART_SERIES_SCATTER_COLOR = '#38BDF8';
const CHART_SERIES_SCATTER_BORDER = '#090B0E';
const CHART_SERIES_1RM_COLOR = '#16C784';
const CHART_SERIES_1RM_BORDER = '#F3F5F7';
const CHART_SERIES_MVT_COLOR = 'rgba(240, 180, 41, 0.85)';
const CHART_SERIES_POWER_COLOR = '#38BDF8';
const CHART_POWER_FILL_TOP = 'rgba(56, 189, 248, 0.22)';
const CHART_POWER_FILL_BOTTOM = 'rgba(56, 189, 248, 0.01)';
const CHART_SERIES_PMAX_COLOR = '#F0B429';
const CHART_SERIES_PMAX_BORDER = '#090B0E';
const CHART_GRID_COLOR = 'rgba(255, 255, 255, 0.09)';
const CHART_AXIS_BORDER_COLOR = 'rgba(255, 255, 255, 0.14)';
const CHART_TEXT_SECONDARY = '#A3ADBD';
const CHART_TOOLTIP_BG = '#1E2430';
const CHART_TOOLTIP_TITLE = '#F3F5F7';
const CHART_TOOLTIP_BORDER = 'rgba(255, 255, 255, 0.14)';
const CHART_FONT_FAMILY = "'Inter', system-ui, sans-serif";
const CHART_AXIS_PADDING_PX = 8;
const CHART_TICK_FONT_SIZE = 11;
const CHART_TITLE_FONT_SIZE = 11;
const CHART_LEGEND_BOX_PX = 8;
const CHART_LEGEND_PADDING_PX = 14;
const CHART_TOOLTIP_PADDING_PX = 10;
const CHART_TOOLTIP_RADIUS_PX = 8;
const CHART_POWER_GRADIENT_HEIGHT_PX = 240;

export interface ForceVelocityProfilerProps {
  readonly points: readonly LoadVelocityPoint[];
  readonly results: VbtCalculatedResults | null;
  readonly mvt: number;
  readonly executionSource?: EngineExecutionSource;
}

/**
 * Valuta la velocita prevista dal modello server-side (lineare o quadratico 2° grado) per un carico L.
 *
 * @param results - DTO calcolato dal server VBT
 * @param loadKg - Carico in kg
 * @returns Velocita prevista in m/s
 */
export function predictVelocityFromResults(
  results: VbtCalculatedResults,
  loadKg: number
): number {
  if (results.modelType === 'quadratic' && results.coefficients) {
    const { c2, c1, c0 } = results.coefficients;
    return c2 * loadKg * loadKg + c1 * loadKg + c0;
  }
  return results.slope * loadKg + results.intercept;
}

/**
 * Componente Dark Cockpit con doppia vista Chart.js (F-V lineare/quadratica + Potenza Meccanica)
 * e badge diagnostici di modello, outlier IQR ed esecuzione Cloud/Local.
 *
 * @param props - Punti sperimentali, risultati VBT dal server, soglia MVT e sorgente esecuzione
 * @returns Elemento React con grafici Chart.js e metadati di regressione
 */
export const ForceVelocityProfiler: React.FC<ForceVelocityProfilerProps> = ({
  points,
  results,
  mvt,
  executionSource = EXECUTION_SOURCE_LOCAL,
}) => {
  const fvCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const powerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fvChartRef = useRef<ChartJS | null>(null);
  const powerChartRef = useRef<ChartJS | null>(null);

  useEffect(() => {
    const validPoints = points.filter(
      (p) => Number.isFinite(p.load) && Number.isFinite(p.velocity)
    );

    if (!results || validPoints.length < MIN_POINTS_FOR_CHART) {
      if (fvChartRef.current) {
        fvChartRef.current.destroy();
        fvChartRef.current = null;
      }
      if (powerChartRef.current) {
        powerChartRef.current.destroy();
        powerChartRef.current = null;
      }
      return;
    }

    const loads = validPoints.map((p) => p.load);
    const minLoad = Math.max(0, Math.min(...loads) * 0.85);
    const oneRMVal = results.oneRM.value || Math.max(...loads) * 1.2;
    const maxLoad = Math.max(oneRMVal * 1.08, Math.max(...loads) * 1.05, LOAD_STEP_ROUNDING_KG);

    // --- GRAFICO 1: Profilo Carico - Velocità (Lineare o Polinomiale 2° Grado) ---
    if (fvCanvasRef.current) {
      if (fvChartRef.current) {
        fvChartRef.current.destroy();
        fvChartRef.current = null;
      }

      const scatterData = validPoints.map((p) => ({ x: p.load, y: p.velocity }));
      const curveData: { x: number; y: number }[] = [];

      for (let i = 0; i <= CURVE_POINTS_STEP_COUNT; i += 1) {
        const curL = minLoad + (maxLoad - minLoad) * (i / CURVE_POINTS_STEP_COUNT);
        const curV = predictVelocityFromResults(results, curL);
        if (Number.isFinite(curV) && curV >= 0) {
          curveData.push({ x: parseFloat(curL.toFixed(1)), y: parseFloat(curV.toFixed(3)) });
        }
      }

      const mvtLine = [
        { x: minLoad, y: mvt },
        { x: maxLoad, y: mvt },
      ];
      const oneRMPoint = [{ x: parseFloat(oneRMVal.toFixed(1)), y: mvt }];
      const modelPrefix = results.modelType === 'quadratic' ? 'Poly 2°' : 'OLS';

      const ctx1 = fvCanvasRef.current.getContext('2d');
      if (ctx1) {
        fvChartRef.current = new ChartJS(ctx1, {
          type: 'scatter',
          data: {
            datasets: [
              {
                label: `1RM Stimato: ${oneRMVal.toFixed(1)} kg`,
                data: oneRMPoint,
                type: 'scatter',
                backgroundColor: CHART_SERIES_1RM_COLOR,
                borderColor: CHART_SERIES_1RM_BORDER,
                borderWidth: 1.5,
                pointStyle: 'rectRot',
                pointRadius: 7,
                pointHoverRadius: 9,
                order: 0,
              },
              {
                label: 'Dati Sperimentali',
                data: scatterData,
                type: 'scatter',
                backgroundColor: CHART_SERIES_SCATTER_COLOR,
                borderColor: CHART_SERIES_SCATTER_BORDER,
                borderWidth: 1.5,
                pointRadius: 5.5,
                pointHoverRadius: 7.5,
                order: 1,
              },
              {
                label: `${modelPrefix}: ${results.equation}`,
                data: curveData,
                type: 'line',
                borderColor: CHART_SERIES_MODEL_COLOR,
                backgroundColor: 'transparent',
                borderWidth: 2.5,
                pointRadius: 0,
                tension: results.modelType === 'quadratic' ? 0.25 : 0,
                fill: false,
                order: 2,
              },
              {
                label: `MVT Soglia (${mvt.toFixed(2)} m/s)`,
                data: mvtLine,
                type: 'line',
                borderColor: CHART_SERIES_MVT_COLOR,
                backgroundColor: 'transparent',
                borderWidth: 1.5,
                borderDash: [6, 4],
                pointRadius: 0,
                fill: false,
                order: 3,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: {
              legend: {
                position: 'top',
                align: 'start',
                labels: {
                  color: CHART_TEXT_SECONDARY,
                  usePointStyle: true,
                  boxWidth: CHART_LEGEND_BOX_PX,
                  boxHeight: CHART_LEGEND_BOX_PX,
                  padding: CHART_LEGEND_PADDING_PX,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TICK_FONT_SIZE, weight: 500 },
                },
              },
              tooltip: {
                backgroundColor: CHART_TOOLTIP_BG,
                titleColor: CHART_TOOLTIP_TITLE,
                bodyColor: CHART_TEXT_SECONDARY,
                borderColor: CHART_TOOLTIP_BORDER,
                borderWidth: 1,
                padding: CHART_TOOLTIP_PADDING_PX,
                cornerRadius: CHART_TOOLTIP_RADIUS_PX,
                titleFont: { family: CHART_FONT_FAMILY, size: 12, weight: 600 },
                bodyFont: { family: CHART_FONT_FAMILY, size: 11 },
              },
            },
            scales: {
              x: {
                type: 'linear',
                min: 0,
                max: Math.ceil(maxLoad / LOAD_STEP_ROUNDING_KG) * LOAD_STEP_ROUNDING_KG,
                border: { color: CHART_AXIS_BORDER_COLOR },
                title: {
                  display: true,
                  text: 'Carico (kg)',
                  color: CHART_TEXT_SECONDARY,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TITLE_FONT_SIZE, weight: 600 },
                },
                grid: { color: CHART_GRID_COLOR },
                ticks: {
                  color: CHART_TEXT_SECONDARY,
                  stepSize: LOAD_STEP_ROUNDING_KG,
                  padding: CHART_AXIS_PADDING_PX,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TICK_FONT_SIZE },
                },
              },
              y: {
                border: { color: CHART_AXIS_BORDER_COLOR },
                title: {
                  display: true,
                  text: 'Velocità Media (m/s)',
                  color: CHART_TEXT_SECONDARY,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TITLE_FONT_SIZE, weight: 600 },
                },
                grid: { color: CHART_GRID_COLOR },
                ticks: {
                  color: CHART_TEXT_SECONDARY,
                  padding: CHART_AXIS_PADDING_PX,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TICK_FONT_SIZE },
                },
                min: 0,
              },
            },
          },
        });
      }
    }

    // --- GRAFICO 2: Curva di Potenza Parabolica P = F * v ---
    if (powerCanvasRef.current) {
      if (powerChartRef.current) {
        powerChartRef.current.destroy();
        powerChartRef.current = null;
      }

      const powerLineData: { x: number; y: number }[] = [];
      for (let i = 0; i <= CURVE_POINTS_STEP_COUNT; i += 1) {
        const curL = (maxLoad * i) / CURVE_POINTS_STEP_COUNT;
        const curV = predictVelocityFromResults(results, curL);
        if (Number.isFinite(curV) && curV > 0) {
          const powerW = curL * GRAVITY_MPS2 * curV;
          powerLineData.push({ x: parseFloat(curL.toFixed(1)), y: parseFloat(powerW.toFixed(1)) });
        }
      }

      const pmaxPoint = [{ x: results.pmaxLoad, y: results.pmax }];
      const ctx2 = powerCanvasRef.current.getContext('2d');
      if (ctx2) {
        const gradient = ctx2.createLinearGradient(0, 0, 0, CHART_POWER_GRADIENT_HEIGHT_PX);
        gradient.addColorStop(0, CHART_POWER_FILL_TOP);
        gradient.addColorStop(1, CHART_POWER_FILL_BOTTOM);

        powerChartRef.current = new ChartJS(ctx2, {
          type: 'scatter',
          data: {
            datasets: [
              {
                label: `Pmax: ${results.pmax} W @ ${results.pmaxLoad} kg`,
                data: pmaxPoint,
                type: 'scatter',
                backgroundColor: CHART_SERIES_PMAX_COLOR,
                borderColor: CHART_SERIES_PMAX_BORDER,
                borderWidth: 2,
                pointRadius: 7,
                pointHoverRadius: 9,
                order: 0,
              },
              {
                label: 'Curva di Potenza P(L) = F·v',
                data: powerLineData,
                type: 'line',
                borderColor: CHART_SERIES_POWER_COLOR,
                backgroundColor: gradient,
                borderWidth: 2.5,
                fill: true,
                pointRadius: 0,
                tension: 0.35,
                order: 1,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: {
              legend: {
                position: 'top',
                align: 'start',
                labels: {
                  color: CHART_TEXT_SECONDARY,
                  usePointStyle: true,
                  boxWidth: CHART_LEGEND_BOX_PX,
                  boxHeight: CHART_LEGEND_BOX_PX,
                  padding: CHART_LEGEND_PADDING_PX,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TICK_FONT_SIZE, weight: 500 },
                },
              },
              tooltip: {
                backgroundColor: CHART_TOOLTIP_BG,
                titleColor: CHART_TOOLTIP_TITLE,
                bodyColor: CHART_TEXT_SECONDARY,
                borderColor: CHART_TOOLTIP_BORDER,
                borderWidth: 1,
                padding: CHART_TOOLTIP_PADDING_PX,
                cornerRadius: CHART_TOOLTIP_RADIUS_PX,
                titleFont: { family: CHART_FONT_FAMILY, size: 12, weight: 600 },
                bodyFont: { family: CHART_FONT_FAMILY, size: 11 },
              },
            },
            scales: {
              x: {
                type: 'linear',
                min: 0,
                max: Math.ceil(maxLoad / LOAD_STEP_ROUNDING_KG) * LOAD_STEP_ROUNDING_KG,
                border: { color: CHART_AXIS_BORDER_COLOR },
                title: {
                  display: true,
                  text: 'Carico (kg)',
                  color: CHART_TEXT_SECONDARY,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TITLE_FONT_SIZE, weight: 600 },
                },
                grid: { color: CHART_GRID_COLOR },
                ticks: {
                  color: CHART_TEXT_SECONDARY,
                  stepSize: LOAD_STEP_ROUNDING_KG,
                  padding: CHART_AXIS_PADDING_PX,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TICK_FONT_SIZE },
                },
              },
              y: {
                border: { color: CHART_AXIS_BORDER_COLOR },
                title: {
                  display: true,
                  text: 'Potenza Meccanica (Watt)',
                  color: CHART_TEXT_SECONDARY,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TITLE_FONT_SIZE, weight: 600 },
                },
                grid: { color: CHART_GRID_COLOR },
                ticks: {
                  color: CHART_TEXT_SECONDARY,
                  padding: CHART_AXIS_PADDING_PX,
                  font: { family: CHART_FONT_FAMILY, size: CHART_TICK_FONT_SIZE },
                },
                min: 0,
              },
            },
          },
        });
      }
    }

    return () => {
      fvChartRef.current?.destroy();
      fvChartRef.current = null;
      powerChartRef.current?.destroy();
      powerChartRef.current = null;
    };
  }, [points, results, mvt]);

  const modelLabel =
    results?.modelType === 'quadratic' ? 'Polinomiale 2° grado' : 'Lineare OLS';
  const sourceBadge =
    executionSource === EXECUTION_SOURCE_CLOUD ? 'Calcolo server' : 'Calcolo locale';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', minWidth: 0, maxWidth: '100%' }}>
      {/* Striscia Diagnostica Modello, Outlier IQR & ADR-01 Source */}
      {results ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            backgroundColor: '#0b0e14',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '0.65rem',
            padding: '0.55rem 0.85rem',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.18rem 0.55rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(110, 123, 242, 0.16)',
                color: '#a5b4fc',
                border: '1px solid rgba(110, 123, 242, 0.35)',
              }}
            >
              {modelLabel}
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.18rem 0.55rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(56, 189, 248, 0.12)',
                color: '#38bdf8',
              }}
            >
              {`Outlier filtrati IQR: ${results.outlierCount}`}
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                color: '#94a3b8',
              }}
            >
              {`Sbilanciamento F-V: ${results.imbalanceLabel} (${formatNumericValue(results.sfvPercent, 0)}%)`}
            </span>
          </div>

          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: '#34d399',
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              padding: '0.18rem 0.5rem',
              borderRadius: '999px',
            }}
          >
            {sourceBadge}
          </span>
        </div>
      ) : null}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
          gap: '1rem',
          minWidth: 0,
          maxWidth: '100%',
        }}
      >
        {/* Grafico F-V */}
        <div
          style={{
            background: 'var(--t7-bg-surface-1, #11141A)',
            border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
            borderRadius: 'var(--t7-radius-md, 10px)',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            minWidth: 0,
            maxWidth: '100%',
            overflowX: 'auto',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--t7-text-primary, #F3F5F7)' }}>
              Profilo Carico-Velocità (F-V)
            </span>
            {results ? (
              <span
                className="t7-tabular"
                style={{
                  fontSize: '0.74rem',
                  fontFamily: 'var(--t7-font-mono, monospace)',
                  background: 'var(--t7-bg-surface-2, #171B23)',
                  color: 'var(--t7-text-secondary, #A3ADBD)',
                  padding: '0.18rem 0.5rem',
                  borderRadius: 'var(--t7-radius-sm, 6px)',
                  border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {results.equation}
              </span>
            ) : null}
          </div>
          <div style={{ position: 'relative', height: '268px', width: '100%', minWidth: 0 }}>
            <canvas ref={fvCanvasRef} />
          </div>
        </div>

        {/* Grafico Curva di Potenza */}
        <div
          style={{
            background: 'var(--t7-bg-surface-1, #11141A)',
            border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
            borderRadius: 'var(--t7-radius-md, 10px)',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            minWidth: 0,
            maxWidth: '100%',
            overflowX: 'auto',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--t7-text-primary, #F3F5F7)' }}>
              Curva di Potenza Meccanica P(L) = F·v
            </span>
            {results ? (
              <span
                className="t7-tabular"
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  background: 'var(--t7-status-caution-bg, rgba(240, 180, 41, 0.12))',
                  color: 'var(--t7-status-caution, #F0B429)',
                  padding: '0.18rem 0.5rem',
                  borderRadius: 'var(--t7-radius-sm, 6px)',
                  border: '1px solid rgba(240, 180, 41, 0.28)',
                  whiteSpace: 'nowrap',
                }}
              >
                {`Pmax: ${formatNumericValue(results.pmax, 0)} W`}
              </span>
            ) : null}
          </div>
          <div style={{ position: 'relative', height: '268px', width: '100%' }}>
            <canvas ref={powerCanvasRef} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default ForceVelocityProfiler;
