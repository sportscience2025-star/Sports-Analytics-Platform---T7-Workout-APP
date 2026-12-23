/**
 * src/features/programming/workout-player/PlayerKpiStrip.tsx
 * Scopo: Striscia KPI live (tonnellaggio, serie completate, PR, tenuta isometrica) e banner PR/validazione.
 * Usato da: WorkoutPlayerView.tsx.
 * Dipende da: React, ../../../utils/number-format, ui-state-utils, ../PersonalRecordDetector.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../../components/common/ui-state-utils';
import { formatLoad, formatNumericValue, NARROW_NO_BREAK_SPACE } from '../../../utils/number-format';
import type { computeSessionMetrics, detectPersonalRecords } from '../PersonalRecordDetector';

export interface PlayerKpiStripProps {
  /** Metriche aggregate calcolate in tempo reale sulla sessione. */
  readonly liveMetrics: ReturnType<typeof computeSessionMetrics>;
  /** Risultato del rilevamento PR live. */
  readonly detectedPrs: ReturnType<typeof detectPersonalRecords>['detectedPrs'];
  /** Eventuale messaggio di errore validazione numerica o completamento. */
  readonly validationError: string | null;
}

/**
 * Renderizza la griglia dei 4 KPI live in unità SI, la notifica di nuovi PR e l'eventuale errore di validazione.
 *
 * @param props - Metriche live, elenco PR rilevati e messaggio di errore
 * @returns Striscia JSX con indicatori live e alert
 */
export const PlayerKpiStrip: React.FC<PlayerKpiStripProps> = ({
  liveMetrics,
  detectedPrs,
  validationError,
}) => {
  return (
    <>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
          gap: '0.75rem',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>Tonnellaggio Live</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            {formatLoad(liveMetrics.totalVolumeKg)}
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>Serie Completate</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: ACCENT_CYAN }}>
            {liveMetrics.completedSetsCount} / {liveMetrics.totalSetsCount}
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>PR Live Rilevati</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#34d399' }}>
            {detectedPrs.length}
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>Tenuta Isometrica</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            {formatNumericValue(liveMetrics.isometricSecondsTotal, 0)}
            {NARROW_NO_BREAK_SPACE}s
          </div>
        </div>
      </div>

      {detectedPrs.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            color: '#6ee7b7',
            fontSize: '0.84rem',
            fontWeight: 700,
          }}
        >
          Nuovo Record Personale Live:{' '}
          {detectedPrs.map((pr) => `${pr.exerciseName} (${pr.metricText})`).join(' | ')}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          {validationError}
        </div>
      )}
    </>
  );
};
