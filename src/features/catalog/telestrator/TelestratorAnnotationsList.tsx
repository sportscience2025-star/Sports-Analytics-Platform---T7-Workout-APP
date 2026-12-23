/**
 * src/features/catalog/telestrator/TelestratorAnnotationsList.tsx
 * Scopo: Visualizza l'elenco delle annotazioni vettoriali ancorate per timestamp
 *        con possibilita di saltare rapidamente al fotogramma corrispondente.
 * Usato da: src/features/catalog/VectorTelestratorOverlay.tsx.
 * Dipende da: React, ui-state-utils.ts, elite-club-collab-client.ts (tipo),
 *             telestrator-config.ts.
 */

import React from 'react';
import {
  INFO_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_TEXT_SAFE,
} from '../../../components/common/ui-state-utils';
import type { TelestratorAnnotationItem } from '../../../services/api/elite-club-collab-client';
import {
  ANGLE_FORMAT_DECIMALS,
  MIN_TELESTRATOR_TOUCH_PX,
  formatTelestratorToolLabel,
  formatTimestampSec,
} from './telestrator-config';

export interface TelestratorAnnotationsListProps {
  readonly annotations: readonly TelestratorAnnotationItem[];
  readonly onJumpToTimestamp: (timestampSec: number) => void;
}

/**
 * Elenco strutturato delle annotazioni vettoriali salvate sul layer non distruttivo
 * con pulsante rapido per ancorare il focus al relativo timestamp video.
 *
 * @param props - Array delle annotazioni e callback di salto al timestamp
 * @returns Pannello elenco annotazioni con stato vuoto esplicativo
 */
export const TelestratorAnnotationsList: React.FC<TelestratorAnnotationsListProps> = ({
  annotations,
  onJumpToTimestamp,
}) => {
  return (
    <div
      style={{
        background: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '0.5rem',
        padding: '0.8rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      <strong style={{ fontSize: '0.82rem', color: TEXT_PRIMARY_CONTRAST }}>
        Annotazioni Vettoriali Ancorate ({annotations.length})
      </strong>
      {annotations.length === 0 ? (
        <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Nessuna annotazione registrata. Attiva &quot;Disegno su fotogramma&quot; o importa un file JSON vettoriale.
        </span>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {annotations.map((ann) => (
            <div
              key={ann.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                background: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '0.375rem',
                padding: '0.5rem 0.7rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    backgroundColor: ann.color,
                    display: 'inline-block',
                  }}
                />
                <strong style={{ fontSize: '0.78rem', color: TEXT_PRIMARY_CONTRAST }}>
                  {formatTelestratorToolLabel(ann.tool)}
                </strong>
                <span style={{ fontSize: '0.76rem', fontFamily: 'monospace', color: WARNING_TEXT_SAFE }}>
                  @ {formatTimestampSec(ann.timestampSec)}
                </span>
                {ann.measuredAngleDeg !== undefined && (
                  <span style={{ fontSize: '0.76rem', color: INFO_TEXT_SAFE }}>
                    {ann.measuredAngleDeg.toFixed(ANGLE_FORMAT_DECIMALS)}°
                  </span>
                )}
                {ann.label && (
                  <span style={{ fontSize: '0.76rem', color: TEXT_SECONDARY_CONTRAST }}>{ann.label}</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onJumpToTimestamp(ann.timestampSec)}
                style={{
                  minHeight: MIN_TELESTRATOR_TOUCH_PX,
                  padding: '0.35rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Vai al punto
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
