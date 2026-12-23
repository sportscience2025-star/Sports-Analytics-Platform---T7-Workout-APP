/**
 * src/components/wizard/WizardProgramView.tsx
 * Scopo: Vista completa del programma generato (header, azioni, box evidenze, timeline, fase attiva, razionale e dossier stampa).
 * Usato da: WorkoutWizardView.tsx.
 * Dipende da: React, ../../types/program, ../../logic/pdf-exporter, ProgramActionsBar, ProgramTimelineTable, ProgramRationaleSection, ProgramPrintDossier, WizardEvidenceSummaryBox, WizardSessionCard, wizardConstants.
 */

import React from 'react';
import type { FormattedExercise, WorkoutProgram } from '../../types/program';
import type { PeriodizationDetailInfo } from '../../features/programming/useProgramming';
import { printWorkoutProgram } from '../../logic/pdf-exporter';
import { ProgramActionsBar } from './ProgramActionsBar';
import { ProgramTimelineTable } from './ProgramTimelineTable';
import { ProgramRationaleSection } from './ProgramRationaleSection';
import { ProgramPrintDossier } from './ProgramPrintDossier';
import { WizardEvidenceSummaryBox } from './WizardEvidenceSummaryBox';
import { WizardSessionCard } from './WizardSessionCard';
import { formatRiskLevelLabel, getRiskBadgeColor, type SwapTargetState } from './wizardConstants';

export interface WizardProgramViewProps {
  /** Programma generato da visualizzare. */
  readonly program: WorkoutProgram;
  /** Dettagli metodologici della periodizzazione attiva. */
  readonly periodizationDetail: PeriodizationDetailInfo;
  /** Indice della fase selezionata (1-based). */
  readonly activePhaseIndex: number;
  /** Callback selezione fase. */
  readonly onSelectPhase: (phaseIndex: number) => void;
  /** Callback esportazione Excel sicura. */
  readonly onExportExcel: (program: WorkoutProgram) => void;
  /** Callback backup JSON confinato. */
  readonly onBackupJson: () => void;
  /** Callback click esportazione Excel bloccata. */
  readonly onLockedExcelClick: () => void;
  /** Callback reset programma con opzione scroll in cima. */
  readonly onResetProgram: (scrollTop: boolean) => void;
  /** Callback modifica parametri esercizio. */
  readonly onEditExercise: (
    phaseIndex: number,
    sessionDay: string,
    exerciseIndex: number,
    updated: Partial<FormattedExercise>
  ) => void;
  /** Callback richiesta sostituzione esercizio. */
  readonly onRequestSwap: (target: SwapTargetState) => void;
  /** Callback eliminazione esercizio con annullamento. */
  readonly onDeleteExercise: (
    phaseIndex: number,
    sessionDay: string,
    exerciseIndex: number,
    exercise: FormattedExercise
  ) => void;
  /** Callback opzionale per avviare una seduta direttamente nel Workout Player. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[],
    sessionId: string
  ) => void;
  /** Callback opzionale per aprire la modale biomeccanica 3D di un esercizio. */
  readonly onOpenExerciseModal?: (exercise: FormattedExercise) => void;
}

/**
 * Renderizza la scheda di allenamento generata e il dossier A4 per la stampa.
 *
 * @param props - Programma, fase attiva e callback operative
 * @returns Sezione JSX completa della scheda generata
 */
