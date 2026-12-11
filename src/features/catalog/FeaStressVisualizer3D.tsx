/**
 * src/features/catalog/FeaStressVisualizer3D.tsx
 * Viewer 3D/anatomico STRICTLY PASSIVO dello stress muscolare FEA pre-calcolato server-side
 * su Silo 2 Club Bunker (`ADR-01` / `ADR-04`: ZERO solver FEA nel client).
 * Supporta commutazione metrologica istantanea tra Newton (`N`) e Megapascal (`MPa`).
 *
 * Conforme a Regola 01 (zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useState, useMemo } from 'react';
import {
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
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
} from '../../components/common/ui-state-utils';
import {
  FEA_STRESS_UNIT_NEWTON,
  FEA_STRESS_UNIT_MPA,
  type FeaStressUnit,
  type FeaRiskZone,
  type FeaMuscleStressSample,
  type ServerPrecomputedFeaPayload,
} from '../../services/api/elite-video-fea-client';

export const FEA_ZONE_COLORS: Readonly<Record<FeaRiskZone, string>> = Object.freeze({
  nominal: '#22c55e',
  elevated: '#f59e0b',
  critical: '#ef4444',
});

export const FEA_ZONE_LABELS: Readonly<Record<FeaRiskZone, string>> = Object.freeze({
  nominal: 'Carico Nominale',
  elevated: 'Tensione Elevata',
  critical: 'Picco Critico FEA',
});

const FORCE_DECIMALS = 0;
const STRESS_DECIMALS = 2;
const RATIO_PERCENT_MULTIPLIER = 100;

/**
 * Formatta una lettura FEA pre-calcolata nell'unita richiesta (`N` o `MPa`)
 * garantendo l'assenza di NaN/Infinity.
 *
 * @param sample - Campione FEA ricevuto dal backend Silo 2
 * @param unit - Unita fisica selezionata (`'N'` oppure `'MPa'`)
 * @returns Stringa formattata pronta per la UI (es. `2480 N` o `0.42 MPa`)
 */
export function formatFeaStressReading(
  sample: FeaMuscleStressSample,
  unit: FeaStressUnit
): string {
  if (unit === FEA_STRESS_UNIT_NEWTON) {
    const safeN = Number.isFinite(sample.peakForceN) ? sample.peakForceN : 0;
    return `${safeN.toFixed(FORCE_DECIMALS)} ${FEA_STRESS_UNIT_NEWTON}`;
  }
  const safeMpa = Number.isFinite(sample.peakStressMpa) ? sample.peakStressMpa : 0;
  return `${safeMpa.toFixed(STRESS_DECIMALS)} ${FEA_STRESS_UNIT_MPA}`;
}

export interface FeaStressVisualizer3DProps {
  readonly payload: ServerPrecomputedFeaPayload;
  readonly initialUnit?: FeaStressUnit;
}

/**
 * Visualizzatore passivo delle mappe colorimetriche di stress FEA server-side.
 * Non esegue alcuna simulazione fisica locale.
 *
 * @param props - Payload pre-calcolato dal backend e unita metrologica iniziale (N o MPa)
 * @returns Pannello HUD con silhouette SVG colorimetrica FEA e tabella metrologica
 */
