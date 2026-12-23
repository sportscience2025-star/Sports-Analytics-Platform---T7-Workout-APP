/**
 * src/features/programming/macrocycle/MacrocycleExportRationalePanel.tsx
 * Scopo: Barra esportazione 4 formati (PDF, Excel sbloccato, Word, Notes) e pannello razionale scientifico con fonti peer-reviewed.
 * Usato da: MacrocyclePeriodizationView.tsx.
 * Dipende da: React, ../../../types/program, ../../../services/api/contracts, ../../../services/api/anamnestic-periodization-client, ../../../services/export/UnifiedExportService, ui-state-utils, ./macrocycleConstants.
 */

import React from 'react';
import type { WorkoutProgram } from '../../../types/program';
import type { MacrocycleTier2Response } from '../../../services/api/contracts';
import { TIER2_AI_QUOTA_PCT } from '../../../services/api/anamnestic-periodization-client';
import type { ExportFormat } from '../../../services/export/UnifiedExportService';
import { scientificSources } from '../../../data/sources';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import {
  DELOAD_BADGE_BG,
  DELOAD_BADGE_BORDER,
  EXPORT_BUTTON_CONFIGS,
  MACROCYCLE_VIEW_RADIUS_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
} from './macrocycleConstants';

const SOURCES_DEEP_LINK_PREFIX = '#fonti?paper=';
const OPEN_IN_SOURCES_LABEL = 'Apri in Fonti';

const LOCAL_SOURCE_ID_SET: ReadonlySet<string> = new Set(
  scientificSources.map((source) => source.id)
);

/**
 * Naviga al modulo Fonti aprendo direttamente la scheda dello studio selezionato.
 * @param sourceId Identificativo della fonte scientifica nell'archivio locale
 */
function navigateToSourceInLibrary(sourceId: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.location.hash = `${SOURCES_DEEP_LINK_PREFIX}${encodeURIComponent(sourceId)}`;
}

export interface MacrocycleExportRationalePanelProps {
  /** Programma corrente per il razionale scientifico. */
  readonly program: WorkoutProgram;
  /** Fonti peer-reviewed ancorate al macrociclo. */
  readonly groundedSources: MacrocycleTier2Response['groundedSources'];
  /** Quota percentuale di spiegazioni AI deterministiche. */
  readonly aiQuotaPct: number;
  /** Flag che attesta se è stato usato RAG esterno. */
  readonly ragUsed: boolean;
  /** Formato attualmente in esportazione, oppure null. */
  readonly exportingFormat: ExportFormat | null;
  /** Eventuale messaggio di successo esportazione. */
  readonly exportStatusMessage: string | null;
  /** Eventuale messaggio di errore esportazione. */
  readonly exportErrorMessage: string | null;
  /** ID del controllo attualmente focalizzato da tastiera. */
  readonly focusedControlId: string | null;
  /** Callback avvio esportazione per un formato. */
  readonly onExport: (format: ExportFormat) => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza la barra esportazione nei 4 formati supportati e il pannello scientifico con fonti reali.
 *
 * @param props - Programma, fonti ancorate, stato export e handler utente
 * @returns Due card JSX consecutive (esportazione e razionale scientifico)
 */
export const MacrocycleExportRationalePanel: React.FC<MacrocycleExportRationalePanelProps> = ({
  program,
  groundedSources,
  aiQuotaPct,
  ragUsed,
  exportingFormat,
  exportStatusMessage,
  exportErrorMessage,
  focusedControlId,
  onExport,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <>
      <div
        style={{
          padding: '1.15rem',
          borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Esportazione Scheda (4 Formati)
          </h3>
          <span style={{ fontSize: '0.74rem', color: TEXT_MUTED_SAFE }}>
            Excel .xlsx sempre modificabile (zero password o blocchi)
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
            gap: '0.65rem',
          }}
        >
          {EXPORT_BUTTON_CONFIGS.map((btn) => {
            const isLoading = exportingFormat === btn.format;
            return (
              <button
                key={btn.format}
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => onExport(btn.format)}
                onFocus={(e) => onControlFocus(`export-${btn.format}`, e)}
                onBlur={onControlBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.6rem 0.9rem',
                  borderRadius: '10px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '0.15rem',
                  cursor: exportingFormat === null ? 'pointer' : 'wait',
                  ...getCommonFocusStyle(focusedControlId === `export-${btn.format}`),
                }}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                  {isLoading ? 'Esportazione in corso...' : btn.label}
                </span>
                <span style={{ fontSize: '0.7rem', color: TEXT_MUTED_SAFE }}>{btn.detail}</span>
              </button>
            );
          })}
        </div>

