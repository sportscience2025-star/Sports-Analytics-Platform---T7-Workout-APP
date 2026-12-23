/**
 * src/features/catalog/telestrator/TelestratorJsonPanel.tsx
 * Scopo: Pannello di esportazione/importazione JSON vettoriale separato dai fotogrammi video,
 *        simulazione accodamento offline e salvataggio verso il servizio cloud protetto.
 * Usato da: src/features/catalog/VectorTelestratorOverlay.tsx.
 * Dipende da: React, ui-state-utils.ts, telestrator-config.ts.
 */

import React from 'react';
import {
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_TEXT_SAFE,
} from '../../../components/common/ui-state-utils';
import { MIN_TELESTRATOR_TOUCH_PX } from './telestrator-config';

export interface TelestratorJsonPanelProps {
  readonly simulateOffline: boolean;
  readonly isBusy: boolean;
  readonly jsonBuffer: string;
  readonly onSimulateOfflineChange: (checked: boolean) => void;
  readonly onExportJson: () => void;
  readonly onImportJson: () => void;
  readonly onSave: () => void;
  readonly onJsonBufferChange: (value: string) => void;
}

/**
 * Pannello di persistenza e scambio JSON delle annotazioni vettoriali separate dai fotogrammi.
 *
 * @param props - Buffer JSON, flag offline/busy e callback di export, import e salvataggio
 * @returns Controlli JSON e salvataggio con area di testo monospace
 */
export const TelestratorJsonPanel: React.FC<TelestratorJsonPanelProps> = ({
  simulateOffline,
  isBusy,
  jsonBuffer,
  onSimulateOfflineChange,
  onExportJson,
  onImportJson,
  onSave,
  onJsonBufferChange,
}) => {
  return (
    <div
      style={{
        background: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '0.5rem',
        padding: '0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <label
          style={{
            minHeight: MIN_TELESTRATOR_TOUCH_PX,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            fontSize: '0.78rem',
            color: TEXT_SECONDARY_CONTRAST,
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={simulateOffline}
            onChange={(e) => onSimulateOfflineChange(e.target.checked)}
            style={{ width: 18, height: 18 }}
          />
          <span>Simula modalità offline (accoda annotazioni per sincronizzazione differita)</span>
        </label>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onExportJson}
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              padding: '0.4rem 0.85rem',
              borderRadius: '0.5rem',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Esporta JSON Vettoriale
          </button>
          <button
            type="button"
            onClick={onImportJson}
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              padding: '0.4rem 0.85rem',
              borderRadius: '0.5rem',
              border: `1px solid ${INFO_BORDER_COLOR}`,
              background: INFO_SURFACE_BG,
              color: INFO_TEXT_SAFE,
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Importa JSON Vettoriale
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onSave}
            style={{
              minHeight: MIN_TELESTRATOR_TOUCH_PX,
              padding: '0.4rem 1rem',
              borderRadius: '0.5rem',
              border: 'none',
              background: WARNING_TEXT_SAFE,
              color: SURFACE_DARK_BG,
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: isBusy ? 'wait' : 'pointer',
            }}
          >
            Salva Annotazioni Video
          </button>
        </div>
      </div>

      <textarea
        aria-label="Payload JSON Annotazioni video separato dai fotogrammi"
        rows={4}
        value={jsonBuffer}
        onChange={(e) => onJsonBufferChange(e.target.value)}
        placeholder="JSON vettoriale separato dai fotogrammi video..."
        style={{
          background: SURFACE_DARK_BG,
          color: TEXT_MUTED_SAFE,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '0.375rem',
          padding: '0.55rem 0.7rem',
          fontFamily: 'monospace',
          fontSize: '0.74rem',
          resize: 'vertical',
        }}
      />
    </div>
  );
};
