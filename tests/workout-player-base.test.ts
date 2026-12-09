/**
 * tests/workout-player-base.test.ts
 * Suite di test unitari ed SSR per TASK-020 (Base Workout Player, PR Live Tracking & Card Certificata T7):
 * - Parsing prescrizioni dinamiche e isometriche ('30s', '45s', '1 min') senza NaN
 * - Calcolo tonnellaggio su serie zavorrate, corpo libero (0 kg) e isometriche (0 kg + isometricSecondsTotal)
 * - Rilevamento PR Live (weight_pr, volume_pr, isometric_pr) e non regressione
 * - Persistenza offline ed isolamento multi-atleta su AthleteScopedStorage
 * - Cronometro recuperi epoch-based resiliente al blocco schermo iOS (computeRemainingTimerMs, formatTimerClock)
 * - Generazione Card Certificata T7 ed allowlist anti-leak buildShareableT7Summary per Together Social
 * - Esportazione PDF statica Read-Only in Tier 1 tramite UnifiedExportService
 * - Rendering SSR (renderToStaticMarkup) e verifica routing #workout-player
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  PREBUILT_PROGRAMS,
  filterPrebuiltPrograms,
  resolvePresetForDailyWorkout,
  PrebuiltProgramsCatalog,
} from '../src/features/programming/PrebuiltProgramsCatalog';
import {
  CERTIFIED_CARDS_UPDATED_EVENT,
  parsePrescribedRepsOrDuration,
  computeSetTonnageKg,
  computeSessionMetrics,
  detectPersonalRecords,
  buildCertifiedT7CardFromSession,
  loadAthletePrMap,
  saveAthletePrMap,
  loadCompletedWorkoutSessions,
  saveCompletedWorkoutSession,
  loadCertifiedT7Cards,
  saveCertifiedT7Card,
  loadActiveWorkoutDraft,
  saveActiveWorkoutDraft,
  clearActiveWorkoutDraft,
  type PlayerExerciseEntry,
  type CompletedWorkoutSession,
} from '../src/features/programming/PersonalRecordDetector';
import {
  computeRemainingTimerMs,
  formatTimerClock,
  WorkoutRestTimer,
} from '../src/features/programming/WorkoutRestTimer';
import {
  exportPrebuiltProgramReadOnlyPdf,
  exportSessionSummaryReadOnlyPdf,
} from '../src/features/programming/ReadOnlyPdfExport';
import { CertifiedT7CardModal } from '../src/features/programming/CertifiedT7CardModal';
import {
  WorkoutPlayerView,
  buildInitialExercisesFromPreset,
  buildDefaultFreeWorkoutExercises,
} from '../src/features/programming/WorkoutPlayerView';
import { ProgrammingView } from '../src/features/programming/ProgrammingView';
import { CertifiedT7CardsHistory } from '../src/features/home/CertifiedT7CardsHistory';
import { MicrocycleCalendarWidget } from '../src/features/home/MicrocycleCalendarWidget';
import { buildShareableT7Summary, DEMO_MICROCYCLE_SLOTS } from '../src/features/home/home-mock-data';
import { AthleteScopedStorageService } from '../src/services/storage/athlete-scoped-storage';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage';
import { UnifiedExportService } from '../src/services/export/UnifiedExportService';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { isWorkoutPlayerHash } from '../src/App';

async function main(): Promise<void> {
  // 1. Parsing prescrizioni reps vs isometriche ('30s', '1 min') senza NaN
  const weightedTarget = parsePrescribedRepsOrDuration('8-10', 'Bilanciere');
  assert.strictEqual(weightedTarget.mode, 'weighted');
  assert.strictEqual(weightedTarget.targetReps, 8);
  assert.strictEqual(weightedTarget.targetIsometricSec, 0);

  const isoTarget30 = parsePrescribedRepsOrDuration('30s', 'Corpo Libero');
  assert.strictEqual(isoTarget30.mode, 'isometric');
  assert.strictEqual(isoTarget30.targetReps, 0);
  assert.strictEqual(isoTarget30.targetIsometricSec, 30);

  const isoTargetMin = parsePrescribedRepsOrDuration('1 min', 'Corpo Libero');
  assert.strictEqual(isoTargetMin.mode, 'isometric');
  assert.strictEqual(isoTargetMin.targetIsometricSec, 60);

  // 2. Calcolo tonnellaggio (inclusi isometrici, corpo libero e guardie NaN/negativi)
  assert.strictEqual(
    computeSetTonnageKg({
      setNumber: 1,
      targetRepsLabel: '10',
      actualReps: 10,
      isometricSec: 0,
      loadKg: 60,
      completed: true,
      mode: 'weighted',
    }),
    600
  );

  // Serie isometrica: tonnellaggio = 0, mai NaN
  assert.strictEqual(
    computeSetTonnageKg({
      setNumber: 1,
      targetRepsLabel: '30 s',
      actualReps: 0,
      isometricSec: 30,
      loadKg: 0,
      completed: true,
      mode: 'isometric',
    }),
    0
  );

  // Serie corpo libero senza zavorra o non completata
  assert.strictEqual(
    computeSetTonnageKg({
      setNumber: 1,
      targetRepsLabel: '12',
      actualReps: 12,
      isometricSec: 0,
      loadKg: 0,
      completed: true,
      mode: 'bodyweight',
    }),
    0
  );

  assert.strictEqual(
    computeSetTonnageKg({
      setNumber: 1,
      targetRepsLabel: '10',
      actualReps: Number.NaN,
      isometricSec: 0,
      loadKg: -25,
      completed: true,
      mode: 'weighted',
    }),
    0
  );

  // 3. Metriche aggregate e PR Live Detection
  const sampleExercises: PlayerExerciseEntry[] = [
    {
      exerciseId: 'ch_b01',
      exerciseName: 'Panca Piana Bilanciere',
      primaryMuscle: 'Pettorale Maggiore',
      equipment: 'Bilanciere',
      restSec: 90,
      mode: 'weighted',
      sets: [
        {
          setNumber: 1,
          targetRepsLabel: '8-10',
          actualReps: 10,
          isometricSec: 0,
          loadKg: 60,
          completed: true,
          mode: 'weighted',
        },
        {
          setNumber: 2,
          targetRepsLabel: '8-10',
          actualReps: 8,
          isometricSec: 0,
          loadKg: 65,
          completed: true,
          mode: 'weighted',
        },
      ],
    },
    {
      exerciseId: 'cli_03',
      exerciseName: 'Standard Plank sui gomiti',
      primaryMuscle: 'Core e Addome',
      equipment: 'Corpo Libero',
      restSec: 45,
      mode: 'isometric',
      sets: [
        {
          setNumber: 1,
          targetRepsLabel: '30 s',
          actualReps: 0,
          isometricSec: 40,
          loadKg: 0,
          completed: true,
          mode: 'isometric',
        },
      ],
    },
  ];

  const metrics = computeSessionMetrics(sampleExercises, 1800);
  assert.strictEqual(metrics.totalVolumeKg, 1120);
  assert.strictEqual(metrics.completedSetsCount, 3);
  assert.strictEqual(metrics.completedExercisesCount, 2);
  assert.strictEqual(metrics.isometricSecondsTotal, 40);
  assert.strictEqual(metrics.durationMin, 30);

  const prRes = detectPersonalRecords(
    sampleExercises,
    {
      ch_b01: {
        exerciseId: 'ch_b01',
        exerciseName: 'Panca Piana Bilanciere',
        maxLoadKg: 62.5,
        maxSetVolumeKg: 650,
        maxIsometricSec: 0,
        updatedAt: '2026-12-01T10:00:00Z',
      },
      cli_03: {
        exerciseId: 'cli_03',
        exerciseName: 'Standard Plank sui gomiti',
        maxLoadKg: 0,
        maxSetVolumeKg: 0,
        maxIsometricSec: 30,
        updatedAt: '2026-12-01T10:00:00Z',
      },
    },
    '2026-12-09T12:00:00Z'
  );

  assert.strictEqual(prRes.detectedPrs.length, 2);
  assert.ok(prRes.detectedPrs.some((p) => p.exerciseId === 'ch_b01' && p.kind === 'weight_pr' && p.newValue === 65));
  assert.ok(prRes.detectedPrs.some((p) => p.exerciseId === 'cli_03' && p.kind === 'isometric_pr' && p.newValue === 40));
  assert.strictEqual(prRes.updatedHistory.ch_b01.maxLoadKg, 65);
  assert.strictEqual(prRes.updatedHistory.cli_03.maxIsometricSec, 40);

  // Verifica non regressione quando il carico resta inferiore al PR precedente
  const noNewPr = detectPersonalRecords(sampleExercises, prRes.updatedHistory);
  assert.strictEqual(noNewPr.detectedPrs.length, 0);

  // Verifica rilevamento volume_pr a parita di carico massimo ma con piu ripetizioni
  const volumePrRes = detectPersonalRecords(
    [
      {
        ...sampleExercises[0],
        sets: [
          {
            setNumber: 1,
            targetRepsLabel: '8-10',
            actualReps: 12,
            isometricSec: 0,
            loadKg: 60,
            completed: true,
            mode: 'weighted',
          },
        ],
      },
    ],
    prRes.updatedHistory
  );
  assert.strictEqual(volumePrRes.detectedPrs.length, 1);
  assert.strictEqual(volumePrRes.detectedPrs[0].kind, 'volume_pr');
  assert.strictEqual(volumePrRes.detectedPrs[0].newValue, 720);

  // 4. Isolamento e persistenza offline su AthleteScopedStorage
  const isolatedEngine = new InMemoryStorageEngine();
  const scopedStorage = new AthleteScopedStorageService(isolatedEngine);
  const scopeA = { athleteId: 'ath_tier1_a', siloPartition: 'silo1_consumer' as const };
  const scopeB = { athleteId: 'ath_tier1_b', siloPartition: 'silo1_consumer' as const };

  await saveAthletePrMap(scopeA, prRes.updatedHistory, scopedStorage);
  assert.strictEqual((await loadAthletePrMap(scopeA, scopedStorage)).ch_b01.maxLoadKg, 65);
  assert.deepStrictEqual(await loadAthletePrMap(scopeB, scopedStorage), {});

  const sessionRecord: CompletedWorkoutSession = {
    sessionId: 'sess_t1_1001',
    athleteId: 'ath_tier1_a',
    programId: PREBUILT_PROGRAMS[0].id,
    programTitle: PREBUILT_PROGRAMS[0].title,
    isFreeWorkout: false,
    startedAt: '2026-12-09T11:00:00Z',
    completedAt: '2026-12-09T11:30:00Z',
    durationSec: 1800,
    metrics,
    exercises: sampleExercises,
    detectedPrs: prRes.detectedPrs,
    siloPartition: 'silo1_consumer',
  };

  await saveCompletedWorkoutSession(scopeA, sessionRecord, scopedStorage);
  assert.strictEqual((await loadCompletedWorkoutSessions(scopeA, scopedStorage)).length, 1);
  assert.strictEqual((await loadCompletedWorkoutSessions(scopeB, scopedStorage)).length, 0);

  await saveActiveWorkoutDraft(
    scopeA,
    {
      programId: PREBUILT_PROGRAMS[0].id,
      programTitle: PREBUILT_PROGRAMS[0].title,
      isFreeWorkout: false,
      startedAtEpochMs: 1700000000000,
      exercises: sampleExercises,
    },
    scopedStorage
  );
  assert.ok((await loadActiveWorkoutDraft(scopeA, scopedStorage)) !== null);
  await clearActiveWorkoutDraft(scopeA, scopedStorage);
  assert.strictEqual(await loadActiveWorkoutDraft(scopeA, scopedStorage), null);

  // 5. Card Certificata T7 + Allowlist anti-leak verso Together Social
  const card = buildCertifiedT7CardFromSession({
    session: sessionRecord,
    athleteName: 'Marco Rossi',
    teamId: 'team_personal',
    prHighlights: prRes.prHighlights,
  });
  await saveCertifiedT7Card(scopeA, card, scopedStorage);
  assert.strictEqual((await loadCertifiedT7Cards(scopeA, scopedStorage)).length, 1);

  const shareSummary = buildShareableT7Summary(card);
  assert.strictEqual(shareSummary.prCount, 2);
  assert.ok(shareSummary.formattedVolumeKg.includes('1120,0'));
  assert.ok(!('athleteId' in shareSummary));
  assert.ok(!('athleteName' in shareSummary));
  assert.ok(!('teamId' in shareSummary));
  assert.ok(!('availabilityStatusAtSession' in shareSummary));

  // 6. Timer recuperi epoch-based (resiliente al blocco schermo iOS)
  const targetEpoch = 1_700_000_090_000;
  assert.strictEqual(computeRemainingTimerMs(targetEpoch, 1_700_000_045_000), 45_000);
  assert.strictEqual(computeRemainingTimerMs(targetEpoch, 1_700_000_120_000), 0);
  assert.strictEqual(computeRemainingTimerMs(null, 1_700_000_000_000), 0);
  assert.strictEqual(formatTimerClock(45_000), '00:45');
  assert.strictEqual(formatTimerClock(90_000), '01:30');
  assert.strictEqual(formatTimerClock(Number.NaN), '00:00');

  // 7. Export PDF Read-Only Tier 1 via UnifiedExportService (zero AI, PDF 1.4 valido)
  const exportService = new UnifiedExportService({ useCloudBackend: false });
  const presetPdf = await exportPrebuiltProgramReadOnlyPdf(PREBUILT_PROGRAMS[0], {
    tier: 'tier1',
    siloPartition: 'silo1_consumer',
    autoDownload: false,
    exportService,
  });
  assert.strictEqual(presetPdf.ok, true);
  assert.strictEqual(presetPdf.format, 'pdf');
  assert.strictEqual(presetPdf.deliveryMode, 'LOCAL_BLOB');
  assert.strictEqual(presetPdf.protected, false);
  assert.ok(presetPdf.bytes && new TextDecoder().decode(presetPdf.bytes.slice(0, 8)).startsWith('%PDF-1.4'));

  const sessionPdf = await exportSessionSummaryReadOnlyPdf(card, sessionRecord, {
    tier: 'tier1',
    siloPartition: 'silo1_consumer',
    autoDownload: false,
    exportService,
  });
  assert.strictEqual(sessionPdf.ok, true);
  assert.strictEqual(sessionPdf.format, 'pdf');

  // 8. Catalogo schede pre-confezionate (razionali statici offline e filtri)
  assert.ok(PREBUILT_PROGRAMS.length >= 5);
  assert.ok(PREBUILT_PROGRAMS.every((p) => p.staticRationale.length > 30));
  const filteredRehab = filterPrebuiltPrograms(PREBUILT_PROGRAMS, {
    query: 'wall sit',
    category: 'Riabilitazione Generica',
    sport: 'Tutte',
  });
  assert.strictEqual(filteredRehab.length, 1);

  assert.ok(buildInitialExercisesFromPreset(PREBUILT_PROGRAMS[0]).length >= 4);
  assert.ok(buildDefaultFreeWorkoutExercises().length >= 3);

  // 9. Routing hash #workout-player
  assert.strictEqual(isWorkoutPlayerHash('#workout-player'), true);
  assert.strictEqual(isWorkoutPlayerHash('#player'), true);
  assert.strictEqual(isWorkoutPlayerHash('#programmazione'), false);

  // 10. Rendering SSR di tutti i componenti TASK-020
  const catalogHtml = renderToStaticMarkup(
    React.createElement(PrebuiltProgramsCatalog, {
      onStartProgram: () => undefined,
      onStartFreeWorkout: () => undefined,
    })
  );
  assert.ok(catalogHtml.includes('Avvia Workout Libero'));
  assert.ok(catalogHtml.includes('Avvia Sessione'));
  assert.ok(!catalogHtml.includes('undefined'));
  assert.ok(!catalogHtml.includes('NaN'));

  const timerHtml = renderToStaticMarkup(
    React.createElement(WorkoutRestTimer, { initialDurationSec: 90 })
  );
  assert.ok(timerHtml.includes('01:30'));
  assert.ok(timerHtml.includes('role="timer"'));

  const modalHtml = renderToStaticMarkup(
    React.createElement(CertifiedT7CardModal, {
      isOpen: true,
      card,
      session: sessionRecord,
      onClose: () => undefined,
      onSavePrivate: () => undefined,
      onShareToTogether: () => undefined,
    })
  );
  assert.ok(modalHtml.includes('Card Certificata T7'));
  assert.ok(modalHtml.includes('Condividi su Together Social'));
  assert.ok(modalHtml.includes('Salva in Privato'));

  const playerHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', defaultRole: 'athlete', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: true, persistState: false },
        React.createElement(WorkoutPlayerView, {
          initialProgram: PREBUILT_PROGRAMS[0],
          onExitPlayer: () => undefined,
        })
      )
    )
  );
  assert.ok(playerHtml.includes('Salvataggio Locale Offline-First Attivo'));
  assert.ok(playerHtml.includes('Termina Sessione'));
  assert.ok(!playerHtml.includes('undefined'));
  assert.ok(!playerHtml.includes('NaN'));

  const programmingTier1Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', defaultRole: 'athlete', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: true, persistState: false },
        React.createElement(ProgrammingView)
      )
    )
  );
  assert.ok(programmingTier1Html.includes('Programmazione Base'));
  assert.ok(!programmingTier1Html.includes('Generatore Macrocicli'));

  const programmingTier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier2', defaultRole: 'sc_coach', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: false, persistState: false },
        React.createElement(ProgrammingView)
      )
    )
  );
  assert.ok(programmingTier2Html.includes('Generatore Macrocicli'));
  assert.ok(programmingTier2Html.includes('Avvia Workout Player'));

  // 11. Raccordo ControlRoom -> DailyWorkoutCard -> WorkoutPlayerView + Evento Card T7 + Calendario
  assert.strictEqual(CERTIFIED_CARDS_UPDATED_EVENT, 't7-certified-cards-updated');

  const resolvedWkt1 = resolvePresetForDailyWorkout('wkt_today_01');
  assert.ok(resolvedWkt1.preset !== null);
  assert.strictEqual(resolvedWkt1.titleOverride, 'Forza Esplosiva & VBT Lower Body');

  const resolvedWkt2 = resolvePresetForDailyWorkout('wkt_today_02');
  assert.ok(resolvedWkt2.preset !== null);
  assert.strictEqual(resolvedWkt2.titleOverride, 'Conditioning Adattato & Mobilita Anca');

  const resolvedWkt3 = resolvePresetForDailyWorkout('wkt_today_03');
  assert.ok(resolvedWkt3.preset !== null);
  assert.strictEqual(resolvedWkt3.titleOverride, 'Ricondizionamento Neuromuscolare Controllato');

  const resolvedUnknown = resolvePresetForDailyWorkout('non_existent_id');
  assert.strictEqual(resolvedUnknown.preset, null);

  const directDailyPlayerHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', defaultRole: 'athlete', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: true, persistState: false },
        React.createElement(ProgrammingView, {
          initialMode: 'player',
          initialWorkoutId: 'wkt_today_01',
        })
      )
    )
  );
  assert.ok(directDailyPlayerHtml.includes('Forza Esplosiva &amp; VBT Lower Body'));
  assert.ok(directDailyPlayerHtml.includes('t7-player-set-row'));
  assert.ok(!directDailyPlayerHtml.includes('Workout Libero T7'));

  assert.ok(catalogHtml.includes('t7-prebuilt-grid'));

  const historyHtml = renderToStaticMarkup(
    React.createElement(CertifiedT7CardsHistory, {
      cards: [card],
      allowSharing: true,
    })
  );
  assert.ok(historyHtml.includes('Dettaglio'));
  assert.ok(historyHtml.includes(card.certificationCode));

  const microcycleHtml = renderToStaticMarkup(
    React.createElement(MicrocycleCalendarWidget, {
      slots: DEMO_MICROCYCLE_SLOTS,
      onOpenProgramming: () => undefined,
      onOpenCalendar: () => undefined,
    })
  );
  assert.ok(microcycleHtml.includes('Apri Calendario'));
  assert.ok(microcycleHtml.includes('Apri Programmazione'));

  console.log('TASK-020 workout-player-base tests passed.');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
