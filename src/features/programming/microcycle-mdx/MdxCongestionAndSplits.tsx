/**
 * src/features/programming/microcycle-mdx/MdxCongestionAndSplits.tsx
 * Scopo: Selettore congestione gare settimanali e split automatico Titolari (>= 60 min) vs Riserve (< 60 min).
 * Usato da: TeamMicrocycleMDXView.tsx.
 * Dipende da: React, ../../../services/api/team-microcycle-client, ../../roster/RtpStatusTrafficLight, ui-state-utils, ./mdxConstants.
 */

import React from 'react';
import {
  MINUTES_STARTER_THRESHOLD,
  type MatchCongestionMode,
  type TeamMicrocyclePlan,
} from '../../../services/api/team-microcycle-client';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import { RtpStatusTrafficLight } from '../../roster/RtpStatusTrafficLight';
import {
  CONGESTION_OPTIONS,
  INFO_SURFACE_BG,
  MINUTES_STEP_DELTA,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
  TACTICAL_ROLE_LABELS,
} from './mdxConstants';

export interface MdxCongestionAndSplitsProps {
  /** Numero della settimana stagionale selezionata. */
  readonly selectedWeekNumber: number;
  /** Modalità di congestione gare corrente. */
  readonly congestionMode: MatchCongestionMode;
  /** Piano microciclo MD-X calcolato. */
  readonly microcyclePlan: TeamMicrocyclePlan;
  /** Conteggi riepilogativi titolari e riserve. */
  readonly cohortCounts: { readonly starters: number; readonly reserves: number };
  /** ID del controllo attualmente focalizzato da tastiera. */
  readonly focusedId: string | null;
  /** Callback cambio modalità congestione. */
  readonly onChangeCongestion: (mode: MatchCongestionMode) => void;
  /** Callback aggiornamento minuti simulati di un atleta. */
  readonly onUpdateMinutes: (athleteId: string, rawMinutes: number) => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza il selettore di congestione gare e la griglia di ripartizione Titolari/Riserve del roster.
 *
 * @param props - Piano microciclo, conteggi coorti e callback di aggiornamento minuti/congestione
 * @returns Due sezioni JSX consecutive
 */
export const MdxCongestionAndSplits: React.FC<MdxCongestionAndSplitsProps> = ({
  selectedWeekNumber,
  congestionMode,
  microcyclePlan,
  cohortCounts,
  focusedId,
  onChangeCongestion,
  onUpdateMinutes,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <>
      <section
        aria-label="Configurazione Congestione Settimanale MD-X"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          padding: '0.85rem',
          borderRadius: '14px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          minWidth: 0,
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
          <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Modalità Settimana &amp; Congestione Gare (Settimana {selectedWeekNumber})
          </h3>
          <span style={{ fontSize: '0.76rem', color: ACCENT_CYAN, fontWeight: 700 }}>
            {microcyclePlan.matchCount} {microcyclePlan.matchCount === 1 ? 'Gara' : 'Gare'} in programma
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: '0.65rem',
          }}
        >
          {CONGESTION_OPTIONS.map((option) => {
            const isSelected = congestionMode === option.mode;
            return (
              <button
                key={option.mode}
                type="button"
                aria-pressed={isSelected}
                data-congestion-option={option.mode}
                onClick={() => onChangeCongestion(option.mode)}
                onFocus={(e) => onControlFocus(`congestion-${option.mode}`, e)}
                onBlur={onControlBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.75rem 0.9rem',
                  borderRadius: '12px',
                  textAlign: 'left',
                  border: `1px solid ${isSelected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: isSelected ? INFO_SURFACE_BG : SURFACE_DARK_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                  ...getCommonFocusStyle(focusedId === `congestion-${option.mode}`),
                }}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>{option.label}</span>
                <span style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>{option.detail}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section
        aria-label="Split Automatico Carico Titolari e Riserve"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          padding: '0.85rem',
          borderRadius: '14px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.6rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
              Split Automatico Rosa (Soglia {MINUTES_STARTER_THRESHOLD} minuti)
            </h3>
            <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              Titolari (&gt;= {MINUTES_STARTER_THRESHOLD} min): {cohortCounts.starters} | Panchinari/Riserve (&lt; {MINUTES_STARTER_THRESHOLD} min): {cohortCounts.reserves}
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 275px), 1fr))',
            gap: '0.75rem',
          }}
        >
          {microcyclePlan.athleteSplits.map((entry) => {
            const isStarter = entry.cohort === 'starter';
            return (
              <div
                key={entry.athleteId}
                data-athlete-split-id={entry.athleteId}
                data-cohort={entry.cohort}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                  padding: '0.85rem',
                  borderRadius: '12px',
                  backgroundColor: SURFACE_DARK_BG,
                  border: `1px solid ${isStarter ? SUCCESS_BORDER_COLOR : WARNING_BORDER_COLOR}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>{entry.athleteName}</span>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '0.2rem 0.55rem',
                      borderRadius: '999px',
                      backgroundColor: isStarter ? SUCCESS_SURFACE_BG : WARNING_SURFACE_BG,
                      border: `1px solid ${isStarter ? SUCCESS_BORDER_COLOR : WARNING_BORDER_COLOR}`,
                      color: isStarter ? SUCCESS_TEXT_SAFE : WARNING_TEXT_SAFE,
                    }}
                  >
                    {isStarter ? 'TITOLARE' : 'RISERVA / COMPENSO'}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {TACTICAL_ROLE_LABELS[entry.tacticalRole]} | Vol. x{entry.targetVolumeMultiplier.toFixed(2)}
                  </span>
                  <RtpStatusTrafficLight status={entry.availabilityStatus} compact />
                </div>

                <p style={{ margin: 0, fontSize: '0.74rem', color: TEXT_MUTED_SAFE, lineHeight: 1.4 }}>
                  {entry.recommendedFocus}
                </p>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: ACCENT_CYAN }}>
                    Minuti gara: {entry.minutesPlayedLastMatch} min
                  </span>
                  <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                    <button
                      type="button"
                      aria-label={`Riduci minuti ${entry.athleteName}`}
                      onClick={() => onUpdateMinutes(entry.athleteId, entry.minutesPlayedLastMatch - MINUTES_STEP_DELTA)}
                      style={{
                        minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        borderRadius: '8px',
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        backgroundColor: SURFACE_SUBTLE_BG,
                        color: TEXT_PRIMARY_CONTRAST,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      -{MINUTES_STEP_DELTA}m
                    </button>
                    <button
                      type="button"
                      aria-label={`Aumenta minuti ${entry.athleteName}`}
                      onClick={() => onUpdateMinutes(entry.athleteId, entry.minutesPlayedLastMatch + MINUTES_STEP_DELTA)}
                      style={{
                        minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        borderRadius: '8px',
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        backgroundColor: SURFACE_SUBTLE_BG,
                        color: TEXT_PRIMARY_CONTRAST,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      +{MINUTES_STEP_DELTA}m
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
};