export const WizardProgramView: React.FC<WizardProgramViewProps> = ({
  program,
  periodizationDetail,
  activePhaseIndex,
  onSelectPhase,
  onExportExcel,
  onBackupJson,
  onLockedExcelClick,
  onResetProgram,
  onEditExercise,
  onRequestSwap,
  onDeleteExercise,
  onLaunchSessionInPlayer,
  onOpenExerciseModal,
}) => {
  const riskBadge = getRiskBadgeColor(program.riskProfile.level);
  const currentPhase =
    program.phases.find((p) => p.phaseIndex === activePhaseIndex) || program.phases[0];

  return (
    <section
      style={{
        background: '#0f172a',
        border: '1px solid #1e293b',
        borderRadius: '0.5rem',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        maxWidth: '100%',
        minWidth: 0,
        overflowX: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      <div className="screen-only-program-view" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '100%', minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1rem',
            borderBottom: '1px solid #1e293b',
            paddingBottom: '1rem',
          }}
        >
          <div>
            <span style={{ fontSize: '0.75rem', color: '#6366f1', fontWeight: 700, textTransform: 'uppercase' }}>
              Scheda Generata con Successo
            </span>
            <h3 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#f8fafc', margin: '0.2rem 0' }}>
              Programma: {program.athleteName} - {program.sport}
            </h3>
            <div style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
              Metodo: <strong style={{ color: '#38bdf8' }}>{program.periodizationMethod}</strong> | Durata:{' '}
              <strong>{program.durationWeeks} Settimane</strong> | Rischio:{' '}
              <strong style={{ color: riskBadge.text }}>{formatRiskLevelLabel(program.riskProfile.level)}</strong>
            </div>
          </div>

          <ProgramActionsBar
            position="top"
            showReset={false}
            onExportExcel={() => onExportExcel(program)}
            onExportPdf={() => printWorkoutProgram(program)}
            onBackupJson={onBackupJson}
            onLockedExcelClick={onLockedExcelClick}
            onReset={() => onResetProgram(false)}
          />
        </div>

        <WizardEvidenceSummaryBox
          program={program}
          periodizationDetail={periodizationDetail}
          activePhaseIndex={activePhaseIndex}
          onSelectPhase={onSelectPhase}
        />

        <ProgramTimelineTable phases={program.phases} />

        {currentPhase && (
          <div
            style={{
              background: '#090d16',
              border: '1px solid #1e293b',
              borderRadius: '0.5rem',
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div
              className="phase-objective-card"
              style={{
                background: 'rgba(30, 41, 59, 0.4)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderLeft: '4px solid #10b981',
                padding: '1.25rem 1.5rem',
                borderRadius: '4px 12px 12px 4px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div>
                <h4 style={{ margin: '0 0 0.35rem 0', fontSize: '1.15rem', color: '#f8fafc', fontWeight: 700 }}>
                  Obiettivo della Fase
                </h4>
                <p style={{ color: '#94a3b8', fontSize: '0.875rem', lineHeight: 1.6, margin: 0 }}>
                  {currentPhase.weeklyFocus ||
                    `Sviluppo mirato degli adattamenti neurofisiologici con target intensità ${currentPhase.intensityPctRange[0]}-${currentPhase.intensityPctRange[1]}% 1RM e controllo della fatica.`}
                </p>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '1.5rem',
                  fontSize: '0.825rem',
                  color: '#94a3b8',
                  borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                  paddingTop: '0.65rem',
                }}
              >
                <span><strong style={{ color: '#f8fafc' }}>Volume:</strong> {currentPhase.volumeTier}</span>
                <span><strong style={{ color: '#f8fafc' }}>Intensità:</strong> {currentPhase.intensityPctRange[0]} - {currentPhase.intensityPctRange[1]}% 1RM</span>
                <span><strong style={{ color: '#f8fafc' }}>Focus:</strong> {currentPhase.weeklyFocus}</span>
                {currentPhase.rpeCap && <span><strong style={{ color: '#fcd34d' }}>Cap RPE:</strong> {currentPhase.rpeCap}</span>}
                {currentPhase.kneeRomLimitDeg && <span><strong style={{ color: '#34d399' }}>ROM Ginocchio:</strong> {currentPhase.kneeRomLimitDeg}° flessione max</span>}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '1.25rem' }}>
              {currentPhase.sessions.map((sess, sIdx) => (
                <WizardSessionCard
                  key={sIdx}
                  phaseIndex={currentPhase.phaseIndex}
                  session={sess}
                  onEditExercise={onEditExercise}
                  onRequestSwap={onRequestSwap}
                  onDeleteExercise={onDeleteExercise}
                  onLaunchSessionInPlayer={onLaunchSessionInPlayer}
                  onOpenExerciseModal={onOpenExerciseModal}
                />
              ))}
            </div>
          </div>
        )}

        <ProgramRationaleSection
          rationale={program.rationale}
          periodizationMethod={program.periodizationMethod}
          periodizationDetail={periodizationDetail}
          clinicalNotes={program.riskProfile.notes}
        />

        <ProgramActionsBar
          position="bottom"
          onExportExcel={() => onExportExcel(program)}
          onExportPdf={() => printWorkoutProgram(program)}
          onBackupJson={onBackupJson}
          onLockedExcelClick={onLockedExcelClick}
          onReset={() => onResetProgram(true)}
        />
      </div>

      <ProgramPrintDossier
        program={program}
        periodizationDetail={periodizationDetail}
      />
    </section>
  );
};
