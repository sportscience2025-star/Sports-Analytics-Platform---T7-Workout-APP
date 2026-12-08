/**
 * src/features/onboarding/ClickwrapWaiverSection.tsx
 * Sezione legale Clickwrap Liability Waiver con consensi granulari separati:
 * - GDPR Art. 6 (esecuzione contratto Consumer)
 * - GDPR Art. 9 (trattamento dati sanitari e PAR-Q+ per filtri di sicurezza)
 * - optInResearchWarehouse Silo 3 (facoltativo e disattivato di default)
 * - Firma digitale Clickwrap con timestamp UTC esplicito e audit SHA-256 server-side.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useMemo, useState } from 'react';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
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
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';

export const WAIVER_CHECKBOX_ART6_ID = 't7-consent-gdpr-art6';
export const WAIVER_CHECKBOX_ART9_ID = 't7-consent-gdpr-art9';
export const WAIVER_CHECKBOX_SILO3_ID = 't7-consent-silo3-optin';
export const WAIVER_CHECKBOX_SIGNATURE_ID = 't7-clickwrap-waiver-sign';

export const CLICKWRAP_WAIVER_SUMMARY_TEXT =
  'Dichiaro sotto la mia responsabilita che le risposte fornite al questionario PAR-Q+ e i dati antropometrici sono veritieri. Riconosco che T7 Workout Platform non sostituisce il parere medico e accetto i filtri precauzionali Low-Impact Shield in caso di cautela clinica.';

export interface ClickwrapWaiverSectionProps {
  readonly gdprArt6Accepted: boolean;
  readonly gdprArt9Accepted: boolean;
  readonly optInResearchWarehouse: boolean;
  readonly waiverSigned: boolean;
  readonly cautionModeActive: boolean;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly onGdprArt6Change: (accepted: boolean) => void;
  readonly onGdprArt9Change: (accepted: boolean) => void;
  readonly onOptInResearchChange: (optIn: boolean) => void;
  readonly onWaiverSignedChange: (signed: boolean) => void;
  readonly onBack: () => void;
  readonly onSubmit: () => void | Promise<unknown>;
}

/**
 * Renderizza un'opzione checkbox accessibile ad ampia area di tocco (>= 44px) per consensi granulari.
 */
interface ConsentToggleRowProps {
  readonly id: string;
  readonly checked: boolean;
  readonly requiredLabel: string;
  readonly title: string;
  readonly description: string;
  readonly focusedKey: string | null;
  readonly focusKey: string;
  readonly onFocusChange: (key: string | null) => void;
  readonly onChange: (checked: boolean) => void;
}

/**
 * Riga di consenso granulare con checkbox accessibile e descrizione normativa.
 */
const ConsentToggleRow: React.FC<ConsentToggleRowProps> = ({
  id,
  checked,
  requiredLabel,
  title,
  description,
  focusedKey,
  focusKey,
  onFocusChange,
  onChange,
}) => {
  return (
    <label
      htmlFor={id}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.75rem',
        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
        padding: '0.75rem 0.875rem',
        borderRadius: '12px',
        backgroundColor: SURFACE_SUBTLE_BG,
        border: `1px solid ${checked ? 'rgba(56, 189, 248, 0.42)' : SURFACE_BORDER_SUBTLE}`,
        cursor: 'pointer',
      }}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        onFocus={(event) => {
          if (isKeyboardFocusTarget(event.currentTarget)) {
            onFocusChange(focusKey);
          }
        }}
        onBlur={() => onFocusChange(null)}
        style={{
          width: '20px',
          height: '20px',
          marginTop: '2px',
          accentColor: ACCENT_CYAN,
          cursor: 'pointer',
          ...getCommonFocusStyle(focusedKey === focusKey),
        }}
      />
      <span style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
        <span style={{ color: TEXT_PRIMARY_CONTRAST, fontSize: '0.875rem', fontWeight: 600 }}>
          {title}{' '}
          <span style={{ color: ACCENT_CYAN, fontSize: '0.75rem', fontWeight: 700 }}>
            [{requiredLabel}]
          </span>
        </span>
        <span style={{ color: TEXT_SECONDARY_CONTRAST, fontSize: '0.78rem', lineHeight: 1.45 }}>
          {description}
        </span>
      </span>
    </label>
  );
};

/**
 * Sezione finale Clickwrap Liability Waiver e consensi granulari GDPR Art. 6, Art. 9 e Silo 3.
 *
 * @param props - Stato dei 3 consensi, flag manleva e callback di invio
 * @returns Pannello legale accessibile con timestamp UTC di sottoscrizione
 */
