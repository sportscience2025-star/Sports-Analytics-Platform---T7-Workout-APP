/**
 * src/components/common/ClinicalRedFlagAlert.tsx
 * Componente condiviso Dark Cockpit per allarmi clinici e Red Flags con mascheramento
 * rigoroso GDPR Art. 9 (isolamento diagnosi/EMR per ruoli non sanitari o privi di licenza).
 * Supporta modalita `banner` inline e `modal` WAI-ARIA APG Dialog tramite `useModalDialog`.
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 Bunker), Regola 01 (zero emoji, strict TS)
 * e Regola 02 (costanti in MAIUSCOLO, JSDoc).
 */

import React, { useCallback, useMemo, useState } from 'react';
import { UserRole, isClinicalStaff } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useModalDialog } from '../../hooks/useModalDialog';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  ACCENT_CYAN,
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
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
  sanitizeDisplayText
} from './ui-state-utils';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE, CONTRASTO E GDPR ART. 9
// ============================================================================

export const CLINICAL_ALERT_CLASS_NAME = 't7-clinical-red-flag-alert';
export const CLINICAL_ALERT_RADIUS_PX = 16;
export const CLINICAL_ALERT_MODAL_MAX_WIDTH_PX = 580;
export const CLINICAL_ALERT_MODAL_Z_INDEX = 1300;
export const CLINICAL_ALERT_BACKDROP_BG = 'rgba(5, 7, 10, 0.82)';
export const CLINICAL_ALERT_BUTTON_MIN_PX = MIN_TOUCH_TARGET_PX;

export const RTP_GREEN_TEXT = '#34D399';
export const RTP_GREEN_BG = 'rgba(16, 185, 129, 0.14)';
export const RTP_GREEN_BORDER = 'rgba(16, 185, 129, 0.38)';

export const CLINICAL_DETAIL_BG = 'rgba(56, 189, 248, 0.08)';
export const CLINICAL_DETAIL_BORDER = 'rgba(56, 189, 248, 0.35)';

export const DEFAULT_ATHLETE_FALLBACK = 'Atleta';
export const DEFAULT_OPERATIONAL_SUMMARY_FALLBACK =
  'Seguire le limitazioni motorie indicate dallo staff sanitario.';
export const DEFAULT_CLINICIAN_FALLBACK = 'Staff Medico';
export const GDPR_ART9_MASKING_NOTICE =
  'Dettaglio clinico e diagnostico protetto (GDPR Art. 9): visibile esclusivamente allo staff sanitario abilitato.';

// ============================================================================
// TIPI E INTERFACCE PUBBLICHE
// ============================================================================

export type ClinicalAlertSeverity = 'caution' | 'hard_stop';

export type ClinicalAlertRtpColor = 'green' | 'yellow' | 'red';

export type ClinicalAlertVariant = 'banner' | 'modal';

export interface ClinicalRedFlagPayload {
  readonly id: string;
  readonly athleteName: string;
  readonly severity: ClinicalAlertSeverity;
  readonly rtpColor: ClinicalAlertRtpColor;
  readonly operationalSummary: string;
  readonly motorLimitations: readonly string[];
  readonly authorizingClinicianLabel: string;
  readonly restrictedClinicalDetail?: string;
  readonly requiresDualSign?: boolean;
  readonly isDoctorSigned?: boolean;
  readonly isCoachSigned?: boolean;
}

export interface VisibleClinicalAlertContent {
  readonly canViewClinicalDetail: boolean;
  readonly visibleClinicalDetail: string | null;
  readonly maskingNotice: string | null;
}

export interface ClinicalRedFlagAlertProps {
  /** Dati dell'alert clinico con separazione fra istruzioni operative e note GDPR Art. 9. */
  payload: ClinicalRedFlagPayload;
  /** Modalita di visualizzazione: `banner` inline (default) oppure `modal` bloccante accessibile. */
  variant?: ClinicalAlertVariant;
  /** Controlla la visibilita del componente (default: `true`). */
  isOpen?: boolean;
  /** Override deterministico del ruolo RBAC per collaudo/anteprima controllata. */
  roleOverride?: UserRole;
  /** Override deterministico della licenza clinica per collaudo/anteprima controllata. */
  hasClinicalLicenseOverride?: boolean;
  /** Callback opzionale invocata alla conferma di presa visione dell'alert. */
  onAcknowledge?: (alertId: string) => void;
  /** Callback opzionale per aprire la cartella clinica EMR (renderizzata SOLO se `canViewClinicalDetail`). */
  onOpenMedicalRecord?: (alertId: string) => void;
  /** Callback opzionale per chiudere il banner o la modale. */
  onClose?: () => void;
}

