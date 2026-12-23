/**
 * src/features/calendar/SeasonCalendarView.tsx
 * Vista master Calendario & Pianificazione Stagionale (TASK-016):
 * - Switch Mese / Settimana / Giorno (Daily Agenda) per Tier 1/2/3
 * - Gestione Match Day (MD, MD-4, MD-3, MD-1, MD+1) e finestre Test (PVT/VBT/Lattato)
 * - Prevenzione collisioni e privacy cross-cliente in Tier 2; visibilita staff-only in Tier 3
 * - Fuso orario esplicito `Europe/Rome` / `UTC` e riallocazione accessibile senza HTML5 `draggable`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (zero emoji, strict TS) e Regola 02.
 */

import React, { useMemo, useState } from 'react';
import { TIER_LEVEL_ELITE, TIER_LEVEL_PRO } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { ViewStateContainer, type ViewStateStatus } from '../../components/common/ViewStateContainer';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import { MatchDayEventBadge } from './MatchDayEventBadge';
import { ScheduleSessionModal } from './ScheduleSessionModal';
import {
  SUPPORTED_CALENDAR_TIMEZONES,
  buildMonthGridDays,
  formatEventTimeInZone,
  parseLocalIsoDate,
  useSeasonSchedule,
  type CalendarTimezone,
  type CalendarViewMode,
  type ScheduleEventInput,
  type SeasonCalendarEvent,
} from './useSeasonSchedule';

export const CALENDAR_MAX_WIDTH_PX = 1280;
export const CALENDAR_PADDING_CSS = '1.25rem';
const DAY_STEP_COUNT = 1;
const WEEK_STEP_DAYS = 7;
const MONTH_STEP_COUNT = 1;
const MONTH_GRID_MIN_WIDTH_PX = 560;
const MONTH_CELL_MAX_PREVIEW_EVENTS = 2;

const ITALIAN_WEEKDAYS_SHORT: readonly string[] = Object.freeze([
  'Lun',
  'Mar',
  'Mer',
  'Gio',
  'Ven',
  'Sab',
  'Dom',
]);

const ITALIAN_MONTH_NAMES: readonly string[] = Object.freeze([
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
]);

/**
 * Formatta una data `YYYY-MM-DD` come etichetta mensile in italiano (es. `Dicembre 2026`).
 * @param anchorDateIso - Data ancora in formato locale `YYYY-MM-DD`
 * @returns Etichetta mese e anno leggibile
 */
function formatMonthHeading(anchorDateIso: string): string {
  const parsed = parseLocalIsoDate(anchorDateIso);
  if (!parsed) {
    return anchorDateIso;
  }
  const monthLabel = ITALIAN_MONTH_NAMES[parsed.getMonth()] ?? '';
  return `${monthLabel} ${parsed.getFullYear()}`;
}

const VIEW_MODE_OPTIONS: readonly { readonly id: CalendarViewMode; readonly label: string }[] =
  Object.freeze([
    { id: 'month', label: 'Mese' },
    { id: 'week', label: 'Settimana' },
    { id: 'day', label: 'Giorno (Daily Agenda)' },
  ]);

export interface SeasonCalendarViewProps {
  /** Override stato 4-stati UI per test deterministici. */
  readonly viewStateOverride?: ViewStateStatus;
  /** Eventi iniziali opzionali per test/preview. */
  readonly initialEventsOverride?: readonly SeasonCalendarEvent[];
}

/**
 * Vista principale Calendario Stagionale Dark Cockpit con switch Mese/Settimana/Giorno.
 */
