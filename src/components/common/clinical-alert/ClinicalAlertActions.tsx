/**
 * src/components/common/clinical-alert/ClinicalAlertActions.tsx
 * Scopo: Barra inferiore delle azioni dell'allarme clinico con target tattili >= 44x44px
 *        e visibilita condizionata del pulsante Cartella Clinica ai soli ruoli sanitari abilitati.
 * Usato da: src/components/common/ClinicalRedFlagAlert.tsx.
 * Dipende da: React, ui-state-utils.ts, clinical-alert-config.ts.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  SURFACE_BORDER_SUBTLE,
  SURFACE_SUBTLE_BG,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../ui-state-utils';
import {
  CLINICAL_ALERT_BUTTON_MIN_PX,
  CLINICAL_DETAIL_BG,
  CLINICAL_DETAIL_BORDER,
  type SeverityVisualToken,
} from './clinical-alert-config';

export interface ClinicalAlertActionsProps {
  readonly alertId: string;
  readonly severityStyle: SeverityVisualToken;
  readonly showModalFooterClose: boolean;
  readonly showMedicalRecordAction: boolean;
  readonly showAcknowledgeAction: boolean;
  readonly focusedControlId: string | null;
  readonly onClose?: () => void;
  readonly onOpenMedicalRecord?: (alertId: string) => void;
  readonly onAcknowledge?: (alertId: string) => void;
  readonly onFocus: (controlId: string, event: React.FocusEvent<HTMLButtonElement>) => void;
  readonly onBlur: () => void;
}

/**
 * Barra azioni footer del banner o della modale di allarme clinico.
 *
 * @param props - Flag di visibilita azioni, token severita, stato focus e callback
 * @returns Riga di pulsanti accessibili oppure `null` se nessuna azione e abilitata
 */
export const ClinicalAlertActions: React.FC<ClinicalAlertActionsProps> = ({
  alertId,
  severityStyle,
  showModalFooterClose,
  showMedicalRecordAction,
  showAcknowledgeAction,
  focusedControlId,
  onClose,
  onOpenMedicalRecord,
  onAcknowledge,
  onFocus,
  onBlur,
}) => {
  if (!showModalFooterClose && !showMedicalRecordAction && !showAcknowledgeAction) {
    return null;
  }

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        gap: '0.6rem',
        flexWrap: 'wrap',
        paddingTop: '0.65rem',
        borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
      }}
    >
      {showModalFooterClose && onClose && (
        <button
          type="button"
          onClick={onClose}
          onFocus={(event) => onFocus('close-footer', event)}
          onBlur={onBlur}
          style={{
            minHeight: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            minWidth: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            padding: '0.5rem 1rem',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_SUBTLE_BG,
            color: TEXT_SECONDARY_CONTRAST,
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
            ...getCommonFocusStyle(focusedControlId === 'close-footer'),
          }}
        >
          Chiudi
        </button>
      )}

      {showMedicalRecordAction && onOpenMedicalRecord && (
        <button
          type="button"
          onClick={() => onOpenMedicalRecord(alertId)}
          onFocus={(event) => onFocus('open-emr', event)}
          onBlur={onBlur}
          style={{
            minHeight: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            minWidth: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            padding: '0.5rem 1rem',
            borderRadius: '10px',
            border: `1px solid ${CLINICAL_DETAIL_BORDER}`,
            backgroundColor: CLINICAL_DETAIL_BG,
            color: ACCENT_CYAN,
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
            ...getCommonFocusStyle(focusedControlId === 'open-emr'),
          }}
        >
          Apri Cartella Clinica
        </button>
      )}

      {showAcknowledgeAction && onAcknowledge && (
        <button
          type="button"
          onClick={() => onAcknowledge(alertId)}
          onFocus={(event) => onFocus('acknowledge', event)}
          onBlur={onBlur}
          style={{
            minHeight: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            minWidth: `${CLINICAL_ALERT_BUTTON_MIN_PX}px`,
            padding: '0.5rem 1.05rem',
            borderRadius: '10px',
            border: `1px solid ${severityStyle.borderColor}`,
            backgroundColor: severityStyle.surfaceBg,
            color: severityStyle.accentColor,
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
            ...getCommonFocusStyle(focusedControlId === 'acknowledge'),
          }}
        >
          Conferma presa visione
        </button>
      )}
    </div>
  );
};
