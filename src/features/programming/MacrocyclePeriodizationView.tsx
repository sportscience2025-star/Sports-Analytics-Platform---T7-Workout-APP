/**
 * src/features/programming/MacrocyclePeriodizationView.tsx
 * Scopo: Facciata snella della vista interattiva macrociclo 4-24 settimane (DUP / BLOCK), con orchestrazione delegata a ./macrocycle/.
 * Usato da: AnamnesticTriageWizard.tsx, index.ts, tests/anamnestic-periodization.test.ts.
 * Dipende da: React, ./macrocycle/.
 */

import React from 'react';
import {
  MacrocycleExportRationalePanel,
  MacrocycleHeaderTimeline,
  MacrocycleSessionEditor,
  buildTimelineWeeks,
  useMacrocycleController,
  type MacrocyclePeriodizationViewProps,
  type SafePoolOption,
  type TimelineWeekSlot,
} from './macrocycle';

export { buildTimelineWeeks };
export type {
  MacrocyclePeriodizationViewProps,
  SafePoolOption,
  TimelineWeekSlot,
};

/**
 * Vista interattiva del Macrociclo 4-24 settimane (modelli DUP e BLOCK).
 *
 * @param props - Risposta `MacrocycleTier2Response` e callback opzionali di modifica/export/player
 * @returns Interfaccia del macrociclo periodizzato
 */
export const MacrocyclePeriodizationView: React.FC<MacrocyclePeriodizationViewProps> = ({
  macrocycle,
  onMacrocycleChange,
  onLaunchSessionInPlayer,
  onBackToWizard,
}) => {
  const ctrl = useMacrocycleController({
    macrocycle,
    onMacrocycleChange,
    onLaunchSessionInPlayer,
  });

  return (
    <section
      aria-label="Periodizzazione Macrociclo Piano Pro"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      <MacrocycleHeaderTimeline
        program={ctrl.program}
        triage={ctrl.triage}
        volumeMetrics={ctrl.volumeMetrics}
        timelineWeeks={ctrl.timelineWeeks}
        activePhase={ctrl.activePhase}
        canLaunchPlayer={Boolean(ctrl.activeSession && typeof onLaunchSessionInPlayer === 'function')}
        focusedControlId={ctrl.focusedControlId}
        onBackToWizard={onBackToWizard}
        onLaunchPlayer={ctrl.handleLaunchPlayer}
        onSelectWeekPhase={ctrl.handleSelectPhase}
        onControlFocus={ctrl.handleFocus}
        onControlBlur={ctrl.handleBlur}
      />

      {ctrl.activePhase && (
        <MacrocycleSessionEditor
          phases={ctrl.program.phases}
          activePhase={ctrl.activePhase}
          selectedSessionIndex={ctrl.selectedSessionIndex}
          activeSession={ctrl.activeSession}
          safePoolOptions={ctrl.safePoolOptions}
          substitutionError={ctrl.substitutionError}
          repsDrafts={ctrl.repsDrafts}
          focusedControlId={ctrl.focusedControlId}
          onSelectPhase={ctrl.handleSelectPhase}
          onSelectSession={ctrl.setSelectedSessionIndex}
          onSubstituteExercise={ctrl.handleSubstituteExercise}
          onEditSets={ctrl.handleEditSets}
          onRepsDraftChange={ctrl.handleRepsDraftChange}
          onRepsBlur={ctrl.handleRepsBlur}
          onEditLoadKg={ctrl.handleEditLoadKg}
          onEditNotes={ctrl.handleEditNotes}
          onControlFocus={ctrl.handleFocus}
          onControlBlur={ctrl.handleBlur}
        />
      )}

      <MacrocycleExportRationalePanel
        program={ctrl.program}
        groundedSources={ctrl.groundedSources}
        aiQuotaPct={ctrl.aiQuotaPct}
        ragUsed={ctrl.ragUsed}
        exportingFormat={ctrl.exportingFormat}
        exportStatusMessage={ctrl.exportStatusMessage}
        exportErrorMessage={ctrl.exportErrorMessage}
        focusedControlId={ctrl.focusedControlId}
        onExport={(format) => {
          void ctrl.handleExport(format);
        }}
        onControlFocus={ctrl.handleFocus}
        onControlBlur={ctrl.handleBlur}
      />
    </section>
  );
};

export default MacrocyclePeriodizationView;
