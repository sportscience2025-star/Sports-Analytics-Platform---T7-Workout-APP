/**
 * src/features/calendar/useSeasonSchedule.ts
 * Hook React e helper puri per TASK-016 (Calendario & Pianificazione Stagionale):
 * - Riusa tipi condivisi `MicrocycleDaySlot` / `DailyWorkoutPlan` da `src/features/home/home-mock-data.ts`
 * - Fuso orario esplicito `Europe/Rome` / `UTC`
 * - Tier 3 (`team_elite`): visibile solo a staff autorizzato (esclusi `athlete` e `researcher`)
 * - Tier 2 (`client_1to1`): prevenzione collisioni slot e mascheramento privacy cross-cliente
 * - Sincronizzazione con `AthleteScopedStorage` e `STORE_WORKOUT_SESSIONS` via `indexedDBService`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import {
  DEMO_DAILY_WORKOUTS,
  DEMO_MICROCYCLE_SLOTS,
  type DailyWorkoutPlan,
  type MicrocycleDaySlot,
  type MicrocycleSessionCategory,
} from '../home/home-mock-data';
import { STORE_WORKOUT_SESSIONS, SYNC_STATE_PENDING } from '../../services/storage/constants';
import { indexedDBService } from '../../services/storage/indexeddb';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import type { WorkoutSessionRecord } from '../../services/storage/types';
import { generateUuidV4 } from '../../services/api/engine-adapter';
import type { CalendarEventCategory, MatchDayCode } from './MatchDayEventBadge';

// ============================================================================
// COSTANTI TEMPORALI, PRIVACY TIER & STORAGE (REGOLA 02)
// ============================================================================

export const DEFAULT_CALENDAR_TIMEZONE = 'Europe/Rome' as const;
export const FALLBACK_CALENDAR_TIMEZONE = 'UTC' as const;

export const SUPPORTED_CALENDAR_TIMEZONES = Object.freeze([
  DEFAULT_CALENDAR_TIMEZONE,
  FALLBACK_CALENDAR_TIMEZONE,
] as const);

export const CALENDAR_STORAGE_KEY = 'season_calendar_events_v1';
export const CALENDAR_UPDATED_EVENT = 't7:season-calendar-updated';
export const DEFAULT_CALENDAR_CLUB_ID = 'club_bunker_default';
export const MASKED_CLIENT_SLOT_TITLE = 'Slot Occupato (Privacy Tier 2)';

/** Payload evento CustomEvent emesso al salvataggio, aggiornamento o rimozione di eventi in calendario. */
export interface CalendarUpdatedEventDetail {
  readonly athleteId: string;
  readonly siloPartition: DataSiloPartition;
  readonly events: readonly SeasonCalendarEvent[];
}

/**
 * Emette `CALENDAR_UPDATED_EVENT` su `window` quando disponibile, notificando Control Room e widget correlati.
 * @param scopeKey - Scope atleta/partizione Silo corrente
 * @param events - Lista aggiornata degli eventi persistiti
 */
export function emitCalendarUpdatedEvent(
  scopeKey: { readonly athleteId: string; readonly siloPartition: DataSiloPartition },
  events: readonly SeasonCalendarEvent[]
): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent<CalendarUpdatedEventDetail>(CALENDAR_UPDATED_EVENT, {
        detail: {
          athleteId: scopeKey.athleteId,
          siloPartition: scopeKey.siloPartition,
          events,
        },
      })
    );
  }
}

const DEFAULT_ANCHOR_DATE_ISO = '2026-12-08';
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MINUTES_PER_HOUR = 60;
const DAYS_IN_WEEK = 7;

export type CalendarViewMode = 'month' | 'week' | 'day';
export type CalendarTimezone = (typeof SUPPORTED_CALENDAR_TIMEZONES)[number];
export type CalendarEventScope = 'personal' | 'client_1to1' | 'team_elite';

