/**
 * tests/readiness-suite.test.ts
 * Suite di test unitari ed SSR per TASK-023 (Readiness Section — 6 Pilastri Metodologici):
 * 1. Verifica costanti validate PVT-B (`PVTB_LAPSE_THRESHOLD_MS = 355`, `< 100 ms` false start, `180 s`)
 * 2. Calcolo `computePvtBSessionMetrics` + invalidazione automatica `visibilitychange`
 * 3. Normalizzazione `computeServerRobustZScore` (`CALIBRATING_BASELINE` < 7, MAD > 0, singolarita MAD === 0 -> MeanAD -> 0)
 * 4. Architettura `evaluateTwoPhaseInjuryRisk` (Fase 1 Red Flags >15% / >1.50 ACWR / lapsus + Fase 2 modulazione carico)
 * 5. Gating rigoroso Tier 3 + `silo2_club_bunker` su `ReadinessClient`
 * 6. Rendering SSR `ReadinessDashboardView` (Tier 3 vs Tier 2 FeatureGate, 4 domini, ClinicalRedFlagAlert, zero emoji / undefined / NaN).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BASELINE_ROLLING_WINDOW_DAYS,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
} from '../src/types/readiness.ts';
import {
  ERR_READINESS_PVTB_INVALIDATED,
  ERR_READINESS_SILO2_REQUIRED,
  ERR_READINESS_TIER3_ONLY,
  MEAN_AD_NORMAL_CONSISTENCY,
  MIN_BASELINE_SAMPLES,
  READINESS_DOMAINS_COUNT,
  buildReadinessSnapshot,
  computePvtBSessionMetrics,
  computeServerRobustZScore,
  createReadinessClient,
  evaluateTwoPhaseInjuryRisk,
} from '../src/services/api/readiness-client.ts';
import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { BleProvider } from '../src/context/BleContext.tsx';
import { ReadinessDashboardView } from '../src/features/readiness/ReadinessDashboardView.tsx';

const EXPECTED_PVTB_LAPSE_MS = 355;
const EXPECTED_PVTB_FALSE_START_MS = 100;
const EXPECTED_PVTB_DURATION_SEC = 180;
const EXPECTED_MIN_BASELINE = 7;
const EXPECTED_DOMAINS_COUNT = 4;
const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

/**
 * Testa le costanti canoniche e il calcolo PVT-B compresa l'invalidazione per perdita di visibilita.
 */
function testPvtBCalculationAndVisibilityInvalidation(): void {
  console.log('[1/5] Testing PVT-B thresholds, 1/RT, lapses (>355ms) and visibilitychange invalidation...');
  assert.strictEqual(Number(PVTB_LAPSE_THRESHOLD_MS), EXPECTED_PVTB_LAPSE_MS);
  assert.strictEqual(Number(PVTB_FALSE_START_THRESHOLD_MS), EXPECTED_PVTB_FALSE_START_MS);
  assert.strictEqual(Number(PVTB_STANDARD_TEST_DURATION_SEC), EXPECTED_PVTB_DURATION_SEC);
  assert.strictEqual(MIN_BASELINE_SAMPLES, EXPECTED_MIN_BASELINE);
  assert.strictEqual(BASELINE_ROLLING_WINDOW_DAYS, 28);
  assert.strictEqual(MAD_NORMAL_CONSISTENCY_CONSTANT, 1.4826);
  assert.strictEqual(MEAN_AD_NORMAL_CONSISTENCY, 1.2533);

  const validSession = computePvtBSessionMetrics(
    [80, 210, 220, 240, 380, 410],
    'morning_fasted',
    false
  );
  assert.strictEqual(validSession.isTestValid, true);
  assert.strictEqual(validSession.falseStartsCount, 1);
  assert.strictEqual(validSession.lapsesCount, 2);
  assert.strictEqual(Number(validSession.medianRtMs), 240);
  assert.ok(validSession.meanSpeedInvRt > 0 && Number.isFinite(validSession.meanSpeedInvRt));

  const interruptedSession = computePvtBSessionMetrics(
    [210, 220, 230, 240],
    'pre_session_acute',
    true
  );
  assert.strictEqual(
    interruptedSession.isTestValid,
    false,
    'Il cambio visibilita deve invalidare automaticamente il test PVT-B'
  );
}

