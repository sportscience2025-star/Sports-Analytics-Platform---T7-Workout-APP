/**
 * src/features/onboarding/EnterpriseOnboardingModal.tsx
 * Wizard modale WAI-ARIA per TASK-013 (FLOW-1C Enterprise Bunker Onboarding - Tier 3):
 * - Step 1 (`kyb_saml`): Verifica KYB societaria (REA, UBO, Visura) e federazione SAML/FIDO2/mTLS
 * - Step 2 (`roster_census`): Censimento massivo organigramma CSV/XLSX con optInResearchWarehouse
 * - Step 3 (`rbac_matrix`): Matrice permessi multi-ruolo con segregazione ermetica EMR (GDPR Art. 9)
 * - Step 4 (`security_audit`): Stato Cloud KMS AES-256-GCM, SIMULATED_LOCAL_PREVIEW e log audit WORM
 *
 * Conforme a ADR-01, ADR-02 (silo2_club_bunker), ADR-04, Regola 01 e Regola 02.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { SILO2_CLUB_BUNKER } from '../../types/tier';
import { useModalDialog } from '../../hooks/useModalDialog';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import {
  createDefaultRbacMatrix,
  createEnterpriseOnboardingClient,
  SAML_PROVIDERS,
  type EnterpriseExecutionMode,
  type EnterpriseKybResponse,
  type EnterpriseOnboardingClient,
  type EnterpriseProvisionResponse,
  type RbacRolePermissionRow,
  type RosterCensusMember,
  type SamlIdentityProvider,
} from '../../services/api/enterprise-onboarding-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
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
  extractSafeErrorMessage,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { RosterCensusImportTable } from './RosterCensusImportTable';
import { MultiStaffRbacMatrix } from './MultiStaffRbacMatrix';
import { BunkerSecurityAuditView } from './BunkerSecurityAuditView';

export const ENTERPRISE_ONBOARDING_MODAL_MAX_WIDTH_PX = 860;
export const ENTERPRISE_ONBOARDING_MODAL_Z_INDEX = 1290;
export const ENTERPRISE_ONBOARDING_BACKDROP_BG = 'rgba(5, 7, 10, 0.88)';
export const ENTERPRISE_ONBOARDING_STORAGE_KEY = 'enterprise_bunker_onboarding_v1';

export type EnterpriseOnboardingStepId =
  | 'kyb_saml'
  | 'roster_census'
  | 'rbac_matrix'
  | 'security_audit';

const ENTERPRISE_STEPS: readonly EnterpriseOnboardingStepId[] = Object.freeze([
  'kyb_saml',
  'roster_census',
  'rbac_matrix',
  'security_audit',
]);

const ENTERPRISE_STEP_LABELS: Readonly<Record<EnterpriseOnboardingStepId, string>> = Object.freeze({
  kyb_saml: '1. Verifica Societaria, Accesso Unificato SAML 2.0 & Sicurezza FIDO2/mTLS',
  roster_census: '2. Censimento Organico & Consenso Ricerca Scientifica',
  rbac_matrix: '3. Matrice Permessi Multi-Staff & Segregazione Cartella Clinica (GDPR Art. 9)',
  security_audit: '4. Stato Sicurezza Crittografica & Registro Audit Immutabile',
});

/** Riepilogo non sensibile salvabile in AthleteScopedStorage sotto `silo2_club_bunker` */
export interface SanitizedEnterpriseBunkerRecord {
  readonly clubTenantId: string;
  readonly siloPartition: typeof SILO2_CLUB_BUNKER;
  readonly kmsKeyResourceName: string;
  readonly registeredMembersCount: number;
  readonly researchOptInCount: number;
  readonly executionMode: EnterpriseExecutionMode;
  readonly provisionedAtUtc: string;
}

/**
 * Costruisce il record sanitizzato per AthleteScopedStorage (`silo2_club_bunker`).
 * Esclude visure camerali, UBO nominativi ed email dell'organico.
 */
