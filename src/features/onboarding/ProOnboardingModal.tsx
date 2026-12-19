/**
 * src/features/onboarding/ProOnboardingModal.tsx
 * Wizard modale WAI-ARIA per TASK-012 (FLOW-1B Pro Coach Onboarding - Tier 2):
 * - Verifica fiscale P.IVA / VIES, ATECO, Codice SDI, INI-PEC Two-Way OTP
 * - Albi sanitari (FNOMCEO, FNOFI, TSRM-PSTRP, FNOB) + confinamento ORCID Art. 348 c.p.
 * - Stripe Identity 3D / Connect IBAN + stato intermedio PRO_SANDBOX
 * - Contrattualistica coach-atleta con tetto MAX_ATHLETES_TIER2 (50) su silo1_pro
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useState } from 'react';
import { MAX_ATHLETES_TIER2 } from '../../types/tier';
import { useModalDialog } from '../../hooks/useModalDialog';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import type { ProOnboardingClient } from '../../services/api/pro-onboarding-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { FiscalVerificationForm } from './FiscalVerificationForm';
import { CoachAthleteContractSetup } from './CoachAthleteContractSetup';
import {
  useProOnboarding,
  type ProOnboardingStepId,
  type SanitizedProOnboardingRecord,
} from './useProOnboarding';

export const PRO_ONBOARDING_MODAL_MAX_WIDTH_PX = 720;
export const PRO_ONBOARDING_MODAL_Z_INDEX = 1285;
export const PRO_ONBOARDING_BACKDROP_BG = 'rgba(5, 7, 10, 0.86)';

const PRO_STEP_LABELS: Readonly<Record<ProOnboardingStepId, string>> = Object.freeze({
  fiscal_verification: '1. Verifica Fiscale P.IVA, Albi Sanitari & KYC Stripe',
  contract_setup: `2. Contrattualistica Studio & Cap ${MAX_ATHLETES_TIER2} Atleti`,
  completed: '3. Profilo Professionale Attivo',
});

export interface ProOnboardingModalProps {
  /** Controlla l'apertura della modale wizard FLOW-1B. */
  readonly isOpen: boolean;
  /** Callback invocata alla chiusura (Chiudi o Escape). */
  readonly onClose: () => void;
  /** Callback opzionale invocata al salvataggio su Silo 1 Pro. */
  readonly onComplete?: (record: SanitizedProOnboardingRecord) => void;
  /** Client API BFF opzionale per collaudo deterministico. */
  readonly client?: ProOnboardingClient;
}

/**
 * Modale accessibile WAI-ARIA per l'onboarding autonomo Professionisti P.IVA (FLOW-1B #07).
 *
 * @param props - Stato apertura, handler chiusura/completamento e client opzionale
 * @returns Dialog glassmorphism Dark Cockpit o null quando chiuso
 */