/** Evento pianificato nel calendario stagionale T7 */
export interface SeasonCalendarEvent {
  readonly id: string;
  readonly title: string;
  readonly category: CalendarEventCategory;
  readonly matchDayCode: MatchDayCode;
  readonly dateIso: string; // YYYY-MM-DD
  readonly startTime: string; // HH:MM
  readonly durationMin: number;
  readonly timezone: CalendarTimezone;
  readonly scope: CalendarEventScope;
  readonly athleteId?: string;
  readonly teamId?: string;
  readonly siloPartition: DataSiloPartition;
  readonly notes?: string;
  readonly isMaskedPrivacySlot?: boolean;
  readonly syncedSessionId?: string;
}

/** Input per creazione o riallocazione accessibile di una sessione in calendario */
export interface ScheduleEventInput {
  readonly title: string;
  readonly category: CalendarEventCategory;
  readonly matchDayCode: MatchDayCode;
  readonly dateIso: string;
  readonly startTime: string;
  readonly durationMin: number;
  readonly timezone: CalendarTimezone;
  readonly notes?: string;
}

export interface UseSeasonScheduleOptions {
  readonly tier: TierLevel;
  readonly role: UserRole;
  readonly siloPartition: DataSiloPartition;
  readonly activeAthleteId: string | null;
  readonly activeTeamId?: string | null;
  readonly initialDateIso?: string;
  readonly initialEvents?: readonly SeasonCalendarEvent[];
}

export interface UseSeasonScheduleReturn {
  readonly viewMode: CalendarViewMode;
  readonly anchorDateIso: string;
  readonly timezone: CalendarTimezone;
  readonly visibleEvents: readonly SeasonCalendarEvent[];
  readonly allEvents: readonly SeasonCalendarEvent[];
  readonly isSaving: boolean;
  readonly errorMessage: string | null;
  readonly setViewMode: (mode: CalendarViewMode) => void;
  readonly setAnchorDateIso: (dateIso: string) => void;
  readonly shiftAnchorDays: (deltaDays: number) => void;
  readonly setTimezone: (tz: CalendarTimezone) => void;
  readonly scheduleEvent: (input: ScheduleEventInput) => Promise<SeasonCalendarEvent | null>;
  readonly rescheduleEvent: (
    eventId: string,
    input: ScheduleEventInput
  ) => Promise<SeasonCalendarEvent | null>;
  readonly deleteEvent: (eventId: string) => Promise<void>;
  readonly clearError: () => void;
}

// ============================================================================
// HELPER PURI DI CONVERSIONE, COLLISIONI, PRIVACY & SYNC STORE_WORKOUT_SESSIONS
// ============================================================================

/**
 * Converte un orario `HH:MM` in minuti trascorsi dalle 00:00.
 */
export function parseTimeToMinutes(hhmm: string): number | null {
  const match = TIME_HHMM_REGEX.exec(hhmm.trim());
  if (!match) {
    return null;
  }
  return Number(match[1]) * MINUTES_PER_HOUR + Number(match[2]);
}

/**
 * Aggiunge N giorni a una data `YYYY-MM-DD` in UTC senza drift di fuso orario.
 */
export function addDaysToIsoDate(dateIso: string, deltaDays: number): string {
  const parsed = new Date(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return DEFAULT_ANCHOR_DATE_ISO;
  }
  parsed.setUTCDate(parsed.getUTCDate() + deltaDays);
  return parsed.toISOString().slice(0, 10);
}

/**
 * Rileva eventuali collisioni di fascia oraria sullo stesso giorno (prevenzione doppie prenotazioni 1:1 Tier 2).
 */
