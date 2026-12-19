/**
 * src/features/analysis/video-biomechanics/HeroKpiStrip.tsx
 * Fascia 2 Kinepose Cockpit: quartetto KPI orizzontale ad alto contrasto
 * (`10 M TIME`, `CONTACT GCT`, `FLIGHT`, `STEP LENGTH`).
 * Mostra tassativamente `--` su `10 M TIME` e `STEP` quando la calibrazione 4-punti non e attiva.
 *
 * Conforme ad ADR-03 (s, ms, m in tabular-nums), ADR-04 e Regole 01/02/03.
 */

import React from 'react';
import type { GaitHeroKpis } from '../../../services/api/video-biomechanics-client';
import {
  PLACEHOLDER_EMPTY_DASH,
  formatNumericValue,
} from '../../../utils/number-format';

const TIME_SEC_DECIMALS = 2;
const TIME_MS_DECIMALS = 0;
const STEP_LEN_DECIMALS = 2;
const UNCERTAINTY_DECIMALS = 1;

export interface HeroKpiStripProps {
  readonly kpis: GaitHeroKpis | null;
  readonly isCalibrated: boolean;
}

/**
 * Quartetto KPI orizzontale del Sprint Gait Cockpit Kinepose-grade.
 *
 * @param props KPI calcolati dal server e flag di calibrazione omografica
 * @returns Griglia a 4 card con unita SI e fallback `--` se non calibrato
 */
export const HeroKpiStrip: React.FC<HeroKpiStripProps> = ({ kpis, isCalibrated }) => {
  const tenMeterText =
    isCalibrated && kpis && kpis.tenMeterTimeS !== null
      ? formatNumericValue(kpis.tenMeterTimeS, TIME_SEC_DECIMALS)
      : PLACEHOLDER_EMPTY_DASH;

  const contactText =
    kpis && Number.isFinite(kpis.contactGctMs)
      ? formatNumericValue(kpis.contactGctMs, TIME_MS_DECIMALS)
      : PLACEHOLDER_EMPTY_DASH;

  const flightText =
    kpis && Number.isFinite(kpis.flightTimeMs)
      ? formatNumericValue(kpis.flightTimeMs, TIME_MS_DECIMALS)
      : PLACEHOLDER_EMPTY_DASH;

  const stepText =
    isCalibrated && kpis && kpis.stepLengthM !== null
      ? formatNumericValue(kpis.stepLengthM, STEP_LEN_DECIMALS)
      : PLACEHOLDER_EMPTY_DASH;

  const uncertaintyText =
    kpis && Number.isFinite(kpis.temporalUncertaintyMs)
      ? `±${formatNumericValue(kpis.temporalUncertaintyMs, UNCERTAINTY_DECIMALS)} ms`
      : '±-- ms';

  return (
    <section
      aria-label="Indicatori principali corsa e scatto"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
        gap: '12px',
        fontVariantNumeric: 'tabular-nums',
        fontFeatureSettings: '"tnum" 1',
      }}
    >
      {/* Card 1: Highlight Primaria Ambra — 10 M TIME */}
      <div
        data-testid="kpi-10m-time"
        style={{
          backgroundColor: '#fbbf24',
          color: '#0b0e14',
          borderRadius: '12px',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '0.35rem',
        }}
      >
        <span style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase' }}>
          Tempo 10 m
        </span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.25rem' }}>
          <strong style={{ fontSize: '2rem', fontWeight: 800, lineHeight: 1 }}>
            {tenMeterText}
          </strong>
          <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>s</span>
        </div>
        <span style={{ fontSize: '0.7rem', fontWeight: 700, opacity: 0.85 }}>
          {isCalibrated ? 'Calibrazione 4 punti attiva' : 'Calibrazione 4 punti richiesta'}
        </span>
      </div>

      {/* Card 2: Tempo di contatto */}
      <div
        style={{
          backgroundColor: '#111827',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '0.35rem',
          color: '#f8fafc',
        }}
      >
        <span style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.07em', color: '#94a3b8' }}>
          Tempo di contatto
        </span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.25rem' }}>
          <strong style={{ fontSize: '2rem', fontWeight: 800, lineHeight: 1, color: '#22c55e' }}>
            {contactText}
          </strong>
          <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: 600 }}>ms</span>
        </div>
        <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
          {`Risoluzione fotogramma: ${uncertaintyText}`}
        </span>
      </div>

      {/* Card 3: Tempo di volo */}
      <div
        style={{
          backgroundColor: '#111827',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '0.35rem',
          color: '#f8fafc',
        }}
      >
        <span style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.07em', color: '#94a3b8' }}>
          Tempo di volo
        </span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.25rem' }}>
          <strong style={{ fontSize: '2rem', fontWeight: 800, lineHeight: 1, color: '#38bdf8' }}>
            {flightText}
          </strong>
          <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: 600 }}>ms</span>
        </div>
        <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
          {`Risoluzione fotogramma: ${uncertaintyText}`}
        </span>
      </div>

      {/* Card 4: Lunghezza passo */}
      <div
        data-testid="kpi-step-length"
        style={{
          backgroundColor: '#111827',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '0.35rem',
          color: '#f8fafc',
        }}
      >
        <span style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.07em', color: '#94a3b8' }}>
          Lunghezza passo
        </span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.25rem' }}>
          <strong style={{ fontSize: '2rem', fontWeight: 800, lineHeight: 1, color: isCalibrated ? '#f8fafc' : '#64748b' }}>
            {stepText}
          </strong>
          <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: 600 }}>m</span>
        </div>
        <span style={{ fontSize: '0.7rem', color: isCalibrated ? '#34d399' : '#fbbf24' }}>
          {isCalibrated ? 'Piano calibrato (m)' : 'Calibrazione 4 punti richiesta'}
        </span>
      </div>
    </section>
  );
};

export default HeroKpiStrip;
