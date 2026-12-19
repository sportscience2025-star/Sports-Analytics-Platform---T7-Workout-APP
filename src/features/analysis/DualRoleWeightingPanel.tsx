/**
 * src/features/analysis/DualRoleWeightingPanel.tsx
 * Configuratore ponderazione Doppio Ruolo Tattico (`w1 + w2 = 1.0`) per Team Load Fusion (TASK-028).
 * Applica il mapper canonico `TacticalRole` -> codice OpenAPI Engine 3 e gestisce in sicurezza
 * il caso limite `0/0` minuti giocati senza mai produrre `NaN`.
 *
 * Conforme ad ADR-01, ADR-03 e Regole 01/02/03.
 */

import React from 'react';
import {
  TACTICAL_ROLE_LABELS_IT,
  normalizeDualRoleWeights,
} from '../../services/api/team-load-fusion-client';
import type { TacticalRole } from '../../types/athlete';

const MIN_TOUCH_TARGET_PX = 44;
const WEIGHT_DECIMALS = 3;
const PERCENT_MULTIPLIER = 100;

const TACTICAL_ROLES_LIST: readonly TacticalRole[] = Object.freeze([
  'goalkeeper',
  'center_back',
  'full_back',
  'defensive_midfielder',
  'central_midfielder',
  'attacking_midfielder',
  'winger',
  'striker',
  'generic_athlete',
]);

export interface DualRoleWeightingPanelProps {
  readonly primaryRole: TacticalRole;
  readonly secondaryRole?: TacticalRole;
  readonly primaryMinutes: number;
  readonly secondaryMinutes: number;
  readonly onPrimaryRoleChange: (role: TacticalRole) => void;
  readonly onSecondaryRoleChange: (role: TacticalRole | undefined) => void;
  readonly onPrimaryMinutesChange: (minutes: number) => void;
  readonly onSecondaryMinutesChange: (minutes: number) => void;
}

/**
 * Pannello configuratore del Doppio Ruolo Tattico con barra proporzionale e verifica `w1 + w2 = 1.0`.
 *
 * @param props Ruoli e minuti giocati nei due ruoli con relativi handler controllati
 * @returns Pannello Dark Cockpit con mapper OpenAPI e guardia 0/0
 */
