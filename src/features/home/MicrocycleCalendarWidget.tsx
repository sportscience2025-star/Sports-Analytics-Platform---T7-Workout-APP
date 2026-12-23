/**
 * src/features/home/MicrocycleCalendarWidget.tsx
 * Widget Calendario Stagionale & Microciclo corrente della Control Room Cockpit.
 * Evidenzia i giorni MD-X, il giorno corrente, i prossimi test atletici e le gare in calendario.
 * Conforme a Regola 01 (zero emoji, strict TS) e Regola 02 (costanti in MAIUSCOLO).
 */

import React, { useState, useCallback } from 'react';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
  sanitizeDisplayText
} from '../../components/common/ui-state-utils';
import { MicrocycleDaySlot } from './home-mock-data';

export const MICROCYCLE_CARD_RADIUS_PX = 16;
const CALENDAR_ROUTE_HASH = '#calendario';
const WORKOUT_PLAYER_COCKPIT_HASH = '#workout-player?from=cockpit';
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_DAY_PATTERN = /^(\d{2})-(\d{2})$/;
const DAY_SHORT_MONTH_PATTERN = /^(\d{1,2})\s+([a-zA-Z]{3})/;
const ITALIAN_MONTH_MAP: Readonly<Record<string, string>> = Object.freeze({
  gen: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  mag: '05',
  giu: '06',
  lug: '07',
  ago: '08',
  set: '09',
  ott: '10',
  nov: '11',
  dic: '12'
});

/**
 * Converte l'etichetta data di uno slot microciclo in stringa ISO `YYYY-MM-DD`.
 *
 * @param dateLabel - Etichetta data grezza (es. `2026-11-28`, `11-28` o `28 Nov`)
 * @returns Data normalizzata `YYYY-MM-DD` oppure `null` se non interpretabile
 */
