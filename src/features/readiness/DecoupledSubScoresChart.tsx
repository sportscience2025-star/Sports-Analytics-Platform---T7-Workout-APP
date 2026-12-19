/**
 * src/features/readiness/DecoupledSubScoresChart.tsx
 * Visualizzazione separata dei 4 Domini Disaccoppiati (Pilastro 3) e della tabella
 * Robust Z-Score MAD individuale (Pilastro 4):
 * - Fisiologico (Sonno + HRV rMSSD)
 * - Neurocognitivo (Vigilanza PVT-B)
 * - Neuromuscolare (Forza / Reattività / Salto)
 * - Tolleranza Carico (Bilancio Acuto / Cronico)
 * Non nasconde mai un deficit acuto all'interno di una media globale unica.
 *
 * Conforme ad ADR-01, Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano corretto con accenti, zero termini interni).
 */

import React from 'react';
import {
  MIN_BASELINE_SAMPLES,
  NEURAL_ZSCORE_RED_FLAG,
  type BaselineCalibrationStatus,
  type ReadinessFourDomainsView,
  type RobustZScoreResult,
} from '../../services/api/readiness-client';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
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
} from '../../components/common/ui-state-utils';

// ============================================================================
// COSTANTI GRAFICHE & SOGLIE VISUALI DOMINI (REGOLA 02)
// ============================================================================

export const DECOUPLED_CARD_RADIUS_PX = 16;
export const DOMAIN_OPTIMAL_SCORE = 75;
export const DOMAIN_WARNING_SCORE = 55;
export const ZSCORE_ALERT_THRESHOLD = NEURAL_ZSCORE_RED_FLAG;
export const ZSCORE_MODERATE_THRESHOLD = -0.8;

export interface DecoupledSubScoresChartProps {
  /** Punteggi 0-100 dei 4 domini disaccoppiati calcolati lato server. */
  readonly fourDomains: ReadinessFourDomainsView;
  /** Stato di calibrazione della baseline individuale (< 7 campioni vs calibrata). */
  readonly baselineStatus: BaselineCalibrationStatus;
  /** Elenco Z-Score robusti basati su Mediana e MAD. */
  readonly zScores: readonly RobustZScoreResult[];
}

interface DomainVisualItem {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly score: number;
}

/**
 * Restituisce colori e stato qualitativo accessibili per un punteggio dominio [0..100].
 *
 * @param score - Punteggio dominio 0-100
 * @returns Oggetto con etichetta stato, colore testo, sfondo e bordo
 */
function resolveDomainTone(score: number): {
  readonly statusLabel: string;
  readonly textColor: string;
  readonly barColor: string;
  readonly bgColor: string;
  readonly borderColor: string;
} {
  if (score >= DOMAIN_OPTIMAL_SCORE) {
    return {
      statusLabel: 'Ottimale',
      textColor: SUCCESS_TEXT_SAFE,
      barColor: SUCCESS_TEXT_SAFE,
      bgColor: SUCCESS_SURFACE_BG,
      borderColor: SUCCESS_BORDER_COLOR,
    };
  }
  if (score >= DOMAIN_WARNING_SCORE) {
    return {
      statusLabel: 'Attenzione',
      textColor: WARNING_TEXT_SAFE,
      barColor: WARNING_TEXT_SAFE,
      bgColor: WARNING_SURFACE_BG,
      borderColor: WARNING_BORDER_COLOR,
    };
  }
  return {
    statusLabel: 'Deficit Acuto',
    textColor: ERROR_TEXT_SAFE,
    barColor: ERROR_TEXT_SAFE,
    bgColor: ERROR_SURFACE_BG,
    borderColor: ERROR_BORDER_COLOR,
  };
}

/**
 * Restituisce colore e descrizione dello Z-Score MAD rispetto alla baseline individuale.
 *
 * @param entry - Riga di Z-Score robusto
 * @returns Colore sicuro e testo sintetico di stato
 */
