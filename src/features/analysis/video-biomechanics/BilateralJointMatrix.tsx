/**
 * src/features/analysis/video-biomechanics/BilateralJointMatrix.tsx
 * Fascia 5 Kinepose Cockpit: matrice angoli bilaterale 4x2 (`KNEE`, `HIP`, `ANKLE`, `ELBOW` x R/L).
 * Usa gradi interi sessagesimali senza spazio (`154°`, `--°`) e font `tabular-nums`.
 *
 * Conforme ad ADR-03 e Regole 01/02/03.
 */

import React from 'react';
import type { BilateralJointAngles } from '../../../services/api/video-biomechanics-client';
import { formatAngle } from '../../../utils/number-format';

const INTEGER_ANGLE_PRECISION = 0;
const COLOR_RIGHT_SIDE = '#22c55e';
const COLOR_LEFT_SIDE = '#eab308';

export interface BilateralJointMatrixProps {
  readonly angles: BilateralJointAngles | null;
}

interface JointMatrixRowDef {
  readonly key: keyof BilateralJointAngles;
  readonly label: string;
}

const JOINT_COLUMNS: readonly JointMatrixRowDef[] = Object.freeze([
  { key: 'knee', label: 'Ginocchio' },
  { key: 'hip', label: 'Anca' },
  { key: 'ankle', label: 'Caviglia' },
  { key: 'elbow', label: 'Gomito' },
]);

/**
 * Matrice bilaterale 4x2 per il confronto istantaneo R/L sincronizzato al fotogramma corrente.
 *
 * @param props Angoli articolari bilaterali del fotogramma attivo
 * @returns Card Dark Cockpit 4 colonne x 2 righe (R verde / L giallo)
 */
export const BilateralJointMatrix: React.FC<BilateralJointMatrixProps> = ({ angles }) => {
  return (
    <section
      aria-label="Matrice Angoli Bilaterale 4x2"
      style={{
        backgroundColor: '#111827',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '12px',
        padding: '1rem 1.1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
        color: '#f8fafc',
        fontVariantNumeric: 'tabular-nums',
        fontFeatureSettings: '"tnum" 1',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.07em', color: '#94a3b8' }}>
          ANGOLI ARTICOLARI · DESTRA · SINISTRA
        </span>
        <div style={{ display: 'inline-flex', gap: '0.85rem', fontSize: '0.72rem', fontWeight: 700 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: COLOR_RIGHT_SIDE }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: COLOR_RIGHT_SIDE }} />
            Destra
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: COLOR_LEFT_SIDE }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: COLOR_LEFT_SIDE }} />
            Sinistra
          </span>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))',
          gap: '0.75rem',
        }}
      >
        {JOINT_COLUMNS.map((col) => {
          const pair = angles ? angles[col.key] : null;
          const rightText = formatAngle(pair ? pair.rightDeg : null, INTEGER_ANGLE_PRECISION);
          const leftText = formatAngle(pair ? pair.leftDeg : null, INTEGER_ANGLE_PRECISION);

          return (
            <div
              key={col.key}
              style={{
                backgroundColor: '#0b0e14',
                border: '1px solid #1e293b',
                borderRadius: '10px',
                padding: '0.75rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <span style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.07em', color: '#94a3b8' }}>
                {col.label}
              </span>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: '#cbd5e1' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: COLOR_RIGHT_SIDE }} />
                  Destra
                </span>
                <strong style={{ fontSize: '1.15rem', fontWeight: 800, color: '#f8fafc' }}>
                  {rightText}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: '#cbd5e1' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: COLOR_LEFT_SIDE }} />
                  Sinistra
                </span>
                <strong style={{ fontSize: '1.15rem', fontWeight: 800, color: '#f8fafc' }}>
                  {leftText}
                </strong>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default BilateralJointMatrix;