export function hasTimeSlotCollision(
  candidate: {
    readonly id?: string;
    readonly dateIso: string;
    readonly startTime: string;
    readonly durationMin: number;
  },
  existing: readonly SeasonCalendarEvent[]
): SeasonCalendarEvent | null {
  const candStart = parseTimeToMinutes(candidate.startTime);
  if (candStart === null || !Number.isFinite(candidate.durationMin) || candidate.durationMin <= 0) {
    return null;
  }
  const candEnd = candStart + candidate.durationMin;

  for (const ev of existing) {
    if (candidate.id && ev.id === candidate.id) {
      continue;
    }
    if (ev.dateIso !== candidate.dateIso) {
      continue;
    }
    const evStart = parseTimeToMinutes(ev.startTime);
    if (evStart === null) {
      continue;
    }
    const evEnd = evStart + ev.durationMin;
    if (candStart < evEnd && candEnd > evStart) {
      return ev;
    }
  }
  return null;
}

function mapSessionTypeToCategory(sessionType: MicrocycleSessionCategory): CalendarEventCategory {
  switch (sessionType) {
    case 'Match':
      return 'match';
    case 'Test':
      return 'test';
    case 'Recovery':
      return 'recovery';
    default:
      return 'training';
  }
}

function normalizeMatchDayCode(dayTag: string): MatchDayCode {
  const clean = dayTag.trim().toUpperCase();
  if (
    clean === 'MD' ||
    clean === 'MD-4' ||
    clean === 'MD-3' ||
    clean === 'MD-2' ||
    clean === 'MD-1' ||
    clean === 'MD+1' ||
    clean === 'MD+2'
  ) {
    return clean;
  }
  return 'CUSTOM';
}

/**
 * Costruisce il piano stagionale iniziale riusando `MicrocycleDaySlot` e `DailyWorkoutPlan` (`TASK-010`).
 */
export function buildCalendarEventsFromMicrocycle(
  slots: readonly MicrocycleDaySlot[],
  workouts: readonly DailyWorkoutPlan[],
  referenceDateIso: string,
  siloPartition: DataSiloPartition,
  tier: TierLevel
): readonly SeasonCalendarEvent[] {
  const scope: CalendarEventScope =
    tier === TIER_LEVEL_ELITE
      ? 'team_elite'
      : tier === TIER_LEVEL_PRO
      ? 'client_1to1'
      : 'personal';

  const events: SeasonCalendarEvent[] = slots.map((slot, index) => {
    const startHour = 9 + (index % 3) * 2;
    const startTime = `${String(startHour).padStart(2, '0')}:00`;
    return {
      id: `cal_${slot.id}`,
      title: `${slot.sessionType} — ${slot.loadFocus}`,
      category: mapSessionTypeToCategory(slot.sessionType),
      matchDayCode: normalizeMatchDayCode(slot.dayTag),
      dateIso: addDaysToIsoDate(referenceDateIso, index),
      startTime,
      durationMin: slot.sessionType === 'Match' ? 110 : 75,
      timezone: DEFAULT_CALENDAR_TIMEZONE,
      scope,
      teamId: slot.teamId,
      athleteId: index % 2 === 0 ? 'ath_01' : 'ath_02',
      siloPartition,
      notes: slot.eventNote,
    };
  });

  if (workouts.length > 0) {
    const firstWorkout = workouts[0];
    events.push({
      id: `cal_daily_${firstWorkout.id}`,
      title: firstWorkout.title,
      category: 'training',
      matchDayCode: 'MD-3',
      dateIso: referenceDateIso,
      startTime: '15:30',
      durationMin: firstWorkout.estimatedDurationMin,
      timezone: DEFAULT_CALENDAR_TIMEZONE,
      scope,
      athleteId: firstWorkout.athleteId,
      teamId: firstWorkout.teamId,
      siloPartition,
      notes: `Control Room Daily Workout (${firstWorkout.focus})`,
    });
  }

  return events;
}

/**
 * Filtra e protegge gli eventi per Tier e Ruolo:
 * - Tier 3 (`team_elite`): visibile solo allo staff tecnico/sanitario/admin Tier 3 (esclusi `athlete` e `researcher`)
 * - Tier 2 (`client_1to1`): maschera nomi e note degli appuntamenti di altri clienti per privacy cross-cliente
 * - Tier 1 (`personal`): mostra esclusivamente la pianificazione individuale.
 */
