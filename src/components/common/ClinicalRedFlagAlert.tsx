/**
 * src/components/common/ClinicalRedFlagAlert.tsx
 * Scopo: Facade dell'allarme clinico Red Flag condiviso con mascheramento GDPR Art. 9,
 *        supporto varianti `banner` e `modal` WAI-ARIA APG Dialog e connessione opzionale a `useTier()`.
 * Usato da: src/components/common/index.ts, ConflictAlertBanner.tsx, AnamnesticTriageWizard.tsx,
 *           RtpRehabProtocolPlanner.tsx, LoadModulationAdvisory.tsx, tests/shared-primitives.test.ts.
 * Dipende da: React, useTier, useModalDialog, useDismissiblePopover, ui-state-utils.ts, clinical-alert/.
 */

import React, { useCallback, useMemo, useState } from 'react';
import type { UserRole } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useModalDialog } from '../../hooks/useModalDialog';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { SURFACE_CARD_BG, sanitizeDisplayText } from './ui-state-utils';
import {
  CLINICAL_ALERT_BACKDROP_BG,
  CLINICAL_ALERT_CLASS_NAME,
  CLINICAL_ALERT_MODAL_MAX_WIDTH_PX,
  CLINICAL_ALERT_MODAL_Z_INDEX,
  CLINICAL_ALERT_RADIUS_PX,
  CLINICAL_RTP_STYLES,
  CLINICAL_SEVERITY_STYLES,
  ClinicalAlertActions,
  ClinicalAlertBody,
  ClinicalAlertHeader,
  DEFAULT_ATHLETE_FALLBACK,
  DEFAULT_CLINICIAN_FALLBACK,
  DEFAULT_OPERATIONAL_SUMMARY_FALLBACK,
  resolveVisibleClinicalAlertContent,
  sanitizeMotorLimitations,
  type ClinicalRedFlagAlertProps,
  type VisibleClinicalAlertContent,
} from './clinical-alert';

export * from './clinical-alert/clinical-alert-config';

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
 *
 * @param props Payload clinico, ruolo/licenza risolti, variante visiva e callback opzionali
 * @returns Banner o modale accessibile, oppure `null` se chiuso
 */