export const FeaStressVisualizer3D: React.FC<FeaStressVisualizer3DProps> = ({
  payload,
  initialUnit = FEA_STRESS_UNIT_MPA,
}) => {
  const [unit, setUnit] = useState<FeaStressUnit>(initialUnit);

  const sampleByRegion = useMemo(() => {
    const map = new Map<string, FeaMuscleStressSample>();
    for (const sample of payload.samples) {
      map.set(sample.regionId, sample);
    }
    return map;
  }, [payload.samples]);

  const colorForRegion = (regionId: string): string => {
    const sample = sampleByRegion.get(regionId);
    if (!sample) {
      return 'rgba(148, 163, 184, 0.22)';
    }
    return FEA_ZONE_COLORS[sample.riskZone];
  };

  return (
    <section
      aria-label="Viewer Passivo Stress Muscolare FEA 3D"
      style={{
        background: SURFACE_DARK_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.95rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.2rem' }}>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '0.18rem 0.5rem',
                borderRadius: '4px',
                background: SUCCESS_SURFACE_BG,
                color: SUCCESS_TEXT_SAFE,
                border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              }}
            >
              Viewer FEA Passivo | Solver Server-Side ({payload.solverJobId})
            </span>
            <span style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: TEXT_SECONDARY_CONTRAST }}>
              Silo: {payload.siloPartition}
            </span>
          </div>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST, textTransform: 'uppercase' }}>
            Mappa Tensione Fibre Muscolari FEA ({unit})
          </h3>
        </div>

        <div role="group" aria-label="Selettore unita metrologica FEA" style={{ display: 'inline-flex', gap: '0.4rem' }}>
          {[
            { id: FEA_STRESS_UNIT_NEWTON, label: 'Newton (N)' },
            { id: FEA_STRESS_UNIT_MPA, label: 'Megapascal (MPa)' },
          ].map((btn) => {
            const isSelected = unit === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setUnit(btn.id)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.35rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: isSelected ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: isSelected ? 'rgba(94, 106, 210, 0.22)' : SURFACE_CARD_BG,
                  color: isSelected ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
          gap: '1rem',
          alignItems: 'center',
        }}
      >
        {/* Silhouette Anatomica Colorimetrica FEA */}
        <div
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <svg
            role="img"
            aria-label={`Mappa tensioni FEA in ${unit} per esercizio ${payload.exerciseId}`}
            viewBox="0 0 220 260"
            width="195"
            height="230"
          >
            <circle cx="110" cy="24" r="14" fill="rgba(148,163,184,0.18)" stroke={TEXT_MUTED_SAFE} />
            <rect x="82" y="44" width="56" height="44" rx="7" fill="rgba(148,163,184,0.18)" stroke={TEXT_MUTED_SAFE} />
            <rect
              x="86"
              y="90"
              width="48"
              height="38"
              rx="6"
              fill={colorForRegion('core')}
              stroke={TEXT_MUTED_SAFE}
              data-fea-region="core"
            />
            <rect
              x="82"
              y="130"
              width="56"
              height="22"
              rx="7"
              fill={colorForRegion('glutes')}
              stroke={TEXT_MUTED_SAFE}
              data-fea-region="glutes"
            />
            <rect
              x="84"
              y="156"
              width="22"
              height="48"
              rx="7"
              fill={colorForRegion('quads')}
              stroke={TEXT_MUTED_SAFE}
              data-fea-region="quads"
            />
            <rect
              x="114"
              y="156"
              width="22"
              height="48"
              rx="7"
              fill={colorForRegion('quads')}
              stroke={TEXT_MUTED_SAFE}
              data-fea-region="quads"
            />
            <rect
              x="86"
              y="208"
              width="18"
              height="42"
              rx="6"
              fill={colorForRegion('calves')}
              stroke={TEXT_MUTED_SAFE}
              data-fea-region="calves"
            />
            <rect
              x="116"
              y="208"
              width="18"
              height="42"
              rx="6"
              fill={colorForRegion('calves')}
              stroke={TEXT_MUTED_SAFE}
              data-fea-region="calves"
            />
          </svg>
          <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST, flexWrap: 'wrap' }}>
            {(['nominal', 'elevated', 'critical'] as const).map((zone) => (
              <span key={zone} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: '9px',
                    height: '9px',
                    borderRadius: '999px',
                    background: FEA_ZONE_COLORS[zone],
                    display: 'inline-block',
                  }}
                />
                {FEA_ZONE_LABELS[zone]}
              </span>
            ))}
          </div>
        </div>

        {/* Tabella Valori Metrologici Pre-Calcolati */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {payload.samples.map((sample) => {
            const loadPct = Math.round(
              Math.max(0, Math.min(1, Number.isFinite(sample.normalizedLoadRatio) ? sample.normalizedLoadRatio : 0)) *
                RATIO_PERCENT_MULTIPLIER
            );
            const zoneColor = FEA_ZONE_COLORS[sample.riskZone];

            return (
              <div
                key={sample.regionId}
                style={{
                  background: SURFACE_SUBTLE_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  borderLeft: `4px solid ${zoneColor}`,
                  borderRadius: '0.45rem',
                  padding: '0.65rem 0.75rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                    {sample.muscleName}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {FEA_ZONE_LABELS[sample.riskZone]} ({loadPct}% soglia fibra)
                  </div>
                </div>
                <div style={{ fontFamily: 'monospace', fontSize: '0.9rem', fontWeight: 700, color: zoneColor }}>
                  {formatFeaStressReading(sample, unit)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
