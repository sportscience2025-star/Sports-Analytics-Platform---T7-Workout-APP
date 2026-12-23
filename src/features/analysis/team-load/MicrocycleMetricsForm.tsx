/**
 * src/features/analysis/team-load/MicrocycleMetricsForm.tsx
 * Scopo: Griglia input numerici delle metriche GPS e HRV del microciclo corrente (unita SI).
 * Usato da: `TeamLoadFusionView.tsx`.
 * Dipende da: `team-load-constants.ts`.
 */

import React from 'react';
import { MIN_TOUCH_TARGET_PX } from './team-load-constants';

export interface MicrocycleMetricsFormProps {
  readonly hrvRmssdMs: number;
  readonly onHrvRmssdMsChange: (value: number) => void;
  readonly pvtReactionTimeMs: number;
  readonly onPvtReactionTimeMsChange: (value: number) => void;
  readonly totalGpsDistanceM: number;
  readonly onTotalGpsDistanceMChange: (value: number) => void;
  readonly hsrDistanceM: number;
  readonly onHsrDistanceMChange: (value: number) => void;
  readonly sprintDistanceM: number;
  readonly onSprintDistanceMChange: (value: number) => void;
  readonly accelerationsCount: number;
  readonly onAccelerationsCountChange: (value: number) => void;
}

/**
 * Griglia di controllo delle 6 metriche GPS/HRV/PVT del microciclo.
 *
 * @param props Valori correnti e setter delle metriche microciclo
 * @returns Elemento React con input numerici accessibili
 */
export function MicrocycleMetricsForm({
  hrvRmssdMs,
  onHrvRmssdMsChange,
  pvtReactionTimeMs,
  onPvtReactionTimeMsChange,
  totalGpsDistanceM,
  onTotalGpsDistanceMChange,
  hsrDistanceM,
  onHsrDistanceMChange,
  sprintDistanceM,
  onSprintDistanceMChange,
  accelerationsCount,
  onAccelerationsCountChange,
}: MicrocycleMetricsFormProps): React.ReactElement {
  return (
    <div
      style={{
        backgroundColor: '#0b0e14',
        border: '1px solid #1e293b',
        borderRadius: '0.75rem',
        padding: '1rem',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))',
        gap: '0.65rem',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
        HRV rMSSD (ms)
        <input
          type="number"
          step="0.5"
          value={hrvRmssdMs}
          onChange={(e) => onHrvRmssdMsChange(Number(e.target.value) || 0)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            marginTop: '0.2rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            borderRadius: '0.45rem',
            border: '1px solid #334155',
            backgroundColor: '#111827',
            color: '#34d399',
            padding: '0 0.55rem',
            fontWeight: 700,
          }}
        />
      </label>
      <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
        PVT RT (ms)
        <input
          type="number"
          value={pvtReactionTimeMs}
          onChange={(e) => onPvtReactionTimeMsChange(Number(e.target.value) || 0)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            marginTop: '0.2rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            borderRadius: '0.45rem',
            border: '1px solid #334155',
            backgroundColor: '#111827',
            color: '#f8fafc',
            padding: '0 0.55rem',
            fontWeight: 700,
          }}
        />
      </label>
      <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
        Distanza GPS (m)
        <input
          type="number"
          step="100"
          value={totalGpsDistanceM}
          onChange={(e) => onTotalGpsDistanceMChange(Number(e.target.value) || 0)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            marginTop: '0.2rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            borderRadius: '0.45rem',
            border: '1px solid #334155',
            backgroundColor: '#111827',
            color: '#38bdf8',
            padding: '0 0.55rem',
            fontWeight: 700,
          }}
        />
      </label>
      <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
        HSR &gt;19,8 km/h (m)
        <input
          type="number"
          step="50"
          value={hsrDistanceM}
          onChange={(e) => onHsrDistanceMChange(Number(e.target.value) || 0)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            marginTop: '0.2rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            borderRadius: '0.45rem',
            border: '1px solid #334155',
            backgroundColor: '#111827',
            color: '#fbbf24',
            padding: '0 0.55rem',
            fontWeight: 700,
          }}
        />
      </label>
      <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
        Distanza sprint (m)
        <input
          type="number"
          step="25"
          value={sprintDistanceM}
          onChange={(e) => onSprintDistanceMChange(Number(e.target.value) || 0)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            marginTop: '0.2rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            borderRadius: '0.45rem',
            border: '1px solid #334155',
            backgroundColor: '#111827',
            color: '#f8fafc',
            padding: '0 0.55rem',
            fontWeight: 700,
          }}
        />
      </label>
      <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
        Accelerazioni (#)
        <input
          type="number"
          value={accelerationsCount}
          onChange={(e) => onAccelerationsCountChange(Number(e.target.value) || 0)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            marginTop: '0.2rem',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            borderRadius: '0.45rem',
            border: '1px solid #334155',
            backgroundColor: '#111827',
            color: '#f8fafc',
            padding: '0 0.55rem',
            fontWeight: 700,
          }}
        />
      </label>
    </div>
  );
}