export const DualRoleWeightingPanel: React.FC<DualRoleWeightingPanelProps> = ({
  primaryRole,
  secondaryRole,
  primaryMinutes,
  secondaryMinutes,
  onPrimaryRoleChange,
  onSecondaryRoleChange,
  onPrimaryMinutesChange,
  onSecondaryMinutesChange,
}) => {
  const effectiveSecondaryMinutes = secondaryRole ? secondaryMinutes : 0;
  const weights = normalizeDualRoleWeights(primaryMinutes, effectiveSecondaryMinutes);
  const primaryPct = Math.round(weights.primaryWeight * PERCENT_MULTIPLIER);
  const secondaryPct = Math.round(weights.secondaryWeight * PERCENT_MULTIPLIER);
  const weightSum = weights.primaryWeight + weights.secondaryWeight;

  return (
    <section
      aria-label="Ponderazione Doppio Ruolo Tattico"
      style={{
        backgroundColor: '#0b0e14',
        border: '1px solid #1e293b',
        borderRadius: '0.75rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
        color: '#f8fafc',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em', color: '#38bdf8' }}>
            Ponderazione doppio ruolo tattico
          </span>
          <h4 style={{ margin: '0.15rem 0 0', fontSize: '0.96rem', color: '#f8fafc' }}>
            Ponderazione Minuti Ruolo Primario / Secondario
          </h4>
        </div>

        <span
          data-testid="dual-role-sum-badge"
          style={{
            fontSize: '0.74rem',
            fontWeight: 700,
            padding: '0.2rem 0.6rem',
            borderRadius: '999px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            color: '#34d399',
            border: '1px solid rgba(16, 185, 129, 0.35)',
          }}
        >
          {`w1 + w2 = ${weightSum.toFixed(WEIGHT_DECIMALS)}`}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
          gap: '0.75rem',
        }}
      >
        {/* Ruolo Primario */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, color: '#94a3b8' }}>
            {`Ruolo Primario (${TACTICAL_ROLE_LABELS_IT[primaryRole]})`}
          </label>
          <select
            aria-label="Seleziona ruolo tattico primario"
            value={primaryRole}
            onChange={(event) => onPrimaryRoleChange(event.target.value as TacticalRole)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.7rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              backgroundColor: '#111827',
              color: '#f8fafc',
              fontSize: '0.84rem',
            }}
          >
            {TACTICAL_ROLES_LIST.map((role) => (
              <option key={role} value={role}>
                {TACTICAL_ROLE_LABELS_IT[role]}
              </option>
            ))}
          </select>

          <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            Minuti Ruolo Primario
            <input
              type="number"
              min={0}
              aria-label="Minuti ruolo primario"
              value={primaryMinutes}
              onChange={(event) => {
                const val = Number(event.target.value);
                onPrimaryMinutesChange(Number.isFinite(val) && val >= 0 ? val : 0);
              }}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                marginTop: '0.2rem',
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.7rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                backgroundColor: '#111827',
                color: '#38bdf8',
                fontSize: '0.85rem',
                fontWeight: 700,
              }}
            />
          </label>
        </div>

        {/* Ruolo Secondario Opzionale */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <label style={{ fontSize: '0.74rem', fontWeight: 700, color: '#94a3b8' }}>
            {`Ruolo Secondario (${secondaryRole ? TACTICAL_ROLE_LABELS_IT[secondaryRole] : 'Nessuno'})`}
          </label>
          <select
            aria-label="Seleziona ruolo tattico secondario"
            value={secondaryRole ?? ''}
            onChange={(event) => {
              const val = event.target.value;
              onSecondaryRoleChange(val ? (val as TacticalRole) : undefined);
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.7rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              backgroundColor: '#111827',
              color: '#f8fafc',
              fontSize: '0.84rem',
            }}
          >
            <option value="">Nessun ruolo secondario</option>
            {TACTICAL_ROLES_LIST.map((role) => (
              <option key={role} value={role}>
                {TACTICAL_ROLE_LABELS_IT[role]}
              </option>
            ))}
          </select>

          <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            Minuti Ruolo Secondario
            <input
              type="number"
              min={0}
              disabled={!secondaryRole}
              aria-label="Minuti ruolo secondario"
              value={effectiveSecondaryMinutes}
              onChange={(event) => {
                const val = Number(event.target.value);
                onSecondaryMinutesChange(Number.isFinite(val) && val >= 0 ? val : 0);
              }}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                marginTop: '0.2rem',
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.7rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                backgroundColor: secondaryRole ? '#111827' : '#020408',
                color: secondaryRole ? '#fbbf24' : '#64748b',
                fontSize: '0.85rem',
                fontWeight: 700,
              }}
            />
          </label>
        </div>
      </div>

      {/* Barra Proporzionale Pesi Normalizzati */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.76rem', color: '#cbd5e1' }}>
          <span>{`${TACTICAL_ROLE_LABELS_IT[primaryRole]}: ${weights.primaryWeight.toFixed(WEIGHT_DECIMALS)} (${primaryPct}%)`}</span>
          <span>
            {secondaryRole
              ? `${TACTICAL_ROLE_LABELS_IT[secondaryRole]}: ${weights.secondaryWeight.toFixed(WEIGHT_DECIMALS)} (${secondaryPct}%)`
              : 'Secondario: 0.000 (0%)'}
          </span>
        </div>

        <div
          style={{
            height: '10px',
            borderRadius: '999px',
            backgroundColor: '#1e293b',
            overflow: 'hidden',
            display: 'flex',
          }}
        >
          <div style={{ width: `${primaryPct}%`, backgroundColor: '#38bdf8' }} />
          <div style={{ width: `${secondaryPct}%`, backgroundColor: '#fbbf24' }} />
        </div>

        {weights.isZeroMinutesFallback ? (
          <span style={{ fontSize: '0.73rem', color: '#fbbf24' }}>
            Guardia 0/0 minuti attiva: applicato peso deterministico 100% sul ruolo primario (nessun valore non valido).
          </span>
        ) : null}
      </div>
    </section>
  );
};

export default DualRoleWeightingPanel;