export const ClickwrapWaiverSection: React.FC<ClickwrapWaiverSectionProps> = ({
  gdprArt6Accepted,
  gdprArt9Accepted,
  optInResearchWarehouse,
  waiverSigned,
  cautionModeActive,
  isSubmitting,
  errorMessage,
  onGdprArt6Change,
  onGdprArt9Change,
  onOptInResearchChange,
  onWaiverSignedChange,
  onBack,
  onSubmit,
}) => {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const timestampUtcPreview = useMemo(() => new Date().toISOString(), []);

  const canSubmit = gdprArt6Accepted && gdprArt9Accepted && waiverSigned && !isSubmitting;

  return (
    <section
      aria-label="Manleva digitale Clickwrap e consensi GDPR"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.875rem',
      }}
    >
      <div
        style={{
          padding: '0.875rem 1rem',
          borderRadius: '12px',
          backgroundColor: 'rgba(17, 20, 26, 0.9)',
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          color: TEXT_SECONDARY_CONTRAST,
          fontSize: '0.825rem',
          lineHeight: 1.5,
        }}
      >
        <div style={{ color: TEXT_PRIMARY_CONTRAST, fontWeight: 700, marginBottom: '0.35rem' }}>
          Manleva Digitale (Clickwrap Liability Waiver) — Audit Immutabile SHA-256
        </div>
        <div>{CLICKWRAP_WAIVER_SUMMARY_TEXT}</div>
        <div style={{ marginTop: '0.45rem', color: ACCENT_CYAN, fontSize: '0.75rem' }}>
          Timestamp UTC sessione: {timestampUtcPreview} | Profilo triage:{' '}
          {cautionModeActive ? 'MEDICAL_CAUTION (Low-Impact Shield)' : 'FULL_CLEARANCE'}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
        <ConsentToggleRow
          id={WAIVER_CHECKBOX_ART6_ID}
          checked={gdprArt6Accepted}
          requiredLabel="Obbligatorio"
          title="Consenso GDPR Art. 6 (Esecuzione Servizio Silo 1 Consumer)"
          description="Trattamento dei dati anagrafici e di profilo per erogazione del diario di allenamento e calcolo metabolico SRV_BMR_CALC."
          focusedKey={focusedKey}
          focusKey="art6"
          onFocusChange={setFocusedKey}
          onChange={onGdprArt6Change}
        />

        <ConsentToggleRow
          id={WAIVER_CHECKBOX_ART9_ID}
          checked={gdprArt9Accepted}
          requiredLabel="Obbligatorio"
          title="Consenso GDPR Art. 9 (Screening Sanitario PAR-Q+ & Sicurezza)"
          description="Trattamento isolato delle risposte PAR-Q+ su Silo 1 per attivazione filtri di sicurezza. Esclusa ogni condivisione verso eventuali tenant HR Movely."
          focusedKey={focusedKey}
          focusKey="art9"
          onFocusChange={setFocusedKey}
          onChange={onGdprArt9Change}
        />

        <ConsentToggleRow
          id={WAIVER_CHECKBOX_SILO3_ID}
          checked={optInResearchWarehouse}
          requiredLabel="Facoltativo"
          title="Contributo Ricerca Scientifica (Silo 3 Research Warehouse)"
          description="Autorizzo la pseudonimizzazione irreversibile dei dati biomeccanici aggregati per studi scientifici in Silo 3. Non influisce sull accesso all app."
          focusedKey={focusedKey}
          focusKey="silo3"
          onFocusChange={setFocusedKey}
          onChange={onOptInResearchChange}
        />

        <ConsentToggleRow
          id={WAIVER_CHECKBOX_SIGNATURE_ID}
          checked={waiverSigned}
          requiredLabel="Firma Obbligatoria"
          title="Firma Clickwrap della Manleva di Responsabilita"
          description="Confermo l accettazione della manleva digitale con registrazione timestamp UTC e firma crittografica SHA-256."
          focusedKey={focusedKey}
          focusKey="waiver"
          onFocusChange={setFocusedKey}
          onChange={onWaiverSignedChange}
        />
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

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '0.75rem',
          marginTop: '0.25rem',
        }}
      >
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
          Torna a PAR-Q+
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
          {isSubmitting ? 'Salvataggio su Silo 1...' : 'Firma e Completa Onboarding'}
        </button>
      </div>
    </section>
  );
};