export function filterVisibleCalendarEvents(
  events: readonly SeasonCalendarEvent[],
  params: {
    readonly tier: TierLevel;
    readonly role: UserRole;
    readonly activeAthleteId: string | null;
  }
): readonly SeasonCalendarEvent[] {
  const isTier3Staff =
    params.tier === TIER_LEVEL_ELITE &&
    params.role !== 'athlete' &&
    params.role !== 'researcher';

  const result: SeasonCalendarEvent[] = [];
  for (const ev of events) {
    if (ev.scope === 'team_elite') {
      if (!isTier3Staff && params.tier === TIER_LEVEL_ELITE) {
        continue;
      }
      result.push(ev);
      continue;
    }

    if (ev.scope === 'client_1to1' && params.tier === TIER_LEVEL_PRO) {
      if (
        params.activeAthleteId &&
        ev.athleteId &&
        ev.athleteId !== params.activeAthleteId
      ) {
        result.push({
          ...ev,
          title: MASKED_CLIENT_SLOT_TITLE,
          notes: undefined,
          isMaskedPrivacySlot: true,
        });
        continue;
      }
      result.push(ev);
      continue;
    }

    if (params.tier === TIER_LEVEL_CONSUMER && params.activeAthleteId && ev.athleteId && ev.athleteId !== params.activeAthleteId) {
      continue;
    }

    result.push(ev);
  }
  return result;
}

/**
 * Formatta data, orario e fuso orario esplicito (`Europe/Rome` o `UTC`).
 */
export function formatEventTimeInZone(
  dateIso: string,
  startTime: string,
  timezone: CalendarTimezone
): string {
  return `${dateIso} ${startTime} (${timezone})`;
}

/**
 * Converte un evento di calendario in `WorkoutSessionRecord` persistibile in `STORE_WORKOUT_SESSIONS`.
 */
export function toWorkoutSessionRecord(
  event: SeasonCalendarEvent,
  athleteId: string,
  siloPartition: DataSiloPartition,
  clubId?: string
): WorkoutSessionRecord {
  const nowIso = new Date().toISOString();
  const startedAt = `${event.dateIso}T${event.startTime}:00Z`;
  return {
    sessionId: event.syncedSessionId ?? `sess_${event.id}`,
    athleteId: event.athleteId || athleteId || 'default',
    microcycleDay: event.matchDayCode !== 'CUSTOM' ? event.matchDayCode : undefined,
    startedAt,
    status: 'paused',
    sets: [],
    totalVolumeKg: 0,
    notes: event.notes ?? event.title,
    syncState: SYNC_STATE_PENDING,
    siloPartition,
    ...(siloPartition === SILO2_CLUB_BUNKER
      ? { clubId: clubId || DEFAULT_CALENDAR_CLUB_ID }
      : {}),
    updatedAt: nowIso,
  };
}

/**
 * Determina se una data `YYYY-MM-DD` rientra nella finestra della vista attiva (`month`, `week`, `day`).
 */
export function isDateInCalendarWindow(
  dateIso: string,
  anchorDateIso: string,
  viewMode: CalendarViewMode
): boolean {
  if (viewMode === 'day') {
    return dateIso === anchorDateIso;
  }
  if (viewMode === 'week') {
    const start = anchorDateIso;
    const end = addDaysToIsoDate(anchorDateIso, DAYS_IN_WEEK - 1);
    return dateIso >= start && dateIso <= end;
  }
  return dateIso.slice(0, 7) === anchorDateIso.slice(0, 7);
}

/**
 * Hook orchestratore del calendario stagionale multi-tier (`TASK-016`).
 */
