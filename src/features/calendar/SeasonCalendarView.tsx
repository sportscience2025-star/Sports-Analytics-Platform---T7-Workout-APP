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
  formatEventTimeInZone,
  useSeasonSchedule,
  type CalendarTimezone,
  type CalendarViewMode,
  type ScheduleEventInput,
  type SeasonCalendarEvent,
} from './useSeasonSchedule';

export const CALENDAR_MAX_WIDTH_PX = 1280;
export const CALENDAR_PADDING_CSS = '1.25rem';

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

  const stepDays = schedule.viewMode === 'day' ? 1 : 7;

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
            onClick={() => schedule.shiftAnchorDays(-stepDays)}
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
            {schedule.anchorDateIso}
          </span>
          <button
            type="button"
            onClick={() => schedule.shiftAnchorDays(stepDays)}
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
