/**
 * src/features/readiness/LoadModulationAdvisory.tsx
 * Pannello di Modulazione Selettiva dei Carichi (Pilastro 6) e Triage Rischio Infortuni a Due Fasi (Pilastro 5).
 * - Integra `ClinicalRedFlagAlert` quando `riskEvaluation.hasRedFlags === true` (GDPR Art. 9 compliant)
 * - Mostra i trigger deterministici di Fase 1 (asimmetria > 15%, ACWR > 1.50, deficit neurale PVT-B)
 * - Prescrive aggiustamenti selettivi per singolo dominio di stimolo (blocco, riduzione, mantenimento, priorità recupero).
 *
 * Conforme ad ADR-01, Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano corretto con accenti, zero termini interni, target >= 44px).
 */

import React, { useCallback, useState } from 'react';
import type { InjuryAlertLevel, InjuryRiskEvaluation } from '../../types/readiness';
import type { UserRole } from '../../types/tier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  ClinicalRedFlagAlert,
  type ClinicalRedFlagPayload,
} from '../../components/common/ClinicalRedFlagAlert';
import type {
  LoadModulationAction,
  LoadModulationRecommendation,
  RedFlagTrigger,
} from '../../services/api/readiness-client';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';

// ============================================================================
// COSTANTI & MAPPATURE STILISTICHE MODULAZIONE CARICHI (REGOLA 02)
// ============================================================================

export const ADVISORY_CARD_RADIUS_PX = 16;
const PROGRAMMING_ROUTE_HASH = '#programmazione';
const ROSTER_ROUTE_HASH = '#roster';

/**
 * Naviga verso un modulo collegato aggiornando l'hash URL in modo SSR-safe.
 *
 * @param targetHash - Hash di destinazione (es. `#programmazione` o `#roster`)
 */
function navigateToModuleHash(targetHash: string): void {
  if (typeof window !== 'undefined') {
    window.location.hash = targetHash;
  }
}

interface ActionBadgeToken {
  readonly label: string;
  readonly textColor: string;
  readonly bgColor: string;
  readonly borderColor: string;
}

const ACTION_BADGE_MAP: Readonly<Record<LoadModulationAction, ActionBadgeToken>> =
  Object.freeze({
    BLOCKED: Object.freeze({
      label: 'Sospeso',
      textColor: ERROR_TEXT_SAFE,
      bgColor: ERROR_SURFACE_BG,
      borderColor: ERROR_BORDER_COLOR,
    }),
    REDUCED: Object.freeze({
      label: 'Ridotto',
      textColor: WARNING_TEXT_SAFE,
      bgColor: WARNING_SURFACE_BG,
      borderColor: WARNING_BORDER_COLOR,
    }),
    MAINTAINED: Object.freeze({
      label: 'Mantenuto',
      textColor: SUCCESS_TEXT_SAFE,
      bgColor: SUCCESS_SURFACE_BG,
      borderColor: SUCCESS_BORDER_COLOR,
    }),
    PRIORITIZED: Object.freeze({
      label: 'Prioritario',
      textColor: ACCENT_CYAN,
      bgColor: INFO_SURFACE_BG,
      borderColor: INFO_BORDER_COLOR,
    }),
  });

const ALERT_LEVEL_LABELS: Readonly<Record<InjuryAlertLevel, string>> = Object.freeze({
  optimal: 'Idoneità Piena',
  moderate_monitor: 'Monitoraggio Attivo',
  high_fatigue_overload: 'Sovraccarico / Fatica Acuta',
  clinical_restriction: 'Restrizione Clinica Immediata',
});