/**
 * Testa la normalizzazione Robust Z-Score (MAD) e il fallback per MAD === 0 e < 7 campioni.
 */
function testRobustZScoreCalibrationAndSingularity(): void {
  console.log('[2/5] Testing Robust Z-Score MAD calibration (<7 samples) and MAD=0 singularity fallback...');

  const calibrating = computeServerRobustZScore('HRV', 65, [62, 64, 65, 66]);
  assert.strictEqual(calibrating.status, 'CALIBRATING_BASELINE');
  assert.strictEqual(calibrating.robustZScore, 0);

  const standard = computeServerRobustZScore('HRV', 72, [60, 62, 64, 65, 66, 67, 68, 70]);
  assert.strictEqual(standard.status, 'CALIBRATED');
  assert.strictEqual(standard.usedMeanAdFallback, false);
  assert.ok(standard.robustZScore > 1.0 && Number.isFinite(standard.robustZScore));

  // Serie con molti valori uguali alla mediana => MAD = 0, ma presenza di scarto => fallback MeanAD
  const zeroMadNonZeroMeanAd = computeServerRobustZScore('CMJ', 44, [40, 40, 40, 40, 40, 42, 43]);
  assert.strictEqual(zeroMadNonZeroMeanAd.status, 'CALIBRATED');
  assert.strictEqual(zeroMadNonZeroMeanAd.mad, 0);
  assert.strictEqual(zeroMadNonZeroMeanAd.usedMeanAdFallback, true);
  assert.ok(Number.isFinite(zeroMadNonZeroMeanAd.robustZScore) && zeroMadNonZeroMeanAd.robustZScore > 0);

  // Serie costante => MAD = 0 e MeanAD = 0 => 0 sicuro senza NaN/Infinity
  const completelyConstant = computeServerRobustZScore('CMJ', 40, [40, 40, 40, 40, 40, 40, 40]);
  assert.strictEqual(completelyConstant.status, 'CALIBRATED');
  assert.strictEqual(completelyConstant.robustZScore, 0);
}

/**
 * Testa l'architettura Two-Phase Injury Risk e le prescrizioni selettive di modulazione carico.
 */
function testTwoPhaseInjuryRiskAndModulation(): void {
  console.log('[3/5] Testing Two-Phase Injury Risk (Red Flags & selective prescriptions)...');

  const highRisk = evaluateTwoPhaseInjuryRisk({
    athleteId: 'ath_test_01',
    athleteName: 'Alessandro Esposito',
    evaluationDate: '2026-12-14',
    asymmetryPct: 16.5,
    acwrEwma: 1.56,
    pvtMetrics: computePvtBSessionMetrics([250, 380, 400, 420, 290], 'morning_fasted', false),
    subScores: {
      sleepScore: 55,
      hrvRmssdScore: 48,
      neuromuscularScore: 49,
      workloadBalanceScore: 45,
      subjectiveWellnessScore: 52,
    },
    zScores: [],
  });

  assert.strictEqual(highRisk.evaluation.hasRedFlags, true);
  assert.strictEqual(highRisk.evaluation.alertLevel, 'clinical_restriction');
  assert.strictEqual(highRisk.evaluation.medicalReviewRequired, true);
  assert.ok(highRisk.phase1TriggeredFlags.length === 3);
  assert.ok(highRisk.prescriptions.some((p) => p.target === 'HSR_SPRINT_COGNITIVE_CUT'));
  assert.ok(highRisk.prescriptions.some((p) => p.target === 'VOLUME_DENSITY_CUT'));
  assert.ok(highRisk.prescriptions.some((p) => p.target === 'PLYO_ECCENTRIC_STOP'));
  assert.ok(highRisk.clinicalRedFlagPayload !== null);
}

/**
 * Testa il gating rigoroso Tier 3 + silo2_club_bunker e la persistenza offline PVT-B sul client.
 */
