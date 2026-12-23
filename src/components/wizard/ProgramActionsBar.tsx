/**
 * src/components/wizard/ProgramActionsBar.tsx
 * Barra dei comandi per l'esportazione e gestione della scheda (Excel, PDF/Stampa, Backup, Reset).
 * Protegge l'esportazione Excel (.xlsx) con `FeatureGate` (`canExportRawExcel`, Tier 2+ Staff).
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee nell'interfaccia.
 * - Regola 02: Single responsibility, costanti in MAIUSCOLO e JSDoc completo.
 * - Regola R1: Zero any, TypeScript strict.
 */

import React from 'react';
import { FeatureGate } from '../common/FeatureGate';
import { LockNavIcon } from '../layout/navigation-config';
import { useTier } from '../../hooks/useTier';

export const ACTION_BUTTON_MIN_HEIGHT_PX = 44;

interface ProgramActionsBarProps {
  onExportExcel: () => void;
  onExportPdf: () => void;
  onBackupJson: () => void;
  onReset: () => void;
  onLockedExcelClick?: () => void;
  /** Mostra il pulsante '+ Nuova Scheda' nella barra (default true; disattivabile se già presente nell'header). */
  showReset?: boolean;
  position: 'top' | 'bottom';
}

const BASE_BTN_STYLE: React.CSSProperties = {
  minHeight: `${ACTION_BUTTON_MIN_HEIGHT_PX}px`,
  padding: '0.5rem 0.9rem',
  borderRadius: '0.375rem',
  fontSize: '0.825rem',
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'all 0.15s ease',
  border: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '0.4rem',
  whiteSpace: 'nowrap',
};

/**
 * Componente per la barra dei pulsanti di esportazione (posizionabile in alto o in basso).
 * Blocca l'esportazione `.xlsx` per piani/ruoli non abilitati tramite `FeatureGate`.
 *
 * @param props - Callback di gestione click, callback upgrade opzionale e posizione
 * @returns Elemento JSX della barra azioni
 */
export const ProgramActionsBar: React.FC<ProgramActionsBarProps> = ({
  onExportExcel,
  onExportPdf,
  onBackupJson,
  onReset,
  onLockedExcelClick,
  showReset = true,
  position,
}) => {
  const { canExportExcel } = useTier();

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    gap: '0.5rem',
    flexWrap: 'wrap',
    alignItems: 'center',
    ...(position === 'bottom'
      ? {
          borderTop: '1px solid #1e293b',
          paddingTop: '1.25rem',
          justifyContent: 'flex-end',
          marginTop: '0.5rem',
        }
      : {}),
  };

  return (
    <div
      className={`report-actions-v3 report-actions-${position}`}
      style={containerStyle}
      role="toolbar"
      aria-label={`Azioni Programma (${position === 'top' ? 'Superiore' : 'Inferiore'})`}
    >
      <FeatureGate
        requiredTier="tier2"
        featureKey="canExportRawExcel"
        fallback={
          <button
            type="button"
            onClick={onLockedExcelClick}
            className="btn-excel-export btn-excel-locked"
            title="Esportazione Excel (.xlsx) riservata ai piani Professionista e Club Elite"
            style={{
              ...BASE_BTN_STYLE,
              background: 'rgba(56, 189, 248, 0.12)',
              color: '#38bdf8',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              fontWeight: 700,
            }}
          >
            <LockNavIcon />
            <span>Excel (.xlsx) Pro</span>
          </button>
        }
      >
        <button
          type="button"
          onClick={() => {
            if (canExportExcel) {
              onExportExcel();
            } else {
              onLockedExcelClick?.();
            }
          }}
          className="btn-excel-export"
          style={{
            ...BASE_BTN_STYLE,
            background: '#10b981',
            color: '#ffffff',
            fontWeight: 700,
            boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)',
          }}
        >
          Excel (.xlsx)
        </button>
      </FeatureGate>

      <button
        type="button"
        onClick={onExportPdf}
        className="btn-pdf-export"
        style={{
          ...BASE_BTN_STYLE,
          background: '#0284c7',
          color: '#ffffff',
          fontWeight: 600,
        }}
      >
        PDF / Stampa
      </button>

      <button
        type="button"
        onClick={onBackupJson}
        className="btn-backup-json"
        style={{
          ...BASE_BTN_STYLE,
          background: '#334155',
          color: '#cbd5e1',
        }}
      >
        Backup JSON
      </button>

      {showReset && (
        <button
          type="button"
          onClick={onReset}
          className="btn-close-report"
          style={{
            ...BASE_BTN_STYLE,
            background: '#1e293b',
            color: '#cbd5e1',
            border: '1px solid #334155',
          }}
        >
          + Nuova Scheda
        </button>
      )}
    </div>
  );
};