export function buildSanitizedEnterpriseStorageRecord(
  response: EnterpriseProvisionResponse
): SanitizedEnterpriseBunkerRecord {
  return {
    clubTenantId: response.clubTenantId,
    siloPartition: SILO2_CLUB_BUNKER,
    kmsKeyResourceName: response.kmsKeyResourceName,
    registeredMembersCount: response.registeredMembersCount,
    researchOptInCount: response.researchOptInCount,
    executionMode: response.executionMode,
    provisionedAtUtc: response.provisionedAtUtc,
  };
}

export interface EnterpriseOnboardingModalProps {
  /** Controlla l'apertura del wizard Enterprise Bunker. */
  readonly isOpen: boolean;
  /** Callback invocata alla chiusura (Chiudi o Escape). */
  readonly onClose: () => void;
  /** Callback opzionale invocata al termine del provisioning Silo 2. */
  readonly onComplete?: (record: SanitizedEnterpriseBunkerRecord) => void;
  /** Client API opzionale (per test deterministici). */
  readonly client?: EnterpriseOnboardingClient;
}

/**
 * Modale WAI-ARIA per Enterprise Bunker Onboarding, SAML/KMS e Censimento Organico RBAC (FLOW-1C #13).
 *
 * @param props - Stato apertura, handler chiusura/completamento e client opzionale
 * @returns Dialog Dark Cockpit oppure null quando chiuso
 */
