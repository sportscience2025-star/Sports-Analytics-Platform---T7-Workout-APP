/**
 * src/components/wizard/WizardEvidenceSummaryBox.tsx
 * Scopo: Box di sintesi evidenze scientifiche reali (da program.rationale), selettore fasi a pillole e card KPI della fase.
 * Usato da: WorkoutWizardView.tsx.
 * Dipende da: React, ../../types/program.
 */

import React from 'react';
import type { PhaseBlueprint, WorkoutProgram } from '../../types/program';
import type { PeriodizationDetailInfo } from '../../features/programming/useProgramming';

export interface WizardEvidenceSummaryBoxProps {
  /** Programma generato con razionale scientifico ed evidenze reali. */
  readonly program: WorkoutProgram;
  /** Dettagli descrittivi del metodo di periodizzazione attivo. */
  readonly periodizationDetail: PeriodizationDetailInfo;
  /** Indice della fase attualmente selezionata (1-based). */
  readonly activePhaseIndex: number;
  /** Callback per cambiare fase selezionata. */
  readonly onSelectPhase: (phaseIndex: number) => void;
}

/**
 * Rende il riepilogo reale delle evidenze integrate dal programma e i selettori a pillola delle fasi.
 *
 * @param props - Programma, dettaglio metodologico, fase attiva e callback di selezione
 * @returns Blocco JSX con box evidenze e navigazione fasi
 */
export const WizardEvidenceSummaryBox: React.FC<WizardEvidenceSummaryBoxProps> = ({
  program,
  periodizationDetail,
  activePhaseIndex,
  onSelectPhase,
}) => {
  const matchedEvidenceCount = program.rationale.matchedEvidence?.length ?? 0;
  const citationsCount = program.rationale.citations.length;
  const summaryBadgeLabel =
    matchedEvidenceCount > 0 || citationsCount > 0
      ? `${matchedEvidenceCount} ${matchedEvidenceCount === 1 ? 'evidenza correlata' : 'evidenze correlate'} · ${citationsCount} ${citationsCount === 1 ? 'riferimento bibliografico' : 'riferimenti bibliografici'}`
      : 'Nessuna evidenza esterna associata';
  const summaryBody =
    program.rationale.periodizationArchitecture ||
    program.rationale.vbtStrategy ||
    program.rationale.athleteProfile ||
    periodizationDetail.rationale;

  let cumulativeWeek = 1;

  return (
    <>
      <div
        className="rag-evidence-box"
        style={{
          background: 'linear-gradient(135deg, rgba(6, 78, 59, 0.4) 0%, rgba(15, 23, 42, 0.8) 100%)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          borderRadius: '0.5rem',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span
            style={{
              background: 'rgba(16, 185, 129, 0.2)',
              border: '1px solid #10b981',
              color: '#6ee7b7',
              fontSize: '0.75rem',
              fontWeight: 800,
              padding: '0.25rem 0.65rem',
              borderRadius: '0.25rem',
              letterSpacing: '0.05em',
            }}
          >
            EVIDENZE SCIENTIFICHE INTEGRATE
          </span>
          <span
            style={{
              fontSize: '0.75rem',
              color: '#cbd5e1',
              background: '#0f172a',
              padding: '0.2rem 0.5rem',
              borderRadius: '0.25rem',
              border: '1px solid #1e293b',
            }}
          >
            {summaryBadgeLabel}
          </span>
        </div>

        <div>
          <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#f8fafc', margin: '0 0 0.25rem 0' }}>
            Sintesi Metodologica: {periodizationDetail.name}
          </h4>
          <p style={{ fontSize: '0.825rem', color: '#cbd5e1', margin: 0, lineHeight: 1.55 }}>
            {summaryBody}
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>
            Esplora le {program.phases.length} Fasi del Programma
          </h4>
          <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
            Seleziona una fase per visualizzare le sedute operative e personalizzare gli esercizi.
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {program.phases.map((phase: PhaseBlueprint) => {
            const isActive = activePhaseIndex === phase.phaseIndex;
            const isDeload =
              phase.name.toLowerCase().includes('scarico') ||
              phase.name.toLowerCase().includes('taper');
            const weekStart = cumulativeWeek;
            const weekEnd = cumulativeWeek + phase.durationWeeks - 1;
            cumulativeWeek = weekEnd + 1;
            const weeksLabel =
              phase.durationWeeks > 1
                ? `SETTIMANE ${weekStart}-${weekEnd}`
                : `SETTIMANA ${weekStart}`;

            return (
              <button
                key={phase.phaseIndex}
                type="button"
                onClick={() => onSelectPhase(phase.phaseIndex)}
                style={{
                  padding: '0.65rem 1rem',
                  borderRadius: '0.5rem',
                  border: isActive
                    ? isDeload
                      ? '1px solid #34d399'
                      : '1px solid #10b981'
                    : '1px solid #334155',
                  background: isActive
                    ? 'linear-gradient(135deg, #059669 0%, #047857 100%)'
                    : '#1e293b',
                  color: isActive ? '#ffffff' : '#94a3b8',
                  boxShadow: isActive ? '0 4px 12px rgba(16, 185, 129, 0.3)' : 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  minWidth: '150px',
                }}
              >
                <span style={{ fontSize: '0.68rem', opacity: 0.85, fontWeight: 700, letterSpacing: '0.05em' }}>
                  {weeksLabel} | Fase {phase.phaseIndex}
                </span>
                <span style={{ fontSize: '0.85rem', fontWeight: 700, marginTop: '0.15rem' }}>
                  {phase.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