interface SeverityVisualToken {
  readonly badgeLabel: string;
  readonly accentColor: string;
  readonly surfaceBg: string;
  readonly borderColor: string;
}

interface RtpVisualToken {
  readonly pillLabel: string;
  readonly textColor: string;
  readonly bgColor: string;
  readonly borderColor: string;
}

export const CLINICAL_SEVERITY_STYLES: Readonly<Record<ClinicalAlertSeverity, SeverityVisualToken>> =
  Object.freeze({
    caution: Object.freeze({
      badgeLabel: '[CAUTELA CLINICA]',
      accentColor: WARNING_TEXT_SAFE,
      surfaceBg: WARNING_SURFACE_BG,
      borderColor: WARNING_BORDER_COLOR
    }),
    hard_stop: Object.freeze({
      badgeLabel: '[BLOCCO CLINICO]',
      accentColor: ERROR_TEXT_SAFE,
      surfaceBg: ERROR_SURFACE_BG,
      borderColor: ERROR_BORDER_COLOR
    })
  });

export const CLINICAL_RTP_STYLES: Readonly<Record<ClinicalAlertRtpColor, RtpVisualToken>> =
  Object.freeze({
    green: Object.freeze({
      pillLabel: 'VERDE',
      textColor: RTP_GREEN_TEXT,
      bgColor: RTP_GREEN_BG,
      borderColor: RTP_GREEN_BORDER
    }),
    yellow: Object.freeze({
      pillLabel: 'GIALLO',
      textColor: WARNING_TEXT_SAFE,
      bgColor: WARNING_SURFACE_BG,
      borderColor: WARNING_BORDER_COLOR
    }),
    red: Object.freeze({
      pillLabel: 'ROSSO',
      textColor: ERROR_TEXT_SAFE,
      bgColor: ERROR_SURFACE_BG,
      borderColor: ERROR_BORDER_COLOR
    })
  });

// ============================================================================
// FUNZIONI PURE DI MASCHERAMENTO GDPR ART. 9 E SANITIZZAZIONE
// ============================================================================

/**
 * Risolve in modo puro e deterministico la visibilita dei dettagli clinici sensibili (GDPR Art. 9).
 * Consente l'accesso al campo `restrictedClinicalDetail` ESCLUSIVAMENTE quando l'utente appartiene
 * allo staff sanitario (`isClinicalStaff(role)`) E possiede licenza clinica attiva (`hasClinicalLicense === true`).
 * Per tutti gli altri ruoli restituisce `visibleClinicalDetail: null` impedendo qualsiasi esposizione nel DOM.
 * @param payload Payload dell'allarme clinico comprensivo di eventuali note EMR riservate
 * @param role Ruolo RBAC dell'utente corrente
 * @param hasClinicalLicense Flag di abilitazione sanitaria verificata
 * @returns Oggetto con flag di visibilita, eventuale dettaglio sanitizzato e nota di mascheramento
 */
export function resolveVisibleClinicalAlertContent(
  payload: ClinicalRedFlagPayload,
  role: UserRole,
  hasClinicalLicense: boolean
): VisibleClinicalAlertContent {
  const canViewClinicalDetail = isClinicalStaff(role) && hasClinicalLicense === true;

  if (!canViewClinicalDetail) {
    return {
      canViewClinicalDetail: false,
      visibleClinicalDetail: null,
      maskingNotice: GDPR_ART9_MASKING_NOTICE
    };
  }

  const rawDetail =
    typeof payload.restrictedClinicalDetail === 'string'
      ? payload.restrictedClinicalDetail.trim()
      : '';
  const isDetailValid =
    rawDetail.length > 0 && rawDetail !== 'undefined' && rawDetail !== 'null';

  return {
    canViewClinicalDetail: true,
    visibleClinicalDetail: isDetailValid ? rawDetail : null,
    maskingNotice: null
  };
}

