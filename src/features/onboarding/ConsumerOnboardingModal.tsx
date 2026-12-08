/**
 * src/features/onboarding/ConsumerOnboardingModal.tsx
 * Wizard modale WAI-ARIA per TASK-011 (FLOW-1A Consumer Onboarding - Tier 1):
 * - Bivio AUTH_FORK (Login 1-Tap WebAuthn/OAuth vs Registrazione Standard vs Codice Azienda Movely)
 * - Age Gate obbligatorio (>= 18 anni)
 * - Parametri antropometrici per calcolo BMR server-side SRV_BMR_CALC e dolori articolari
 * - Questionario PAR-Q+ a 7 domande con attivazione MEDICAL_CAUTION (senza hard-block)
 * - Clickwrap Liability Waiver con consensi GDPR Art. 6, Art. 9 e Silo 3 Research opt-in
 *
 * Conforme a:
 * - ADR-01 (Thin Client), ADR-02 (Silo 1 Consumer + zero leak Movely HR),
 * - Regola 01 (TypeScript strict, zero any, zero emoji),
 * - Regola 02 (costanti MAIUSCOLE, JSDoc completo).
 */

import React, { useState } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import { useOptionalAuth } from '../../hooks/useAuth';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  MIN_CONSUMER_AGE_YEARS,
  MIN_HEIGHT_CM,
  MAX_HEIGHT_CM,
  MIN_WEIGHT_KG,
  MAX_WEIGHT_KG,
  type BiologicalSex,
  type ConsumerOnboardingClient,
} from '../../services/api/onboarding-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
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
import { CompanyCodeStep } from './CompanyCodeStep';
import { ParqQuestionnaireForm } from './ParqQuestionnaireForm';
import { ClickwrapWaiverSection } from './ClickwrapWaiverSection';
import {
  JOINT_PAIN_OPTIONS,
  useConsumerOnboarding,
  type OnboardingStepId,
  type SanitizedConsumerOnboardingRecord,
} from './useConsumerOnboarding';

export const CONSUMER_ONBOARDING_MODAL_MAX_WIDTH_PX = 680;
export const CONSUMER_ONBOARDING_MODAL_Z_INDEX = 1280;
export const CONSUMER_ONBOARDING_BACKDROP_BG = 'rgba(5, 7, 10, 0.86)';

const STEP_LABELS: Readonly<Record<OnboardingStepId, string>> = Object.freeze({
  auth_fork: '1. Accesso o Nuova Iscrizione (AUTH_FORK)',
  company_code: '2. Codice Azienda Movely Welfare',
  anamnesis: '3. Anamnesi Base & Age Gate >= 18',
  parq: '4. Screening Sanitario PAR-Q+ (7 Domande)',
  waiver: '5. Manleva Digitale & Consensi GDPR',
  completed: '6. Profilo Consumer Attivo (Silo 1)',
});

export interface ConsumerOnboardingModalProps {
  /** Controlla l'apertura della modale wizard FLOW-1A. */
  readonly isOpen: boolean;
  /** Callback invocata alla chiusura (pulsante Chiudi o Escape). */
  readonly onClose: () => void;
  /** Callback opzionale invocata al completamento dell'onboarding su Silo 1 Consumer. */
  readonly onComplete?: (record: SanitizedConsumerOnboardingRecord) => void;
  /** Client API opzionale (utile per test deterministici). */
  readonly client?: ConsumerOnboardingClient;
}

/**
 * Modale accessibile WAI-ARIA per il flusso completo Consumer Onboarding (FLOW-1A #01).
 *
 * @param props - Stato apertura, handler chiusura/completamento e client opzionale
 * @returns Dialog glassmorphism Dark Cockpit o null quando chiuso
 */
