/**
 * src/components/common/clinical-alert/ClinicalAlertBody.tsx
 * Scopo: Corpo informativo dell'allarme clinico con riepilogo operativo, limitazioni motorie,
 *        stato opzionale Doppia Firma RTP e sezione protetta/mascherata GDPR Art. 9.
 * Usato da: src/components/common/ClinicalRedFlagAlert.tsx.
 * Dipende da: React, ui-state-utils.ts, clinical-alert-config.ts.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  SURFACE_BORDER_SUBTLE,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
} from '../ui-state-utils';
import {
  CLINICAL_DETAIL_BG,
  CLINICAL_DETAIL_BORDER,
  RTP_GREEN_BG,
  RTP_GREEN_BORDER,
  RTP_GREEN_TEXT,
  type VisibleClinicalAlertContent,
} from './clinical-alert-config';

export interface ClinicalAlertBodyProps {
  readonly alertId: string;
  readonly descriptionId: string;
  readonly operationalSummary: string;
  readonly motorLimitations: readonly string[];
  readonly requiresDualSign?: boolean;
  readonly isDoctorSigned?: boolean;
  readonly isCoachSigned?: boolean;
  readonly visibility: VisibleClinicalAlertContent;
}

/**
 * Sezione centrale dell'allarme clinico che separa le istruzioni operative pubbliche
 * dallo stato Dual-Sign e dal dettaglio diagnostico riservato GDPR Art. 9.
 *
 * @param props - Testi sanitizzati, flag Doppia Firma ed esito del mascheramento GDPR Art. 9
 * @returns Blocchi informativi renderizzati secondo i permessi sanitari correnti
 */
export const ClinicalAlertBody: React.FC<ClinicalAlertBodyProps> = ({
  alertId,
  descriptionId,
  operationalSummary,
  motorLimitations,
  requiresDualSign,
  isDoctorSigned,
  isCoachSigned,
  visibility,
}) => {
  return (
    <>
      {/* Riepilogo operativo sicuro per allenatori e atleti */}
      <p
        id={descriptionId}
        style={{
          margin: 0,
          fontSize: '0.88rem',
          lineHeight: 1.5,
          color: TEXT_PRIMARY_CONTRAST,
          padding: '0.75rem 0.9rem',
          borderRadius: '10px',
          backgroundColor: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        }}
      >
        {operationalSummary}
      </p>

      {/* Elenco limitazioni motorie operative */}
      {motorLimitations.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: TEXT_SECONDARY_CONTRAST,
            }}
          >
            Limitazioni motorie operative
          </span>
          <ul
            style={{
              margin: 0,
              paddingLeft: '1.15rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.25rem',
              fontSize: '0.82rem',
              color: TEXT_SECONDARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            {motorLimitations.map((limitation, index) => (
              <li key={`${alertId}-limitation-${index}`}>{limitation}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Stato opzionale Dual-Sign (Medico + Coach) */}
      {requiresDualSign === true && (
        <div
          data-dual-sign="required"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            flexWrap: 'wrap',
            padding: '0.6rem 0.75rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_SUBTLE_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}>
            Doppia Firma RTP:
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.18rem 0.55rem',
              borderRadius: '999px',
              backgroundColor: isDoctorSigned ? RTP_GREEN_BG : WARNING_SURFACE_BG,
              border: `1px solid ${isDoctorSigned ? RTP_GREEN_BORDER : WARNING_BORDER_COLOR}`,
              color: isDoctorSigned ? RTP_GREEN_TEXT : WARNING_TEXT_SAFE,
            }}
          >
            Medico: {isDoctorSigned ? 'Firmato' : 'In attesa'}
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.18rem 0.55rem',
              borderRadius: '999px',
              backgroundColor: isCoachSigned ? RTP_GREEN_BG : WARNING_SURFACE_BG,
              border: `1px solid ${isCoachSigned ? RTP_GREEN_BORDER : WARNING_BORDER_COLOR}`,
              color: isCoachSigned ? RTP_GREEN_TEXT : WARNING_TEXT_SAFE,
            }}
          >
            Coach: {isCoachSigned ? 'Firmato' : 'In attesa'}
          </span>
        </div>
      )}

      {/* Box condizionale GDPR Art. 9: renderizzato SOLO per staff sanitario con licenza attiva */}
      {visibility.canViewClinicalDetail && visibility.visibleClinicalDetail !== null && (
        <div
          data-gdpr-art9="clinical-detail"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
            padding: '0.75rem 0.9rem',
            borderRadius: '10px',
            backgroundColor: CLINICAL_DETAIL_BG,
            border: `1px solid ${CLINICAL_DETAIL_BORDER}`,
          }}
        >
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              color: ACCENT_CYAN,
            }}
          >
            GDPR ART. 9 • DETTAGLIO CLINICO RISERVATO
          </span>
          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              lineHeight: 1.5,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {visibility.visibleClinicalDetail}
          </p>
        </div>
      )}

      {/* Nota statica di protezione per ruoli non clinici o privi di licenza */}
      {!visibility.canViewClinicalDetail && visibility.maskingNotice !== null && (
        <p
          data-gdpr-art9="masked"
          style={{
            margin: 0,
            fontSize: '0.74rem',
            color: TEXT_MUTED_SAFE,
            lineHeight: 1.4,
          }}
        >
          {visibility.maskingNotice}
        </p>
      )}
    </>
  );
};
