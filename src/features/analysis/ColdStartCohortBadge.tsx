/**
 * src/features/analysis/ColdStartCohortBadge.tsx
 * Indicatore visivo a 3 livelli per il Fallback Cold Start (< 6 mesi di storico atleta)
 * restituito da Cloud Run Engine 3 (`POST /api/v1/team/z-score-microcycle`).
 *
 * Livelli:
 * 1. `INDIVIDUAL_HISTORICAL` (>= 28 giorni individuali)
 * 2. `CLUB_COHORT_WEIGHTED_MEDIAN` (coorte interna di ruolo >= 3 atleti)
 * 3. `SILO3_BENCHMARK_BAND_20` (benchmark anonimizzato Silo 3 con banda +/- 20%).
 * Conforme ad ADR-01, ADR-02, Regole 01/02/03 e skill `sports-science-biometrics-guard`.
 */

import React from 'react';
import {
  COLD_START_BENCHMARK_BAND_PCT,
  type ColdStartFallbackLevel,
} from '../../services/api/team-load-fusion-client';

interface ColdStartBadgeStyle {
  readonly label: string;
  readonly description: string;
  readonly borderColor: string;
  readonly bgColor: string;
  readonly textColor: string;
}

const COLD_START_BADGE_MAP: Readonly<Record<ColdStartFallbackLevel, ColdStartBadgeStyle>> = Object.freeze({
  INDIVIDUAL_HISTORICAL: {
    label: 'Baseline Individuale (>= 28 gg)',
    description: 'Storico individuale continuo sufficiente: Z-Score personalizzato.',
    borderColor: 'rgba(52, 211, 153, 0.4)',
    bgColor: 'rgba(52, 211, 153, 0.12)',
    textColor: '#34d399',
  },
  CLUB_COHORT_WEIGHTED_MEDIAN: {
    label: 'Baseline Coorte Club (n >= 3, ponderata per ruolo)',
    description: 'Calibrazione su mediana ponderata del ruolo tattico interno al club.',
    borderColor: 'rgba(56, 189, 248, 0.4)',
    bgColor: 'rgba(56, 189, 248, 0.12)',
    textColor: '#38bdf8',
  },
  SILO3_BENCHMARK_BAND_20: {
    label: `Stima iniziale del profilo (Benchmark di riferimento anonimizzato · banda ±${COLD_START_BENCHMARK_BAND_PCT}%)`,
    description: 'Storico e coorte insufficienti: applicata banda di confidenza allargata ±20%.',
    borderColor: 'rgba(251, 191, 36, 0.45)',
    bgColor: 'rgba(251, 191, 36, 0.12)',
    textColor: '#fbbf24',
  },
});

export interface ColdStartCohortBadgeProps {
  readonly baselineMode: ColdStartFallbackLevel;
  readonly individualHistoryDays: number;
  readonly clubCohortSize: number;
  readonly confidenceBandPct?: number;
}

/**
 * Badge informativo per il livello di Fallback Cold Start attivo sul microciclo atleta.
 *
 * @param props Modalita baseline server-side, giorni storici, dimensione coorte club e banda %
 * @returns Badge Dark Cockpit leggibile e accessibile
 */
export const ColdStartCohortBadge: React.FC<ColdStartCohortBadgeProps> = ({
  baselineMode,
  individualHistoryDays,
  clubCohortSize,
  confidenceBandPct,
}) => {
  const style = COLD_START_BADGE_MAP[baselineMode];
  const bandPct =
    typeof confidenceBandPct === 'number' && Number.isFinite(confidenceBandPct)
      ? confidenceBandPct
      : baselineMode === 'SILO3_BENCHMARK_BAND_20'
        ? COLD_START_BENCHMARK_BAND_PCT
        : 10;

  return (
    <div
      data-testid="cold-start-cohort-badge"
      style={{
        backgroundColor: style.bgColor,
        border: `1px solid ${style.borderColor}`,
        borderRadius: '0.7rem',
        padding: '0.75rem 0.95rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.25rem',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
        <strong style={{ fontSize: '0.82rem', color: style.textColor }}>
          {style.label}
        </strong>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: '#f8fafc',
            backgroundColor: 'rgba(11, 14, 20, 0.72)',
            padding: '0.15rem 0.5rem',
            borderRadius: '999px',
          }}
        >
          {`${individualHistoryDays} gg · Coorte n=${clubCohortSize} · Banda ±${bandPct}%`}
        </span>
      </div>
      <span style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>
        {style.description}
      </span>
    </div>
  );
};

export default ColdStartCohortBadge;