export function useSeasonSchedule(
  options: UseSeasonScheduleOptions
): UseSeasonScheduleReturn {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDateIso, setAnchorDateIso] = useState<string>(
    options.initialDateIso ?? DEFAULT_ANCHOR_DATE_ISO
  );
  const [timezone, setTimezone] = useState<CalendarTimezone>(DEFAULT_CALENDAR_TIMEZONE);
  const [events, setEvents] = useState<readonly SeasonCalendarEvent[]>(
    () =>
      options.initialEvents ??
      buildCalendarEventsFromMicrocycle(
        DEMO_MICROCYCLE_SLOTS,
        DEMO_DAILY_WORKOUTS,
        options.initialDateIso ?? DEFAULT_ANCHOR_DATE_ISO,
        options.siloPartition,
        options.tier
      )
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scopeKey = useMemo(
    () => ({
      athleteId: options.activeAthleteId ?? 'default',
      siloPartition: options.siloPartition,
    }),
    [options.activeAthleteId, options.siloPartition]
  );

  // Ripristina eventuali eventi salvati in IndexedDB per lo scope corrente o ripristina il seed isolato
  useEffect(() => {
    let cancelled = false;
    void athleteScopedStorage
      .getScopedValue<readonly SeasonCalendarEvent[]>(scopeKey, CALENDAR_STORAGE_KEY)
      .then((stored) => {
        if (cancelled) {
          return;
        }
        if (Array.isArray(stored) && stored.length > 0) {
          setEvents(stored);
        } else {
          setEvents(
            options.initialEvents ??
              buildCalendarEventsFromMicrocycle(
                DEMO_MICROCYCLE_SLOTS,
                DEMO_DAILY_WORKOUTS,
                options.initialDateIso ?? DEFAULT_ANCHOR_DATE_ISO,
                options.siloPartition,
                options.tier
              )
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scopeKey, options.initialDateIso, options.initialEvents, options.siloPartition, options.tier]);

  const visibleEvents = useMemo(() => {
    const filtered = filterVisibleCalendarEvents(events, {
      tier: options.tier,
      role: options.role,
      activeAthleteId: options.activeAthleteId,
    });
    return filtered
      .filter((ev) => isDateInCalendarWindow(ev.dateIso, anchorDateIso, viewMode))
      .slice()
      .sort((a, b) =>
        `${a.dateIso}T${a.startTime}`.localeCompare(`${b.dateIso}T${b.startTime}`)
      );
  }, [anchorDateIso, events, options.activeAthleteId, options.role, options.tier, viewMode]);

  const shiftAnchorDays = useCallback((deltaDays: number): void => {
    setAnchorDateIso((prev) => addDaysToIsoDate(prev, deltaDays));
  }, []);

  const persistAndSyncEvent = useCallback(
    async (
      nextEvents: readonly SeasonCalendarEvent[],
      targetEvent: SeasonCalendarEvent
    ): Promise<void> => {
      await athleteScopedStorage.setScopedValue(scopeKey, CALENDAR_STORAGE_KEY, nextEvents);
      if (targetEvent.category === 'training' || targetEvent.category === 'test') {
        const sessionRecord = toWorkoutSessionRecord(
          targetEvent,
          options.activeAthleteId ?? 'default',
          options.siloPartition,
          options.activeTeamId ?? undefined
        );
        await indexedDBService.set(STORE_WORKOUT_SESSIONS, sessionRecord);
      }
      emitCalendarUpdatedEvent(scopeKey, nextEvents);
    },
    [options.activeAthleteId, options.activeTeamId, options.siloPartition, scopeKey]
  );

  const scheduleEvent = useCallback(
    async (input: ScheduleEventInput): Promise<SeasonCalendarEvent | null> => {
      if (!input.title.trim()) {
        setErrorMessage('Inserire il titolo della sessione o evento.');
        return null;
      }
      if (parseTimeToMinutes(input.startTime) === null) {
        setErrorMessage('Orario non valido (formato atteso HH:MM).');
        return null;
      }

      if (options.tier === TIER_LEVEL_PRO) {
        const collision = hasTimeSlotCollision(
          {
            dateIso: input.dateIso,
            startTime: input.startTime,
            durationMin: input.durationMin,
          },
          events
        );
        if (collision) {
          setErrorMessage(
            `Collisione oraria rilevata il ${collision.dateIso} alle ${collision.startTime} (slot 1:1 gia occupato).`
          );
          return null;
        }
      }

      const scope: CalendarEventScope =
        options.tier === TIER_LEVEL_ELITE
          ? 'team_elite'
          : options.tier === TIER_LEVEL_PRO
          ? 'client_1to1'
          : 'personal';

      const newEvent: SeasonCalendarEvent = {
        id: `cal_${generateUuidV4().slice(0, 8)}`,
        title: input.title.trim(),
        category: input.category,
        matchDayCode: input.matchDayCode,
        dateIso: input.dateIso,
        startTime: input.startTime,
        durationMin: input.durationMin,
        timezone: input.timezone,
        scope,
        athleteId: options.activeAthleteId ?? 'ath_01',
        teamId: options.activeTeamId ?? 'team_pro_01',
        siloPartition: options.siloPartition,
        notes: input.notes?.trim() || undefined,
      };

      setIsSaving(true);
      setErrorMessage(null);
      try {
        const nextEvents = [...events, newEvent];
        await persistAndSyncEvent(nextEvents, newEvent);
        setEvents(nextEvents);
        return newEvent;
      } finally {
        setIsSaving(false);
      }
    },
    [events, options.activeAthleteId, options.activeTeamId, options.siloPartition, options.tier, persistAndSyncEvent]
  );

  const rescheduleEvent = useCallback(
    async (
      eventId: string,
      input: ScheduleEventInput
    ): Promise<SeasonCalendarEvent | null> => {
      const existing = events.find((ev) => ev.id === eventId);
      if (!existing) {
        return null;
      }
      if (options.tier === TIER_LEVEL_PRO) {
        const collision = hasTimeSlotCollision(
          {
            id: eventId,
            dateIso: input.dateIso,
            startTime: input.startTime,
            durationMin: input.durationMin,
          },
          events
        );
        if (collision) {
          setErrorMessage(
            `Impossibile riallocare: collisione con lo slot delle ${collision.startTime} del ${collision.dateIso}.`
          );
          return null;
        }
      }

      const updatedEvent: SeasonCalendarEvent = {
        ...existing,
        title: input.title.trim() || existing.title,
        category: input.category,
        matchDayCode: input.matchDayCode,
        dateIso: input.dateIso,
        startTime: input.startTime,
        durationMin: input.durationMin,
        timezone: input.timezone,
        notes: input.notes?.trim() || undefined,
      };

      setIsSaving(true);
      setErrorMessage(null);
      try {
        const nextEvents = events.map((ev) => (ev.id === eventId ? updatedEvent : ev));
        await persistAndSyncEvent(nextEvents, updatedEvent);
        setEvents(nextEvents);
        return updatedEvent;
      } finally {
        setIsSaving(false);
      }
    },
    [events, options.tier, persistAndSyncEvent]
  );

  const deleteEvent = useCallback(
    async (eventId: string): Promise<void> => {
      const nextEvents = events.filter((ev) => ev.id !== eventId);
      setEvents(nextEvents);
      await athleteScopedStorage.setScopedValue(scopeKey, CALENDAR_STORAGE_KEY, nextEvents);
      emitCalendarUpdatedEvent(scopeKey, nextEvents);
    },
    [events, scopeKey]
  );

  const clearError = useCallback((): void => {
    setErrorMessage(null);
  }, []);

  return {
    viewMode,
    anchorDateIso,
    timezone,
    visibleEvents,
    allEvents: events,
    isSaving,
    errorMessage,
    setViewMode,
    setAnchorDateIso,
    shiftAnchorDays,
    setTimezone,
    scheduleEvent,
    rescheduleEvent,
    deleteEvent,
    clearError,
  };
}
