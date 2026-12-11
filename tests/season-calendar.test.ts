/**
 * tests/season-calendar.test.ts
 * Suite unitaria rigorosa per TASK-016 (Calendario & Pianificazione Stagionale):
 * - Prevenzione collisioni slot 1:1 Tier 2 (`hasTimeSlotCollision`)
 * - Privacy cross-cliente Tier 2 (`MASKED_CLIENT_SLOT_TITLE`) e visibilita staff-only Tier 3 (`team_elite`)
 * - Riuso `DEMO_MICROCYCLE_SLOTS` + `DEMO_DAILY_WORKOUTS`, fuso orario `Europe/Rome` / `UTC`
 * - Sincronizzazione sessione in `STORE_WORKOUT_SESSIONS` tramite `indexedDBService`
 * - Routing `#calendario` / `#calendar`, assenza totale di `draggable=` e smoke test SSR
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SILO1_PRO, SILO2_CLUB_BUNKER } from '../src/types/tier';
import { DEMO_DAILY_WORKOUTS, DEMO_MICROCYCLE_SLOTS } from '../src/features/home/home-mock-data';
import { STORE_WORKOUT_SESSIONS } from '../src/services/storage/constants';
import { indexedDBService } from '../src/services/storage/indexeddb';
import { AthleteProvider, TierProvider } from '../src/context';
import {
  buildCalendarEventsFromMicrocycle,
  CALENDAR_UPDATED_EVENT,
  DEFAULT_CALENDAR_TIMEZONE,
  emitCalendarUpdatedEvent,
  FALLBACK_CALENDAR_TIMEZONE,
  filterVisibleCalendarEvents,
  formatEventTimeInZone,
  hasTimeSlotCollision,
  MASKED_CLIENT_SLOT_TITLE,
  MatchDayEventBadge,
  sanitizeScheduleDurationMin,
  ScheduleSessionModal,
  SeasonCalendarView,
  type SeasonCalendarEvent,
  toWorkoutSessionRecord,
} from '../src/features/calendar';
import { isCalendarHash } from '../src/App';

async function main(): Promise<void> {
  // 1. Riuso MicrocycleDaySlot + DailyWorkoutPlan & Fuso orario esplicito
  const seededEvents = buildCalendarEventsFromMicrocycle(
    DEMO_MICROCYCLE_SLOTS,
    DEMO_DAILY_WORKOUTS,
    '2026-12-08',
    SILO1_PRO,
    'tier2'
  );
  assert.strictEqual(seededEvents.length, DEMO_MICROCYCLE_SLOTS.length + 1);
  assert.strictEqual(
    formatEventTimeInZone('2026-12-08', '10:00', DEFAULT_CALENDAR_TIMEZONE),
    '2026-12-08 10:00 (Europe/Rome)'
  );
  assert.strictEqual(
    formatEventTimeInZone('2026-12-08', '10:00', FALLBACK_CALENDAR_TIMEZONE),
    '2026-12-08 10:00 (UTC)'
  );

  // 2. Prevenzione collisioni orarie Tier 2 1:1
  const existingSlot: SeasonCalendarEvent = {
    id: 'cal_slot_1',
    title: 'Seduta Forza — Atleta A',
    category: 'training',
    matchDayCode: 'MD-3',
    dateIso: '2026-12-08',
    startTime: '10:00',
    durationMin: 60,
    timezone: 'Europe/Rome',
    scope: 'client_1to1',
    athleteId: 'ath_01',
    siloPartition: SILO1_PRO,
    notes: 'Test forza VBT',
  };
  const overlap = hasTimeSlotCollision(
    { dateIso: '2026-12-08', startTime: '10:30', durationMin: 45 },
    [existingSlot]
  );
  assert.strictEqual(overlap?.id, 'cal_slot_1');

  const noOverlap = hasTimeSlotCollision(
    { dateIso: '2026-12-08', startTime: '11:00', durationMin: 60 },
    [existingSlot]
  );
  assert.strictEqual(noOverlap, null);

  // La riallocazione sullo stesso event ID non collide con se stessa
  const sameIdMove = hasTimeSlotCollision(
    { id: 'cal_slot_1', dateIso: '2026-12-08', startTime: '10:15', durationMin: 60 },
    [existingSlot]
  );
  assert.strictEqual(sameIdMove, null);

  // 3. Privacy cross-cliente Tier 2 & Visibilita Staff-only Tier 3
  const otherClientSlot: SeasonCalendarEvent = {
    ...existingSlot,
    id: 'cal_slot_2',
    title: 'Seduta Privata — Atleta B',
    athleteId: 'ath_02',
    startTime: '12:00',
    notes: 'Dettagli riservati Atleta B',
  };

  const tier2ViewForAth01 = filterVisibleCalendarEvents([existingSlot, otherClientSlot], {
    tier: 'tier2',
    role: 'sc_coach',
    activeAthleteId: 'ath_01',
  });
  assert.strictEqual(tier2ViewForAth01.length, 2);
  assert.strictEqual(tier2ViewForAth01[0].title, 'Seduta Forza — Atleta A');
  assert.strictEqual(tier2ViewForAth01[1].title, MASKED_CLIENT_SLOT_TITLE);
  assert.strictEqual(tier2ViewForAth01[1].notes, undefined);
  assert.strictEqual(tier2ViewForAth01[1].isMaskedPrivacySlot, true);

  const teamEvent: SeasonCalendarEvent = {
    ...existingSlot,
    id: 'cal_team_md',
    title: 'Match Day Ufficiale Serie A',
    category: 'match',
    matchDayCode: 'MD',
    scope: 'team_elite',
    siloPartition: SILO2_CLUB_BUNKER,
  };
  const tier3CoachView = filterVisibleCalendarEvents([teamEvent], {
    tier: 'tier3',
    role: 'head_coach',
    activeAthleteId: 'ath_01',
  });
  assert.strictEqual(tier3CoachView.length, 1);

  const tier3ResearcherView = filterVisibleCalendarEvents([teamEvent], {
    tier: 'tier3',
    role: 'researcher',
    activeAthleteId: 'ath_01',
  });
  assert.strictEqual(tier3ResearcherView.length, 0);

  // 4. Sincronizzazione con STORE_WORKOUT_SESSIONS (IndexedDBService)
  const sessionRecord = toWorkoutSessionRecord(
    teamEvent,
    'ath_01',
    SILO2_CLUB_BUNKER,
    'club_milano_01'
  );
  assert.strictEqual(sessionRecord.microcycleDay, 'MD');
  assert.strictEqual(sessionRecord.siloPartition, SILO2_CLUB_BUNKER);
  assert.strictEqual(sessionRecord.clubId, 'club_milano_01');
  await indexedDBService.set(STORE_WORKOUT_SESSIONS, sessionRecord);
  const storedSession = await indexedDBService.get(
    STORE_WORKOUT_SESSIONS,
    sessionRecord.sessionId
  );
  assert.strictEqual(storedSession?.sessionId, sessionRecord.sessionId);

  // 5. Routing hash, assenza HTML5 draggable e Smoke test SSR
  assert.strictEqual(isCalendarHash('#calendario'), true);
  assert.strictEqual(isCalendarHash('#calendar'), true);
  assert.strictEqual(isCalendarHash('#comunicazioni'), false);

  const badgeHtml = renderToStaticMarkup(
    React.createElement(MatchDayEventBadge, { category: 'match', matchDayCode: 'MD' })
  );
  assert.ok(badgeHtml.includes('[MD]'));
  assert.ok(badgeHtml.includes('Match Ufficiale'));

  const modalHtml = renderToStaticMarkup(
    React.createElement(ScheduleSessionModal, {
      isOpen: true,
      initialEvent: existingSlot,
      defaultDateIso: '2026-12-08',
      defaultTimezone: 'Europe/Rome',
      onSubmit: async () => {},
      onClose: () => {},
    })
  );
  assert.ok(modalHtml.includes('role="dialog"'));
  assert.ok(modalHtml.includes('Rialloca Data / Orario Seduta'));
  assert.ok(!modalHtml.includes('draggable='));

  const viewHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        simulatorEnabled: true,
        defaultTier: 'tier3',
        defaultRole: 'head_coach',
        defaultClinicalLicense: false,
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: false },
        React.createElement(SeasonCalendarView, {
          initialEventsOverride: [teamEvent, existingSlot],
        })
      )
    )
  );
  assert.ok(viewHtml.includes('Match Day Ufficiale Serie A'));
  assert.ok(viewHtml.includes('Europe/Rome'));
  assert.ok(viewHtml.includes('Rialloca Orario'));
  assert.ok(viewHtml.includes('Avvia nel Player'));
  assert.ok(viewHtml.includes('minmax(min(290px, 100%), 1fr)'));
  assert.ok(!viewHtml.includes('draggable='));

  // 6. Sanitizzazione durationMin (anti-NaN) & costante CALENDAR_UPDATED_EVENT
  assert.strictEqual(CALENDAR_UPDATED_EVENT, 't7:season-calendar-updated');
  assert.strictEqual(sanitizeScheduleDurationMin(Number.NaN), 60);
  assert.strictEqual(sanitizeScheduleDurationMin(5), 15);
  assert.strictEqual(sanitizeScheduleDurationMin(999), 240);
  assert.strictEqual(sanitizeScheduleDurationMin(90), 90);
  emitCalendarUpdatedEvent({ athleteId: 'ath_01', siloPartition: SILO1_PRO }, [existingSlot]);

  console.log('season-calendar.test.ts: ALL ASSERTIONS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