function resolveSlotDateIso(dateLabel: string): string | null {
  const trimmed = dateLabel.trim();
  if (ISO_DATE_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const currentYear = new Date().getFullYear();
  const monthDayMatch = MONTH_DAY_PATTERN.exec(trimmed);
  if (monthDayMatch) {
    return `${currentYear}-${monthDayMatch[1]}-${monthDayMatch[2]}`;
  }
  const shortMonthMatch = DAY_SHORT_MONTH_PATTERN.exec(trimmed);
  if (shortMonthMatch) {
    const monthNumber = ITALIAN_MONTH_MAP[shortMonthMatch[2].toLowerCase()];
    if (monthNumber) {
      const dayPadded = shortMonthMatch[1].padStart(2, '0');
      return `${currentYear}-${monthNumber}-${dayPadded}`;
    }
  }
  return null;
}

/**
 * Naviga verso un hash URL del browser in modo sicuro anche in SSR.
 *
 * @param targetHash - Hash di destinazione (es. `#calendario?date=2026-11-28`)
 */
function navigateToHash(targetHash: string): void {
  if (typeof window !== 'undefined') {
    window.location.hash = targetHash;
  }
}

export interface MicrocycleCalendarWidgetProps {
  /** Giorni del microciclo stagionale corrente (MD-4..MD). */
  slots: readonly MicrocycleDaySlot[];
  /** Callback rapida verso il modulo di Programmazione (Regola dei 2 Click). */
  onOpenProgramming?: () => void;
  /** Callback rapida verso la vista Calendario Stagionale completa (#calendario). */
  onOpenCalendar?: () => void;
}

/**
 * Renderizza il calendario compatto del microciclo settimanale e i prossimi test o gare.
 * @param props Slot giornalieri MD-X e callback di navigazione verso Programmazione/Calendario
 * @returns Card calendario stagionale Dark Cockpit ad alto contrasto
 */
export const MicrocycleCalendarWidget: React.FC<MicrocycleCalendarWidgetProps> = ({
  slots,
  onOpenProgramming,
  onOpenCalendar
}) => {
  const [focusedBtn, setFocusedBtn] = useState<string | null>(null);

  const handleFocus = useCallback(
    (btn: string, event: React.FocusEvent<HTMLButtonElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedBtn(btn);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedBtn(null);
  }, []);

  /**
   * Apre la vista Calendario Stagionale posizionandosi sulla data dello slot cliccato.
   *
   * @param slot - Slot giornaliero del microciclo selezionato
   */
  const handleSlotClick = useCallback((slot: MicrocycleDaySlot): void => {
    const isoDate = resolveSlotDateIso(slot.dateLabel);
    const targetHash = isoDate
      ? `${CALENDAR_ROUTE_HASH}?date=${encodeURIComponent(isoDate)}`
      : CALENDAR_ROUTE_HASH;
    navigateToHash(targetHash);
  }, []);

  /**
   * Apre il Workout Player partendo dalla seduta odierna evidenziata nel microciclo.
   */
  const handleOpenTodayWorkout = useCallback((): void => {
    navigateToHash(WORKOUT_PLAYER_COCKPIT_HASH);
  }, []);

  return (
    <section
      aria-label="Calendario stagionale e microciclo corrente"
      style={{
        padding: '1.25rem',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: `${MICROCYCLE_CARD_RADIUS_PX}px`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
        boxSizing: 'border-box'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: ACCENT_CYAN }}>
            Calendario Stagionale
          </span>
          <h3 style={{ margin: '0.15rem 0 0', fontSize: '1.05rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Microciclo Corrente &amp; Test
          </h3>
        </div>

        {(onOpenCalendar || onOpenProgramming) && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {onOpenCalendar && (
              <button
                type="button"
                onClick={onOpenCalendar}
                onFocus={(e) => handleFocus('cal', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.9rem',
                  borderRadius: '10px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedBtn === 'cal')
                }}
              >
                Apri Calendario
              </button>
            )}
            {onOpenProgramming && (
              <button
                type="button"
                onClick={onOpenProgramming}
                onFocus={(e) => handleFocus('prog', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.9rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  backgroundColor: 'rgba(56, 189, 248, 0.12)',
                  color: ACCENT_CYAN,
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedBtn === 'prog')
                }}
              >
                Apri Programmazione
              </button>
            )}
          </div>
        )}
      </div>

      {slots.length === 0 ? (
        <div
          style={{
            padding: '0.95rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_SUBTLE_BG,
            fontSize: '0.85rem',
            color: TEXT_SECONDARY_CONTRAST
          }}
        >
          Nessun evento di microciclo pianificato in questa settimana.
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
            gap: '0.6rem'
          }}
        >
          {slots.map((slot) => {
            const borderColor = slot.isToday
              ? 'rgba(56, 189, 248, 0.65)'
              : slot.isMatchOrTest
              ? 'rgba(245, 158, 11, 0.5)'
              : SURFACE_BORDER_SUBTLE;
            const slotFocusKey = `slot-${slot.id}`;
            const todayCtaFocusKey = `today-cta-${slot.id}`;
            const safeDayTag = sanitizeDisplayText(slot.dayTag, 'MD');
            const safeDateText = `${sanitizeDisplayText(slot.dayLabel, '')} ${sanitizeDisplayText(slot.dateLabel, '')}`.trim();

            return (
              <div
                key={slot.id}
                style={{
                  borderRadius: '12px',
                  backgroundColor: slot.isToday ? 'rgba(56, 189, 248, 0.12)' : SURFACE_SUBTLE_BG,
                  border: `1px solid ${borderColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden'
                }}
              >
                <button
                  type="button"
                  onClick={() => handleSlotClick(slot)}
                  onFocus={(e) => handleFocus(slotFocusKey, e)}
                  onBlur={handleBlur}
                  aria-label={`Apri calendario per ${safeDayTag}${safeDateText ? ` ${safeDateText}` : ''}: ${slot.sessionType}`}
                  style={{
                    width: '100%',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.75rem',
                    border: 'none',
                    borderRadius: slot.isToday ? '11px 11px 0 0' : '11px',
                    backgroundColor: 'transparent',
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.3rem',
                    cursor: 'pointer',
                    flex: 1,
                    ...getCommonFocusStyle(focusedBtn === slotFocusKey)
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', width: '100%' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 800, color: slot.isMatchOrTest ? WARNING_TEXT_SAFE : ACCENT_CYAN, fontVariantNumeric: 'tabular-nums' }}>
                      {safeDayTag}
                    </span>
                    <span style={{ fontSize: '0.7rem', color: TEXT_SECONDARY_CONTRAST }}>
                      {safeDateText}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.85rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                    {slot.sessionType}
                  </div>

                  <div style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST, lineHeight: 1.35 }}>
                    {sanitizeDisplayText(slot.eventNote, 'Seduta ordinaria')}
                  </div>

                  {slot.isToday && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: ACCENT_CYAN }}>
                      Oggi
                    </span>
                  )}
                </button>

                {slot.isToday && (
                  <button
                    type="button"
                    onClick={handleOpenTodayWorkout}
                    onFocus={(e) => handleFocus(todayCtaFocusKey, e)}
                    onBlur={handleBlur}
                    style={{
                      width: '100%',
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.45rem 0.75rem',
                      border: 'none',
                      borderTop: '1px solid rgba(56, 189, 248, 0.35)',
                      borderRadius: '0 0 11px 11px',
                      backgroundColor: 'rgba(56, 189, 248, 0.16)',
                      color: ACCENT_CYAN,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'center',
                      ...getCommonFocusStyle(focusedBtn === todayCtaFocusKey)
                    }}
                  >
                    Avvia seduta di oggi
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default MicrocycleCalendarWidget;
