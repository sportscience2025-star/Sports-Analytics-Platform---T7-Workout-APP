/**
 * src/features/analysis/team-load/TeamReportExportBar.tsx
 * Scopo: Barra esportazione multi-formato del report di squadra (Excel sbloccato, CSV, PDF, Word, PowerPoint).
 * Usato da: `TeamLoadFusionView.tsx`.
 * Dipende da: `UnifiedExportService`, `team-load-constants.ts`.
 */

import React from 'react';
import type {
  ExportFormat,
  UnifiedExportResult,
} from '../../../services/export/UnifiedExportService';
import { MIN_TOUCH_TARGET_PX } from './team-load-constants';

export interface TeamReportExportBarProps {
  readonly isExporting: boolean;
  readonly exportStatus: UnifiedExportResult | null;
  readonly exportError: string | null;
  readonly onExport: (format: ExportFormat, preferCloudEngine5?: boolean) => Promise<void>;
}

/**
 * Sezione pulsanti export multi-formato con feedback di stato e gestione errori.
 *
 * @param props Stato esportazione e callback di invocazione `UnifiedExportService`
 * @returns Elemento `<section>` con i 5 pulsanti export
 */
export function TeamReportExportBar({
  isExporting,
  exportStatus,
  exportError,
  onExport,
}: TeamReportExportBarProps): React.ReactElement {
  return (
    <section
      aria-label="Esporta report di squadra"
      style={{
        backgroundColor: '#0b0e14',
        border: '1px solid #1e293b',
        borderRadius: '0.75rem',
        padding: '0.9rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
        minWidth: 0,
        overflowX: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>
          Esporta report di squadra
        </strong>
        <span style={{ fontSize: '0.72rem', color: '#34d399' }}>
          Excel modificabile, CSV, PDF, Word e PowerPoint
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <button
          type="button"
          disabled={isExporting}
          onClick={() => {
            void onExport('xlsx', false);
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '0.5rem',
            border: 'none',
            backgroundColor: '#10b981',
            color: '#0b0e14',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Excel (.xlsx modificabile)
        </button>
        <button
          type="button"
          disabled={isExporting}
          onClick={() => {
            void onExport('csv', false);
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '0.5rem',
            border: '1px solid #334155',
            backgroundColor: '#1e293b',
            color: '#f8fafc',
            fontSize: '0.78rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          CSV (.csv)
        </button>
        <button
          type="button"
          disabled={isExporting}
          onClick={() => {
            void onExport('pdf', true);
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '0.5rem',
            border: '1px solid #334155',
            backgroundColor: '#1e293b',
            color: '#f8fafc',
            fontSize: '0.78rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Report PDF (.pdf)
        </button>
        <button
          type="button"
          disabled={isExporting}
          onClick={() => {
            void onExport('docx', true);
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '0.5rem',
            border: '1px solid #334155',
            backgroundColor: '#1e293b',
            color: '#38bdf8',
            fontSize: '0.78rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Word (.docx)
        </button>
        <button
          type="button"
          disabled={isExporting}
          onClick={() => {
            void onExport('pptx', true);
          }}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.9rem',
            borderRadius: '0.5rem',
            border: 'none',
            backgroundColor: '#fbbf24',
            color: '#0b0e14',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          PowerPoint (.pptx)
        </button>
      </div>

      {exportStatus ? (
        <div role="status" style={{ fontSize: '0.78rem', color: '#6ee7b7' }}>
          {exportStatus.message}
        </div>
      ) : null}

      {exportError ? (
        <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
          {exportError}
        </div>
      ) : null}
    </section>
  );
}
