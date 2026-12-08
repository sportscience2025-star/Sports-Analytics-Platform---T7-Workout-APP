/**
 * src/features/onboarding/CoachAthleteContractSetup.tsx
 * Configuratore contrattualistica digitale coach-atleta per Tier 2 Pro (FLOW-1B):
 * Applica rigorosamente il tetto massimo di atleti gestiti (`MAX_ATHLETES_TIER2 = 50`
 * importato da `src/types/tier.ts`), i disclaimer Art. 348 c.p. e il salvataggio su `silo1_pro`.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import { MAX_ATHLETES_TIER2, SILO1_PRO } from '../../types/tier';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';

export const CONTRACT_CAP_BADGE_TEXT = `Tetto massimo contrattuale Tier 2 Pro: ${MAX_ATHLETES_TIER2} atleti gestiti (${SILO1_PRO})`;

export interface CoachAthleteContractSetupProps {
  readonly studioDisplayName: string;
  readonly plannedAthleteSlots: number;
  readonly monthlyFeeEur: number;
  readonly cancellationNoticeHours: number;
  readonly includeClinicalDisclaimer: boolean;
  readonly gdprControllerNoticeAccepted: boolean;
  readonly contractAccepted: boolean;
  readonly athleteCapExceeded: boolean;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly onStudioNameChange: (value: string) => void;
  readonly onAthleteSlotsChange: (slots: number) => void;
  readonly onMonthlyFeeChange: (fee: number) => void;
  readonly onCancellationHoursChange: (hours: number) => void;
  readonly onClinicalDisclaimerChange: (checked: boolean) => void;
  readonly onGdprNoticeChange: (checked: boolean) => void;
  readonly onContractAcceptedChange: (checked: boolean) => void;
  readonly onBack: () => void;
  readonly onSubmit: () => void | Promise<unknown>;
}

/**
 * Form contrattualistica coach-atleta per Tier 2 con enforcement `MAX_ATHLETES_TIER2`.
 *
 * @param props - Parametri contrattuali, consenso digitale e callback invio BFF
 * @returns Sezione Dark Cockpit per Step 2 di FLOW-1B
 */
export const CoachAthleteContractSetup: React.FC<CoachAthleteContractSetupProps> = ({
  studioDisplayName,
  plannedAthleteSlots,
  monthlyFeeEur,
  cancellationNoticeHours,
  includeClinicalDisclaimer,
  gdprControllerNoticeAccepted,
  contractAccepted,
  athleteCapExceeded,
  isSubmitting,
  errorMessage,
  onStudioNameChange,
  onAthleteSlotsChange,
  onMonthlyFeeChange,
  onCancellationHoursChange,
  onClinicalDisclaimerChange,
  onGdprNoticeChange,
  onContractAcceptedChange,
  onBack,
  onSubmit,
}) => {
  const canSubmit =
    !athleteCapExceeded &&
    includeClinicalDisclaimer &&
    gdprControllerNoticeAccepted &&
    contractAccepted &&
    !isSubmitting;

  return (
    <section
      aria-label="Contrattualistica digitale Coach-Atleta Tier 2"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
    >
      <div
        style={{
          padding: '0.75rem 1rem',
          borderRadius: '12px',
          backgroundColor: 'rgba(56, 189, 248, 0.08)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          color: ACCENT_CYAN,
          fontSize: '0.825rem',
          fontWeight: 600,
        }}
      >
        {CONTRACT_CAP_BADGE_TEXT}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>Nome Pubblico Studio</span>
          <input
            type="text"
            value={studioDisplayName}
            onChange={(event) => onStudioNameChange(event.target.value)}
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
          <span>Slot Atleti Gestiti (1 .. {MAX_ATHLETES_TIER2})</span>
          <input
            type="number"
            min={1}
            max={MAX_ATHLETES_TIER2}
            value={plannedAthleteSlots}
            onChange={(event) => onAthleteSlotsChange(Number(event.target.value))}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_SUBTLE_BG,
              border: `1px solid ${athleteCapExceeded ? ERROR_BORDER_COLOR : SURFACE_BORDER_SUBTLE}`,
              color: TEXT_PRIMARY_CONTRAST,
              boxSizing: 'border-box',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
          <span>Canone Mensile Tipo (EUR)</span>
          <input
            type="number"
            min={0}
            value={monthlyFeeEur}
            onChange={(event) => onMonthlyFeeChange(Number(event.target.value))}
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
          <span>Preavviso Disdetta Seduta (ore)</span>
          <input
            type="number"
            min={0}
            value={cancellationNoticeHours}
            onChange={(event) => onCancellationHoursChange(Number(event.target.value))}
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

      {athleteCapExceeded && (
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
          Il piano Tier 2 Pro consente al massimo {MAX_ATHLETES_TIER2} atleti gestiti. Per roster
          superiori e necessario il profilo Enterprise Tier 3 Club Bunker.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.6rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.65rem 0.8rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_SUBTLE_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            fontSize: '0.82rem',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={includeClinicalDisclaimer}
            onChange={(event) => onClinicalDisclaimerChange(event.target.checked)}
          />
          <span>
            Confermo il perimetro operativo legale ai sensi dell Art. 348 c.p. (atti sanitari
            riservati ai soli iscritti ad Albi FNOMCEO, FNOFI, TSRM-PSTRP, FNOB; escluso ORCID).
          </span>
        </label>

        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.6rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.65rem 0.8rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_SUBTLE_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            fontSize: '0.82rem',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={gdprControllerNoticeAccepted}
            onChange={(event) => onGdprNoticeChange(event.target.checked)}
          />
          <span>
            Accetto la nomina a Responsabile del Trattamento su partizione isolata {SILO1_PRO}.
          </span>
        </label>

        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.6rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.65rem 0.8rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_SUBTLE_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            fontSize: '0.82rem',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={contractAccepted}
            onChange={(event) => onContractAcceptedChange(event.target.checked)}
          />
          <span>
            Approvo il modello di mandato digitale Coach-Atleta e la sottomissione Stripe Connect KYC.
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

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onBack}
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
          Torna a Verifica Fiscale
        </button>

        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => {
            void onSubmit();
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1.25rem',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: canSubmit ? ACCENT_INDIGO : SURFACE_SUBTLE_BG,
            color: canSubmit ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
            fontWeight: 700,
            cursor: canSubmit ? 'pointer' : 'not-allowed',
          }}
        >
          {isSubmitting ? 'Attivazione Silo 1 Pro...' : 'Attiva Studio Pro (Silo 1 Pro)'}
        </button>
      </div>
    </section>
  );
};
