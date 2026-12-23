/**
 * src/features/analysis/RoleBasedRagProxyPanel.tsx
 * Scopo: Facade principale dell'enclave UI Thin-Client per documenti riservati, verifica conflitti e bridge cross-modulo (Tier 3).
 * Usato da: `AnalysisView.tsx`, `src/features/analysis/index.ts`, `tests/role-based-rag-task029.test.ts`.
 * Dipende da: `FeatureGate`, `ui-state-utils`, `rag-proxy/`.
 */

import React from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ACCENT_CYAN,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import {
  RagCrossModuleSection,
  RagQuerySection,
  RagUploadSection,
  useRagProxyState,
} from './rag-proxy';

/**
 * Pannello principale di controllo per Enclave RAG Privata, Verifica Conflitti e Cross-Module Bridge (Tier 3).
 *
 * @returns Vista protetta da `FeatureGate` Tier 3 (`canAccessMultiStaffBunker`)
 */
export const RoleBasedRagProxyPanel: React.FC = () => {
  const state = useRagProxyState();

  return (
    <FeatureGate
      requiredTier="tier3"
      featureKey="canAccessMultiStaffBunker"
      title="Documenti riservati e controllo conflitti"
      description="L'archivio riservato del club con protezione dei dati sanitari, il controllo automatico dei conflitti tra schede e referti e l'invio all'archivio esercizi del club sono disponibili nel Piano Elite."
    >
      <div
        data-testid="role-based-rag-proxy-root"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* 1. Intestazione Documenti riservati */}
        <section
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '14px',
            padding: '1.15rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#34d399',
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              Archivio cifrato riservato al club
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: ACCENT_CYAN,
                background: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              Accesso filtrato per ruolo
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: state.canInspectMedicalRecords ? '#34d399' : '#fbbf24',
                background: state.canInspectMedicalRecords
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'rgba(251, 191, 36, 0.12)',
                border: state.canInspectMedicalRecords
                  ? '1px solid rgba(16, 185, 129, 0.35)'
                  : '1px solid rgba(251, 191, 36, 0.4)',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              {state.canInspectMedicalRecords
                ? `Ruolo: ${state.roleLabel} (Accesso clinico completo)`
                : `Ruolo: ${state.roleLabel} (Modalità mascherata Art. 348 c.p.)`}
            </span>
          </div>

          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Documenti riservati e controllo conflitti — {state.athleteDisplayName}
          </h3>
          <p style={{ margin: 0, fontSize: '0.84rem', color: TEXT_SECONDARY_CONTRAST }}>
            L&apos;indicizzazione dei documenti e la trascrizione delle note vocali avvengono interamente sul server protetto. I dati sanitari restano filtrati in base al tuo ruolo prima di ogni risposta.
          </p>
        </section>

        <RagUploadSection
          documentType={state.documentType}
          onDocumentTypeChange={state.setDocumentType}
          confidentiality={state.confidentiality}
          onConfidentialityChange={state.setConfidentiality}
          isUploading={state.isUploading}
          isRecordingAudio={state.isRecordingAudio}
          preferredAudioMime={state.preferredAudioMime}
          audioStatusNote={state.audioStatusNote}
          uploadError={state.uploadError}
          uploadReceipt={state.uploadReceipt}
          onFileSelected={state.handleFileSelected}
          onToggleVoiceNote={state.handleToggleVoiceNote}
        />

        <RagQuerySection
          athleteDisplayName={state.athleteDisplayName}
          role={state.role}
          hasClinicalLicense={state.hasClinicalLicense}
          queryText={state.queryText}
          onQueryTextChange={state.setQueryText}
          proposedExerciseName={state.proposedExerciseName}
          onProposedExerciseNameChange={state.setProposedExerciseName}
          proposedEccentricLoadKg={state.proposedEccentricLoadKg}
          onProposedEccentricLoadKgChange={state.setProposedEccentricLoadKg}
          targetLanguage={state.targetLanguage}
          onTargetLanguageChange={state.setTargetLanguage}
          enableCoachStyleCloning={state.enableCoachStyleCloning}
          onEnableCoachStyleCloningChange={state.setEnableCoachStyleCloning}
          isQuerying={state.isQuerying}
          ragError={state.ragError}
          activeConflict={state.activeConflict}
          ragResponse={state.ragResponse}
          planCheckResponse={state.planCheckResponse}
          onRunRagQuery={state.handleRunRagQuery}
          onVerifyWorkoutPlan={state.handleVerifyWorkoutPlan}
        />

        <RagCrossModuleSection
          baselineMetricKey={state.baselineMetricKey}
          onBaselineMetricKeyChange={state.setBaselineMetricKey}
          baselineValue={state.baselineValue}
          onBaselineValueChange={state.setBaselineValue}
          baselineResult={state.baselineResult}
          onSyncBaseline={state.handleSyncBaseline}
          vaultTitle={state.vaultTitle}
          onVaultTitleChange={state.setVaultTitle}
          vaultCorrectionNote={state.vaultCorrectionNote}
          onVaultCorrectionNoteChange={state.setVaultCorrectionNote}
          vaultResult={state.vaultResult}
          bridgeError={state.bridgeError}
          onSaveVaultClip={state.handleSaveVaultClip}
        />
      </div>
    </FeatureGate>
  );
};
