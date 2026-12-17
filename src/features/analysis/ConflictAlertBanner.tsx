/**
 * src/features/analysis/ConflictAlertBanner.tsx
 * Banner prescrittivo basato su `ClinicalRedFlagAlert` per segnalare i conflitti deterministici
 * tra schede di allenamento e referti/regole `club_conflict_rules` nel Bunker Silo 2 KMS.
 * Rispetta rigorosamente il mascheramento GDPR Art. 9 / Art. 348 c.p. (`RLS-Before-LLM`).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 Bunker) e Regole 01/02.
 */

import React from 'react';
import {
  ClinicalRedFlagAlert,
  type ClinicalRedFlagPayload,
} from '../../components/common/ClinicalRedFlagAlert';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import type { RagConflictAlert } from '../../services/api/role-based-rag-client';
import type { UserRole } from '../../types/tier';

const DEFAULT_ATHLETE_DISPLAY_NAME = 'Atleta Selezionato';

export interface ConflictAlertBannerProps {
  /** Risultato del controllo incrociato restituito da Engine 4 (`RLS-Before-LLM`). */
  conflict: RagConflictAlert | null;
  /** Nome dell'atleta visualizzato nel banner. */
  athleteName?: string;
  /** Override deterministico ruolo RBAC per anteprime/collaudo controllato. */
  roleOverride?: UserRole;
  /** Override deterministico licenza clinica per collaudo/anteprima controllata. */
  hasClinicalLicenseOverride?: boolean;
  /** Callback opzionale alla conferma della modifica suggerita. */
  onApplySuggestedModification?: (suggestion: string) => void;
  /** Callback opzionale di presa visione dell'alert clinico. */
  onAcknowledge?: (alertId: string) => void;
}

/**
 * Converte un oggetto `RagConflictAlert` restituito dal backend Silo 2 nel payload
 * standard `ClinicalRedFlagPayload`, mantenendo l'eventuale dettaglio clinico confinato ai sanitari.
 *
 * @param conflict Alert di conflitto restituito da Engine 4
 * @param athleteName Nome dell'atleta interessato
 * @returns Payload compatibile con `ClinicalRedFlagAlert`
 */
export function mapRagConflictToClinicalPayload(
  conflict: RagConflictAlert,
  athleteName: string = DEFAULT_ATHLETE_DISPLAY_NAME
): ClinicalRedFlagPayload {
  const isCriticalOrHigh = conflict.severity === 'HIGH' || conflict.severity === 'CRITICAL';
  const cleanAthleteName = sanitizeDisplayText(athleteName, DEFAULT_ATHLETE_DISPLAY_NAME);
  const cleanSummary = sanitizeDisplayText(
    conflict.summary,
    'Rilevato conflitto con i vincoli operativi del club.'
  );
  const cleanClinicianLabel = sanitizeDisplayText(
    conflict.sourceCitation.clinicianLabel,
    'Staff Sanitario Autorizzato'
  );

  const basePayload: ClinicalRedFlagPayload = {
    id: conflict.alertId,
    athleteName: cleanAthleteName,
    severity: isCriticalOrHigh ? 'hard_stop' : 'caution',
    rtpColor: isCriticalOrHigh ? 'red' : 'yellow',
    operationalSummary: cleanSummary,
    motorLimitations: conflict.motorLimitations,
    authorizingClinicianLabel: cleanClinicianLabel,
    requiresDualSign: isCriticalOrHigh,
    isDoctorSigned: conflict.validatedByClinician,
    isCoachSigned: false,
  };

  if (
    typeof conflict.restrictedClinicalDetail === 'string' &&
    conflict.restrictedClinicalDetail.trim().length > 0
  ) {
    return {
      ...basePayload,
      restrictedClinicalDetail: conflict.restrictedClinicalDetail,
    };
  }

  return basePayload;
}

/**
 * Banner deterministico di conflitto scheda/referto basato su `ClinicalRedFlagAlert`
 * con metadata strip per `club_conflict_rules`, stato validazione medica e citazione RLS-scoped.
 *
 * @param props Dati del conflitto, atleta e override RBAC opzionali
 * @returns Componente React o `null` se non sussiste alcun conflitto
 */
export const ConflictAlertBanner: React.FC<ConflictAlertBannerProps> = ({
  conflict,
  athleteName = DEFAULT_ATHLETE_DISPLAY_NAME,
  roleOverride,
  hasClinicalLicenseOverride,
  onApplySuggestedModification,
  onAcknowledge,
}) => {
  if (!conflict || !conflict.hasConflict) {
    return null;
  }

  const clinicalPayload = mapRagConflictToClinicalPayload(conflict, athleteName);
  const cleanSourceName = sanitizeDisplayText(
    conflict.sourceCitation.sourceName,
    'Referto clinico interno protetto (Silo 2 KMS)'
  );
  const cleanDate = sanitizeDisplayText(conflict.sourceCitation.date, 'N/D');
  const cleanSuggestion = sanitizeDisplayText(
    conflict.suggestedModification,
    'Ridurre il carico eccentrico secondo le linee guida del club.'
  );

  return (
    <div
      data-testid="conflict-alert-banner-root"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
      }}
    >
      <ClinicalRedFlagAlert
        payload={clinicalPayload}
        variant="banner"
        roleOverride={roleOverride}
        hasClinicalLicenseOverride={hasClinicalLicenseOverride}
        onAcknowledge={onAcknowledge}
      />

      <div
        role="region"
        aria-label="Dettagli regola deterministica e citazione RAG"
        style={{
          background: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '12px',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              color: ACCENT_CYAN,
              background: SURFACE_SUBTLE_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              padding: '0.2rem 0.55rem',
              borderRadius: '999px',
            }}
          >
            club_conflict_rules — Human-in-the-Loop
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
              background: SURFACE_SUBTLE_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              padding: '0.2rem 0.55rem',
              borderRadius: '999px',
            }}
          >
            Regola: {conflict.ruleId}
          </span>
          {conflict.validatedByClinician && (
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#34d399',
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                padding: '0.2rem 0.55rem',
                borderRadius: '999px',
              }}
            >
              Validata dal medico
            </span>
          )}
          {conflict.sourceCitation.isAnonymized && (
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: WARNING_TEXT_SAFE,
                background: WARNING_SURFACE_BG,
                border: `1px solid ${WARNING_BORDER_COLOR}`,
                padding: '0.2rem 0.55rem',
                borderRadius: '999px',
              }}
            >
              Citazione anonimizzata Art. 348 c.p.
            </span>
          )}
        </div>

        <div style={{ fontSize: '0.82rem', color: TEXT_SECONDARY_CONTRAST }}>
          <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Fonte interna:</strong>{' '}
          {cleanSourceName} ({cleanDate})
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            paddingTop: '0.25rem',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.84rem', color: TEXT_PRIMARY_CONTRAST }}>
            <strong>Alternativa approvata:</strong> {cleanSuggestion}
          </p>

          {onApplySuggestedModification && (
            <button
              type="button"
              onClick={() => onApplySuggestedModification(cleanSuggestion)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border: `1px solid ${ACCENT_CYAN}`,
                background: 'rgba(56, 189, 248, 0.12)',
                color: ACCENT_CYAN,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Applica alternativa sicura
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
