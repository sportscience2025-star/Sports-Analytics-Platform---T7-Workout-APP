/**
 * src/features/onboarding/FiscalVerificationForm.tsx
 * Form di verifica fiscale anti-frode Tier 2 Pro (FLOW-1B):
 * - Partita IVA italiana / VIES, Codice ATECO sportivo/sanitario, Codice SDI, INI-PEC Two-Way OTP
 * - Albi sanitari distinti: FNOMCEO, FNOFI, TSRM-PSTRP, FNOB (con esclusione dell'obsoleto ONB)
 * - Confinamento rigoroso ORCID ID alla sola ricerca accademica non clinica (Art. 348 c.p.)
 * - Stripe Identity 3D, Stripe Connect IBAN, Polizza RC Professionale e flag PRO_SANDBOX
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useState } from 'react';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  PRO_TRACK_ACADEMIC_ORCID,
  PRO_TRACK_HEALTHCARE,
  PRO_TRACK_SPORT_COACH,
  type ProProfessionalTrack,
} from '../../services/api/pro-onboarding-client';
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
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import {
  HEALTHCARE_REGISTER_OPTIONS,
  PRO_ATECO_OPTIONS,
} from './useProOnboarding';

export const ORCID_CONFINEMENT_NOTICE =
  'Confinamento Art. 348 c.p.: ORCID ID è riservato alla sola ricerca scientifica/accademica non clinica e NON abilita ad atti sanitari né sostituisce P.IVA o Albo professionale.';

export const REGISTER_MIGRATION_NOTICE =
  "Albi sanitari vigenti: FNOMCEO (Medici), FNOFI (Fisioterapisti), TSRM-PSTRP (Dietisti), FNOB (Biologi Nutrizionisti, in sostituzione dell'obsoleto ONB).";

export interface FiscalVerificationFormProps {
  readonly professionalTrack: ProProfessionalTrack;
  readonly businessName: string;
  readonly vatNumber: string;
  readonly atecoCode: string;
  readonly sdiRecipientCode: string;
  readonly certifiedPecEmail: string;
  readonly healthcareRegister: string;
  readonly registerEnrollmentNumber: string;
  readonly orcidId: string;
  readonly taxVerified: boolean;
  readonly pecOtpInput: string;
  readonly pecVerified: boolean;
  readonly stripeIdentitySessionId: string;
  readonly stripeConnectIban: string;
  readonly insurancePolicyNumber: string;
  readonly requestManualReviewSandbox: boolean;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly onTrackChange: (track: ProProfessionalTrack) => void;
  readonly onBusinessNameChange: (value: string) => void;
  readonly onVatChange: (value: string) => void;
  readonly onAtecoChange: (value: string) => void;
  readonly onSdiChange: (value: string) => void;
  readonly onPecEmailChange: (value: string) => void;
  readonly onHealthcareRegisterChange: (value: string) => void;
  readonly onEnrollmentNumberChange: (value: string) => void;
  readonly onOrcidChange: (value: string) => void;
  readonly onPecOtpChange: (value: string) => void;
  readonly onStripeSessionChange: (value: string) => void;
  readonly onIbanChange: (value: string) => void;
  readonly onInsuranceChange: (value: string) => void;
  readonly onSandboxToggle: (value: boolean) => void;
  readonly onVerifyTax: () => void | Promise<boolean>;
  readonly onVerifyOtp: () => void | Promise<boolean>;
  readonly onContinue: () => void;
}

/**
 * Form guidato per verifica P.IVA/ATECO/INI-PEC, Albi professionali, confinamento ORCID e KYC Stripe.
 *
 * @param props - Stato fiscale/albi/KYC e callback di aggiornamento/verifica BFF
 * @returns Sezione Dark Cockpit per Step 1 di FLOW-1B
 */