export const ConsumerOnboardingModal: React.FC<ConsumerOnboardingModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  client,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });
  const auth = useOptionalAuth();
  const onboarding = useConsumerOnboarding({
    client,
    onCompleted: onComplete,
  });
  const { state } = onboarding;

  const [quickLoginEmail, setQuickLoginEmail] = useState<string>('');
  const [quickLoginMessage, setQuickLoginMessage] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  if (!isOpen) {
    return null;
  }

  /**
   * Gestisce il ramo Login 1-Tap WebAuthn/OAuth tramite AuthContext se disponibile.
   */
  const handleOneTapLogin = async (): Promise<void> => {
    const cleanEmail = quickLoginEmail.trim();
    if (!cleanEmail.includes('@')) {
      setQuickLoginMessage('Inserisci un indirizzo email valido per l accesso rapido.');
      return;
    }
    if (auth) {
      try {
        await auth.login({ email: cleanEmail });
        setQuickLoginMessage(null);
        onClose();
      } catch (err) {
        setQuickLoginMessage(
          err instanceof Error ? err.message : 'Autenticazione 1-Tap non riuscita.'
        );
      }
      return;
    }
    setQuickLoginMessage('Accesso 1-Tap pronto in sessione applicativa.');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: CONSUMER_ONBOARDING_MODAL_Z_INDEX,
        backgroundColor: CONSUMER_ONBOARDING_BACKDROP_BG,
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
          maxWidth: `${CONSUMER_ONBOARDING_MODAL_MAX_WIDTH_PX}px`,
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
        {/* Header Modale e Pulsante Chiusura */}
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
              FLOW-1A | TIER 1 CONSUMER | SILO 1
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
              {STEP_LABELS[state.currentStep]}
            </h2>
            <p
              id={descriptionId}
              style={{
                margin: '0.25rem 0 0',
                fontSize: '0.8125rem',
                color: TEXT_SECONDARY_CONTRAST,
              }}
            >
              Configurazione guidata dell atleta Consumer con Age Gate (&gt;= {MIN_CONSUMER_AGE_YEARS}{' '}
              anni), bridge Movely opzionale e screening sanitario PAR-Q+.
            </p>
          </div>

          <button
            type="button"
            aria-label="Chiudi Onboarding Consumer"
            onClick={onClose}
            onFocus={(event) => {
              if (isKeyboardFocusTarget(event.currentTarget)) {
                setFocusedKey('close');
              }
            }}
            onBlur={() => setFocusedKey(null)}
            style={{
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.75rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 600,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedKey === 'close'),
            }}
          >
            Chiudi
          </button>
        </header>

        {/* Progress Bar Accessibile */}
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
            <span>Avanzamento Onboarding</span>
            <span>{onboarding.progressPercent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Avanzamento wizard Consumer Onboarding"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={onboarding.progressPercent}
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
                width: `${onboarding.progressPercent}%`,
                height: '100%',
                backgroundColor: ACCENT_CYAN,
                transition: 'width 180ms ease',
              }}
            />
          </div>
        </div>

        {/* STEP 1: AUTH_FORK */}
        {state.currentStep === 'auth_fork' && (
          <section
            aria-label="Scelta modalita di accesso o registrazione"
            style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '0.75rem',
              }}
            >
              <button
                type="button"
                onClick={() => onboarding.selectAuthFork('register_standard')}
                style={{
                  minHeight: '88px',
                  padding: '0.875rem',
                  borderRadius: '12px',
                  border: `1px solid rgba(94, 106, 210, 0.55)`,
                  backgroundColor: 'rgba(94, 106, 210, 0.16)',
                  color: TEXT_PRIMARY_CONTRAST,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.3rem',
                }}
              >
                <strong style={{ fontSize: '0.95rem' }}>Nuovo Profilo Consumer</strong>
                <span style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
                  Registrazione diretta con anamnesi, calcolo BMR server-side e PAR-Q+.
                </span>
              </button>

              <button
                type="button"
                onClick={() => onboarding.selectAuthFork('register_company_code')}
                style={{
                  minHeight: '88px',
                  padding: '0.875rem',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  backgroundColor: 'rgba(56, 189, 248, 0.12)',
                  color: TEXT_PRIMARY_CONTRAST,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.3rem',
                }}
              >
                <strong style={{ fontSize: '0.95rem' }}>Ho un Codice Azienda Movely</strong>
                <span style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
                  Collega il welfare aziendale con segregazione GDPR Art. 9 verso HR.
                </span>
              </button>
            </div>

            <div
              style={{
                padding: '0.875rem',
                borderRadius: '12px',
                backgroundColor: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.625rem',
              }}
            >
              <strong style={{ fontSize: '0.875rem', color: TEXT_PRIMARY_CONTRAST }}>
                Hai gia un account? Accesso rapido 1-Tap (WebAuthn / OAuth)
              </strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <input
                  type="email"
                  value={quickLoginEmail}
                  placeholder="atleta@esempio.it"
                  aria-label="Email per accesso rapido 1-Tap"
                  onChange={(event) => setQuickLoginEmail(event.target.value)}
                  style={{
                    flex: '1 1 200px',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_DARK_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    onboarding.selectAuthFork('login_1tap');
                    void handleOneTapLogin();
                  }}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0 1rem',
                    borderRadius: '10px',
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: SURFACE_CARD_BG,
                    color: ACCENT_CYAN,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Login 1-Tap
                </button>
              </div>
              {quickLoginMessage && (
                <div style={{ fontSize: '0.8125rem', color: TEXT_SECONDARY_CONTRAST }}>
                  {quickLoginMessage}
                </div>
              )}
            </div>
          </section>
        )}

        {/* STEP 2: COMPANY CODE */}
        {state.currentStep === 'company_code' && (
          <CompanyCodeStep
            companyCodeInput={state.companyCodeInput}
            verifiedCompany={state.verifiedCompany}
            isSubmitting={state.isSubmitting}
            errorMessage={state.errorMessage}
            onCodeChange={onboarding.setCompanyCodeInput}
            onValidateCode={() => onboarding.validateAndAttachCompanyCode()}
            onClearCode={onboarding.clearCompanyCode}
            onContinue={() => onboarding.setStep('anamnesis')}
            onSkipToStandard={() => {
              onboarding.clearCompanyCode();
              onboarding.setStep('anamnesis');
            }}
          />
        )}

        {/* STEP 3: ANAMNESIS & AGE GATE */}
        {state.currentStep === 'anamnesis' && (
          <section
            aria-label="Anamnesi base, Age Gate e parametri BMR"
            style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
          >
            {state.verifiedCompany && (
              <div
                style={{
                  padding: '0.625rem 0.875rem',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  color: '#34D399',
                  fontSize: '0.8125rem',
                }}
              >
                Bridge Movely collegato: {state.verifiedCompany.organizationName} (solo codice,
                zero dati sanitari condivisi).
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '0.75rem',
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.825rem' }}>
                <span>Email Consumer</span>
                <input
                  type="email"
                  value={state.email}
                  placeholder="mario.rossi@example.com"
                  onChange={(event) => onboarding.setEmail(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                    boxSizing: 'border-box',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.825rem' }}>
                <span>Data di Nascita (Age Gate &gt;= {MIN_CONSUMER_AGE_YEARS})</span>
                <input
                  type="date"
                  value={state.birthDate}
                  onChange={(event) => onboarding.setBirthDate(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${onboarding.isAdult ? SURFACE_BORDER_SUBTLE : ERROR_BORDER_COLOR}`,
                    color: TEXT_PRIMARY_CONTRAST,
                    boxSizing: 'border-box',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.825rem' }}>
                <span>Sesso Biologico (per SRV_BMR_CALC)</span>
                <select
                  value={state.biologicalSex}
                  onChange={(event) => onboarding.setBiologicalSex(event.target.value as BiologicalSex)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                    boxSizing: 'border-box',
                  }}
                >
                  <option value="MALE">Uomo (Mifflin-St Jeor +5)</option>
                  <option value="FEMALE">Donna (Mifflin-St Jeor -161)</option>
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.825rem' }}>
                <span>Statura (cm)</span>
                <input
                  type="number"
                  min={MIN_HEIGHT_CM}
                  max={MAX_HEIGHT_CM}
                  value={state.heightCm}
                  onChange={(event) => onboarding.setHeightCm(Number(event.target.value))}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                    boxSizing: 'border-box',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.825rem' }}>
                <span>Massa Corporea (kg)</span>
                <input
                  type="number"
                  min={MIN_WEIGHT_KG}
                  max={MAX_WEIGHT_KG}
                  step="0.5"
                  value={state.weightKg}
                  onChange={(event) => onboarding.setWeightKg(Number(event.target.value))}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                    boxSizing: 'border-box',
                  }}
                />
              </label>
            </div>

            {!onboarding.isAdult && (
              <div
                role="alert"
                style={{
                  padding: '0.75rem 0.875rem',
                  borderRadius: '10px',
                  backgroundColor: ERROR_SURFACE_BG,
                  border: `1px solid ${ERROR_BORDER_COLOR}`,
                  color: ERROR_TEXT_SAFE,
                  fontSize: '0.85rem',
                }}
              >
                Age Gate attivo: e richiesta la maggiore eta (&gt;= {MIN_CONSUMER_AGE_YEARS} anni).
                Eta rilevata: {onboarding.ageYears ?? 'non valida'}.
              </div>
            )}

            <div>
              <div style={{ fontSize: '0.825rem', color: TEXT_SECONDARY_CONTRAST, marginBottom: '0.45rem' }}>
                Dolori articolari pregressi (opzionale — usati solo per i filtri esercizi su Silo 1):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {JOINT_PAIN_OPTIONS.map((opt) => {
                  const selected = state.jointPainAreas.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onboarding.toggleJointPainArea(opt.id)}
                      style={{
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0 0.75rem',
                        borderRadius: '999px',
                        border: `1px solid ${selected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                        backgroundColor: selected ? 'rgba(56, 189, 248, 0.16)' : SURFACE_SUBTLE_BG,
                        color: selected ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {state.errorMessage && (
              <div
                role="alert"
                style={{
                  padding: '0.75rem 0.875rem',
                  borderRadius: '10px',
                  backgroundColor: ERROR_SURFACE_BG,
                  border: `1px solid ${ERROR_BORDER_COLOR}`,
                  color: ERROR_TEXT_SAFE,
                  fontSize: '0.85rem',
                }}
              >
                {state.errorMessage}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => onboarding.setStep('auth_fork')}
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
                Indietro
              </button>
              <button
                type="button"
                onClick={() => {
                  onboarding.proceedFromAnamnesis();
                }}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 1.25rem',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: ACCENT_INDIGO,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Continua a Screening PAR-Q+
              </button>
            </div>
          </section>
        )}

        {/* STEP 4: PAR-Q+ */}
        {state.currentStep === 'parq' && (
          <ParqQuestionnaireForm
            answers={state.parqAnswers}
            onAnswerChange={onboarding.setParqAnswer}
            onBack={() => onboarding.setStep('anamnesis')}
            onContinue={onboarding.proceedFromParq}
          />
        )}

        {/* STEP 5: CLICKWRAP WAIVER & CONSENTS */}
        {state.currentStep === 'waiver' && (
          <ClickwrapWaiverSection
            gdprArt6Accepted={state.gdprArt6Accepted}
            gdprArt9Accepted={state.gdprArt9Accepted}
            optInResearchWarehouse={state.optInResearchWarehouse}
            waiverSigned={state.waiverSigned}
            cautionModeActive={onboarding.hasPositiveParq}
            isSubmitting={state.isSubmitting}
            errorMessage={state.errorMessage}
            onGdprArt6Change={onboarding.setGdprArt6Accepted}
            onGdprArt9Change={onboarding.setGdprArt9Accepted}
            onOptInResearchChange={onboarding.setOptInResearchWarehouse}
            onWaiverSignedChange={onboarding.setWaiverSigned}
            onBack={() => onboarding.setStep('parq')}
            onSubmit={onboarding.submitCompleteOnboarding}
          />
        )}

        {/* STEP 6: COMPLETED SUMMARY */}
        {state.currentStep === 'completed' && state.completionResult && (
          <section
            aria-label="Riepilogo attivazione profilo Consumer"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.875rem',
              padding: '1rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_SUBTLE_BG,
              border: '1px solid rgba(16, 185, 129, 0.38)',
            }}
          >
            <div style={{ fontSize: '1rem', fontWeight: 700, color: '#34D399' }}>
              Profilo Consumer Attivato su Silo 1 ({state.completionResult.siloPartition})
            </div>

            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '0.75rem',
                margin: 0,
              }}
            >
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Esito Triage PAR-Q+</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 700, fontSize: '0.9rem' }}>
                  {state.completionResult.triageStatus}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>BMR Mifflin-St Jeor</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 700, fontSize: '0.9rem' }}>
                  {state.completionResult.calculatedBmrKcal} kcal/die
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>ID Atleta Silo 1</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 600, fontSize: '0.85rem' }}>
                  {state.completionResult.athleteId}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>Low-Impact Shield</dt>
                <dd style={{ margin: '0.15rem 0 0', fontWeight: 600, fontSize: '0.85rem' }}>
                  {state.completionResult.lowImpactShieldActive
                    ? `Attivo (${state.completionResult.restrictedCategories.join(', ')})`
                    : 'Non necessario'}
                </dd>
              </div>
            </dl>

            <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST, wordBreak: 'break-all' }}>
              Audit Manleva SHA-256: {state.completionResult.waiverHashSha256}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={onboarding.resetWizard}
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
                Nuova Simulazione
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
                Entra nel Cockpit
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