export const SeasonCalendarView: React.FC<SeasonCalendarViewProps> = ({
  viewStateOverride,
  initialEventsOverride,
}) => {
  const { tier, role, dataSilo } = useTier();
  const { selectedAthleteId, selectedTeamId } = useAthleteContext();

  const schedule = useSeasonSchedule({
    tier,
    role,
    siloPartition: dataSilo,
    activeAthleteId: selectedAthleteId,
    activeTeamId: selectedTeamId,
    initialEvents: initialEventsOverride,
  });

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingEvent, setEditingEvent] = useState<SeasonCalendarEvent | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const privacySummary = useMemo(() => {
    if (tier === TIER_LEVEL_ELITE) {
      return role === 'athlete' || role === 'researcher'
        ? 'Piano Club: calendario collettivo squadra riservato allo staff autorizzato'
        : 'Piano Club: pianificazione Match Day di squadra (MD-4 .. MD+1)';
    }
    if (tier === TIER_LEVEL_PRO) {
      return 'Piano Professionista: agenda 1:1 con prevenzione collisioni slot e privacy clienti';
    }
    return 'Piano Base: agenda personale sincronizzata con la scheda giornaliera';
  }, [role, tier]);

  const resolvedState: ViewStateStatus =
    viewStateOverride ?? (schedule.visibleEvents.length === 0 ? 'empty' : 'populated');

  const handleOpenCreate = (): void => {
    schedule.clearError();
    setEditingEvent(null);
    setIsModalOpen(true);
  };

  const handleOpenReschedule = (ev: SeasonCalendarEvent): void => {
    schedule.clearError();
    setEditingEvent(ev);
    setIsModalOpen(true);
  };

  const handleModalSubmit = async (
    input: ScheduleEventInput,
    editingId?: string
  ): Promise<void> => {
    const result = editingId
      ? await schedule.rescheduleEvent(editingId, input)
      : await schedule.scheduleEvent(input);
    if (result) {
      setIsModalOpen(false);
      setEditingEvent(null);
      setStatusMessage(
        editingId
          ? `Seduta "${result.title}" riallocata al ${result.dateIso} (${result.startTime}).`
          : `Seduta "${result.title}" pianificata per il ${result.dateIso} (${result.startTime}).`
      );
    }
  };

  const handleDeleteEvent = async (ev: SeasonCalendarEvent): Promise<void> => {
    await schedule.deleteEvent(ev.id);
    setStatusMessage(`Seduta "${ev.title}" rimossa dal calendario.`);
  };

  /**
   * Sposta la data ancora indietro o avanti in base alla vista attiva (1 mese, 7 giorni o 1 giorno).
   * @param direction - `-1` per periodo precedente, `1` per successivo
   */
  const handleStepNavigation = (direction: -1 | 1): void => {
    if (schedule.viewMode === 'month') {
      schedule.shiftAnchorMonths(direction * MONTH_STEP_COUNT);
      return;
    }
    const stepDays = schedule.viewMode === 'day' ? DAY_STEP_COUNT : WEEK_STEP_DAYS;
    schedule.shiftAnchorDays(direction * stepDays);
  };

  const monthGridDays = useMemo(
    () => (schedule.viewMode === 'month' ? buildMonthGridDays(schedule.anchorDateIso) : []),
    [schedule.anchorDateIso, schedule.viewMode]
  );

  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, SeasonCalendarEvent[]>();
    for (const ev of schedule.visibleEvents) {
      const bucket = grouped.get(ev.dateIso);
      if (bucket) {
        bucket.push(ev);
      } else {
        grouped.set(ev.dateIso, [ev]);
      }
    }
    return grouped;
  }, [schedule.visibleEvents]);

  const activeRangeLabel =
    schedule.viewMode === 'month'
      ? formatMonthHeading(schedule.anchorDateIso)
      : schedule.anchorDateIso;

  return (
    <div
      style={{
        width: '100%',
        maxWidth: `${CALENDAR_MAX_WIDTH_PX}px`,
        margin: '0 auto',
        padding: CALENDAR_PADDING_CSS,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      {/* Header Calendario & Controlli Fuso Orario */}
      <header
        style={{
          padding: '1rem 1.15rem',
          borderRadius: '16px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
        }}
      >
        <div>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: ACCENT_CYAN }}>
            CALENDARIO & PIANIFICAZIONE STAGIONALE | {schedule.timezone}
          </span>
          <h1 style={{ margin: '0.2rem 0 0', fontSize: '1.25rem', color: TEXT_PRIMARY_CONTRAST }}>
            Microcicli, Match Day & Prenotazioni 1:1
          </h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: TEXT_SECONDARY_CONTRAST }}>
            {privacySummary}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 1.1rem',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: ACCENT_INDIGO,
            color: TEXT_PRIMARY_CONTRAST,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Pianifica Sessione
        </button>
      </header>

      {/* Toolbar Vista (Mese/Settimana/Giorno), Navigazione Date & Timezone */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.85rem',
          borderRadius: '14px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        }}
      >
        <div role="group" aria-label="Modalità vista calendario" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          {VIEW_MODE_OPTIONS.map((opt) => {
            const active = schedule.viewMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => schedule.setViewMode(opt.id)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 0.85rem',
                  borderRadius: '8px',
                  border: `1px solid ${active ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: active ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => handleStepNavigation(-1)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              cursor: 'pointer',
            }}
          >
            Precedente
          </button>
          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            {activeRangeLabel}
          </span>
          <button
            type="button"
            onClick={() => handleStepNavigation(1)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              cursor: 'pointer',
            }}
          >
            Successivo
          </button>

          <select
            value={schedule.timezone}
            aria-label="Seleziona fuso orario calendario"
            onChange={(event) => schedule.setTimezone(event.target.value as CalendarTimezone)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.75rem',
              borderRadius: '8px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
            }}
          >
            {SUPPORTED_CALENDAR_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                Fuso: {tz}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Feedback salvataggi / riallocazioni / rimozioni */}
      {statusMessage && (
        <div
          role="status"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: SUCCESS_SURFACE_BG,
            border: `1px solid ${SUCCESS_BORDER_COLOR}`,
            color: SUCCESS_TEXT_SAFE,
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          {statusMessage}
        </div>
      )}

      {/* Griglia Mensile (visibile solo in modalità Mese) */}
      {schedule.viewMode === 'month' && (
        <section
          aria-label={`Calendario mensile ${activeRangeLabel}`}
          style={{
            padding: '0.85rem',
            borderRadius: '14px',
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            overflowX: 'auto',
          }}
        >
          <div
            role="grid"
            aria-label={`Giorni di ${activeRangeLabel}`}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: '0.35rem',
              minWidth: `${MONTH_GRID_MIN_WIDTH_PX}px`,
            }}
          >
            {ITALIAN_WEEKDAYS_SHORT.map((weekday) => (
              <div
                key={weekday}
                role="columnheader"
                style={{
                  textAlign: 'center',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: TEXT_MUTED_SAFE,
                  padding: '0.25rem 0',
                  textTransform: 'uppercase',
                }}
              >
                {weekday}
              </div>
            ))}
            {monthGridDays.map((cell) => {
              const dayEvents = eventsByDate.get(cell.dateIso) ?? [];
              const isSelected = cell.dateIso === schedule.anchorDateIso;
              const overflowCount = Math.max(0, dayEvents.length - MONTH_CELL_MAX_PREVIEW_EVENTS);

              return (
                <button
                  key={cell.dateIso}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${cell.dateIso}: ${dayEvents.length} eventi`}
                  onClick={() => schedule.setAnchorDateIso(cell.dateIso)}
                  style={{
                    minHeight: '72px',
                    padding: '0.4rem',
                    borderRadius: '10px',
                    border: `1px solid ${
                      isSelected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE
                    }`,
                    backgroundColor: isSelected
                      ? 'rgba(56, 189, 248, 0.14)'
                      : cell.isCurrentMonth
                      ? SURFACE_SUBTLE_BG
                      : SURFACE_DARK_BG,
                    color: cell.isCurrentMonth ? TEXT_PRIMARY_CONTRAST : TEXT_MUTED_SAFE,
                    opacity: cell.isCurrentMonth ? 1 : 0.6,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '0.25rem',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    {cell.dayNumber}
                  </span>
                  {dayEvents.slice(0, MONTH_CELL_MAX_PREVIEW_EVENTS).map((ev) => (
                    <span
                      key={ev.id}
                      style={{
                        width: '100%',
                        fontSize: '0.68rem',
                        fontWeight: 600,
                        color: ACCENT_CYAN,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {ev.startTime} {ev.title}
                    </span>
                  ))}
                  {overflowCount > 0 && (
                    <span style={{ fontSize: '0.65rem', color: TEXT_SECONDARY_CONTRAST }}>
                      +{overflowCount} altri
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Elenco Eventi nella Finestra Attiva */}
      <ViewStateContainer
        state={resolvedState}
        emptyProps={{
          title: 'Nessun evento pianificato in questa finestra',
          description:
            'Usa Pianifica Sessione per inserire allenamenti, Match Day, test atletici o slot 1:1.',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(290px, 100%), 1fr))',
            gap: '0.85rem',
          }}
        >
          {schedule.visibleEvents.map((ev) => (
            <article
              key={ev.id}
              style={{
                padding: '1rem',
                borderRadius: '14px',
                backgroundColor: SURFACE_CARD_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <MatchDayEventBadge category={ev.category} matchDayCode={ev.matchDayCode} />
                <span style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>
                  {ev.durationMin} min
                </span>
              </div>

              <h2 style={{ margin: 0, fontSize: '0.98rem', color: TEXT_PRIMARY_CONTRAST }}>
                {ev.title}
              </h2>

              <div style={{ fontSize: '0.8rem', color: ACCENT_CYAN, fontWeight: 600 }}>
                {formatEventTimeInZone(ev.dateIso, ev.startTime, schedule.timezone)}
              </div>

              {ev.notes && (
                <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
                  {ev.notes}
                </p>
              )}

              {!ev.isMaskedPrivacySlot && (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto', flexWrap: 'wrap' }}>
                  {ev.category !== 'match' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== 'undefined') {
                          window.location.hash = `#workout-player?title=${encodeURIComponent(ev.title)}`;
                        }
                      }}
                      style={{
                        flex: '1 1 130px',
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0 0.75rem',
                        borderRadius: '8px',
                        border: 'none',
                        backgroundColor: ACCENT_INDIGO,
                        color: TEXT_PRIMARY_CONTRAST,
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Avvia nel Player
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenReschedule(ev)}
                    style={{
                      flex: '1 1 130px',
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      backgroundColor: SURFACE_SUBTLE_BG,
                      color: TEXT_PRIMARY_CONTRAST,
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Rialloca Orario
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleDeleteEvent(ev);
                    }}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      backgroundColor: 'transparent',
                      color: TEXT_MUTED_SAFE,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    Rimuovi
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      </ViewStateContainer>

      <ScheduleSessionModal
        isOpen={isModalOpen}
        initialEvent={editingEvent}
        defaultDateIso={schedule.anchorDateIso}
        defaultTimezone={schedule.timezone}
        isSaving={schedule.isSaving}
        errorMessage={schedule.errorMessage}
        onSubmit={handleModalSubmit}
        onClose={() => {
          setIsModalOpen(false);
          setEditingEvent(null);
          schedule.clearError();
        }}
      />
    </div>
  );
};