/**
 * Sanitizza l'elenco delle limitazioni motorie operative scartando voci vuote o corrotte.
 * @param limitations Array grezzo di limitazioni motorie dal payload
 * @returns Array pulito di stringhe sicure per il rendering UI
 */
function sanitizeMotorLimitations(limitations: readonly string[]): readonly string[] {
  if (!Array.isArray(limitations)) {
    return [];
  }
  const clean: string[] = [];
  for (const item of limitations) {
    const safeItem = sanitizeDisplayText(item, '');
    if (safeItem.length > 0) {
      clean.push(safeItem);
    }
  }
  return clean;
}

// ============================================================================
// ICONE VETTORIALI INLINE (ZERO EMOJI)
// ============================================================================

/**
 * Icona triangolare di allerta clinica vettoriale ad alto contrasto.
 * @param props Colore del tratto SVG
 * @returns Elemento SVG decorativo (`aria-hidden="true"`)
 */
const ClinicalAlertIcon: React.FC<{ color: string }> = ({ color }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ flexShrink: 0 }}
  >
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

/**
 * Icona di chiusura vettoriale minimalista per pulsanti di dismiss.
 * @returns Elemento SVG decorativo (`aria-hidden="true"`)
 */
const CloseIcon: React.FC = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

// ============================================================================
// COMPONENTE DI PRESENTAZIONE INTERNO E WRAPPER TIER-CONNECTED
// ============================================================================

interface ClinicalRedFlagAlertViewProps extends Omit<
  ClinicalRedFlagAlertProps,
  'roleOverride' | 'hasClinicalLicenseOverride'
> {
  readonly resolvedRole: UserRole;
  readonly resolvedClinicalLicense: boolean;
}

/**
 * Renderizza la UI dell'allarme clinico in modalita `banner` o `modal` applicando
 * il mascheramento GDPR Art. 9 e la gestione focus/tastiera WAI-ARIA.
 * @param props Payload clinico, ruolo/licenza risolti, variante visiva e callback opzionali
 * @returns Banner o modale Dark Cockpit accessibile, oppure `null` se chiuso
 */
