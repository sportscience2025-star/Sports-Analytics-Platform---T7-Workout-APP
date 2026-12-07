/**
 * src/components/wizard/ProgramTimelineTable.tsx
 * Tabella compatta per la visualizzazione della timeline delle settimane del macrociclo.
 * Collocata in cima alla sezione operativa del programma.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee nell'interfaccia.
 * - Regola 02: Single responsibility, modularita e commenti chiari.
 * - Regola R1: Zero any, TypeScript strict.
 */

import React from 'react';
import type { PhaseBlueprint } from '../../types/program';

interface ProgramTimelineTableProps {
  phases: PhaseBlueprint[];
}

interface TimelineRow {
  phase: PhaseBlueprint;
  startWeek: number;
  endWeek: number;
  weekLabel: string;
}

const TIMELINE_CELL_COMPACT: React.CSSProperties = {
  minWidth: '88px',
};

const TIMELINE_CELL_RANGE: React.CSSProperties = {
  minWidth: '124px',
};

const TIMELINE_CELL_PHASE: React.CSSProperties = {
  minWidth: '185px',
};

/**
 * Restituisce lo stile calibrato del micro-badge di volume nella tabella timeline.
 *
 * @param volumeTier - Livello di volume della fase ('Alto' | 'Medio' | 'Basso' | altro)
 * @returns Oggetto stile CSS coerente con la gerarchia WHOOP/Linear
 */
function getVolumeBadgeStyle(volumeTier: string): React.CSSProperties {
  if (volumeTier === 'Alto') {
    return {
      background: 'rgba(94, 106, 210, 0.14)',
      color: '#9BA5F5',
      border: '1px solid rgba(94, 106, 210, 0.30)',
    };
  }
  if (volumeTier === 'Medio') {
    return {
      background: 'var(--t7-bg-surface-2, #171B23)',
      color: 'var(--t7-text-secondary, #A3ADBD)',
      border: '1px solid var(--t7-border-default, rgba(255, 255, 255, 0.12))',
    };
  }
  return {
    background: 'rgba(22, 199, 132, 0.12)',
    color: 'var(--t7-status-optimal, #16C784)',
    border: '1px solid rgba(22, 199, 132, 0.28)',
  };
}

/**
 * Componente per il rendering della tabella di progressione temporale a settimane.
 * Calcola l'intervallo temporale cumulativo per ciascuna fase senza troncamenti di testo
 * ne rotture innaturali dei range numerici.
 *
 * @param props - Oggetto contenente l'elenco delle fasi del programma
 * @returns Elemento JSX della tabella timeline
 */
export const ProgramTimelineTable: React.FC<ProgramTimelineTableProps> = ({ phases }) => {
  let cumulativeWeek = 1;
  const rows: TimelineRow[] = phases.map((phase) => {
    const startWeek = cumulativeWeek;
    const endWeek = cumulativeWeek + phase.durationWeeks - 1;
    cumulativeWeek = endWeek + 1;
    return {
      phase,
      startWeek,
      endWeek,
      weekLabel: startWeek === endWeek ? `Sett. ${startWeek}` : `Sett. ${startWeek} - ${endWeek}`
    };
  });

  return (
    <section
      aria-label="Timeline Settimane e Suddivisione Programma"
      style={{
        background: 'var(--t7-bg-surface-1, #11141A)',
        border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
        borderRadius: 'var(--t7-radius-md, 10px)',
        padding: '1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h4 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--t7-text-primary, #F3F5F7)', margin: 0 }}>
            Timeline Settimane &amp; Suddivisione Macrociclo
          </h4>
          <span style={{ fontSize: '0.8rem', color: 'var(--t7-text-secondary, #A3ADBD)' }}>
            Architettura temporale delle fasi di carico, intensita target e progressione metodologica.
          </span>
        </div>
      </div>

      <div className="t7-table-scroll-wrap">
        <table className="prog-table t7-timeline-table">
          <thead>
            <tr>
              <th style={TIMELINE_CELL_COMPACT}>Settimane</th>
              <th style={TIMELINE_CELL_PHASE}>Fase &amp; Obiettivo</th>
              <th style={TIMELINE_CELL_COMPACT}>Volume</th>
              <th style={TIMELINE_CELL_RANGE}>Intensita Target</th>
              <th style={TIMELINE_CELL_COMPACT}>Cap RPE</th>
              <th className="t7-col-focus">Focus Metodologico</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ phase, weekLabel }) => (
              <tr key={phase.phaseIndex}>
                <td className="t7-col-nowrap" style={TIMELINE_CELL_COMPACT}>
                  <strong style={{ color: 'var(--t7-status-info, #38BDF8)', fontWeight: 600 }}>{weekLabel}</strong>
                  <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--t7-text-muted, #7A8599)' }}>
                    ({phase.durationWeeks} sett.)
                  </span>
                </td>
                <td style={TIMELINE_CELL_PHASE}>
                  <div style={{ fontWeight: 600, color: 'var(--t7-text-primary, #F3F5F7)', lineHeight: 1.35 }}>
                    {phase.name.startsWith('Fase') || phase.name.startsWith('Blocco')
                      ? phase.name
                      : `Fase ${phase.phaseIndex}: ${phase.name}`}
                  </div>
                  {phase.kneeRomLimitDeg && (
                    <span
                      className="t7-tabular"
                      style={{
                        display: 'inline-block',
                        fontSize: '0.72rem',
                        color: 'var(--t7-status-optimal, #16C784)',
                        marginTop: '0.25rem',
                      }}
                    >
                      ROM Ginocchio: {phase.kneeRomLimitDeg} deg
                    </span>
                  )}
                </td>
                <td className="t7-col-nowrap" style={TIMELINE_CELL_COMPACT}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '0.18rem 0.5rem',
                      borderRadius: 'var(--t7-radius-sm, 6px)',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      ...getVolumeBadgeStyle(phase.volumeTier),
                    }}
                  >
                    {phase.volumeTier}
                  </span>
                </td>
                <td className="t7-col-nowrap" style={TIMELINE_CELL_RANGE}>
                  <strong style={{ color: 'var(--t7-text-primary, #F3F5F7)', fontWeight: 600 }}>
                    {phase.intensityPctRange[0]}% - {phase.intensityPctRange[1]}% 1RM
                  </strong>
                </td>
                <td className="t7-col-nowrap" style={TIMELINE_CELL_COMPACT}>
                  <span style={{ color: 'var(--t7-status-caution, #F0B429)', fontWeight: 600 }}>
                    RPE &lt;= {phase.rpeCap}
                  </span>
                </td>
                <td className="t7-col-focus">
                  {phase.weeklyFocus}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