        {exportStatusMessage && (
          <div
            role="status"
            style={{
              padding: '0.7rem 0.9rem',
              borderRadius: '10px',
              backgroundColor: SUCCESS_SURFACE_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              color: SUCCESS_TEXT_SAFE,
              fontSize: '0.8rem',
            }}
          >
            {exportStatusMessage}
          </div>
        )}

        {exportErrorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.7rem 0.9rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.8rem',
            }}
          >
            {exportErrorMessage}
          </div>
        )}
      </div>

      <div
        data-rag-used={String(ragUsed)}
        data-ai-quota-pct={String(aiQuotaPct)}
        style={{
          padding: '1.25rem',
          borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            Razionale Scientifico & Spiegazioni AI ({aiQuotaPct}%)
          </h3>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 800,
              padding: '0.25rem 0.65rem',
              borderRadius: '999px',
              backgroundColor: DELOAD_BADGE_BG,
              border: `1px solid ${DELOAD_BADGE_BORDER}`,
              color: ACCENT_CYAN,
            }}
          >
            Validazione deterministica ({TIER2_AI_QUOTA_PCT}%) ancorata alle fonti scientifiche
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
            gap: '0.75rem',
            fontSize: '0.81rem',
            color: TEXT_SECONDARY_CONTRAST,
            lineHeight: 1.5,
          }}
        >
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Profilo & Anamnesi</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.athleteProfile}</p>
          </div>
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Architettura Periodizzazione</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.periodizationArchitecture}</p>
          </div>
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Prescrizioni Biomeccaniche</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.biomechanicalPrescriptions}</p>
          </div>
          <div
            style={{
              padding: '0.8rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>Strategia VBT & Fatica</strong>
            <p style={{ margin: '0.35rem 0 0' }}>{program.rationale.vbtStrategy}</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              color: TEXT_MUTED_SAFE,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Fonti Peer-Reviewed Ancorate
          </span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
              gap: '0.65rem',
            }}
          >
            {groundedSources.map((source) => (
              <article
                key={source.id}
                style={{
                  padding: '0.8rem',
                  borderRadius: '10px',
                  backgroundColor: SURFACE_DARK_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.3rem',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                  {source.title}
                </div>
                <div style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                  {source.authors} — {source.journal} ({source.year})
                </div>
                <div style={{ fontSize: '0.72rem', color: ACCENT_CYAN }}>
                  {source.doi ? `DOI: ${source.doi}` : source.pmid ? `PMID: ${source.pmid}` : 'Fonte peer-reviewed'}
                  {source.cebmLevel ? ` | Oxford CEBM ${source.cebmLevel}` : ''}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: '0.74rem',
                      color: ACCENT_CYAN,
                      textDecoration: 'underline',
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    Apri Pubblicazione
                  </a>
                  {LOCAL_SOURCE_ID_SET.has(source.id) && (
                    <button
                      type="button"
                      onClick={() => navigateToSourceInLibrary(source.id)}
                      onFocus={(e) => onControlFocus(`open-source-${source.id}`, e)}
                      onBlur={onControlBlur}
                      style={{
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0.4rem 0.75rem',
                        borderRadius: '8px',
                        border: `1px solid ${DELOAD_BADGE_BORDER}`,
                        backgroundColor: DELOAD_BADGE_BG,
                        color: ACCENT_CYAN,
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        ...getCommonFocusStyle(focusedControlId === `open-source-${source.id}`),
                      }}
                    >
                      {OPEN_IN_SOURCES_LABEL}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </>
  );
};
