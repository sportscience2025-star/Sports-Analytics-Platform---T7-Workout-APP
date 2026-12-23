/**
 * src/features/roster/AthleteMedicalRecordDrawer.tsx
 * Drawer WAI-ARIA per la Cartella Clinica EMR (`MedicalRecordRestricted`, TASK-014):
 * Accessibile ESCLUSIVAMENTE a staff sanitario con licenza attiva (`isClinicalStaff(role) && hasClinicalLicense`).
 * I ruoli non clinici (coach, preparatori, admin, analyst, ricercatori) ricevono un blocco
 * esplicito GDPR Art. 9 / Art. 348 c.p. e zero dati diagnostici nel DOM.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TIER_LEVEL_ELITE, type UserRole } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useOptionalAthleteContext } from '../../context/AthleteContext';
import { useModalDialog } from '../../hooks/useModalDialog';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  canAccessMedicalRecord,
  type AthletePublicRosterSummary,
  type CreateInjuryEventRequest,
  type MedicalRecordRestricted,
  type RosterEmrClient,
} from '../../services/api/roster-emr-client';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  extractSafeErrorMessage,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { RtpStatusTrafficLight } from './RtpStatusTrafficLight';
import { InjuryRegisterTable } from './InjuryRegisterTable';
import { formatItalianDateTime, formatUserRoleLabel } from './role-labels';

export const EMR_DRAWER_MAX_WIDTH_PX = 760;
export const EMR_DRAWER_Z_INDEX = 1310;
export const EMR_DRAWER_BACKDROP_BG = 'rgba(5, 7, 10, 0.85)';
export const EMR_GDPR_DENIED_MESSAGE =
  'Accesso Cartella Clinica EMR bloccato (GDPR Art. 9 / Art. 348 c.p.): i referti diagnostici, le lesioni e le terapie sono riservati esclusivamente a Medici (FNOMCEO), Fisioterapisti (FNOFI) e Nutrizionisti/Dietisti abilitati.';

interface DrawerQuickJumpTarget {
  readonly id: 'programming' | 'analysis' | 'calendar' | 'readiness';
  readonly label: string;
  readonly hash: string;
  readonly tier3Only?: boolean;
}

const DRAWER_QUICK_JUMP_TARGETS: readonly DrawerQuickJumpTarget[] = Object.freeze([
  { id: 'programming', label: 'Programmazione', hash: '#programmazione' },
  { id: 'analysis', label: 'Analisi', hash: '#analisi' },
  { id: 'calendar', label: 'Calendario', hash: '#calendario' },
  { id: 'readiness', label: 'Readiness', hash: '#readiness', tier3Only: true },
]);

export interface AthleteMedicalRecordDrawerProps {
  readonly isOpen: boolean;
  readonly athleteSummary: AthletePublicRosterSummary | null;
  readonly client: RosterEmrClient;
  readonly roleOverride?: UserRole;
  readonly hasClinicalLicenseOverride?: boolean;
  readonly onClose: () => void;
}

interface ResolvedEmrAccess {
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly tier: ReturnType<typeof useTier>['tier'];
  readonly siloPartition: ReturnType<typeof useTier>['dataSilo'];
}

/**
 * Vista interna del drawer EMR protetta da controllo RBAC/licenza gia risolto.
 */
const AthleteMedicalRecordDrawerInner: React.FC<
  AthleteMedicalRecordDrawerProps & { readonly access: ResolvedEmrAccess }
