/**
 * src/components/common/clinical-alert/ClinicalAlertHeader.tsx
 * Scopo: Intestazione dell'allarme clinico con badge severita, semaforo RTP, nome atleta,
 *        referente sanitario autorizzante e pulsante opzionale di chiusura.
 * Usato da: src/components/common/ClinicalRedFlagAlert.tsx.
 * Dipende da: React, ui-state-utils.ts, clinical-alert-config.ts, ClinicalAlertIcons.tsx.
 */

import React from 'react';
import {
  SURFACE_BORDER_SUBTLE,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../ui-state-utils';
import {
  CLINICAL_ALERT_BUTTON_MIN_PX,
  type ClinicalAlertRtpColor,
  type ClinicalAlertSeverity,
  type RtpVisualToken,
  type SeverityVisualToken,
} from './clinical-alert-config';
import { ClinicalAlertIcon, CloseIcon } from './ClinicalAlertIcons';

export interface ClinicalAlertHeaderProps {
  readonly titleId: string;
  readonly severity: ClinicalAlertSeverity;
  readonly rtpColor: ClinicalAlertRtpColor;
  readonly severityStyle: SeverityVisualToken;
  readonly rtpStyle: RtpVisualToken;
  readonly athleteName: string;
  readonly clinicianLabel: string;
  readonly isModalVariant: boolean;
  readonly focusedControlId: string | null;
  readonly onClose?: () => void;
  readonly onFocus: (controlId: string, event: React.FocusEvent<HTMLButtonElement>) => void;
  readonly onBlur: () => void;
}

/**
 * Header accessibile con badge di severita, stato semaforico RTP e controllo di chiusura >= 44px.
 *
 * @param props - Token visivi, testi sanitizzati, stato focus e callback di chiusura
 * @returns Riga di intestazione del banner o della modale clinica
 */
export const ClinicalAlertHeader: React.FC<ClinicalAlertHeaderProps> = ({
  titleId,
  severity,
  rtpColor,
  severityStyle,
  rtpStyle,
  athleteName,
  clinicianLabel,
  isModalVariant,
  focusedControlId,
  onClose,
  onFocus,
  onBlur,
}) => {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: '0.75rem',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <ClinicalAlertIcon color={severityStyle.accentColor} />
          <span
            data-severity={severity}
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              padding: '0.2rem 0.55rem',
              borderRadius: '6px',
              backgroundColor: severityStyle.surfaceBg,
              border: `1px solid ${severityStyle.borderColor}`,
              color: severityStyle.accentColor,
            }}
          >
            {severityStyle.badgeLabel}
          </span>
          <span
            data-rtp-color={rtpColor}
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              letterSpacing: '0.04em',
              padding: '0.2rem 0.6rem',
              borderRadius: '999px',
              backgroundColor: rtpStyle.bgColor,
              border: `1px solid ${rtpStyle.borderColor}`,
              color: rtpStyle.textColor,
            }}
          >
            RTP {rtpStyle.pillLabel}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem' }}>
          <h3
            id={titleId}
            style={{
              margin: 0,
              fontSize: isModalVariant ? '1.1rem' : '0.98rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {athleteName}
          </h3>
          <span style={{ fontSize: '0.74rem', color: TEXT_MUTED_SAFE }}>
            Autorizzazione: {clinicianLabel}
          </span>
        </div>
      </div>

      {typeof onClose === 'function' && (
        <button
          type="button"
          aria-label="Chiudi avviso clinico"
          onClick={onClose}
          onFocus={(event) => onFocus('close-icon', event)}
          onBlur={onBlur}
          style={{
            minWidth: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            minHeight: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_SUBTLE_BG,
            color: TEXT_SECONDARY_CONTRAST,
            cursor: 'pointer',
            flexShrink: 0,
            ...getCommonFocusStyle(focusedControlId === 'close-icon'),
          }}
        >
          <CloseIcon />
        </button>
      )}
    </div>
  );
};
