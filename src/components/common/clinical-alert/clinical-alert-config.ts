/**
 * src/components/common/clinical-alert/clinical-alert-config.ts
 * Scopo: Costanti di stile, severita, colori RTP, tipi pubblici e funzioni pure
 *        di mascheramento GDPR Art. 9 e sanitizzazione per gli allarmi clinici.
 * Usato da: src/components/common/ClinicalRedFlagAlert.tsx e sottocomponenti in clinical-alert/.
 * Dipende da: src/types/tier.ts, src/components/common/ui-state-utils.ts.
 */

import { UserRole, isClinicalStaff } from '../../../types/tier';
import {
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  sanitizeDisplayText,
} from '../ui-state-utils';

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

export interface SeverityVisualToken {
  readonly badgeLabel: string;
  readonly accentColor: string;
  readonly surfaceBg: string;
  readonly borderColor: string;
}

export interface RtpVisualToken {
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
      borderColor: WARNING_BORDER_COLOR,
    }),
    hard_stop: Object.freeze({
      badgeLabel: '[BLOCCO CLINICO]',
      accentColor: ERROR_TEXT_SAFE,
      surfaceBg: ERROR_SURFACE_BG,
      borderColor: ERROR_BORDER_COLOR,
    }),
  });

export const CLINICAL_RTP_STYLES: Readonly<Record<ClinicalAlertRtpColor, RtpVisualToken>> =
  Object.freeze({
    green: Object.freeze({
      pillLabel: 'VERDE',
      textColor: RTP_GREEN_TEXT,
      bgColor: RTP_GREEN_BG,
      borderColor: RTP_GREEN_BORDER,
    }),
    yellow: Object.freeze({
      pillLabel: 'GIALLO',
      textColor: WARNING_TEXT_SAFE,
      bgColor: WARNING_SURFACE_BG,
      borderColor: WARNING_BORDER_COLOR,
    }),
    red: Object.freeze({
      pillLabel: 'ROSSO',
      textColor: ERROR_TEXT_SAFE,
      bgColor: ERROR_SURFACE_BG,
      borderColor: ERROR_BORDER_COLOR,
    }),
  });

/**
 * Risolve in modo puro e deterministico la visibilita dei dettagli clinici sensibili (GDPR Art. 9).
 * Consente l'accesso a `restrictedClinicalDetail` ESCLUSIVAMENTE allo staff sanitario
 * (`isClinicalStaff(role)`) con licenza clinica attiva (`hasClinicalLicense === true`).
 *
 * @param payload Payload dell'allarme clinico comprensivo di eventuali note EMR riservate
 * @param role Ruolo dell'utente corrente
 * @param hasClinicalLicense Flag di abilitazione sanitaria verificata
 * @returns Flag di visibilita, eventuale dettaglio sanitizzato e nota di mascheramento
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
      maskingNotice: GDPR_ART9_MASKING_NOTICE,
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
    maskingNotice: null,
  };
}

/**
 * Sanitizza l'elenco delle limitazioni motorie operative scartando voci vuote o corrotte.
 *
 * @param limitations Array grezzo di limitazioni motorie dal payload
 * @returns Array pulito di stringhe sicure per il rendering UI
 */
export function sanitizeMotorLimitations(limitations: readonly string[]): readonly string[] {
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