> = ({ isOpen, athleteSummary, client, access, onClose }) => {
  const isDialogActive = Boolean(isOpen && athleteSummary);
  const athleteContext = useOptionalAthleteContext();
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen: isDialogActive,
    onClose,
  });
  const [focusedJumpId, setFocusedJumpId] = useState<string | null>(null);

  const canShowQuickJumps = access.role !== 'athlete' && access.role !== 'researcher';
  const quickJumpTargets = useMemo(
    () =>
      DRAWER_QUICK_JUMP_TARGETS.filter(
        (target) => !target.tier3Only || access.tier === TIER_LEVEL_ELITE
      ),
    [access.tier]
  );

  /**
   * Sincronizza il contesto atleta, chiude il drawer e naviga al modulo richiesto.
   *
   * @param targetHash - Hash URL del modulo di destinazione
   */
  const handleQuickJump = useCallback(
    (targetHash: string): void => {
      if (athleteSummary && athleteContext) {
        athleteContext.selectAthleteAndMode(athleteSummary.athleteId);
      }
      onClose();
      if (typeof window !== 'undefined') {
        window.location.hash = targetHash;
      }
    },
    [athleteContext, athleteSummary, onClose]
  );

  const handleJumpFocus = useCallback(
    (controlId: string, event: React.FocusEvent<HTMLButtonElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedJumpId(controlId);
      }
    },
    []
  );

  const handleJumpBlur = useCallback((): void => {
    setFocusedJumpId(null);
  }, []);

  useEffect(() => {
    if (!isDialogActive || typeof window === 'undefined') {
      return;
    }
    const handleEscapeKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscapeKey);
    return () => {
      window.removeEventListener('keydown', handleEscapeKey);
    };
  }, [isDialogActive, onClose]);

  const authorized = canAccessMedicalRecord(
    access.role,
    access.hasClinicalLicense
  );

  const [medicalRecord, setMedicalRecord] = useState<MedicalRecordRestricted | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadRecord = useCallback(async (): Promise<void> => {
    if (!isOpen || !athleteSummary || !authorized) {
      setMedicalRecord(null);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await client.fetchRestrictedMedicalRecord(athleteSummary.athleteId, {
        role: access.role,
        hasClinicalLicense: access.hasClinicalLicense,
        tier: access.tier,
        siloPartition: athleteSummary.siloPartition,
      });
      setMedicalRecord(res.data);
    } catch (error) {
      setMedicalRecord(null);
      setErrorMessage(extractSafeErrorMessage(error, 'Errore caricamento Cartella Clinica EMR.'));
    } finally {
      setIsLoading(false);
    }
  }, [access.hasClinicalLicense, access.role, access.tier, athleteSummary, authorized, client, isOpen]);

  useEffect(() => {
    void loadRecord();
  }, [loadRecord]);

  const handleAddInjury = useCallback(
    async (request: CreateInjuryEventRequest): Promise<void> => {
      if (!athleteSummary || !authorized) {
        return;
      }
      setIsSaving(true);
      setErrorMessage(null);
      try {
        await client.recordInjuryEvent(request, {
          role: access.role,
          hasClinicalLicense: access.hasClinicalLicense,
          tier: access.tier,
          siloPartition: athleteSummary.siloPartition,
        });
        await loadRecord();
      } catch (error) {
        setErrorMessage(extractSafeErrorMessage(error, 'Impossibile salvare l\'evento clinico.'));
      } finally {
        setIsSaving(false);
      }
    },
    [access.hasClinicalLicense, access.role, access.tier, athleteSummary, authorized, client, loadRecord]
  );

  if (!isOpen || !athleteSummary) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: EMR_DRAWER_Z_INDEX,
        backgroundColor: EMR_DRAWER_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: `${EMR_DRAWER_MAX_WIDTH_PX}px`,
          height: '100%',
          overflowY: 'auto',
          backgroundColor: SURFACE_CARD_BG,
          borderLeft: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          padding: '1.25rem',
          boxSizing: 'border-box',
          color: TEXT_PRIMARY_CONTRAST,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: ACCENT_CYAN }}>
              CARTELLA CLINICA RISERVATA (GDPR ART. 9)
            </span>
            <h2 id={titleId} style={{ margin: '0.2rem 0 0', fontSize: '1.15rem' }}>
              {athleteSummary.fullName}
            </h2>
            <p
              id={descriptionId}
              style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}
            >
              Accesso sanitario protetto — Ruolo attivo: {formatUserRoleLabel(access.role)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chiudi EMR
          </button>
        </header>

        {canShowQuickJumps && (
          <nav
            aria-label="Collegamenti rapidi per l'atleta"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.45rem',
            }}
          >
            {quickJumpTargets.map((target) => {
              const focusKey = `emr-jump-${target.id}`;
              return (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => handleQuickJump(target.hash)}
                  onFocus={(e) => handleJumpFocus(focusKey, e)}
                  onBlur={handleJumpBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.35rem 0.85rem',
                    borderRadius: '999px',
                    border: `1px solid ${INFO_BORDER_COLOR}`,
                    backgroundColor: INFO_SURFACE_BG,
                    color: ACCENT_CYAN,
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedJumpId === focusKey),
                  }}
                >
                  {target.label}
                </button>
              );
            })}
          </nav>
        )}

        <RtpStatusTrafficLight status={athleteSummary.availabilityStatus} />

        {!authorized ? (
          <div
            role="alert"
            style={{
              padding: '1rem',
              borderRadius: '12px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.875rem',
              lineHeight: 1.5,
            }}
          >
            {EMR_GDPR_DENIED_MESSAGE}
          </div>
        ) : isLoading ? (
          <div style={{ padding: '1rem', color: TEXT_SECONDARY_CONTRAST }}>
            Caricamento proiezione clinica protetta...
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            style={{
              padding: '0.85rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
            }}
          >
            {errorMessage}
          </div>
        ) : medicalRecord ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div
              style={{
                padding: '0.85rem',
                borderRadius: '12px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '0.75rem',
                fontSize: '0.8rem',
              }}
            >
              <div>
                <strong style={{ color: ACCENT_CYAN }}>Diagnosi Attive</strong>
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
                  {medicalRecord.activeDiagnoses.map((diag, idx) => (
                    <li key={`diag-${idx}`}>{diag}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong style={{ color: ACCENT_CYAN }}>Terapie & Protocolli</strong>
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
                  {medicalRecord.therapies.map((th, idx) => (
                    <li key={`th-${idx}`}>{th}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong style={{ color: ACCENT_CYAN }}>Allergie / Controindicazioni</strong>
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
                  {medicalRecord.allergies.map((al, idx) => (
                    <li key={`al-${idx}`}>{al}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              Ultima revisione: {formatItalianDateTime(medicalRecord.lastClinicalReviewUtc)} | Responsabile:{' '}
              {medicalRecord.authorizingClinicianLabel}
            </div>

            <InjuryRegisterTable
              athleteId={athleteSummary.athleteId}
              siloPartition={medicalRecord.siloPartition}
              injuries={medicalRecord.injuries}
              isSubmitting={isSaving}
              onAddInjury={handleAddInjury}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
};

/**
 * Sotto-wrapper connesso a `useTier()` quando `roleOverride` / `hasClinicalLicenseOverride` non sono forniti.
 */
const TierConnectedMedicalRecordDrawer: React.FC<AthleteMedicalRecordDrawerProps> = (props) => {
  const { role, hasClinicalLicense, tier, dataSilo } = useTier();
  return (
    <AthleteMedicalRecordDrawerInner
      {...props}
      access={{
        role: props.roleOverride ?? role,
        hasClinicalLicense: props.hasClinicalLicenseOverride ?? hasClinicalLicense,
        tier,
        siloPartition: dataSilo,
      }}
    />
  );
};

/**
 * Drawer accessibile per la Cartella Clinica EMR (`TASK-014`) con supporto override deterministici in test.
 */
export const AthleteMedicalRecordDrawer: React.FC<AthleteMedicalRecordDrawerProps> = (props) => {
  if (props.roleOverride !== undefined && props.hasClinicalLicenseOverride !== undefined) {
    return (
      <AthleteMedicalRecordDrawerInner
        {...props}
        access={{
          role: props.roleOverride,
          hasClinicalLicense: props.hasClinicalLicenseOverride,
          tier: 'tier3',
          siloPartition: props.athleteSummary?.siloPartition ?? 'silo2_club_bunker',
        }}
      />
    );
  }
  return <TierConnectedMedicalRecordDrawer {...props} />;
};
