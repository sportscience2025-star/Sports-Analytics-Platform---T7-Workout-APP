/**
 * src/features/calendar/ScheduleSessionModal.tsx
 * Modale accessibile WAI-ARIA (`useModalDialog`) per pianificazione e riallocazione
 * oraria delle sedute nel calendario stagionale (TASK-016).
 * Vietato HTML5 `draggable` nativo: ogni spostamento avviene via controlli touch/tastiera.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useEffect, useState } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import { clampToRange, sanitizeNumeric } from '../../utils/metrology-guard';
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
} from '../../components/common/ui-state-utils';
import {
  MATCH_DAY_CODES,
  type CalendarEventCategory,
  type MatchDayCode,
} from './MatchDayEventBadge';
import {
  SUPPORTED_CALENDAR_TIMEZONES,
  type CalendarTimezone,
  type ScheduleEventInput,
  type SeasonCalendarEvent,
} from './useSeasonSchedule';

export const SCHEDULE_MODAL_MAX_WIDTH_PX = 580;
export const SCHEDULE_MODAL_Z_INDEX = 1315;
export const SCHEDULE_MODAL_BACKDROP_BG = 'rgba(5, 7, 10, 0.86)';
export const MIN_SESSION_DURATION_MIN = 15;
export const MAX_SESSION_DURATION_MIN = 240;
export const DEFAULT_SESSION_DURATION_MIN = 60;

/**
 * Sanitizza e confina la durata della seduta in minuti nell'intervallo sicuro [15..240].
 * @param value - Valore grezzo inserito dall'utente o proveniente da un evento esistente
 * @returns Durata intera finita e valida in minuti
 */
export function sanitizeScheduleDurationMin(value: unknown): number {
  return clampToRange(
    Math.round(sanitizeNumeric(value, DEFAULT_SESSION_DURATION_MIN)),
    MIN_SESSION_DURATION_MIN,
    MAX_SESSION_DURATION_MIN
  );
}

export interface ScheduleSessionModalProps {
  readonly isOpen: boolean;
  readonly initialEvent: SeasonCalendarEvent | null;
  readonly defaultDateIso: string;
  readonly defaultTimezone: CalendarTimezone;
  readonly isSaving?: boolean;
  readonly errorMessage?: string | null;
  readonly onSubmit: (input: ScheduleEventInput, editingEventId?: string) => void | Promise<unknown>;
  readonly onClose: () => void;
}

/**
 * Dialog WAI-ARIA accessibile per pianificare o riallocare una seduta senza HTML5 Drag & Drop.
 */
export const ScheduleSessionModal: React.FC<ScheduleSessionModalProps> = ({
  isOpen,
  initialEvent,
  defaultDateIso,
  defaultTimezone,
  isSaving = false,
  errorMessage = null,
  onSubmit,
  onClose,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      return;
    }
    const handleEscapeKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscapeKey);
    return () => {
      window.removeEventListener('keydown', handleEscapeKey);
    };
  }, [isOpen, onClose]);

  const [title, setTitle] = useState<string>('');
  const [category, setCategory] = useState<CalendarEventCategory>('training');
  const [matchDayCode, setMatchDayCode] = useState<MatchDayCode>('MD-3');
  const [dateIso, setDateIso] = useState<string>(defaultDateIso);
  const [startTime, setStartTime] = useState<string>('10:00');
  const [durationMin, setDurationMin] = useState<number>(75);
  const [timezone, setTimezone] = useState<CalendarTimezone>(defaultTimezone);
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (initialEvent) {
      setTitle(initialEvent.title);
      setCategory(initialEvent.category);
      setMatchDayCode(initialEvent.matchDayCode);
      setDateIso(initialEvent.dateIso);
      setStartTime(initialEvent.startTime);
      setDurationMin(sanitizeScheduleDurationMin(initialEvent.durationMin));
      setTimezone(initialEvent.timezone);
      setNotes(initialEvent.notes ?? '');
    } else {
      setTitle('Seduta Forza & VBT');
      setCategory('training');
      setMatchDayCode('MD-3');
      setDateIso(defaultDateIso);
      setStartTime('10:00');
      setDurationMin(75);
      setTimezone(defaultTimezone);
      setNotes('');
    }
  }, [defaultDateIso, defaultTimezone, initialEvent, isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: SCHEDULE_MODAL_Z_INDEX,
        backgroundColor: SCHEDULE_MODAL_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        boxSizing: 'border-box',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: `${SCHEDULE_MODAL_MAX_WIDTH_PX}px`,
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: '16px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          padding: '1.25rem',
          boxSizing: 'border-box',
          color: TEXT_PRIMARY_CONTRAST,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: ACCENT_CYAN }}>
              PIANIFICAZIONE ACCESSIBILE DA TASTIERA / TOUCH
            </span>
            <h2 id={titleId} style={{ margin: '0.2rem 0 0', fontSize: '1.1rem' }}>
              {initialEvent ? 'Rialloca Data / Orario Seduta' : 'Nuova Seduta / Evento Stagionale'}
            </h2>
            <p id={descriptionId} style={{ margin: '0.2rem 0 0', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              Configura fascia oraria, tag Match Day e fuso orario esplicito con controllo collisioni.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.8rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              cursor: 'pointer',
            }}
          >
            Chiudi
          </button>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.65rem',
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Titolo Sessione</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Categoria</span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as CalendarEventCategory)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              <option value="training">Allenamento</option>
              <option value="match">Partita Ufficiale (Match Day)</option>
              <option value="test">Test (PVT / VBT / Lattato)</option>
              <option value="recovery">Scarico / Riposo</option>
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Codice Match Day</span>
            <select
              value={matchDayCode}
              onChange={(event) => setMatchDayCode(event.target.value as MatchDayCode)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              {MATCH_DAY_CODES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Data</span>
            <input
              type="date"
              value={dateIso}
              onChange={(event) => setDateIso(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Ora Inizio (HH:MM)</span>
            <input
              type="time"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Durata (min)</span>
            <input
              type="number"
              min={MIN_SESSION_DURATION_MIN}
              max={MAX_SESSION_DURATION_MIN}
              value={durationMin}
              onChange={(event) => setDurationMin(sanitizeScheduleDurationMin(event.target.value))}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Fuso Orario</span>
            <select
              value={timezone}
              onChange={(event) => setTimezone(event.target.value as CalendarTimezone)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              {SUPPORTED_CALENDAR_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
            <span>Note Operative</span>
            <input
              type="text"
              value={notes}
              placeholder="Es. Focus MD-3 velocità e forza esplosiva"
              onChange={(event) => setNotes(event.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.7rem',
                borderRadius: '8px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />
          </label>
        </div>

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.825rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: 'transparent',
              color: TEXT_SECONDARY_CONTRAST,
              cursor: 'pointer',
            }}
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              const safeDurationMin = sanitizeScheduleDurationMin(durationMin);
              setDurationMin(safeDurationMin);
              void onSubmit(
                {
                  title,
                  category,
                  matchDayCode,
                  dateIso,
                  startTime,
                  durationMin: safeDurationMin,
                  timezone,
                  notes,
                },
                initialEvent?.id
              );
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1.2rem',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: ACCENT_INDIGO,
              color: TEXT_PRIMARY_CONTRAST,
              fontWeight: 700,
              cursor: isSaving ? 'wait' : 'pointer',
            }}
          >
            {isSaving ? 'Salvataggio...' : initialEvent ? 'Conferma Riallocazione' : 'Salva in Calendario'}
          </button>
        </div>
      </div>
    </div>
  );
};