export const FiscalVerificationForm: React.FC<FiscalVerificationFormProps> = ({
  professionalTrack,
  businessName,
  vatNumber,
  atecoCode,
  sdiRecipientCode,
  certifiedPecEmail,
  healthcareRegister,
  registerEnrollmentNumber,
  orcidId,
  taxVerified,
  pecOtpInput,
  pecVerified,
  stripeIdentitySessionId,
  stripeConnectIban,
  insurancePolicyNumber,
  requestManualReviewSandbox,
  isSubmitting,
  errorMessage,
  onTrackChange,
  onBusinessNameChange,
  onVatChange,
  onAtecoChange,
  onSdiChange,
  onPecEmailChange,
  onHealthcareRegisterChange,
  onEnrollmentNumberChange,
  onOrcidChange,
  onPecOtpChange,
  onStripeSessionChange,
  onIbanChange,
  onInsuranceChange,
  onSandboxToggle,
  onVerifyTax,
  onVerifyOtp,
  onContinue,
}) => {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  return (
    <section
      aria-label="Verifica fiscale P.IVA, Albi Sanitari e KYC Stripe"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
    >
      {/* Selezione Ramo Professionale */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
        <span style={{ fontSize: '0.825rem', fontWeight: 600, color: TEXT_PRIMARY_CONTRAST }}>
          Profilo Professionale (Piano Professionisti P.IVA)
        </span>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.5rem',
          }}
        >
          {[
            { id: PRO_TRACK_SPORT_COACH, title: 'Coach / Chinesiologo', sub: 'ATECO 85.51.00 — Non Clinico' },
            { id: PRO_TRACK_HEALTHCARE, title: 'Sanitario Abilitato', sub: 'FNOMCEO / FNOFI / TSRM / FNOB' },
            { id: PRO_TRACK_ACADEMIC_ORCID, title: 'Ricercatore ORCID', sub: 'Solo Ricerca Non Clinica' },
          ].map((item) => {
            const active = professionalTrack === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => onTrackChange(item.id)}
                onFocus={(event) => {
                  if (isKeyboardFocusTarget(event.currentTarget)) {
                    setFocusedKey(`track-${item.id}`);
                  }
                }}
                onBlur={() => setFocusedKey(null)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.6rem 0.75rem',
                  borderRadius: '10px',
                  textAlign: 'left',
                  border: `1px solid ${active ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: active ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedKey === `track-${item.id}`),
                }}
              >
                <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>{item.title}</div>
                <div style={{ fontSize: '0.73rem', color: TEXT_SECONDARY_CONTRAST }}>{item.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dati Fiscali e ATECO */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))',
          gap: '0.675rem',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>Ragione Sociale / Studio</span>
          <input
            type="text"
            value={businessName}
            placeholder="Studio Performance Dott. Rossi"
            onChange={(event) => onBusinessNameChange(event.target.value)}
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

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>Partita IVA (IT / VIES)</span>
          <input
            type="text"
            value={vatNumber}
            placeholder="IT12345678903"
            onChange={(event) => onVatChange(event.target.value)}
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

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>Codice ATECO</span>
          <select
            value={atecoCode}
            onChange={(event) => onAtecoChange(event.target.value)}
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
            {PRO_ATECO_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>Codice Destinatario SDI (7 caratteri)</span>
          <input
            type="text"
            maxLength={7}
            value={sdiRecipientCode}
            placeholder="M5UXCR1"
            onChange={(event) => onSdiChange(event.target.value)}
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

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>Casella PEC (INI-PEC Two-Way OTP)</span>
          <input
            type="email"
            value={certifiedPecEmail}
            placeholder="studio.rossi@pec.it"
            onChange={(event) => onPecEmailChange(event.target.value)}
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

      {/* Albo Sanitario oppure Confinamento ORCID */}
      {professionalTrack === PRO_TRACK_HEALTHCARE && (
        <div
          style={{
            padding: '0.85rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid rgba(56, 189, 248, 0.3)`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div style={{ fontSize: '0.78rem', color: ACCENT_CYAN }}>{REGISTER_MIGRATION_NOTICE}</div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '0.6rem',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
              <span>Albo Professionale Sanitario</span>
              <select
                value={healthcareRegister}
                onChange={(event) => onHealthcareRegisterChange(event.target.value)}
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
                {HEALTHCARE_REGISTER_OPTIONS.map((reg) => (
                  <option key={reg.code} value={reg.code}>
                    {reg.label}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
              <span>Numero Iscrizione Albo</span>
              <input
                type="text"
                value={registerEnrollmentNumber}
                placeholder="Es. MI-18492"
                onChange={(event) => onEnrollmentNumberChange(event.target.value)}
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
        </div>
      )}

      {/* Campo ORCID ID (confinamento esplicito non clinico) */}
      <div
        style={{
          padding: '0.8rem 0.9rem',
          borderRadius: '12px',
          backgroundColor: WARNING_SURFACE_BG,
          border: `1px solid ${WARNING_BORDER_COLOR}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
        }}
      >
        <span style={{ fontSize: '0.78rem', color: WARNING_TEXT_SAFE, fontWeight: 600 }}>
          {ORCID_CONFINEMENT_NOTICE}
        </span>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>ORCID ID (opzionale per Coach/Sanitari, obbligatorio per Ricercatori non clinici)</span>
          <input
            type="text"
            value={orcidId}
            placeholder="0000-0002-1825-0097"
            onChange={(event) => onOrcidChange(event.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              color: TEXT_PRIMARY_CONTRAST,
              boxSizing: 'border-box',
            }}
          />
        </label>
      </div>

      {/* Bottone verifica fiscale P.IVA + invio INI-PEC Two-Way OTP */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => {
            void onVerifyTax();
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1rem',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            backgroundColor: 'rgba(56, 189, 248, 0.16)',
            color: TEXT_PRIMARY_CONTRAST,
            fontWeight: 600,
            cursor: isSubmitting ? 'wait' : 'pointer',
          }}
        >
          {taxVerified ? 'P.IVA & ATECO Verificati (Invia Nuovo OTP)' : 'Verifica P.IVA/VIES & Invia OTP INI-PEC'}
        </button>

        {taxVerified && !pecVerified && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <input
              type="text"
              value={pecOtpInput}
              aria-label="Codice OTP INI-PEC a 6 cifre"
              placeholder="OTP PEC (6 cifre)"
              onChange={(event) => onPecOtpChange(event.target.value)}
              style={{
                width: '150px',
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
                boxSizing: 'border-box',
              }}
            />
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                void onVerifyOtp();
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 1rem',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: ACCENT_INDIGO,
                color: TEXT_PRIMARY_CONTRAST,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Conferma OTP PEC
            </button>
          </div>
        )}

        {pecVerified && (
          <span style={{ color: '#34D399', fontSize: '0.825rem', fontWeight: 700 }}>
            INI-PEC Two-Way OTP Verificato
          </span>
        )}
      </div>

      {/* Stripe Identity 3D, Connect IBAN & Polizza RC + PRO_SANDBOX */}
      <div
        style={{
          padding: '0.85rem',
          borderRadius: '12px',
          backgroundColor: SURFACE_SUBTLE_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <strong style={{ fontSize: '0.85rem', color: TEXT_PRIMARY_CONTRAST }}>
          Verifica Identità Stripe 3D, Accrediti Stripe Connect & Polizza RC
        </strong>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
            gap: '0.6rem',
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Token Sessione Stripe Identity 3D</span>
            <input
              type="text"
              value={stripeIdentitySessionId}
              onChange={(event) => onStripeSessionChange(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
                boxSizing: 'border-box',
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>IBAN Accrediti Stripe Connect</span>
            <input
              type="text"
              value={stripeConnectIban}
              placeholder="IT60X0542811101000000123456"
              onChange={(event) => onIbanChange(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
                boxSizing: 'border-box',
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Numero Polizza RC Professionale</span>
            <input
              type="text"
              value={insurancePolicyNumber}
              placeholder="POL-RC-2026-9910"
              onChange={(event) => onInsuranceChange(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
                boxSizing: 'border-box',
              }}
            />
          </label>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            fontSize: '0.8rem',
            color: TEXT_SECONDARY_CONTRAST,
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={requestManualReviewSandbox}
            onChange={(event) => onSandboxToggle(event.target.checked)}
            style={{ width: '18px', height: '18px', flexShrink: 0, cursor: 'pointer' }}
          />
          <span>
            Simula invio in revisione compliance manuale (stato verifica in corso)
          </span>
        </label>
      </div>

      {errorMessage && (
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
          {errorMessage}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          disabled={!taxVerified || !pecVerified}
          onClick={onContinue}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1.25rem',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: taxVerified && pecVerified ? ACCENT_INDIGO : SURFACE_SUBTLE_BG,
            color: taxVerified && pecVerified ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
            fontWeight: 600,
            cursor: taxVerified && pecVerified ? 'pointer' : 'not-allowed',
          }}
        >
          Continua a Contrattualistica Studio
        </button>
      </div>
    </section>
  );
};