export const ProOnboardingModal: React.FC<ProOnboardingModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  client,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });
  const proOnboarding = useProOnboarding({
    client,
    onCompleted: onComplete,
  });
  const { state } = proOnboarding;
  const [closeFocused, setCloseFocused] = useState<boolean>(false);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: PRO_ONBOARDING_MODAL_Z_INDEX,
        backgroundColor: PRO_ONBOARDING_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        boxSizing: 'border-box',
        overflowY: 'auto',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: `${PRO_ONBOARDING_MODAL_MAX_WIDTH_PX}px`,
          maxHeight: '92vh',
          overflowY: 'auto',
          borderRadius: '18px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          padding: '1.25rem',
          boxSizing: 'border-box',
          color: TEXT_PRIMARY_CONTRAST,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <span
              style={{
                display: 'inline-block',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: ACCENT_CYAN,
                marginBottom: '0.2rem',
              }}
            >
              Configurazione Studio Professionale (Piano Professionisti)
            </span>
            <h2
              id={titleId}
              style={{
                margin: 0,
                fontSize: '1.15rem',
                fontWeight: 700,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              {PRO_STEP_LABELS[state.currentStep]}
            </h2>
            <p
              id={descriptionId}
              style={{
                margin: '0.25rem 0 0',
                fontSize: '0.8125rem',
                color: TEXT_SECONDARY_CONTRAST,
              }}
            >
              Setup fiscale (P.IVA/ATECO/INI-PEC), Albi FNOMCEO/FNOFI/TSRM-PSTRP/FNOB,
              profilo scientifico ORCID e contrattualistica nell'area professionale riservata.
            </p>
          </div>

          <button
            type="button"
            aria-label="Chiudi Onboarding Pro"
            onClick={onClose}
            onFocus={(event) => {
              if (isKeyboardFocusTarget(event.currentTarget)) {
                setCloseFocused(true);
              }
            }}
            onBlur={() => setCloseFocused(false)}
            style={{
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.9rem',
              flexShrink: 0,
              whiteSpace: 'nowrap',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 600,
              cursor: 'pointer',
              ...getCommonFocusStyle(closeFocused),
            }}
          >
            Chiudi
          </button>
        </header>

        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              color: TEXT_MUTED_SAFE,
              marginBottom: '0.35rem',
            }}
          >
            <span>Avanzamento Onboarding Pro</span>
            <span>{proOnboarding.progressPercent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Avanzamento wizard Onboarding Pro"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={proOnboarding.progressPercent}
            style={{
              width: '100%',
              height: '8px',
              borderRadius: '999px',
              backgroundColor: SURFACE_DARK_BG,
              overflow: 'hidden',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <div
              style={{
                width: `${proOnboarding.progressPercent}%`,
                height: '100%',
                backgroundColor: ACCENT_CYAN,
                transition: 'width 180ms ease',
              }}
            />
          </div>
        </div>

        {state.currentStep === 'fiscal_verification' && (
          <FiscalVerificationForm
            professionalTrack={state.professionalTrack}
            businessName={state.businessName}
            vatNumber={state.vatNumber}
            atecoCode={state.atecoCode}
            sdiRecipientCode={state.sdiRecipientCode}
            certifiedPecEmail={state.certifiedPecEmail}
            healthcareRegister={state.healthcareRegister}
            registerEnrollmentNumber={state.registerEnrollmentNumber}
            orcidId={state.orcidId}
            taxVerified={state.taxVerified}
            pecOtpInput={state.pecOtpInput}
            pecVerified={state.pecVerified}
            stripeIdentitySessionId={state.stripeIdentitySessionId}
            stripeConnectIban={state.stripeConnectIban}
            insurancePolicyNumber={state.insurancePolicyNumber}
            requestManualReviewSandbox={state.requestManualReviewSandbox}
            isSubmitting={state.isSubmitting}
            errorMessage={state.errorMessage}
            onTrackChange={proOnboarding.setProfessionalTrack}
            onBusinessNameChange={proOnboarding.setBusinessName}
            onVatChange={proOnboarding.setVatNumber}
            onAtecoChange={proOnboarding.setAtecoCode}
            onSdiChange={proOnboarding.setSdiRecipientCode}
            onPecEmailChange={proOnboarding.setCertifiedPecEmail}
            onHealthcareRegisterChange={proOnboarding.setHealthcareRegister}
            onEnrollmentNumberChange={proOnboarding.setRegisterEnrollmentNumber}
            onOrcidChange={proOnboarding.setOrcidId}
            onPecOtpChange={proOnboarding.setPecOtpInput}
            onStripeSessionChange={proOnboarding.setStripeIdentitySessionId}
            onIbanChange={proOnboarding.setStripeConnectIban}
            onInsuranceChange={proOnboarding.setInsurancePolicyNumber}
            onSandboxToggle={proOnboarding.setRequestManualReviewSandbox}
            onVerifyTax={proOnboarding.verifyFiscalAndSendOtp}
            onVerifyOtp={proOnboarding.verifyPecOtp}
            onContinue={() => {
              proOnboarding.proceedToContractStep();
            }}
          />
        )}

        {state.currentStep === 'contract_setup' && (
          <CoachAthleteContractSetup
            studioDisplayName={state.studioDisplayName}
            plannedAthleteSlots={state.plannedAthleteSlots}
            monthlyFeeEur={state.monthlyFeeEur}
            cancellationNoticeHours={state.cancellationNoticeHours}
            includeClinicalDisclaimer={state.includeClinicalDisclaimer}
            gdprControllerNoticeAccepted={state.gdprControllerNoticeAccepted}
            contractAccepted={state.contractAccepted}
            athleteCapExceeded={proOnboarding.athleteCapExceeded}
            isSubmitting={state.isSubmitting}
            errorMessage={state.errorMessage}
            onStudioNameChange={proOnboarding.setStudioDisplayName}
            onAthleteSlotsChange={proOnboarding.setPlannedAthleteSlots}
            onMonthlyFeeChange={proOnboarding.setMonthlyFeeEur}
            onCancellationHoursChange={proOnboarding.setCancellationNoticeHours}
            onClinicalDisclaimerChange={proOnboarding.setIncludeClinicalDisclaimer}
            onGdprNoticeChange={proOnboarding.setGdprControllerNoticeAccepted}
            onContractAcceptedChange={proOnboarding.setContractAccepted}
            onBack={() => proOnboarding.setStep('fiscal_verification')}
            onSubmit={proOnboarding.submitProOnboarding}
          />
        )}

        {state.currentStep === 'completed' && state.completionResult && (
          <section
            aria-label="Riepilogo attivazione Studio Professionale"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.875rem',
              padding: '1rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_SUBTLE_BG,
              border: `1px solid ${state.completionResult.sandboxMode ? 'rgba(240, 180, 41, 0.45)' : 'rgba(16, 185, 129, 0.4)'}`,
            }}
          >
            <div
              style={{
                fontSize: '1rem',
                fontWeight: 700,
                color: state.completionResult.sandboxMode ? '#F0B429' : '#34D399',
              }}
            >
              {state.completionResult.sandboxMode
                ? 'Studio Attivo in Modalità Verifica Compliance'
                : 'Studio Verificato Attivo (Badge Blu Professionista)'}
            </div>

            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: '0.75rem',
                margin: 0,
              }}
            >
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Stato KYC</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 700 }}>
                  {state.completionResult.kycStatus}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Archivio Dati</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 700 }}>
                  Area Professionale Riservata
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Atti Clinici (Art. 348 c.p.)</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 700 }}>
                  {state.completionResult.canPerformClinicalActs
                    ? `Abilitati (${state.completionResult.healthcareRegister ?? 'ALBO'})`
                    : 'Non abilitato (Solo Sport/Ricerca)'}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Cap Atleti Gestiti</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 700 }}>
                  {state.completionResult.plannedAthleteSlots} / {state.completionResult.maxAthletesCap}
                </dd>
              </div>
            </dl>

            <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST, wordBreak: 'break-all' }}>
              Hash Contratto SHA-256: {state.completionResult.contractTemplateHashSha256}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={proOnboarding.resetWizard}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 1rem',
                  borderRadius: '10px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: 'transparent',
                  color: TEXT_SECONDARY_CONTRAST,
                  cursor: 'pointer',
                }}
              >
                Nuova Configurazione
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 1.25rem',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: ACCENT_INDIGO,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Apri Coach Hub Pro
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
