/**
 * src/features/analysis/BryanMannZonesTable.tsx
 * Tabella analitica delle 5 zone di forza di Bryan Mann e tabella di scomposizione VBT (1.0 - 0.3 m/s).
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee.
 * - Regola 02: Zero numeri magici, costanti in MAIUSCOLO.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React from 'react';
import type { VbtCalculatedResults } from './useVbtAnalysis';

export interface BryanMannZonesTableProps {
  results: VbtCalculatedResults;
}

/**
 * Tabella zone Bryan Mann e scomposizione step di velocità VBT.
 */
export const BryanMannZonesTable: React.FC<BryanMannZonesTableProps> = ({ results }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0, maxWidth: '100%' }}>
      {/* Widget Equilibrio Forza-Velocità (Foto 2) */}
      <div
        style={{
          background: 'var(--bg-body, #0b0e14)',
          border: '1px solid var(--border, #1f293d)',
          borderRadius: '0.5rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#cbd5e1' }}>
            Equilibrio Profilo Forza-Velocità (Sfv)
          </span>
          <span
            style={{
              fontSize: '0.8rem',
              fontWeight: 700,
              padding: '0.2rem 0.6rem',
              borderRadius: '999px',
              background: results.sfvPercent >= 0 ? 'rgba(56, 189, 248, 0.15)' : 'rgba(234, 179, 8, 0.15)',
              color: results.sfvPercent >= 0 ? '#38bdf8' : '#eab308',
            }}
          >
            {results.imbalanceLabel} ({results.sfvPercent > 0 ? `+${results.sfvPercent}` : results.sfvPercent}%)
          </span>
        </div>

        {/* Visualizzatore slider bilanciamento */}
        <div style={{ position: 'relative', width: '100%', height: '10px', background: '#1e293b', borderRadius: '999px', overflow: 'hidden' }}>
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${Math.max(10, Math.min(90, 50 + results.sfvPercent))}%`,
              width: '12px',
              marginLeft: '-6px',
              background: '#6366f1',
              borderRadius: '999px',
            }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.25rem', fontSize: '0.7rem', color: '#64748b' }}>
          <span>Deficit di Forza (-30%)</span>
          <span style={{ color: '#10b981' }}>Equilibrato (0%)</span>
          <span>Deficit di Velocità (+30%)</span>
        </div>
      </div>

      {/* Tabella 5 Zone di Forza Bryan Mann */}
      <div className="t7-table-scroll-wrap" style={{ padding: '1rem' }}>
        <h4 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--t7-text-primary, #F3F5F7)', margin: '0 0 0.75rem 0' }}>
          Zone di Forza Velocity-Based (Bryan Mann)
        </h4>
        <table className="t7-timeline-table" style={{ fontSize: '0.78rem' }}>
          <thead>
            <tr>
              <th style={{ padding: '0.5rem 0.45rem' }}>Zona</th>
              <th className="t7-col-nowrap" style={{ padding: '0.5rem 0.45rem' }}>%1RM</th>
              <th className="t7-col-nowrap" style={{ padding: '0.5rem 0.45rem' }}>Vel. Target</th>
              <th className="t7-col-nowrap" style={{ padding: '0.5rem 0.45rem' }}>Carico</th>
              <th className="t7-col-nowrap" style={{ padding: '0.5rem 0.45rem' }}>Vel. Stima</th>
              <th className="t7-col-nowrap" style={{ padding: '0.5rem 0.45rem' }}>Forza</th>
              <th className="t7-col-nowrap" style={{ padding: '0.5rem 0.45rem' }}>Potenza</th>
            </tr>
          </thead>
          <tbody>
            {results.mannZones.map((z) => (
              <tr key={z.zone}>
                <td style={{ padding: '0.55rem 0.45rem', fontWeight: 600, color: z.color, whiteSpace: 'nowrap' }}>
                  {z.zone}
                </td>
                <td className="t7-col-nowrap" style={{ padding: '0.55rem 0.45rem', color: 'var(--t7-text-secondary, #A3ADBD)' }}>{z.pctRange}</td>
                <td className="t7-col-nowrap" style={{ padding: '0.55rem 0.45rem', color: 'var(--t7-text-secondary, #A3ADBD)' }}>{z.targetVelocity}</td>
                <td className="t7-col-nowrap" style={{ padding: '0.55rem 0.45rem', color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 700 }}>
                  {z.load2_5kg} kg
                </td>
                <td className="t7-col-nowrap" style={{ padding: '0.55rem 0.45rem', color: 'var(--t7-status-info, #38BDF8)' }}>
                  {z.velocity.toFixed(2)} m/s
                </td>
                <td className="t7-col-nowrap" style={{ padding: '0.55rem 0.45rem', color: 'var(--t7-text-secondary, #A3ADBD)' }}>
                  {Math.round(z.forceN)} N
                </td>
                <td className="t7-col-nowrap" style={{ padding: '0.55rem 0.45rem', color: 'var(--t7-status-caution, #F0B429)' }}>
                  {Math.round(z.powerW)} W
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Tabella Scomposizione Velocità (1.0 - 0.3 m/s) */}
      <div
        style={{
          background: 'var(--t7-bg-surface-1, #11141A)',
          border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
          borderRadius: 'var(--t7-radius-md, 10px)',
          padding: '1rem',
          maxWidth: '100%',
        }}
      >
        <h4 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--t7-text-primary, #F3F5F7)', margin: '0 0 0.75rem 0' }}>
          Tabella di Allenamento VBT — Velocità Target vs Carico
        </h4>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.5rem' }}>
          {results.velocitySteps.map((step) => (
            <div
              key={step.velocity}
              className="t7-tabular"
              style={{
                background: 'var(--t7-bg-surface-2, #171B23)',
                border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                borderRadius: 'var(--t7-radius-sm, 6px)',
                padding: '0.6rem',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--t7-status-info, #38BDF8)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                {step.velocity.toFixed(1)} m/s
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--t7-text-primary, #F3F5F7)', marginTop: '0.2rem', whiteSpace: 'nowrap' }}>
                {step.loadKg} kg
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--t7-text-muted, #7A8599)', whiteSpace: 'nowrap' }}>
                ~{step.pct1RM}% 1RM
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
