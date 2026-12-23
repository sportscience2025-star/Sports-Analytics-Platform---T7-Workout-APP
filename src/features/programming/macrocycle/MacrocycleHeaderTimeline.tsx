/**
 * src/features/programming/macrocycle/MacrocycleHeaderTimeline.tsx
 * Scopo: Testata riepilogo macrociclo, KPI carico/scarico e timeline interattiva delle settimane (4-24).
 * Usato da: MacrocyclePeriodizationView.tsx.
 * Dipende da: React, ../../../types/program, ../../../services/api/anamnestic-periodization-client, ui-state-utils, ./macrocycleConstants.
 */

import React from 'react';
import type { PhaseBlueprint, WorkoutProgram } from '../../../types/program';
import type { MacrocycleTier2Response } from '../../../services/api/contracts';
import {
  DELOAD_VOLUME_FACTOR,
  DELOAD_VOLUME_REDUCTION_PCT,
  type computeProgramVolumeMetrics,
} from '../../../services/api/anamnestic-periodization-client';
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
  sanitizeDisplayText,
} from '../../../components/common/ui-state-utils';
import {
  DELOAD_BADGE_BG,
  DELOAD_BADGE_BORDER,
  MACROCYCLE_VIEW_RADIUS_PX,
  RISK_LEVEL_LABELS,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
  type TimelineWeekSlot,
} from './macrocycleConstants';

