/**
 * src/features/readiness/DecoupledSubScoresChart.tsx
 * Grafico a barre indipendenti per i 4 Domini Disaccoppiati (Pilastro 3 Readiness)
 * con visualizzazione dello Z-Score MAD server-side a 28 giorni (Pilastro 4).
 * Nessun valore viene fuso in un singolo punteggio opacizzante i deficit acuti.
 *
 * Conforme a Regola 01 (zero emoji, strict TS), Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import type { DecoupledDomainViewItem } from '../../services/api/readiness-client';
import {
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';

const DOMAIN_COLOR_HEX: Readonly<Record<'green' | 'yellow' | 'red', string>> = Object.freeze({
  green: '#16C784',
  yellow: '#F0B429',
  red: '#F04438',
});

const DOMAIN_STATUS_LABELS: Readonly<Record<'green' | 'yellow' | 'red', string>> = Object.freeze({
  green: 'Ottimale',
  yellow: 'Monitoraggio',
  red: 'Deficit Critico',
});

export interface DecoupledSubScoresChartProps {
  /** Array dei 4 domini ufficiali disaccoppiati restituiti dal BFF server. */
  readonly domains: readonly DecoupledDomainViewItem[];
}

/**
 * Renderizza separatamente i 4 domini Readiness con barra percentuale e badge Z-Score MAD.
 *
 * @param props Elenco dei 4 domini disaccoppiati e valutazione Robust Z-Score
 * @returns Sezione griglia a 4 card indipendenti
 */
export const DecoupledSubScoresChart: React.FC<DecoupledSubScoresChartProps> = ({
  domains,
}) => {
  return (
    <section
      aria-label="I 4 Domini Readiness Disaccoppiati e Robust Z-Score MAD"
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
      <div>
        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          4 Domini Readiness Disaccoppiati &amp; Robust Z-Score (MAD 28g)
        </h4>
        <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Ogni dominio e mostrato separatamente per prevenire il mascheramento di deficit acuti.
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
          gap: '0.75rem',
        }}
      >
        {domains.map((domain) => {
          const accent = DOMAIN_COLOR_HEX[domain.statusColor];
          const statusLabel = DOMAIN_STATUS_LABELS[domain.statusColor];
          const zEval = domain.zScoreEvaluation;
          const clampedScore = Math.max(0, Math.min(100, Math.round(domain.score)));

          return (
            <div
              key={domain.id}
              style={{
                backgroundColor: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '8px',
                padding: '0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {domain.label}
                </span>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '0.15rem 0.45rem',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(9, 11, 14, 0.6)',
                    border: `1px solid ${accent}`,
                    color: accent,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {statusLabel}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span className="t7-tabular" style={{ fontSize: '1.45rem', fontWeight: 700, color: accent }}>
                  {clampedScore}
                  <span style={{ fontSize: '0.8rem', color: TEXT_MUTED_SAFE, fontWeight: 500 }}>/100</span>
                </span>
                <span className="t7-tabular" style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                  {zEval.status === 'CALIBRATING_BASELINE'
                    ? `CALIBRATING_BASELINE (${zEval.samplesCount}/7)`
                    : `Z = ${zEval.robustZScore >= 0 ? `+${zEval.robustZScore.toFixed(2)}` : zEval.robustZScore.toFixed(2)}`}
                </span>
              </div>

              {/* Barra avanzamento */}
              <div
                aria-hidden="true"
                style={{
                  width: '100%',
                  height: '6px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${clampedScore}%`,
                    height: '100%',
                    backgroundColor: accent,
                    borderRadius: '999px',
                  }}
                />
              </div>

              <span style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>
                {domain.sourceMetricLabel}
                {zEval.usedMeanAdFallback ? ' (Fallback MeanAD)' : ''}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};