function resolveZScoreTone(entry: RobustZScoreResult): {
  readonly color: string;
  readonly label: string;
} {
  if (entry.baselineStatus === 'CALIBRATING_BASELINE') {
    return {
      color: ACCENT_CYAN,
      label: `Calibrazione baseline (< ${MIN_BASELINE_SAMPLES} campioni)`,
    };
  }
  if (entry.robustZScore <= ZSCORE_ALERT_THRESHOLD) {
    return {
      color: ERROR_TEXT_SAFE,
      label: 'Deviazione Critica',
    };
  }
  if (entry.robustZScore <= ZSCORE_MODERATE_THRESHOLD) {
    return {
      color: WARNING_TEXT_SAFE,
      label: 'Scostamento Moderato',
    };
  }
  return {
    color: SUCCESS_TEXT_SAFE,
    label: 'Nella Norma Individuale',
  };
}

/**
 * Grafico accessibile dei 4 Domini Disaccoppiati e tabella Robust Z-Score MAD.
 *
 * @param props - Valori dei 4 domini, stato calibrazione baseline e serie Z-Score MAD
 * @returns Sezione card Dark Cockpit con barre indipendenti e tabella statistica robusta
 */
export const DecoupledSubScoresChart: React.FC<DecoupledSubScoresChartProps> = ({
  fourDomains,
  baselineStatus,
  zScores,
}) => {
  const domainItems: readonly DomainVisualItem[] = [
    {
      key: 'physiological',
      label: 'Dominio Fisiologico',
      description: 'Recupero autonomico (Qualità del sonno e variabilità HRV)',
      score: fourDomains.physiologicalScore,
    },
    {
      key: 'neurocognitive',
      label: 'Dominio Neurocognitivo',
      description: 'Vigilanza psicomotoria, velocità di reazione e lapsus attentivi',
      score: fourDomains.neurocognitiveScore,
    },
    {
      key: 'neuromuscular',
      label: 'Dominio Neuromuscolare',
      description: 'Espressione di potenza, forza reattiva e prontezza meccanica',
      score: fourDomains.neuromuscularScore,
    },
    {
      key: 'workload',
      label: 'Tolleranza al Carico',
      description: 'Equilibrio tra carico acuto settimanale e adattamento cronico',
      score: fourDomains.workloadToleranceScore,
    },
  ];

  const isCalibrating =
    baselineStatus === 'CALIBRATING_BASELINE' ||
    zScores.some((z) => z.baselineStatus === 'CALIBRATING_BASELINE');

  return (
    <section
      aria-label="Analisi dei 4 domini disaccoppiati e scostamento individuale"
      style={{
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: `${DECOUPLED_CARD_RADIUS_PX}px`,
        padding: '1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione sezione e badge stato calibrazione */}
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
            4 Domini Disaccoppiati &amp; Riferimento Individuale (Z-Score MAD)
          </h3>
          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              color: TEXT_SECONDARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            Ogni dominio resta visibile separatamente: nessun punteggio medio nasconde eventuali cali acuti.
          </p>
        </div>

        <span
          data-baseline-status={baselineStatus}
          style={{
            fontSize: '0.74rem',
            fontWeight: 700,
            padding: '0.28rem 0.7rem',
            borderRadius: '999px',
            backgroundColor: isCalibrating ? INFO_SURFACE_BG : SUCCESS_SURFACE_BG,
            border: `1px solid ${isCalibrating ? INFO_BORDER_COLOR : SUCCESS_BORDER_COLOR}`,
            color: isCalibrating ? ACCENT_CYAN : SUCCESS_TEXT_SAFE,
          }}
        >
          {isCalibrating
            ? `Calibrazione baseline (< ${MIN_BASELINE_SAMPLES} campioni)`
            : 'Baseline Individuale Calibrata'}
        </span>
      </div>

      {/* Griglia 4 barre indipendenti */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '0.75rem',
        }}
      >
        {domainItems.map((domain) => {
          const tone = resolveDomainTone(domain.score);
          return (
            <article
              key={domain.key}
              style={{
                padding: '0.85rem',
                borderRadius: '12px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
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
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                >
                  {domain.label}
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.16rem 0.5rem',
                    borderRadius: '999px',
                    backgroundColor: tone.bgColor,
                    border: `1px solid ${tone.borderColor}`,
                    color: tone.textColor,
                  }}
                >
                  {tone.statusLabel}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <span style={{ fontSize: '1.3rem', fontWeight: 800, color: tone.textColor }}>
                  {domain.score}
                  <span style={{ fontSize: '0.78rem', color: TEXT_MUTED_SAFE }}> / 100</span>
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={`${domain.label}: ${domain.score} su 100`}
                aria-valuenow={domain.score}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{
                  width: '100%',
                  height: '10px',
                  borderRadius: '999px',
                  backgroundColor: SURFACE_SUBTLE_BG,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${domain.score}%`,
                    height: '100%',
                    borderRadius: '999px',
                    backgroundColor: tone.barColor,
                  }}
                />
              </div>

              <p
                style={{
                  margin: 0,
                  fontSize: '0.74rem',
                  color: TEXT_MUTED_SAFE,
                  lineHeight: 1.4,
                }}
              >
                {domain.description}
              </p>
            </article>
          );
        })}
      </div>

      {/* Tabella Z-Score MAD individuale */}
      <div
        style={{
          borderRadius: '12px',
          backgroundColor: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          overflowX: 'auto',
        }}
      >
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '0.82rem',
            textAlign: 'left',
          }}
        >
          <thead>
            <tr style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
              <th style={{ padding: '0.7rem 0.85rem', color: TEXT_SECONDARY_CONTRAST }}>
                Indicatore Monitorato
              </th>
              <th style={{ padding: '0.7rem 0.85rem', color: TEXT_SECONDARY_CONTRAST }}>
                Mediana (Finestra)
              </th>
              <th style={{ padding: '0.7rem 0.85rem', color: TEXT_SECONDARY_CONTRAST }}>
                Dispersione (MAD)
              </th>
              <th style={{ padding: '0.7rem 0.85rem', color: TEXT_SECONDARY_CONTRAST }}>
                Z-Score Robusto
              </th>
              <th style={{ padding: '0.7rem 0.85rem', color: TEXT_SECONDARY_CONTRAST }}>
                Stato Calibrazione
              </th>
            </tr>
          </thead>
          <tbody>
            {zScores.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  style={{ padding: '0.85rem', color: TEXT_MUTED_SAFE }}
                >
                  Calibrazione baseline (&lt; {MIN_BASELINE_SAMPLES} campioni): nessuna serie storica sufficiente.
                </td>
              </tr>
            ) : (
              zScores.map((row) => {
                const tone = resolveZScoreTone(row);
                return (
                  <tr
                    key={row.metricName}
                    style={{ borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}` }}
                  >
                    <td
                      style={{
                        padding: '0.7rem 0.85rem',
                        fontWeight: 600,
                        color: TEXT_PRIMARY_CONTRAST,
                      }}
                    >
                      {row.metricName}
                      <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>
                        Finestra {row.windowDays} giorni · {row.sampleCount} campioni
                        {row.usedMeanAdFallback ? ' · Compensazione deviazione media' : ''}
                      </div>
                    </td>
                    <td style={{ padding: '0.7rem 0.85rem', color: TEXT_PRIMARY_CONTRAST }}>
                      {row.median.toFixed(2)}
                    </td>
                    <td style={{ padding: '0.7rem 0.85rem', color: TEXT_PRIMARY_CONTRAST }}>
                      {row.medianAbsoluteDeviation.toFixed(2)}
                    </td>
                    <td
                      style={{
                        padding: '0.7rem 0.85rem',
                        fontWeight: 800,
                        color: tone.color,
                      }}
                    >
                      {row.baselineStatus === 'CALIBRATING_BASELINE'
                        ? '0.00'
                        : row.robustZScore.toFixed(2)}
                    </td>
                    <td style={{ padding: '0.7rem 0.85rem', color: tone.color }}>
                      {tone.label}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default DecoupledSubScoresChart;