export interface MacrocycleHeaderTimelineProps {
  /** Programma attivo del macrociclo. */
  readonly program: WorkoutProgram;
  /** Esito del triage clinico associato al macrociclo. */
  readonly triage: MacrocycleTier2Response['triage'];
  /** Metriche aggregate di volume carico vs scarico. */
  readonly volumeMetrics: ReturnType<typeof computeProgramVolumeMetrics>;
  /** Elenco ordinato delle settimane nella timeline. */
  readonly timelineWeeks: readonly TimelineWeekSlot[];
  /** Fase attualmente selezionata. */
  readonly activePhase: PhaseBlueprint | undefined;
  /** Flag di abilitazione pulsante lancio player. */
  readonly canLaunchPlayer: boolean;
  /** ID del controllo attualmente focalizzato da tastiera. */
  readonly focusedControlId: string | null;
  /** Callback opzionale per tornare alla configurazione anamnestica. */
  readonly onBackToWizard?: () => void;
  /** Callback lancio seduta corrente nel Workout Player. */
  readonly onLaunchPlayer: () => void;
  /** Callback selezione settimana nella timeline. */
  readonly onSelectWeekPhase: (phaseIndex: number) => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza la testata riassuntiva, i 4 KPI di volume e la griglia interattiva delle settimane del macrociclo.
 *
 * @param props - Programma, metriche di volume, timeline e handler di navigazione
 * @returns Card JSX della testata e timeline
 */
export const MacrocycleHeaderTimeline: React.FC<MacrocycleHeaderTimelineProps> = ({
  program,
  triage,
  volumeMetrics,
  timelineWeeks,
  activePhase,
  canLaunchPlayer,
  focusedControlId,
  onBackToWizard,
  onLaunchPlayer,
  onSelectWeekPhase,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <div
      style={{
        padding: '1.25rem',
        borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
                backgroundColor: DELOAD_BADGE_BG,
                border: `1px solid ${DELOAD_BADGE_BORDER}`,
                color: ACCENT_CYAN,
              }}
            >
              MODELLO {program.periodizationMethod} • {program.durationWeeks} SETTIMANE
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
                backgroundColor: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_SECONDARY_CONTRAST,
              }}
            >
              SCARICO -{DELOAD_VOLUME_REDUCTION_PCT}% (FATTORE {DELOAD_VOLUME_FACTOR})
            </span>
          </div>
          <h2
            style={{
              margin: 0,
              fontSize: '1.2rem',
              fontWeight: 800,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            Programmazione Clinica (6 Mesi) — {sanitizeDisplayText(program.athleteName, 'Atleta T7')}
          </h2>
          <span style={{ fontSize: '0.82rem', color: TEXT_SECONDARY_CONTRAST }}>
            {program.sport} | Obiettivo: {program.goal} | Frequenza: {program.daysPerWeek ?? 3}{' '}
            sedute/sett. | Rischio Clinico:{' '}
            {RISK_LEVEL_LABELS[program.riskProfile.level] ?? 'Basso'} (Punteggio{' '}
            {program.riskProfile.score})
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          {typeof onBackToWizard === 'function' && (
            <button
              type="button"
              onClick={onBackToWizard}
              onFocus={(e) => onControlFocus('back-wizard', e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.55rem 1rem',
                borderRadius: '10px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedControlId === 'back-wizard'),
              }}
            >
              Modifica Valutazione Clinica
            </button>
          )}

          <button
            type="button"
            onClick={onLaunchPlayer}
            disabled={!canLaunchPlayer}
            onFocus={(e) => onControlFocus('launch-player', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 1.15rem',
              borderRadius: '10px',
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              backgroundColor: SUCCESS_SURFACE_BG,
              color: SUCCESS_TEXT_SAFE,
              fontSize: '0.84rem',
              fontWeight: 800,
              cursor: canLaunchPlayer ? 'pointer' : 'not-allowed',
              opacity: canLaunchPlayer ? 1 : 0.6,
              ...getCommonFocusStyle(focusedControlId === 'launch-player'),
            }}
          >
            Avvia Seduta nel Workout Player
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
          gap: '0.75rem',
        }}
      >
        <div
          style={{
            padding: '0.75rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
            SETTIMANE CARICO / SCARICO
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            {volumeMetrics.loadingWeeks} Carico / {volumeMetrics.deloadWeeks} Scarico
          </div>
        </div>
        <div
          style={{
            padding: '0.75rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
            SERIE MEDIE/SETT. (CARICO vs SCARICO)
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: ACCENT_CYAN }}>
            {volumeMetrics.avgWeeklySetsLoading} vs {volumeMetrics.avgWeeklySetsDeload} (-
            {volumeMetrics.observedDeloadReductionPct}%)
          </div>
        </div>
        <div
          style={{
            padding: '0.75rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
            SETTIMANE DI SCARICO (-40%)
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: WARNING_TEXT_SAFE }}>
            {volumeMetrics.deloadWeekNumbers.length > 0
              ? volumeMetrics.deloadWeekNumbers.map((w) => `S${w}`).join(', ')
              : 'Nessuna'}
          </div>
        </div>
        <div
          style={{
            padding: '0.75rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
            POOL SICURO VALUTAZIONE CLINICA
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: SUCCESS_TEXT_SAFE }}>
            {triage.summary.availableCount + triage.summary.adaptedCount} Idonei (
            {triage.summary.excludedCount} Esclusi)
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <span
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            color: TEXT_SECONDARY_CONTRAST,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
          }}
        >
          Timeline Interattiva Macrociclo (Settimane 1-{timelineWeeks.length})
        </span>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 78px), 1fr))',
            gap: '0.45rem',
          }}
        >
          {timelineWeeks.map((slot) => {
            const isSelected = activePhase?.phaseIndex === slot.phaseIndex;
            return (
              <button
                key={`week-${slot.weekNumber}`}
                type="button"
                onClick={() => onSelectWeekPhase(slot.phaseIndex)}
                onFocus={(e) => onControlFocus(`week-${slot.weekNumber}`, e)}
                onBlur={onControlBlur}
                aria-pressed={isSelected}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.4rem',
                  borderRadius: '10px',
                  border: `1px solid ${
                    isSelected
                      ? ACCENT_CYAN
                      : slot.isDeload
                        ? WARNING_BORDER_COLOR
                        : SURFACE_BORDER_SUBTLE
                  }`,
                  backgroundColor: isSelected
                    ? DELOAD_BADGE_BG
                    : slot.isDeload
                      ? WARNING_SURFACE_BG
                      : SURFACE_DARK_BG,
                  color: slot.isDeload ? WARNING_TEXT_SAFE : TEXT_PRIMARY_CONTRAST,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.15rem',
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedControlId === `week-${slot.weekNumber}`),
                }}
              >
                <span style={{ fontSize: '0.78rem', fontWeight: 800 }}>S{slot.weekNumber}</span>
                <span style={{ fontSize: '0.66rem', color: TEXT_SECONDARY_CONTRAST }}>
                  {slot.isDeload ? `SCARICO -${DELOAD_VOLUME_REDUCTION_PCT}%` : `RPE <= ${slot.rpeCap}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
