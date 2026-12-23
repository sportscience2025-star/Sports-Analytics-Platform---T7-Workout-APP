/**
 * src/features/catalog/telestrator/TelestratorToolbar.tsx
 * Scopo: Barra degli strumenti vettoriali (selezione strumento, colori HUD, toggle disegno,
 *        Undo, Clear) e barra di controllo secondaria (etichetta, cattura goniometro, filtro timestamp).
 * Usato da: src/features/catalog/VectorTelestratorOverlay.tsx.
 * Dipende da: React, ui-state-utils.ts, telestrator-config.ts,
 *             elite-club-collab-client.ts (solo tipo TelestratorToolType).
 */

import React from 'react';
import {
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
} from '../../../components/common/ui-state-utils';
import type { TelestratorToolType } from '../../../services/api/elite-club-collab-client';
import {
  ANGLE_FORMAT_DECIMALS,
  HUD_COLOR_SWATCHES,
  MIN_TELESTRATOR_TOUCH_PX,
  REQUIRED_POINTS_ANGLE,
  TELESTRATOR_TOOL_OPTIONS,
  getRequiredPointsForTool,
} from './telestrator-config';

export interface TelestratorToolbarProps {
  readonly activeTool: TelestratorToolType | null;
  readonly activeColor: string;
  readonly canDrawOnCanvas: boolean;
  readonly isDrawModeActive: boolean;
  readonly pendingPointsCount: number;
  readonly annotationsCount: number;
  readonly annotationLabel: string;
  readonly goniometerLivePointsCount: number;
  readonly goniometerLiveAngle: number | null;
  readonly filterByTimestamp: boolean;
  readonly onSelectTool: (tool: TelestratorToolType) => void;
  readonly onSelectColor: (hex: string) => void;
  readonly onToggleDrawMode: () => void;
  readonly onUndo: () => void;
  readonly onClear: () => void;
  readonly onAnnotationLabelChange: (value: string) => void;
  readonly onCaptureGoniometerAngle: () => void;
  readonly onFilterByTimestampChange: (checked: boolean) => void;
}

/**
 * Toolbar superiore degli strumenti vettoriali e barra secondaria di etichettatura,
 * acquisizione angolo dal goniometro live e filtro di prossimita temporale.
 *
 * @param props - Stato attivo degli strumenti e callback di interazione
 * @returns Gruppo di controlli accessibili con target tattili >= 44px
 */
