/**
 * src/features/onboarding/CompanyCodeStep.tsx
 * Modulo isolato di inserimento e verifica del Codice Azienda per il bridge Movely Welfare (FLOW-1A).
 * Garantisce segregazione totale GDPR Art. 9: nessun dato clinico, antropometrico o PAR-Q+
 * viene trasmesso verso il tenant HR aziendale Movely.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti in MAIUSCOLO, JSDoc).
 */

import React, { useState } from 'react';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import type { CompanyCodeValidationResponse } from '../../services/api/onboarding-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';

export const COMPANY_CODE_INPUT_ID = 't7-movely-company-code-input';
export const COMPANY_CODE_PLACEHOLDER = 'Es. MOVELY-ACME2026';
export const COMPANY_CODE_GDPR_NOTICE =
  'Segregazione GDPR Art. 9 garantita: il tenant HR aziendale Movely riceve esclusivamente la conferma tecnica del codice e ZERO risposte PAR-Q+ o parametri sanitari.';

export interface CompanyCodeStepProps {
  readonly companyCodeInput: string;
  readonly verifiedCompany: CompanyCodeValidationResponse | null;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly onCodeChange: (code: string) => void;
  readonly onValidateCode: () => void | Promise<boolean>;
  readonly onClearCode: () => void;
  readonly onContinue: () => void;
  readonly onSkipToStandard: () => void;
}

/**
 * Step guidato per collegare un Codice Azienda Movely Welfare durante l'onboarding Consumer.
 *
 * @param props - Stato codice azienda, risultato validazione e gestori di navigazione
 * @returns Sezione form Dark Cockpit con garanzia di isolamento HR
 */
export const CompanyCodeStep: React.FC<CompanyCodeStepProps> = ({
  companyCodeInput,
  verifiedCompany,
  isSubmitting,
  errorMessage,
  onCodeChange,
  onValidateCode,
  onClearCode,
  onContinue,
  onSkipToStandard,
}) => {
  const [focusedField, setFocusedField] = useState<string | null>(null);

  return (
    <section
      aria-label="Collegamento Codice Azienda Movely"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      <div
        style={{
          padding: '0.875rem 1rem',
          borderRadius: '12px',
          backgroundColor: 'rgba(56, 189, 248, 0.08)',
          border: '1px solid rgba(56, 189, 248, 0.3)',
          color: TEXT_PRIMARY_CONTRAST,
          fontSize: '0.875rem',
          lineHeight: 1.5,
        }}
      >
        <strong style={{ display: 'block', marginBottom: '0.25rem', color: ACCENT_CYAN }}>
          Bridge Welfare Aziendale Movely (Fase 1)
        </strong>
        <span>{COMPANY_CODE_GDPR_NOTICE}</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <label
          htmlFor={COMPANY_CODE_INPUT_ID}
          style={{
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.875rem',
            fontWeight: 600,
          }}
        >
          Codice Azienda
        </label>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.625rem',
          }}
        >
          <input
            id={COMPANY_CODE_INPUT_ID}
            type="text"
            value={companyCodeInput}
            placeholder={COMPANY_CODE_PLACEHOLDER}
            autoComplete="organization"
            onChange={(event) => onCodeChange(event.target.value)}
            onFocus={(event) => {
              if (isKeyboardFocusTarget(event.currentTarget)) {
                setFocusedField('code');
              }
            }}
            onBlur={() => setFocusedField(null)}
            style={{
              flex: '1 1 200px',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.625rem 0.875rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_SUBTLE_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.9375rem',
              boxSizing: 'border-box',
              ...getCommonFocusStyle(focusedField === 'code'),
            }}
          />
          <button
            type="button"
            disabled={isSubmitting || companyCodeInput.trim().length === 0}
            onClick={() => {
              void onValidateCode();
            }}
            onFocus={(event) => {
              if (isKeyboardFocusTarget(event.currentTarget)) {
                setFocusedField('verify');
              }
            }}
            onBlur={() => setFocusedField(null)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1.125rem',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              backgroundColor: 'rgba(56, 189, 248, 0.16)',
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 600,
              cursor: isSubmitting ? 'wait' : 'pointer',
              ...getCommonFocusStyle(focusedField === 'verify'),
            }}
          >
            {isSubmitting ? 'Verifica...' : 'Verifica Codice'}
          </button>
        </div>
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
            fontSize: '0.875rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      {verifiedCompany && (
        <div
          style={{
            padding: '0.875rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: '1px solid rgba(16, 185, 129, 0.4)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <span style={{ color: '#34D399', fontWeight: 700, fontSize: '0.875rem' }}>
            Organizzazione Verificata: {verifiedCompany.organizationName}
          </span>
          <span style={{ color: TEXT_SECONDARY_CONTRAST, fontSize: '0.8125rem' }}>
            ID Tenant Movely: {verifiedCompany.organizationId} | Condivisione dati clinici verso HR:{' '}
            {verifiedCompany.hrClinicalPayloadShared ? 'ATTIVA' : 'DISABILITATA (ZERO DATI CLINICI)'}
          </span>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '0.75rem',
          marginTop: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={onSkipToStandard}
            onFocus={(event) => {
              if (isKeyboardFocusTarget(event.currentTarget)) {
                setFocusedField('skip');
              }
            }}
            onBlur={() => setFocusedField(null)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: 'transparent',
              color: TEXT_SECONDARY_CONTRAST,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedField === 'skip'),
            }}
          >
            Prosegui senza Codice Azienda
          </button>
          {verifiedCompany && (
            <button
              type="button"
              onClick={onClearCode}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.875rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_SUBTLE_BG,
                color: TEXT_SECONDARY_CONTRAST,
                cursor: 'pointer',
              }}
            >
              Rimuovi Codice
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={!verifiedCompany}
          onClick={onContinue}
          onFocus={(event) => {
            if (isKeyboardFocusTarget(event.currentTarget)) {
              setFocusedField('next');
            }
          }}
          onBlur={() => setFocusedField(null)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1.25rem',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: verifiedCompany ? ACCENT_INDIGO : SURFACE_SUBTLE_BG,
            color: verifiedCompany ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
            fontWeight: 600,
            cursor: verifiedCompany ? 'pointer' : 'not-allowed',
            ...getCommonFocusStyle(focusedField === 'next'),
          }}
        >
          Continua ad Anamnesi
        </button>
      </div>
    </section>
  );
};