export interface LoadModulationAdvisoryProps {
  /** Valutazione rischio infortuni a due fasi restituita dal server. */
  readonly riskEvaluation: InjuryRiskEvaluation;
  /** Segnalazioni deterministiche di Fase 1 rilevate. */
  readonly redFlagTriggers: readonly RedFlagTrigger[];
  /** Prescrizioni selettive di modulazione carico per dominio di stimolo. */
  readonly recommendations: readonly LoadModulationRecommendation[];
  /** Payload conforme a `ClinicalRedFlagAlert` quando `hasRedFlags === true`. */
  readonly clinicalRedFlagPayload: ClinicalRedFlagPayload | null;
  /** Riepilogo sintetico della valutazione corrente. */
  readonly recommendationSummary: string;
  /** Override opzionale ruolo RBAC per collaudo deterministico. */
  readonly roleOverride?: UserRole;
  /** Override opzionale licenza sanitaria per collaudo deterministico. */
  readonly hasClinicalLicenseOverride?: boolean;
  /** Callback opzionale alla conferma di presa visione dell'allerta clinica. */
  readonly onAcknowledgeRedFlag?: (alertId: string) => void;
}

/**
 * Formatta una variazione percentuale di intensità o volume in etichetta compatta.
 *
 * @param pct - Variazione percentuale (es. -35, 0, +20)
 * @returns Stringa formattata leggibile
 */
function formatModifierPct(pct: number): string {
  if (!Number.isFinite(pct) || pct === 0) {
    return '0%';
  }
  return pct > 0 ? `+${pct}%` : `${pct}%`;
}

/**
 * Pannello operativo per la gestione delle Red Flag cliniche e la modulazione selettiva del carico.
 *
 * @param props - Risultati Fase 1/2, prescrizioni selettive e payload alert clinico
 * @returns Sezione completa Dark Cockpit con alert clinico (se presente) e prescrizioni mirate
 */
