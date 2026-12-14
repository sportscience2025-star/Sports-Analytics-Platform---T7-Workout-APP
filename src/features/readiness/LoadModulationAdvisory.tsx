/**
 * src/features/readiness/LoadModulationAdvisory.tsx
 * Pannello per il Pilastro 5 (Architettura Rischio Infortuni a Due Fasi server-side)
 * e il Pilastro 6 (Modulazione mirata del carico AI + `ClinicalRedFlagAlert` GDPR Art. 9).
 *
 * Conforme ad ADR-01, ADR-02, Regola 01 (zero emoji, strict TS) e Regola 02.
 */

import React from 'react';
import { ClinicalRedFlagAlert } from '../../components/common/ClinicalRedFlagAlert';
import type { TwoPhaseRiskServerResponse } from '../../services/api/readiness-client';
import {
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';

export interface LoadModulationAdvisoryProps {
  /** Risposta integrata del modello Two-Phase server-side ricevuta via BFF. */
  readonly riskEvaluation: TwoPhaseRiskServerResponse;
}

/**
 * Renderizza gli alert di Fase 1 (tramite `ClinicalRedFlagAlert`) e le prescrizioni
 * selettive di modulazione del carico (Fase 2).
 *
 * @param props Risultati modello rischio e prescrizioni operative
 * @returns Pannello di modulazione carico e tutela clinica
 */
export const LoadModulationAdvisory: React.FC<LoadModulationAdvisoryProps> = ({
  riskEvaluation,
}) => {
  const { evaluation, phase2ProbabilityPct, prescriptions, clinicalRedFlagPayload } =
    riskEvaluation;

  return (
    <section
      aria-label="Analisi Rischio Infortuni Two-Phase e Modulazione Carico"
      style={{
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '10px',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Two-Phase Injury Risk &amp; Modulazione Carico (Server-Side ADR-01)
          </h4>
          <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            Fase 1 Red Flag deterministiche + Fase 2 modello multivariato (Rationale AI {evaluation.twoPhaseRationalePercentage}%).
          </span>
        </div>

        <span
          className="t7-tabular"
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            padding: '0.25rem 0.6rem',
            borderRadius: '6px',
            backgroundColor: evaluation.hasRedFlags
              ? 'rgba(240, 68, 56, 0.14)'
              : 'rgba(22, 199, 132, 0.14)',
            border: evaluation.hasRedFlags
              ? '1px solid rgba(240, 68, 56, 0.45)'
              : '1px solid rgba(22, 199, 132, 0.38)',
            color: evaluation.hasRedFlags ? '#FCA5A5' : '#16C784',
            whiteSpace: 'nowrap',
          }}
        >
          Indice Rischio Fase 2: {phase2ProbabilityPct}%
        </span>
      </div>

      {clinicalRedFlagPayload && (
        <ClinicalRedFlagAlert payload={clinicalRedFlagPayload} variant="banner" />
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {prescriptions.map((rx) => (
          <div
            key={rx.id}
            style={{
              backgroundColor: SURFACE_SUBTLE_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderLeft:
                rx.priority === 'high'
                  ? '3px solid #F0B429'
                  : '3px solid #16C784',
              borderRadius: '8px',
              padding: '0.75rem 0.85rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: '1 1 280px', minWidth: 0 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                {rx.title}
              </div>
              <div style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, marginTop: '0.2rem', lineHeight: 1.45 }}>
                {rx.directive}
              </div>
            </div>

            <span
              className="t7-tabular"
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '0.2rem 0.55rem',
                borderRadius: '6px',
                backgroundColor: 'rgba(9, 11, 14, 0.6)',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: rx.deltaVolumePct < 0 ? '#F0B429' : TEXT_MUTED_SAFE,
                whiteSpace: 'nowrap',
              }}
            >
              Delta Carico: {rx.deltaVolumePct > 0 ? `+${rx.deltaVolumePct}%` : `${rx.deltaVolumePct}%`}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};