async function testReadinessClientGating(): Promise<void> {
  console.log('[4/5] Testing ReadinessClient Tier 3 + Silo 2 Bunker gating...');
  const client = createReadinessClient({ cloudEnabled: false });

  await assert.rejects(
    async () =>
      client.getAthleteReadinessSnapshot({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'CLUB-01',
        athleteId: 'ath_01',
        athleteName: 'Atleta Test',
      }),
    new RegExp(ERR_READINESS_TIER3_ONLY)
  );

  await assert.rejects(
    async () =>
      client.getAthleteReadinessSnapshot({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO1_PRO,
        clubId: 'CLUB-01',
        athleteId: 'ath_01',
        athleteName: 'Atleta Test',
      }),
    new RegExp(ERR_READINESS_SILO2_REQUIRED)
  );

  await assert.rejects(
    async () =>
      client.submitPvtBSession({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'CLUB-01',
        athleteId: 'ath_01',
        athleteName: 'Atleta Test',
        context: 'morning_fasted',
        reactionTimesMs: [215, 225, 230],
        wasInterruptedByVisibility: true,
        simulateOffline: true,
      }),
    new RegExp(ERR_READINESS_PVTB_INVALIDATED)
  );

  const snapshotRes = await client.getAthleteReadinessSnapshot({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB-01',
    athleteId: 'ath_01',
    athleteName: 'Atleta Test',
  });
  assert.strictEqual(snapshotRes.data.domains.length, EXPECTED_DOMAINS_COUNT);
  assert.strictEqual(READINESS_DOMAINS_COUNT, EXPECTED_DOMAINS_COUNT);

  const built = buildReadinessSnapshot({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB-01',
    athleteId: 'ath_02',
    athleteName: 'Alessandro Esposito',
  });
  assert.strictEqual(built.riskEvaluation.evaluation.hasRedFlags, true);
}

/**
 * Testa il rendering SSR della Dashboard Readiness in Tier 3 vs Tier 2 (`FeatureGate`).
 */
function testSsrReadinessDashboardRendering(): void {
  console.log('[5/5] Testing SSR rendering of ReadinessDashboardView (Tier 3 vs Tier 2 gate)...');

  const tier3Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_ELITE,
        defaultRole: 'sc_coach',
        defaultClinicalLicense: true,
        persistState: false,
        simulatorEnabled: true,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          null,
          React.createElement(ReadinessDashboardView)
        )
      )
    )
  );

  assert.ok(tier3Html.includes('Readiness Section (6 Pilastri)'));
  assert.ok(tier3Html.includes('Dominio Fisiologico'));
  assert.ok(tier3Html.includes('Dominio Neurocognitivo'));
  assert.ok(tier3Html.includes('Dominio Neuromuscolare'));
  assert.ok(tier3Html.includes('Tolleranza al Carico'));
  assert.ok(tier3Html.includes('Dual Testing Protocol'));
  assert.strictEqual(EMOJI_PATTERN.test(tier3Html), false, 'SSR HTML must contain zero emojis');
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(tier3Html), false, 'SSR HTML must contain zero undefined or NaN');

  const tier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
        simulatorEnabled: true,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          null,
          React.createElement(ReadinessDashboardView)
        )
      )
    )
  );

  assert.ok(tier2Html.includes('Esclusiva Tier 3 Elite'));
  assert.strictEqual(tier2Html.includes('Dominio Fisiologico'), false);
  assert.strictEqual(tier2Html.includes('Esegui Test PVT-B'), false);
}

async function main(): Promise<void> {
  console.log('=== RUNNING TASK-023 READINESS 6-PILLAR TEST SUITE ===');
  testPvtBCalculationAndVisibilityInvalidation();
  testRobustZScoreCalibrationAndSingularity();
  testTwoPhaseInjuryRiskAndModulation();
  await testReadinessClientGating();
  testSsrReadinessDashboardRendering();
  console.log('ALL TASK-023 READINESS TESTS PASSED.');
}

main().catch((err: unknown) => {
  console.error('TASK-023 TEST SUITE FAILED:', err);
  process.exit(1);
});