export const LoadModulationAdvisory: React.FC<LoadModulationAdvisoryProps> = ({
  riskEvaluation,
  redFlagTriggers,
  recommendations,
  clinicalRedFlagPayload,
  recommendationSummary,
  roleOverride,
  hasClinicalLicenseOverride,
  onAcknowledgeRedFlag,
}) => {
  const [focusedActionId, setFocusedActionId] = useState<string | null>(null);
  const alertTitle = ALERT_LEVEL_LABELS[riskEvaluation.alertLevel];
  const isCritical =
    riskEvaluation.alertLevel === 'clinical_restriction' ||
    riskEvaluation.alertLevel === 'high_fatigue_overload';
  const showClinicalRecordAction =
    riskEvaluation.alertLevel === 'clinical_restriction' ||
    riskEvaluation.medicalReviewRequired;

  const handleActionFocus = useCallback(
    (actionId: string, event: React.FocusEvent<HTMLButtonElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedActionId(actionId);
      }
    },
    []
  );

  const handleActionBlur = useCallback((): void => {
    setFocusedActionId(null);
  }, []);

  return (
    <section
      aria-label="Modulazione selettiva dei carichi e controllo rischio infortuni"
      style={{
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: `${ADVISORY_CARD_RADIUS_PX}px`,
        padding: '1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione rischio a due fasi */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <h3
            style={{
              margin: 0,
              fontSize: '1.02rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            Valutazione Rischio &amp; Modulazione Selettiva dei Carichi
          </h3>
          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              color: TEXT_SECONDARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            {recommendationSummary}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              padding: '0.28rem 0.7rem',
              borderRadius: '999px',
              backgroundColor: isCritical ? ERROR_SURFACE_BG : SUCCESS_SURFACE_BG,
              border: `1px solid ${isCritical ? ERROR_BORDER_COLOR : SUCCESS_BORDER_COLOR}`,
              color: isCritical ? ERROR_TEXT_SAFE : SUCCESS_TEXT_SAFE,
            }}
          >
            {alertTitle}
          </span>
          {riskEvaluation.medicalReviewRequired && (
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                padding: '0.28rem 0.7rem',
                borderRadius: '999px',
                backgroundColor: WARNING_SURFACE_BG,
                border: `1px solid ${WARNING_BORDER_COLOR}`,
                color: WARNING_TEXT_SAFE,
              }}
            >
              Revisione Sanitaria Richiesta
            </span>
          )}
        </div>
      </div>

      {/* Allerta clinica condivisa protetta da mascheramento dati sanitari */}
      {riskEvaluation.hasRedFlags && clinicalRedFlagPayload && (
        <ClinicalRedFlagAlert
          payload={clinicalRedFlagPayload}
          variant="banner"
          roleOverride={roleOverride}
          hasClinicalLicenseOverride={hasClinicalLicenseOverride}
          onAcknowledge={onAcknowledgeRedFlag}
        />
      )}

      {/* Soglie deterministiche Fase 1 */}
      {redFlagTriggers.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '0.65rem',
          }}
        >
          {redFlagTriggers.map((trigger) => {
            const isHard = trigger.severity === 'hard_stop';
            return (
              <article
                key={trigger.code}
                style={{
                  padding: '0.8rem',
                  borderRadius: '12px',
                  backgroundColor: SURFACE_DARK_BG,
                  border: `1px solid ${isHard ? ERROR_BORDER_COLOR : WARNING_BORDER_COLOR}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                <div
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: isHard ? ERROR_TEXT_SAFE : WARNING_TEXT_SAFE,
                  }}
                >
                  {trigger.title}
                </div>
                <div style={{ fontSize: '0.78rem', color: TEXT_PRIMARY_CONTRAST }}>
                  Rilevato: <strong>{trigger.measuredLabel}</strong> · Soglia:{' '}
                  {trigger.thresholdLabel}
                </div>
                <div style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE, lineHeight: 1.4 }}>
                  {trigger.operationalNote}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Griglia prescrizioni selettive per dominio di stimolo */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        <div
          style={{
            fontSize: '0.78rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: TEXT_SECONDARY_CONTRAST,
          }}
        >
          Prescrizioni Operative per Dominio di Stimolo
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '0.7rem',
          }}
        >
          {recommendations.map((rec) => {
            const badge = ACTION_BADGE_MAP[rec.action];
            return (
              <article
                key={rec.id}
                style={{
                  padding: '0.85rem',
                  borderRadius: '12px',
                  backgroundColor: SURFACE_DARK_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      color: TEXT_PRIMARY_CONTRAST,
                    }}
                  >
                    {rec.stimulusDomain}
                  </span>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '0.18rem 0.55rem',
                      borderRadius: '999px',
                      backgroundColor: badge.bgColor,
                      border: `1px solid ${badge.borderColor}`,
                      color: badge.textColor,
                      flexShrink: 0,
                    }}
                  >
                    {badge.label}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    gap: '0.9rem',
                    fontSize: '0.78rem',
                    color: TEXT_SECONDARY_CONTRAST,
                  }}
                >
                  <span>
                    Intensità:{' '}
                    <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>
                      {formatModifierPct(rec.intensityModifierPct)}
                    </strong>
                  </span>
                  <span>
                    Volume:{' '}
                    <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>
                      {formatModifierPct(rec.volumeModifierPct)}
                    </strong>
                  </span>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.78rem',
                    color: TEXT_MUTED_SAFE,
                    lineHeight: 1.45,
                  }}
                >
                  {rec.rationale}
                </p>
              </article>
            );
          })}
        </div>
      </div>

      {/* Azioni rapide di raccordo con Programmazione e Cartella Clinica */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          flexWrap: 'wrap',
          paddingTop: '0.65rem',
          borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        }}
      >
        <button
          type="button"
          onClick={() => navigateToModuleHash(PROGRAMMING_ROUTE_HASH)}
          onFocus={(e) => handleActionFocus('open-programming', e)}
          onBlur={handleActionBlur}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.95rem',
            borderRadius: '10px',
            border: `1px solid ${INFO_BORDER_COLOR}`,
            backgroundColor: INFO_SURFACE_BG,
            color: ACCENT_CYAN,
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
            ...getCommonFocusStyle(focusedActionId === 'open-programming'),
          }}
        >
          Adatta Scheda in Programmazione
        </button>

        {showClinicalRecordAction && (
          <button
            type="button"
            onClick={() => navigateToModuleHash(ROSTER_ROUTE_HASH)}
            onFocus={(e) => handleActionFocus('open-clinical-record', e)}
            onBlur={handleActionBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.95rem',
              borderRadius: '10px',
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              backgroundColor: ERROR_SURFACE_BG,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedActionId === 'open-clinical-record'),
            }}
          >
            Apri Cartella Clinica
          </button>
        )}
      </div>
    </section>
  );
};

export default LoadModulationAdvisory;