const ClinicalRedFlagAlertView: React.FC<ClinicalRedFlagAlertViewProps> = ({
  payload,
  variant = 'banner',
  isOpen = true,
  resolvedRole,
  resolvedClinicalLicense,
  onAcknowledge,
  onOpenMedicalRecord,
  onClose,
}) => {
  const [focusedControlId, setFocusedControlId] = useState<string | null>(null);
  const isModalVariant = variant === 'modal';

  const handleModalDismiss = useCallback((): void => {
    if (typeof onClose === 'function') onClose();
  }, [onClose]);

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen: isModalVariant && isOpen,
    onClose: handleModalDismiss,
  });

  const handleFocus = useCallback((controlId: string, event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) setFocusedControlId(controlId);
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedControlId(null);
  }, []);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>): void => {
      if (event.target === event.currentTarget && typeof onClose === 'function') onClose();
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

  if (!isOpen) return null;

  const severityStyle = CLINICAL_SEVERITY_STYLES[payload.severity];
  const rtpStyle = CLINICAL_RTP_STYLES[payload.rtpColor];
  const safeAthleteName = sanitizeDisplayText(payload.athleteName, DEFAULT_ATHLETE_FALLBACK);
  const safeOperationalSummary = sanitizeDisplayText(payload.operationalSummary, DEFAULT_OPERATIONAL_SUMMARY_FALLBACK);
  const safeClinicianLabel = sanitizeDisplayText(payload.authorizingClinicianLabel, DEFAULT_CLINICIAN_FALLBACK);

  const cardBody = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', width: '100%', boxSizing: 'border-box' }}>
      <ClinicalAlertHeader
        titleId={titleId}
        severity={payload.severity}
        rtpColor={payload.rtpColor}
        severityStyle={severityStyle}
        rtpStyle={rtpStyle}
        athleteName={safeAthleteName}
        clinicianLabel={safeClinicianLabel}
        isModalVariant={isModalVariant}
        focusedControlId={focusedControlId}
        onClose={onClose}
        onFocus={handleFocus}
        onBlur={handleBlur}
      />

      <ClinicalAlertBody
        alertId={payload.id}
        descriptionId={descriptionId}
        operationalSummary={safeOperationalSummary}
        motorLimitations={motorLimitations}
        requiresDualSign={payload.requiresDualSign}
        isDoctorSigned={payload.isDoctorSigned}
        isCoachSigned={payload.isCoachSigned}
        visibility={visibility}
      />

      <ClinicalAlertActions
        alertId={payload.id}
        severityStyle={severityStyle}
        showModalFooterClose={isModalVariant && typeof onClose === 'function'}
        showMedicalRecordAction={visibility.canViewClinicalDetail && typeof onOpenMedicalRecord === 'function'}
        showAcknowledgeAction={typeof onAcknowledge === 'function'}
        focusedControlId={focusedControlId}
        onClose={onClose}
        onOpenMedicalRecord={onOpenMedicalRecord}
        onAcknowledge={onAcknowledge}
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
    </div>
  );

  if (isModalVariant) {
    return (
      <div
        onClick={handleBackdropClick}
        style={{ position: 'fixed', inset: 0, zIndex: CLINICAL_ALERT_MODAL_Z_INDEX, backgroundColor: CLINICAL_ALERT_BACKDROP_BG, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', boxSizing: 'border-box' }}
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
          style={{ width: '100%', maxWidth: `${CLINICAL_ALERT_MODAL_MAX_WIDTH_PX}px`, maxHeight: '90vh', overflowY: 'auto', padding: '1.25rem 1.35rem', backgroundColor: SURFACE_CARD_BG, border: `1px solid ${severityStyle.borderColor}`, borderRadius: `${CLINICAL_ALERT_RADIUS_PX}px`, boxShadow: '0 24px 56px rgba(0, 0, 0, 0.72)', outline: 'none', boxSizing: 'border-box' }}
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
      style={{ width: '100%', padding: '1.1rem 1.25rem', backgroundColor: SURFACE_CARD_BG, border: `1px solid ${severityStyle.borderColor}`, borderRadius: `${CLINICAL_ALERT_RADIUS_PX}px`, boxSizing: 'border-box' }}
    >
      {cardBody}
    </section>
  );
};

/**
 * Sotto-componente connesso a `useTier()` utilizzato quando almeno uno tra
 * `roleOverride` e `hasClinicalLicenseOverride` non e fornito esplicitamente.
 *
 * @param props Proprieta del componente `ClinicalRedFlagAlert`
 * @returns Vista allarme clinico alimentata dal contesto attivo
 */
const TierConnectedClinicalRedFlagAlert: React.FC<ClinicalRedFlagAlertProps> = ({
  roleOverride,
  hasClinicalLicenseOverride,
  ...rest
}) => {
  const { role, hasClinicalLicense } = useTier();
  return (
    <ClinicalRedFlagAlertView
      {...rest}
      resolvedRole={roleOverride ?? role}
      resolvedClinicalLicense={hasClinicalLicenseOverride ?? hasClinicalLicense}
    />
  );
};

/**
 * Componente riutilizzabile di allerta clinica / Red Flag con mascheramento GDPR Art. 9.
 * Usa `useTier()` di default per determinare ruolo e licenza clinica, supportando
 * `roleOverride` e `hasClinicalLicenseOverride` per collaudo deterministico.
 *
 * @param props Payload clinico, variante (`banner` | `modal`), override opzionali e callback
 * @returns Allarme clinico ad alto contrasto con protezione GDPR Art. 9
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
