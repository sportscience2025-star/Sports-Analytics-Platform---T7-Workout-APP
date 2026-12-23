/**
 * src/features/analysis/live-camera/BiomechanicalFeedbackAside.tsx
 * Scopo: Pannello laterale con KPI angolari AI 70%, correzioni in tempo reale e pulsante condivisione 1:1.
 * Usato da: `LiveCameraCorrectionView.tsx`.
 * Dipende da: `pro-analysis-client`, `number-format`, `live-camera-constants.ts`.
 */

import React from 'react';
import type { ProLiveSessionResponse } from '../../../services/api/pro-analysis-client';
import { formatAngle, formatNumericValue } from '../../../utils/number-format';
import { ANGLE_DISPLAY_DECIMALS, MIN_TOUCH_TARGET_PX } from './live-camera-constants';

export interface BiomechanicalFeedbackAsideProps {
  readonly aiEvaluation: ProLiveSessionResponse | null;
  readonly saveError: string | null;
  readonly onOpenShareModal: () => void;
}

/**
 * Colonna destra della workstation Live Camera con angoli specifici, correzioni AI 70% e azione condivisione 1:1.
 *
 * @param props Risultato valutazione AI, eventuale errore salvataggio e callback apertura modale 1:1
 * @returns Elemento `<aside>` con feedback biomeccanico
 */
export function BiomechanicalFeedbackAside({
  aiEvaluation,
  saveError,
  onOpenShareModal,
}: BiomechanicalFeedbackAsideProps): React.ReactElement {
  return (
    <aside
      style={{
        backgroundColor: '#0b0e14',
        border: '1px solid #1e293b',
        borderRadius: '0.75rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
        <strong style={{ fontSize: '0.92rem', color: '#f8fafc' }}>
          Feedback Biomeccanico
        </strong>
        <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
          Archivio privato Data Analysis
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: '0.55rem',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
          <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
            Valgismo Dinamico
          </span>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fbbf24' }}>
            {formatAngle(aiEvaluation?.specificAngles.kneeValgusDeg, ANGLE_DISPLAY_DECIMALS)}
          </div>
        </div>
        <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
          <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
            Tilt Pelvico
          </span>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#38bdf8' }}>
            {formatAngle(aiEvaluation?.specificAngles.pelvicTiltDeg, ANGLE_DISPLAY_DECIMALS)}
          </div>
        </div>
        <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
          <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
            Asimmetria L/R
          </span>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#f8fafc' }}>
            {aiEvaluation
              ? `${formatNumericValue(aiEvaluation.specificAngles.asymmetryLeftRightPct, ANGLE_DISPLAY_DECIMALS)}%`
              : '--%'}
          </div>
        </div>
        <div style={{ backgroundColor: '#111827', borderRadius: '0.55rem', padding: '0.65rem' }}>
          <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
            Flessione Ginocchio
          </span>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#34d399' }}>
            {formatAngle(aiEvaluation?.primaryAngles.kneeFlexionDeg, ANGLE_DISPLAY_DECIMALS)}
          </div>
        </div>
      </div>

      {aiEvaluation ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div
            style={{
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              borderRadius: '0.55rem',
              padding: '0.65rem 0.75rem',
              fontSize: '0.78rem',
              color: '#6ee7b7',
            }}
          >
            Sessione salvata in <strong>Data Analysis</strong>. Non pubblicata nel catalogo esercizi.
          </div>

          {aiEvaluation.realtimeCorrections.map((cue, idx) => (
            <div
              key={`${cue.severity}-${idx}`}
              style={{
                backgroundColor: '#111827',
                borderLeft: `3px solid ${
                  cue.severity === 'critical'
                    ? '#f43f5e'
                    : cue.severity === 'warning'
                      ? '#fbbf24'
                      : '#34d399'
                }`,
                borderRadius: '0.45rem',
                padding: '0.55rem 0.7rem',
                fontSize: '0.79rem',
                color: '#e2e8f0',
              }}
            >
              {cue.note}
            </div>
          ))}

          <p style={{ margin: 0, fontSize: '0.77rem', color: '#94a3b8', lineHeight: 1.45 }}>
            {aiEvaluation.summaryConsiderations}
          </p>

          <button
            type="button"
            onClick={onOpenShareModal}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1rem',
              borderRadius: '0.55rem',
              border: 'none',
              backgroundColor: '#38bdf8',
              color: '#0b0e14',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Condividi 1:1 con Singolo Atleta
          </button>
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.45 }}>
          Avvia la fotocamera dal vivo o l&apos;anteprima simulata e premi &quot;Analizza e salva in Data Analysis&quot; per ottenere gli angoli articolari e sbloccare la condivisione 1:1.
        </p>
      )}

      {saveError ? (
        <div role="alert" style={{ fontSize: '0.8rem', color: '#fda4af' }}>
          {saveError}
        </div>
      ) : null}
    </aside>
  );
}