export const EnterpriseOnboardingModal: React.FC<EnterpriseOnboardingModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  client: clientProp,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });
  const client = useMemo(
    () => clientProp ?? createEnterpriseOnboardingClient(),
    [clientProp]
  );

  const [currentStep, setCurrentStep] = useState<EnterpriseOnboardingStepId>('kyb_saml');
  const [clubLegalName, setClubLegalName] = useState<string>('');
  const [reaNumber, setReaNumber] = useState<string>('MI-2145902');
  const [uboFullName, setUboFullName] = useState<string>('');
  const [visuraCameraleRef, setVisuraCameraleRef] = useState<string>('VISURA-CCIAA-2026-001');
  const [samlProvider, setSamlProvider] = useState<SamlIdentityProvider>('MICROSOFT_ENTRA_ID');
  const [ssoMetadataUrl, setSsoMetadataUrl] = useState<string>(
    'https://login.microsoftonline.com/club-tenant/federationmetadata/2007-06/federationmetadata.xml'
  );
  const [requireFido2, setRequireFido2] = useState<boolean>(true);
  const [requireMtls, setRequireMtls] = useState<boolean>(true);

  const [kybResult, setKybResult] = useState<EnterpriseKybResponse | null>(null);
  const [censusMembers, setCensusMembers] = useState<readonly RosterCensusMember[]>([]);
  const [rbacMatrix, setRbacMatrix] = useState<readonly RbacRolePermissionRow[]>(() =>
    createDefaultRbacMatrix()
  );
  const [provisionResult, setProvisionResult] = useState<EnterpriseProvisionResponse | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [closeFocused, setCloseFocused] = useState<boolean>(false);

  const progressPercent = useMemo(() => {
    const idx = ENTERPRISE_STEPS.indexOf(currentStep);
    return idx < 0 ? 0 : Math.round(((idx + 1) / ENTERPRISE_STEPS.length) * 100);
  }, [currentStep]);

  const handleVerifyKyb = useCallback(async (): Promise<void> => {
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await client.verifyCorporateKyb({
        clubLegalName,
        reaNumber,
        uboFullName,
        visuraCameraleRef,
        samlProvider,
        ssoMetadataUrl,
        requireFido2HardwareKey: requireFido2,
        requireMtlsCertificate: requireMtls,
      });
      setKybResult(res.data);
      setCurrentStep('roster_census');
    } catch (error) {
      setErrorMessage(extractSafeErrorMessage(error, 'Verifica societaria non riuscita.'));
    } finally {
      setIsSubmitting(false);
    }
  }, [
    client,
    clubLegalName,
    reaNumber,
    requireFido2,
    requireMtls,
    samlProvider,
    ssoMetadataUrl,
    uboFullName,
    visuraCameraleRef,
  ]);

  const handleProvisionBunker = useCallback(async (): Promise<void> => {
    if (!kybResult) {
      setErrorMessage('Completare prima la verifica KYB societaria.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await client.provisionBunkerAndRoster({
        clubTenantId: kybResult.clubTenantId,
        kybReceiptId: kybResult.wormAuditReceiptId,
        censusMembers,
        rbacMatrix,
      });

      const sanitized = buildSanitizedEnterpriseStorageRecord(res.data);
      await athleteScopedStorage.setScopedValue(
        { athleteId: res.data.clubTenantId, siloPartition: SILO2_CLUB_BUNKER },
        ENTERPRISE_ONBOARDING_STORAGE_KEY,
        sanitized
      );

      setProvisionResult(res.data);
      setCurrentStep('security_audit');
      onComplete?.(sanitized);
    } catch (error) {
      setErrorMessage(
        extractSafeErrorMessage(error, 'Attivazione dell’area riservata club non riuscita.')
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [censusMembers, client, kybResult, onComplete, rbacMatrix]);

  const handleReset = useCallback((): void => {
    setCurrentStep('kyb_saml');
    setKybResult(null);
    setProvisionResult(null);
    setCensusMembers([]);
    setRbacMatrix(createDefaultRbacMatrix());
    setErrorMessage(null);
  }, []);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: ENTERPRISE_ONBOARDING_MODAL_Z_INDEX,
        backgroundColor: ENTERPRISE_ONBOARDING_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        boxSizing: 'border-box',
        overflowY: 'auto',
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
          maxWidth: `${ENTERPRISE_ONBOARDING_MODAL_MAX_WIDTH_PX}px`,
          maxHeight: '92vh',
          overflowY: 'auto',
          borderRadius: '18px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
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
            <span
              style={{
                display: 'inline-block',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: ACCENT_CYAN,
                marginBottom: '0.2rem',
              }}
            >
              Configurazione Club & Staff (Piano Squadra / Club)
            </span>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
              {ENTERPRISE_STEP_LABELS[currentStep]}
            </h2>
            <p
              id={descriptionId}
              style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: TEXT_SECONDARY_CONTRAST }}
            >
              Configurazione autonoma per club professionistici e centri ricerca: verifica societaria,
              accesso federato con chiave di sicurezza, censimento CSV/XLSX e protezione cartella clinica.
            </p>
          </div>

          <button
            type="button"
            aria-label="Chiudi configurazione club"
            onClick={onClose}
            onFocus={(event) => {
              if (isKeyboardFocusTarget(event.currentTarget)) {
                setCloseFocused(true);
              }
            }}
            onBlur={() => setCloseFocused(false)}
            style={{
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.75rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 600,
              cursor: 'pointer',
              ...getCommonFocusStyle(closeFocused),
            }}
          >
            Chiudi
          </button>
        </header>

        {/* Progress Bar */}
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              color: TEXT_MUTED_SAFE,
              marginBottom: '0.35rem',
            }}
          >
            <span>Avanzamento Configurazione Area Riservata Club</span>
            <span>{progressPercent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Avanzamento configurazione club"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            style={{
              width: '100%',
              height: '8px',
              borderRadius: '999px',
              backgroundColor: SURFACE_DARK_BG,
              overflow: 'hidden',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <div
              style={{
                width: `${progressPercent}%`,
                height: '100%',
                backgroundColor: ACCENT_CYAN,
                transition: 'width 180ms ease',
              }}
            />
          </div>
        </div>

        {/* STEP 1: KYB & SAML/FIDO2/mTLS */}
        {currentStep === 'kyb_saml' && (
          <section
            aria-label="Verifica societaria e configurazione sicurezza club"
            style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '0.75rem',
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                <span>Ragione Sociale Club / Federazione</span>
                <input
                  type="text"
                  value={clubLegalName}
                  placeholder="Athletic Club Milano S.r.l."
                  onChange={(event) => setClubLegalName(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                <span>Numero REA Camerale</span>
                <input
                  type="text"
                  value={reaNumber}
                  placeholder="MI-2145902"
                  onChange={(event) => setReaNumber(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                <span>Titolare Effettivo (UBO / Legale Rappresentante)</span>
                <input
                  type="text"
                  value={uboFullName}
                  placeholder="Dott. Alessandro Rossi"
                  onChange={(event) => setUboFullName(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                <span>Riferimento Visura Camerale</span>
                <input
                  type="text"
                  value={visuraCameraleRef}
                  onChange={(event) => setVisuraCameraleRef(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                <span>Identity Provider Federato (SAML 2.0 / OIDC)</span>
                <select
                  value={samlProvider}
                  onChange={(event) => setSamlProvider(event.target.value as SamlIdentityProvider)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                >
                  {SAML_PROVIDERS.map((provider) => (
                    <option key={provider} value={provider}>
                      {provider === 'MICROSOFT_ENTRA_ID'
                        ? 'Microsoft Entra ID (Azure AD)'
                        : provider === 'CUSTOM_SAML2'
                        ? 'Provider SAML 2.0 Personalizzato'
                        : 'Okta Enterprise SSO'}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                <span>URL Metadata SSO (HTTPS)</span>
                <input
                  type="url"
                  value={ssoMetadataUrl}
                  onChange={(event) => setSsoMetadataUrl(event.target.value)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.8rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minHeight: `${MIN_TOUCH_TARGET_PX}px`, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={requireFido2}
                  onChange={(event) => setRequireFido2(event.target.checked)}
                  style={{ width: '18px', height: '18px', flexShrink: 0, cursor: 'pointer' }}
                />
                <span>Richiedi chiave di sicurezza hardware</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minHeight: `${MIN_TOUCH_TARGET_PX}px`, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={requireMtls}
                  onChange={(event) => setRequireMtls(event.target.checked)}
                  style={{ width: '18px', height: '18px', flexShrink: 0, cursor: 'pointer' }}
                />
                <span>Richiedi certificato digitale del dispositivo</span>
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

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  void handleVerifyKyb();
                }}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 1.25rem',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: ACCENT_INDIGO,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontWeight: 700,
                  cursor: isSubmitting ? 'wait' : 'pointer',
                }}
              >
                {isSubmitting ? 'Verifica in corso...' : 'Verifica dati e procedi al censimento'}
              </button>
            </div>
          </section>
        )}

        {/* STEP 2: ROSTER CENSUS IMPORT */}
        {currentStep === 'roster_census' && (
          <RosterCensusImportTable
            members={censusMembers}
            onMembersChange={(next) => {
              setErrorMessage(null);
              setCensusMembers(next);
            }}
            onBack={() => setCurrentStep('kyb_saml')}
            onContinue={() => setCurrentStep('rbac_matrix')}
          />
        )}

        {/* STEP 3: RBAC MATRIX */}
        {currentStep === 'rbac_matrix' && (
          <MultiStaffRbacMatrix
            matrix={rbacMatrix}
            isSubmitting={isSubmitting}
            errorMessage={errorMessage}
            onMatrixChange={(next) => {
              setErrorMessage(null);
              setRbacMatrix(next);
            }}
            onBack={() => setCurrentStep('roster_census')}
            onSubmitProvision={handleProvisionBunker}
          />
        )}

        {/* STEP 4: KMS & WORM AUDIT VIEW */}
        {currentStep === 'security_audit' && provisionResult && (
          <BunkerSecurityAuditView
            clubTenantId={provisionResult.clubTenantId}
            kmsKeyResourceName={provisionResult.kmsKeyResourceName}
            registeredMembersCount={provisionResult.registeredMembersCount}
            researchOptInCount={provisionResult.researchOptInCount}
            executionMode={provisionResult.executionMode}
            wormAuditLogs={provisionResult.wormAuditLogs}
            onReset={handleReset}
            onFinish={onClose}
          />
        )}
      </div>
    </div>
  );
};
