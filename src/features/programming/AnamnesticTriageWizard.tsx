/**
 * src/features/programming/AnamnesticTriageWizard.tsx
 * Scopo: Facciata snella del wizard Programmazione Clinica (6 Mesi) su 119 patologie, con stato e UI in ./anamnestic-triage/.
 * Usato da: ProgrammingView.tsx, index.ts, tests/anamnestic-periodization.test.ts.
 * Dipende da: React, FeatureGate, ClinicalRedFlagAlert, MacrocyclePeriodizationView, ./anamnestic-triage/.
 */

import React from 'react';
import {
  DELOAD_VOLUME_REDUCTION_PCT,
  TIER2_AI_QUOTA_PCT,
} from '../../services/api/anamnestic-periodization-client';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ClinicalRedFlagAlert } from '../../components/common/ClinicalRedFlagAlert';
import {
  ACCENT_CYAN,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import { MacrocyclePeriodizationView } from './MacrocyclePeriodizationView';
import {
  TriageClassificationSummary,
  TriageConditionsSelector,
  TriageParametersForm,
  WIZARD_RADIUS_PX,
  useAnamnesticTriageState,
  type AnamnesticTriageWizardProps,
} from './anamnestic-triage';

export type { AnamnesticTriageWizardProps };

/**
 * Contenuto interno protetto dal FeatureGate Pro della Programmazione Clinica (6 Mesi).
 *
 * @param props - Macrociclo iniziale opzionale, callback di generazione e lancio player
 * @returns Wizard anamnestico e vista risultato macrociclo
 */
const AnamnesticTriageWizardContent: React.FC<AnamnesticTriageWizardProps> = ({
  initialMacrocycle = null,
  onMacrocycleGenerated,
  onLaunchSessionInPlayer,
  showEmbeddedPeriodization = true,
}) => {
  const s = useAnamnesticTriageState({
    initialMacrocycle,
    showEmbeddedPeriodization,
    onMacrocycleGenerated,
  });

  if (showEmbeddedPeriodization && s.activeSubView === 'periodization' && s.generatedMacrocycle) {
    return (
      <MacrocyclePeriodizationView
        macrocycle={s.generatedMacrocycle}
        onMacrocycleChange={s.handleMacrocycleUpdated}
        onLaunchSessionInPlayer={onLaunchSessionInPlayer}
        onBackToWizard={() => s.setActiveSubView('wizard')}
      />
    );
  }

  return (
    <section
      aria-label="Programmazione Clinica (6 Mesi) e Valutazione Anamnestica"
      style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%', boxSizing: 'border-box' }}
    >
      <div
        style={{
          padding: '1.25rem',
          borderRadius: `${WIZARD_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              padding: '0.2rem 0.65rem',
              borderRadius: '999px',
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              color: ACCENT_CYAN,
            }}
          >
            PROGRAMMAZIONE CLINICA (6 MESI) • VALIDAZIONE DETERMINISTICA ({TIER2_AI_QUOTA_PCT}%)
          </span>
          <span style={{ fontSize: '0.76rem', color: TEXT_MUTED_SAFE }}>
            Atleta: {s.resolvedAthleteName} | Ruolo: {s.roleLabel} | Licenza Clinica:{' '}
            {s.hasClinicalLicense ? 'Attiva' : 'Non sanitaria'}
          </span>
        </div>

        <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
          Programmazione Clinica (6 Mesi) — Anamnesi su {s.totalConditionsCount} Patologie
        </h2>
        <p style={{ margin: 0, fontSize: '0.84rem', color: TEXT_SECONDARY_CONTRAST, lineHeight: 1.5 }}>
          Seleziona eventuali patologie dal catalogo clinico ({s.totalConditionsCount} condizioni),
          inserisci la storia degli infortuni pregressi e configura il programma DUP o BLOCK fino a 24 settimane con
          scarico automatico -{DELOAD_VOLUME_REDUCTION_PCT}%.
        </p>
      </div>

      {s.redFlagPayload && (
        <ClinicalRedFlagAlert
          payload={s.redFlagPayload}
          variant="banner"
          roleOverride={s.role}
          hasClinicalLicenseOverride={s.hasClinicalLicense}
        />
      )}

      <TriageParametersForm
        injuryHistoryNotes={s.injuryHistoryNotes}
        patientType={s.patientType}
        level={s.level}
        goal={s.goal}
        sport={s.sport}
        durationWeeks={s.durationWeeks}
        daysPerWeek={s.daysPerWeek}
        model={s.model}
        focusedControlId={s.focusedControlId}
        onInjuryNotesChange={s.setInjuryHistoryNotes}
        onPatientTypeChange={s.setPatientType}
        onLevelChange={s.setLevel}
        onGoalChange={s.setGoal}
        onSportChange={s.setSport}
        onDurationWeeksChange={s.setDurationWeeks}
        onDaysPerWeekChange={s.setDaysPerWeek}
        onModelChange={s.setModel}
        onControlFocus={s.handleFocus}
        onControlBlur={s.handleBlur}
      />

      <TriageConditionsSelector
        totalConditionsCount={s.totalConditionsCount}
        availableCategories={s.availableCategories}
        filteredConditions={s.filteredConditions}
        selectedConditionIds={s.selectedConditionIds}
        categoryFilter={s.categoryFilter}
        searchQuery={s.searchQuery}
        focusedControlId={s.focusedControlId}
        onSearchChange={s.setSearchQuery}
        onCategoryChange={s.setCategoryFilter}
        onToggleCondition={s.toggleCondition}
        onClearConditions={s.clearConditions}
        onControlFocus={s.handleFocus}
        onControlBlur={s.handleBlur}
      />

      <TriageClassificationSummary
        triagePreview={s.triagePreview}
        isTriaging={s.isTriaging}
        isGenerating={s.isGenerating}
        requiresClinicalSupervision={s.clinicalRoleGuard.requiresClinicalSupervision}
        errorMessage={s.errorMessage}
        hasGeneratedMacrocycle={Boolean(s.generatedMacrocycle && showEmbeddedPeriodization)}
        model={s.model}
        durationWeeks={s.durationWeeks}
        focusedControlId={s.focusedControlId}
        onOpenGenerated={() => s.setActiveSubView('periodization')}
        onGenerate={() => {
          void s.handleGenerateMacrocycle();
        }}
        onControlFocus={s.handleFocus}
        onControlBlur={s.handleBlur}
      />
    </section>
  );
};

/**
 * Componente pubblico protetto da `FeatureGate` `requiredTier="tier2"` per il Triage Anamnestico 119.
 *
 * @param props - Proprietà opzionali del wizard e callback di passaggio alla periodizzazione/player
 * @returns Vista protetta da piano Pro
 */
export const AnamnesticTriageWizard: React.FC<AnamnesticTriageWizardProps> = (props) => {
  return (
    <FeatureGate
      requiredTier="tier2"
      title="Programmazione Clinica (6 Mesi)"
      description="La stratificazione clinica su 119 patologie (Escluso / Adattato / Idoneo) e la programmazione fino a 24 settimane con scarico automatico -40% sono riservate a Piano Pro e Piano Elite."
    >
      <AnamnesticTriageWizardContent {...props} />
    </FeatureGate>
  );
};

export default AnamnesticTriageWizard;
