/**
 * src/features/programming/microcycle-mdx/MdxDayPrescriptionPanel.tsx
 * Scopo: Pannello prescrizioni giornaliere MD-X con guardia RTP, colonne Titolari/Riserve, link video 4K e condivisione scheda.
 * Usato da: TeamMicrocycleMDXView.tsx.
 * Dipende da: React, ../../../services/api/team-microcycle-client, ui-state-utils, ./mdxConstants.
 */

import React from 'react';
import type { AthleticAvailabilityStatus } from '../../../types/athlete';
import { formatAvailabilityStatusLabel } from '../../../utils/domain-labels';
import {
  MINUTES_STARTER_THRESHOLD,
  type MdxDayPrescription,
  type TeamMicrocyclePlan,
} from '../../../services/api/team-microcycle-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import {
  HASH_CATALOG_4K,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
} from './mdxConstants';

export interface MdxDayPrescriptionPanelProps {
  /** Piano microciclo completo con elenco giorni MD-X. */
  readonly microcyclePlan: TeamMicrocyclePlan;
  /** Indice del giorno selezionato. */
  readonly selectedDayIndex: number;
  /** Prescrizione del giorno attivo. */
  readonly activeDay: MdxDayPrescription;
  /** Nome sicuro dell'atleta attivo. */
  readonly activeAthleteSafeName: string;
  /** Stato disponibilità dell'atleta attivo. */
  readonly activeAthleteStatus: string;
  /** True se l'atleta non può avviare la seduta standard nel player. */
  readonly isRestrictedFromStandardSession: boolean;
  /** True se è presente la callback di avvio player. */
  readonly canLaunchPlayerCallback: boolean;
  /** Messaggio di conferma condivisione scheda (se presente). */
  readonly shareFeedback: string | null;
  /** ID del controllo focalizzato da tastiera. */
  readonly focusedId: string | null;
  /** Callback selezione giorno MD-X. */
  readonly onSelectDay: (dayIndex: number) => void;
  /** Callback apertura scheda RTP. */
  readonly onOpenRtpTab: () => void;
  /** Callback lancio seduta nel player per la coorte scelta. */
  readonly onLaunchPlayer: (cohortType: 'starter' | 'reserve') => void;
  /** Callback condivisione scheda atleta con link video 4K. */
  readonly onShareCard: () => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza i tab dei giorni MD-X, il dettaglio coorti Titolari/Riserve, la guardia RTP e la barra video 4K.
 *
 * @param props - Piano MD-X, giorno attivo, vincoli clinici e callback interattive
 * @returns Sezione JSX delle prescrizioni giornaliere
 */
export const MdxDayPrescriptionPanel: React.FC<MdxDayPrescriptionPanelProps> = ({
  microcyclePlan,
  selectedDayIndex,
  activeDay,
  activeAthleteSafeName,
  activeAthleteStatus,
  isRestrictedFromStandardSession,
  canLaunchPlayerCallback,
  shareFeedback,
  focusedId,
  onSelectDay,
  onOpenRtpTab,
  onLaunchPlayer,
  onShareCard,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <section
      aria-label="Prescrizioni Giornaliere Microciclo MD-X"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
        padding: '0.85rem',
        borderRadius: '14px',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
        {microcyclePlan.days.map((day, idx) => {
          const isSelected = idx === selectedDayIndex;
          return (
            <button
              key={`${day.dayCode}-${idx}`}
              type="button"
              aria-pressed={isSelected}
              data-mdx-day={day.dayCode}
              onClick={() => onSelectDay(idx)}
              onFocus={(e) => onControlFocus(`mdx-day-${idx}`, e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '10px',
                border: `1px solid ${isSelected ? ACCENT_INDIGO : SURFACE_BORDER_SUBTLE}`,
                backgroundColor: isSelected ? 'rgba(94, 106, 210, 0.24)' : SURFACE_DARK_BG,
                color: isSelected ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedId === `mdx-day-${idx}`),
              }}
            >
              {day.dayCode}
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          padding: '0.75rem',
          borderRadius: '12px',
          backgroundColor: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          minWidth: 0,
        }}
      >
        {isRestrictedFromStandardSession && (
          <div
            role="alert"
            data-rtp-launch-blocked="true"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.65rem',
              padding: '0.75rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
            }}
          >
            <span style={{ fontSize: '0.8rem', fontWeight: 700, flex: '1 1 220px' }}>
              Avvio seduta standard nel Workout Player bloccato: {activeAthleteSafeName} risulta in stato clinico {formatAvailabilityStatusLabel(activeAthleteStatus as AthleticAvailabilityStatus)}. Eseguire il percorso riabilitativo controllato nel modulo RTP 6 Fasi.
            </span>
            <button
              type="button"
              data-open-rtp-tab="true"
              onClick={onOpenRtpTab}
              onFocus={(e) => onControlFocus('open-rtp-tab', e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border: `1px solid ${ERROR_BORDER_COLOR}`,
                backgroundColor: SURFACE_DARK_BG,
                color: ERROR_TEXT_SAFE,
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedId === 'open-rtp-tab'),
              }}
            >
              Apri Protocolli RTP (6 Fasi)
            </button>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            {activeDay.dayLabel}
          </h4>
          <span style={{ fontSize: '0.76rem', color: ACCENT_CYAN, fontWeight: 700 }}>
            RPE Target: {activeDay.rpeTarget}
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              padding: '0.75rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_SUBTLE_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, color: SUCCESS_TEXT_SAFE }}>
                Coorte Titolari (&gt;= {MINUTES_STARTER_THRESHOLD} min)
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}>
                Vol. {activeDay.starterVolumePct}%
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              {activeDay.starterFocus}
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.78rem', color: TEXT_PRIMARY_CONTRAST, lineHeight: 1.5 }}>
              {activeDay.starterExercises.map((ex) => (
                <li key={`starter-${ex.id}`}>
                  {ex.name} — {ex.sets} x {ex.reps} (RPE {ex.rpe})
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={isRestrictedFromStandardSession || !canLaunchPlayerCallback}
              onClick={() => onLaunchPlayer('starter')}
              onFocus={(e) => onControlFocus('launch-starter-player', e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.9rem',
                borderRadius: '10px',
                border: `1px solid ${isRestrictedFromStandardSession ? ERROR_BORDER_COLOR : ACCENT_INDIGO}`,
                backgroundColor: isRestrictedFromStandardSession ? ERROR_SURFACE_BG : 'rgba(94, 106, 210, 0.24)',
                color: isRestrictedFromStandardSession ? ERROR_TEXT_SAFE : TEXT_PRIMARY_CONTRAST,
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: isRestrictedFromStandardSession ? 'not-allowed' : 'pointer',
                opacity: isRestrictedFromStandardSession ? 0.65 : 1,
                marginTop: 'auto',
                ...getCommonFocusStyle(focusedId === 'launch-starter-player'),
              }}
            >
              Avvia Seduta nel Workout Player
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              padding: '0.75rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_SUBTLE_BG,
              border: `1px solid ${WARNING_BORDER_COLOR}`,
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, color: WARNING_TEXT_SAFE }}>
                Coorte Riserve (&lt; {MINUTES_STARTER_THRESHOLD} min)
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}>
                Vol. {activeDay.reserveVolumePct}%
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              {activeDay.reserveFocus}
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.78rem', color: TEXT_PRIMARY_CONTRAST, lineHeight: 1.5 }}>
              {activeDay.reserveExercises.map((ex) => (
                <li key={`reserve-${ex.id}`}>
                  {ex.name} — {ex.sets} x {ex.reps} (RPE {ex.rpe})
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={isRestrictedFromStandardSession || !canLaunchPlayerCallback}
              onClick={() => onLaunchPlayer('reserve')}
              onFocus={(e) => onControlFocus('launch-reserve-player', e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.9rem',
                borderRadius: '10px',
                border: `1px solid ${isRestrictedFromStandardSession ? ERROR_BORDER_COLOR : WARNING_BORDER_COLOR}`,
                backgroundColor: isRestrictedFromStandardSession ? ERROR_SURFACE_BG : WARNING_SURFACE_BG,
                color: isRestrictedFromStandardSession ? ERROR_TEXT_SAFE : WARNING_TEXT_SAFE,
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: isRestrictedFromStandardSession ? 'not-allowed' : 'pointer',
                opacity: isRestrictedFromStandardSession ? 0.65 : 1,
                marginTop: 'auto',
                ...getCommonFocusStyle(focusedId === 'launch-reserve-player'),
              }}
            >
              Avvia Seduta Riserve nel Workout Player
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.6rem',
            paddingTop: '0.6rem',
            borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <a
            href={`${HASH_CATALOG_4K}?exercise=${encodeURIComponent(activeDay.video4kExerciseId)}`}
            onFocus={(e) => onControlFocus('link-catalog-4k', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${INFO_BORDER_COLOR}`,
              backgroundColor: INFO_SURFACE_BG,
              color: ACCENT_CYAN,
              fontSize: '0.8rem',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              boxSizing: 'border-box',
              ...getCommonFocusStyle(focusedId === 'link-catalog-4k'),
            }}
          >
            Video 4K & Errori da Evitare (#catalog-elite-4k)
          </a>

          <button
            type="button"
            onClick={onShareCard}
            onFocus={(e) => onControlFocus('share-athlete-card', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.95rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedId === 'share-athlete-card'),
            }}
          >
            Condividi Scheda Atleta con Link 4K
          </button>
        </div>

        {shareFeedback && (
          <div
            role="status"
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: SUCCESS_SURFACE_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              color: SUCCESS_TEXT_SAFE,
              fontSize: '0.78rem',
              fontWeight: 600,
            }}
          >
            {shareFeedback}
          </div>
        )}
      </div>
    </section>
  );
};