export const TelestratorToolbar: React.FC<TelestratorToolbarProps> = ({
  activeTool,
  activeColor,
  canDrawOnCanvas,
  isDrawModeActive,
  pendingPointsCount,
  annotationsCount,
  annotationLabel,
  goniometerLivePointsCount,
  goniometerLiveAngle,
  filterByTimestamp,
  onSelectTool,
  onSelectColor,
  onToggleDrawMode,
  onUndo,
  onClear,
  onAnnotationLabelChange,
  onCaptureGoniometerAngle,
  onFilterByTimestampChange,
}) => {
  const hasAnyAnnotationOrPending = annotationsCount > 0 || pendingPointsCount > 0;
  const canCaptureGoniometer = goniometerLivePointsCount >= REQUIRED_POINTS_ANGLE;

  return (
    <>
      {/* Toolbar Vettoriale Superiore */}
      <div
        role="toolbar"
        aria-label="Strumenti Telestrator Vettoriale"
        style={{
          background: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '0.5rem',
          padding: '0.75rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.55rem',
        }}
      >
        {TELESTRATOR_TOOL_OPTIONS.map((item) => {
          const active = activeTool === item.tool;
          return (
            <button
              key={item.tool}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectTool(item.tool)}
              style={{
                minHeight: MIN_TELESTRATOR_TOUCH_PX,
                padding: '0.4rem 0.85rem',
                borderRadius: '0.5rem',
                border: active ? `1px solid ${WARNING_BORDER_COLOR}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                background: active ? WARNING_SURFACE_BG : SURFACE_DARK_BG,
                color: active ? WARNING_TEXT_SAFE : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {item.label}
            </button>
          );
        })}

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginLeft: '0.25rem' }}>
          {HUD_COLOR_SWATCHES.map((swatch) => {
            const selected = activeColor === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                aria-label={`Colore HUD ${swatch.label}`}
                aria-pressed={selected}
                onClick={() => onSelectColor(swatch.hex)}
                style={{
                  minWidth: MIN_TELESTRATOR_TOUCH_PX,
                  minHeight: MIN_TELESTRATOR_TOUCH_PX,
                  borderRadius: '0.5rem',
                  border: selected ? `2px solid ${TEXT_PRIMARY_CONTRAST}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_DARK_BG,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    backgroundColor: swatch.hex,
                  }}
                />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-pressed={isDrawModeActive}
          disabled={activeTool === null}
          onClick={onToggleDrawMode}
          style={{
            minHeight: MIN_TELESTRATOR_TOUCH_PX,
            padding: '0.4rem 0.9rem',
            borderRadius: '0.5rem',
            border: canDrawOnCanvas ? `1px solid ${SUCCESS_BORDER_COLOR}` : `1px solid ${INFO_BORDER_COLOR}`,
            background: canDrawOnCanvas ? SUCCESS_SURFACE_BG : INFO_SURFACE_BG,
            color: canDrawOnCanvas ? SUCCESS_TEXT_SAFE : INFO_TEXT_SAFE,
            fontSize: '0.78rem',
            fontWeight: 700,
            cursor: activeTool === null ? 'not-allowed' : 'pointer',
          }}
        >
          {canDrawOnCanvas && activeTool
            ? `Disegno attivo (${pendingPointsCount}/${getRequiredPointsForTool(activeTool)} pt)`
            : activeTool === null
            ? 'Seleziona uno strumento'
            : 'Attiva disegno su fotogramma'}
        </button>

        <button
          type="button"
          onClick={onUndo}
          disabled={!hasAnyAnnotationOrPending}
          style={{
            minHeight: MIN_TELESTRATOR_TOUCH_PX,
            padding: '0.4rem 0.8rem',
            borderRadius: '0.5rem',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            background: SURFACE_SUBTLE_BG,
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Annulla
        </button>

        <button
          type="button"
          onClick={onClear}
          disabled={!hasAnyAnnotationOrPending}
          style={{
            minHeight: MIN_TELESTRATOR_TOUCH_PX,
            padding: '0.4rem 0.8rem',
            borderRadius: '0.5rem',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            background: SURFACE_SUBTLE_BG,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Svuota
        </button>
      </div>

      {/* Input etichetta opzionale + Cattura da Goniometro + Filtro Timestamp */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.65rem',
        }}
      >
        <input
          type="text"
          aria-label="Etichetta tecnica annotazione"
          value={annotationLabel}
          onChange={(e) => onAnnotationLabelChange(e.target.value)}
          placeholder="Etichetta opzionale (es. Valgo ginocchio sx)"
          style={{
            flex: '1 1 220px',
            minHeight: MIN_TELESTRATOR_TOUCH_PX,
            background: SURFACE_CARD_BG,
            color: TEXT_PRIMARY_CONTRAST,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            padding: '0 0.75rem',
            fontSize: '0.8rem',
          }}
        />

        <button
          type="button"
          disabled={!canCaptureGoniometer}
          onClick={onCaptureGoniometerAngle}
          style={{
            minHeight: MIN_TELESTRATOR_TOUCH_PX,
            padding: '0.4rem 0.85rem',
            borderRadius: '0.5rem',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            background: SURFACE_SUBTLE_BG,
            color: goniometerLiveAngle !== null ? WARNING_TEXT_SAFE : TEXT_SECONDARY_CONTRAST,
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: canCaptureGoniometer ? 'pointer' : 'not-allowed',
          }}
        >
          {goniometerLiveAngle !== null
            ? `Salva angolo goniometro (${goniometerLiveAngle.toFixed(ANGLE_FORMAT_DECIMALS)}°)`
            : 'Cattura goniometro (3 punti)'}
        </button>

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
            checked={filterByTimestamp}
            onChange={(e) => onFilterByTimestampChange(e.target.checked)}
            style={{ width: 18, height: 18 }}
          />
          <span>Mostra solo annotazioni vicine al fotogramma attivo</span>
        </label>
      </div>
    </>
  );
};