const ClinicalRedFlagAlertView: React.FC<ClinicalRedFlagAlertViewProps> = ({
  payload,
  variant = 'banner',
  isOpen = true,
  resolvedRole,
  resolvedClinicalLicense,
  onAcknowledge,
  onOpenMedicalRecord,
  onClose
}) => {
  const [focusedControlId, setFocusedControlId] = useState<string | null>(null);
  const isModalVariant = variant === 'modal';

  const handleModalDismiss = useCallback((): void => {
    if (typeof onClose === 'function') {
      onClose();
    }
  }, [onClose]);

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen: isModalVariant && isOpen,
    onClose: handleModalDismiss
  });

  const handleFocus = useCallback(
    (controlId: string, event: React.FocusEvent<HTMLButtonElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedControlId(controlId);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedControlId(null);
  }, []);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>): void => {
      if (event.target === event.currentTarget && typeof onClose === 'function') {
        onClose();
      }
    },
    [onClose]
  );

  const visibility = useMemo<VisibleClinicalAlertContent>(
    () => resolveVisibleClinicalAlertContent(payload, resolvedRole, resolvedClinicalLicense),
    [payload, resolvedRole, resolvedClinicalLicense]
  );

  const motorLimitations = useMemo<readonly string[]>(
    () => sanitizeMotorLimitations(payload.motorLimitations),
    [payload.motorLimitations]
  );

  if (!isOpen) {
    return null;
  }

  const severityStyle = CLINICAL_SEVERITY_STYLES[payload.severity];
  const rtpStyle = CLINICAL_RTP_STYLES[payload.rtpColor];
  const safeAthleteName = sanitizeDisplayText(payload.athleteName, DEFAULT_ATHLETE_FALLBACK);
  const safeOperationalSummary = sanitizeDisplayText(
    payload.operationalSummary,
    DEFAULT_OPERATIONAL_SUMMARY_FALLBACK
  );
  const safeClinicianLabel = sanitizeDisplayText(
    payload.authorizingClinicianLabel,
    DEFAULT_CLINICIAN_FALLBACK
  );

  const showMedicalRecordAction =
    visibility.canViewClinicalDetail && typeof onOpenMedicalRecord === 'function';
  const showAcknowledgeAction = typeof onAcknowledge === 'function';
  const showModalFooterClose = isModalVariant && typeof onClose === 'function';
  const hasFooterActions = showMedicalRecordAction || showAcknowledgeAction || showModalFooterClose;

  const cardBody = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
        width: '100%',
        boxSizing: 'border-box'
      }}
    >
      {/* Intestazione con badge severita, semaforo RTP e pulsante chiusura */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <ClinicalAlertIcon color={severityStyle.accentColor} />
            <span
              data-severity={payload.severity}
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                letterSpacing: '0.04em',
                padding: '0.2rem 0.55rem',
                borderRadius: '6px',
                backgroundColor: severityStyle.surfaceBg,
                border: `1px solid ${severityStyle.borderColor}`,
                color: severityStyle.accentColor
              }}
            >
              {severityStyle.badgeLabel}
            </span>
            <span
              data-rtp-color={payload.rtpColor}
              style={{
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
                backgroundColor: rtpStyle.bgColor,
                border: `1px solid ${rtpStyle.borderColor}`,
                color: rtpStyle.textColor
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
                color: TEXT_PRIMARY_CONTRAST
              }}
            >
              {safeAthleteName}
            </h3>
            <span style={{ fontSize: '0.74rem', color: TEXT_MUTED_SAFE }}>
              Autorizzazione: {safeClinicianLabel}
            </span>
          </div>
        </div>

        {typeof onClose === 'function' && (
          <button
            type="button"
            aria-label="Chiudi avviso clinico"
            onClick={onClose}
            onFocus={(event) => handleFocus('close-icon', event)}
            onBlur={handleBlur}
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
              ...getCommonFocusStyle(focusedControlId === 'close-icon')
            }}
          >
            <CloseIcon />
          </button>
        )}
      </div>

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
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`
        }}
      >
        {safeOperationalSummary}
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
              color: TEXT_SECONDARY_CONTRAST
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
              lineHeight: 1.45
            }}
          >
            {motorLimitations.map((limitation, index) => (
              <li key={`${payload.id}-limitation-${index}`}>{limitation}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Stato opzionale Dual-Sign (Medico + Coach) */}
      {payload.requiresDualSign === true && (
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
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`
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
              backgroundColor: payload.isDoctorSigned ? RTP_GREEN_BG : WARNING_SURFACE_BG,
              border: `1px solid ${payload.isDoctorSigned ? RTP_GREEN_BORDER : WARNING_BORDER_COLOR}`,
              color: payload.isDoctorSigned ? RTP_GREEN_TEXT : WARNING_TEXT_SAFE
            }}
          >
            Medico: {payload.isDoctorSigned ? 'Firmato' : 'In attesa'}
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.18rem 0.55rem',
              borderRadius: '999px',
              backgroundColor: payload.isCoachSigned ? RTP_GREEN_BG : WARNING_SURFACE_BG,
              border: `1px solid ${payload.isCoachSigned ? RTP_GREEN_BORDER : WARNING_BORDER_COLOR}`,
              color: payload.isCoachSigned ? RTP_GREEN_TEXT : WARNING_TEXT_SAFE
            }}
          >
            Coach: {payload.isCoachSigned ? 'Firmato' : 'In attesa'}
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
            border: `1px solid ${CLINICAL_DETAIL_BORDER}`
          }}
        >
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              color: ACCENT_CYAN
            }}
          >
            GDPR ART. 9 • DETTAGLIO CLINICO RISERVATO
          </span>
          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              lineHeight: 1.5,
              color: TEXT_PRIMARY_CONTRAST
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
            lineHeight: 1.4
          }}
        >
          {visibility.maskingNotice}
        </p>
      )}

      {/* Barra azioni con target tattili >= 44x44px */}
      {hasFooterActions && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '0.6rem',
            flexWrap: 'wrap',
            paddingTop: '0.65rem',
            borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`
          }}
        >
          {showModalFooterClose && (
            <button
              type="button"
              onClick={onClose}
              onFocus={(event) => handleFocus('close-footer', event)}
              onBlur={handleBlur}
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
                ...getCommonFocusStyle(focusedControlId === 'close-footer')
              }}
            >
              Chiudi
            </button>
          )}

          {showMedicalRecordAction && (
            <button
              type="button"
              onClick={() => onOpenMedicalRecord(payload.id)}
              onFocus={(event) => handleFocus('open-emr', event)}
              onBlur={handleBlur}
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
                ...getCommonFocusStyle(focusedControlId === 'open-emr')
              }}
            >
              Apri Cartella Clinica
            </button>
          )}

          {showAcknowledgeAction && (
            <button
              type="button"
              onClick={() => onAcknowledge(payload.id)}
              onFocus={(event) => handleFocus('acknowledge', event)}
              onBlur={handleBlur}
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
                ...getCommonFocusStyle(focusedControlId === 'acknowledge')
              }}
            >
              Conferma presa visione
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (isModalVariant) {
    return (
      <div
        onClick={handleBackdropClick}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: CLINICAL_ALERT_MODAL_Z_INDEX,
          backgroundColor: CLINICAL_ALERT_BACKDROP_BG,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
          boxSizing: 'border-box'
        }}
      >
        <div
          ref={dialogRef}
          className={CLINICAL_ALERT_CLASS_NAME}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          tabIndex={-1}
          data-alert-id={payload.id}
          data-alert-variant="modal"
          style={{
            width: '100%',
            maxWidth: `${CLINICAL_ALERT_MODAL_MAX_WIDTH_PX}px`,
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '1.25rem 1.35rem',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${severityStyle.borderColor}`,
            borderRadius: `${CLINICAL_ALERT_RADIUS_PX}px`,
            boxShadow: '0 24px 56px rgba(0, 0, 0, 0.72)',
            outline: 'none',
            boxSizing: 'border-box'
          }}
        >
          {cardBody}
        </div>
      </div>
    );
  }

  return (
    <section
      className={CLINICAL_ALERT_CLASS_NAME}
      role={payload.severity === 'hard_stop' ? 'alert' : 'region'}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      data-alert-id={payload.id}
      data-alert-variant="banner"
      style={{
        width: '100%',
        padding: '1.1rem 1.25rem',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${severityStyle.borderColor}`,
        borderRadius: `${CLINICAL_ALERT_RADIUS_PX}px`,
        boxSizing: 'border-box'
      }}
    >
      {cardBody}
    </section>
  );
};

/**
 * Sotto-componente connesso a `useTier()` utilizzato quando almeno uno tra
 * `roleOverride` e `hasClinicalLicenseOverride` non e fornito esplicitamente.
 * @param props Proprieta del componente `ClinicalRedFlagAlert`
 * @returns Vista allarme clinico alimentata dal contesto RBAC attivo
 */
const TierConnectedClinicalRedFlagAlert: React.FC<ClinicalRedFlagAlertProps> = ({
  roleOverride,
  hasClinicalLicenseOverride,
  ...rest
}) => {
  const { role, hasClinicalLicense } = useTier();
  const resolvedRole = roleOverride ?? role;
  const resolvedClinicalLicense = hasClinicalLicenseOverride ?? hasClinicalLicense;

  return (
    <ClinicalRedFlagAlertView
      {...rest}
      resolvedRole={resolvedRole}
      resolvedClinicalLicense={resolvedClinicalLicense}
    />
  );
};

/**
 * Componente riutilizzabile di allerta clinica / Red Flag con mascheramento GDPR Art. 9.
 * Usa `useTier()` di default per determinare ruolo RBAC e licenza clinica, supportando
 * `roleOverride` e `hasClinicalLicenseOverride` per collaudo deterministico.
 * @param props Payload clinico, variante (`banner` | `modal`), override RBAC opzionali e callback
 * @returns Allarme clinico Dark Cockpit con protezione GDPR Art. 9
 */
export const ClinicalRedFlagAlert: React.FC<ClinicalRedFlagAlertProps> = (props) => {
  if (props.roleOverride !== undefined && props.hasClinicalLicenseOverride !== undefined) {
    return (
      <ClinicalRedFlagAlertView
        payload={props.payload}
        variant={props.variant}
        isOpen={props.isOpen}
        onAcknowledge={props.onAcknowledge}
        onOpenMedicalRecord={props.onOpenMedicalRecord}
        onClose={props.onClose}
        resolvedRole={props.roleOverride}
        resolvedClinicalLicense={props.hasClinicalLicenseOverride}
      />
    );
  }

  return <TierConnectedClinicalRedFlagAlert {...props} />;
};

export default ClinicalRedFlagAlert;
