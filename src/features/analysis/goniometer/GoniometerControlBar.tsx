/**
 * src/features/analysis/goniometer/GoniometerControlBar.tsx
 * Scopo: Barra controlli articolazione, convenzione angolare e caricamento media locale del goniometro 2D.
 * Usato da: `DeterministGoniometerView.tsx` e `StaticImageViewport.tsx` (icona snapshot).
 * Dipende da: `TrigonometricAngleEngine`, `goniometer-constants.ts`.
 */

import React from 'react';
import {
  JOINT_PRESETS,
  type AngleConvention,
  type JointTargetId,
} from '../TrigonometricAngleEngine';
import {
  COLOR_AMBER,
  COLOR_ELEVATED,
  COLOR_SHELL,
  COLOR_SURFACE,
  MIN_TOUCH_TARGET_PX,
} from './goniometer-constants';

export interface GoniometerControlBarProps {
  readonly selectedJoint: JointTargetId;
  readonly convention: AngleConvention;
  readonly fileInputRef: React.RefObject<HTMLInputElement>;
  readonly onSelectJoint: (nextJoint: JointTargetId) => void;
  readonly onSelectConvention: (nextConvention: AngleConvention) => void;
  readonly onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  readonly onLoadReferenceFrame: () => void;
}

/**
 * Icona SVG lineare di caricamento file media.
 *
 * @returns Elemento SVG decorativo
 */
export function UploadMediaIcon(): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

/**
 * Icona SVG lineare di fotocamera per snapshot PNG locale.
 *
 * @returns Elemento SVG decorativo
 */
export function SnapshotCameraIcon(): React.ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

/**
 * Barra superiore del goniometro con selettore distretto articolare, convenzione angolare e caricamento file.
 *
 * @param props Stato articolazione, convenzione e callback di controllo
 * @returns Elemento React con controlli accessibili e touch target 44px
 */
export function GoniometerControlBar({
  selectedJoint,
  convention,
  fileInputRef,
  onSelectJoint,
  onSelectConvention,
  onFileChange,
  onLoadReferenceFrame,
}: GoniometerControlBarProps): React.ReactElement {
  return (
    <div
      style={{
        backgroundColor: COLOR_SURFACE,
        border: '1px solid #1f293d',
        borderRadius: '0.85rem',
        padding: '1rem 1.15rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
            Articolazione
          </span>
          <select
            aria-label="Seleziona articolazione"
            value={selectedJoint}
            onChange={(event) => onSelectJoint(event.target.value as JointTargetId)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.8rem',
              borderRadius: '0.55rem',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: COLOR_ELEVATED,
              color: '#f8fafc',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
          >
            {JOINT_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>

        {/* Selettore Convenzione Angolare */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
            Convenzione Angolare
          </span>
          <div
            role="group"
            aria-label="Convenzione calcolo angolo"
            style={{
              display: 'inline-flex',
              gap: '0.3rem',
              backgroundColor: COLOR_SHELL,
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '0.55rem',
              padding: '0.2rem',
            }}
          >
            <button
              type="button"
              aria-pressed={convention === 'INCLUDED_ANGLE'}
              onClick={() => onSelectConvention('INCLUDED_ANGLE')}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.75rem',
                borderRadius: '0.4rem',
                border: 'none',
                backgroundColor: convention === 'INCLUDED_ANGLE' ? COLOR_AMBER : 'transparent',
                color: convention === 'INCLUDED_ANGLE' ? COLOR_SHELL : '#cbd5e1',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Interno (0-180°)
            </button>
            <button
              type="button"
              aria-pressed={convention === 'FLEXION_COMPLEMENT'}
              onClick={() => onSelectConvention('FLEXION_COMPLEMENT')}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.75rem',
                borderRadius: '0.4rem',
                border: 'none',
                backgroundColor: convention === 'FLEXION_COMPLEMENT' ? COLOR_AMBER : 'transparent',
                color: convention === 'FLEXION_COMPLEMENT' ? COLOR_SHELL : '#cbd5e1',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Flessione (180° - θ)
            </button>
          </div>
        </div>
      </div>

      {/* Caricamento Clip Video o Fermo Immagine Locale */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.55rem' }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,image/jpeg,image/png,image/webp"
          onChange={onFileChange}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1rem',
            borderRadius: '0.6rem',
            border: 'none',
            backgroundColor: COLOR_AMBER,
            color: COLOR_SHELL,
            fontSize: '0.84rem',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            cursor: 'pointer',
          }}
        >
          <UploadMediaIcon />
          <span>Carica Video o Foto Locale</span>
        </button>

        <button
          type="button"
          onClick={onLoadReferenceFrame}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '0.6rem',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            backgroundColor: COLOR_ELEVATED,
            color: '#f8fafc',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Frame Calibrazione Demo
        </button>
      </div>
    </div>
  );
}
