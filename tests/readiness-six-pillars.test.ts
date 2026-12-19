/**
 * tests/readiness-six-pillars.test.ts
 * Suite di test unitari ed SSR per TASK-023 (Readiness Section — I 6 Pilastri Metodologici, Tier 3 ONLY):
 * - Soglie canoniche PVT-B (PVTB_LAPSE_THRESHOLD_MS === 355, PVTB_FALSE_START_THRESHOLD_MS === 100)
 * - Pilastro 1: computePvtBMetricsFromTrials (medianRtMs, meanSpeedInvRt, lapsesCount, falseStartsCount, invalidazione tab nascosta)
 * - Pilastro 2: compareDualTestingProtocols (Mattutino a Digiuno vs Pre-Sessione Acuta)
 * - Pilastro 3: mapSubScoresToFourDomains (4 domini disaccoppiati indipendenti)
 * - Pilastro 4: computeRobustZScoreWindow (CALIBRATING_BASELINE < 7 campioni; MAD === 0 fallback 1.2533 * MeanAD -> 0 senza NaN/Infinity)
 * - Pilastri 5 & 6: evaluateTwoPhaseInjuryRisk (Red Flag asimmetria > 15%, ACWR > 1.50, deficit neurale PVT + modulazione selettiva)
 * - Sicurezza RBAC / Silo 2: gating Tier 3 + blocco esplicito ruoli 'athlete' e 'researcher'
 * - Rendering SSR ReadinessDashboardView (Tier 3 staff vs Tier 2 vs Tier 3 athlete/researcher) e verifica Regola 11.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ACWR_RED_FLAG_THRESHOLD,
  ASYMMETRY_RED_FLAG_PCT,
  BASELINE_ROLLING_WINDOW_DAYS,
  ENDPOINT_READINESS_EVALUATE,
  ERR_READINESS_ROLE_DENIED,
  ERR_READINESS_SILO2_REQUIRED,
  ERR_READINESS_TIER3_ONLY,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  MEAN_AD_CONSISTENCY_CONSTANT,
  MIN_BASELINE_SAMPLES,
  NEURAL_ZSCORE_RED_FLAG,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_THRESHOLD_MS,
  compareDualTestingProtocols,
  computePvtBMetricsFromTrials,
  computeRobustZScoreWindow,
  createReadinessClient,
  evaluateTwoPhaseInjuryRisk,
  mapSubScoresToFourDomains,
} from '../src/services/api/readiness-client';
import { isApiGatewayError } from '../src/services/api/contracts';
import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  SILO3_RESEARCH,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage';
import { SyncQueueService } from '../src/services/storage/sync-queue';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { ReadinessDashboardView } from '../src/features/readiness';

const EMOJI_SURROGATE_REGEX = /[\uD800-\uDBFF][\uDC00-\uDFFF]/;
const RULE_11_FORBIDDEN_TEXT_REGEX =
  /\b(?:silo[123]_[a-z0-9_]*|Silo\s*[123]|Partizion[ei]|TASK-\d+|ADR-\d+|FLOW-[A-Z0-9-]+|tier[123]|Workout\s+Cockpit|Cockpit|Control\s+Room|Command\s+Center|ath_\d+|ex_\d+|sess_[a-z0-9_]+|Velocita|Modalita|Qualita|Attivita|Funzionalita|Intensita|Disponibilita|Conformita|Responsabilita|Identita|Priorita|Operativita|Integrita|Perche|Piu)\b/i;

/**
 * Estrae il testo visibile approssimato da markup HTML SSR rimuovendo i tag.
 *
 * @param html - Output HTML da `renderToStaticMarkup`
 * @returns Testo visibile normalizzato
 */
function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Verifica che il markup SSR sia privo di emoji, `NaN`, `undefined` e violazioni Regola 11.
 *
 * @param html - Output HTML prodotto da `renderToStaticMarkup`
 * @param label - Nome scenario per diagnostica assert
 * @param enforceRule11VisibleText - Se true applica controllo stretto Regola 11 sul testo visibile
 */
function assertCleanSsrHtml(
  html: string,
  label: string,
  enforceRule11VisibleText: boolean = true
): void {
  assert.strictEqual(
    EMOJI_SURROGATE_REGEX.test(html),
    false,
    `${label}: nessuna emoji ammessa nel markup SSR`
  );
  assert.strictEqual(
    html.includes('NaN'),
    false,
    `${label}: nessun NaN ammesso nel markup SSR`
  );
  assert.strictEqual(
    html.includes('undefined'),
    false,
    `${label}: nessun undefined ammesso nel markup SSR`
  );

  if (enforceRule11VisibleText) {
    const visibleText = stripHtmlTags(html);
    const forbiddenMatch = RULE_11_FORBIDDEN_TEXT_REGEX.exec(visibleText);
    assert.strictEqual(
      forbiddenMatch,
      null,
      `${label}: rilevato termine vietato Regola 11 nel testo visibile: ${forbiddenMatch?.[0] ?? ''}`
    );
  }
}

/**
 * Esegue tutti i test unitari e di rendering SSR per i 6 pilastri della Readiness Section.
 */
async function main(): Promise<void> {
  // -------------------------------------------------------------------------
  // 1. Verifica costanti metodologiche canoniche PVT-B
  // -------------------------------------------------------------------------
  assert.strictEqual(Number(PVTB_LAPSE_THRESHOLD_MS), 355);
  assert.strictEqual(Number(PVTB_FALSE_START_THRESHOLD_MS), 100);
  assert.strictEqual(MIN_BASELINE_SAMPLES, 7);
  assert.strictEqual(MEAN_AD_CONSISTENCY_CONSTANT, 1.2533);
  assert.strictEqual(MAD_NORMAL_CONSISTENCY_CONSTANT, 1.4826);
  assert.strictEqual(ASYMMETRY_RED_FLAG_PCT, 15);
  assert.strictEqual(ACWR_RED_FLAG_THRESHOLD, 1.5);

  // -------------------------------------------------------------------------
  // 2. Pilastro 1: computePvtBMetricsFromTrials & invalidazione tab nascosta
  // -------------------------------------------------------------------------
  const sampleTrials = [
    85,   // false start (< 100 ms)
    200,  // valido
    250,  // valido
    300,  // valido
    400,  // valido + lapsus (> 355 ms)
    500,  // valido + lapsus (> 355 ms)
    2400, // oltre 2000 ms -> escluso dai validi, conteggiato come lapsus
  ];

  const validPvt = computePvtBMetricsFromTrials(
    sampleTrials,
    'pre_session_acute',
    false,
    '2026-12-12T09:00:00.000Z'
  );
  assert.strictEqual(validPvt.totalStimuliCount, 7);
  assert.strictEqual(validPvt.falseStartsCount, 1);
  assert.strictEqual(validPvt.validResponsesCount, 5);
  assert.strictEqual(validPvt.lapsesCount, 3);
  assert.strictEqual(Number(validPvt.medianRtMs), 300);
  assert.strictEqual(Number(validPvt.mean10PercentFastestMs), 200);
  assert.strictEqual(Number(validPvt.mean10PercentSlowestMs), 500);
  const expectedInvSpeed = Number(
    (((1000 / 200) + (1000 / 250) + (1000 / 300) + (1000 / 400) + (1000 / 500)) / 5).toFixed(3)
  );
  assert.strictEqual(validPvt.meanSpeedInvRt, expectedInvSpeed);
  assert.ok(Number(validPvt.intraIndividualVariabilityMs) > 0);
  assert.strictEqual(validPvt.isTestValid, true);

  const hiddenTabPvt = computePvtBMetricsFromTrials(
    [230, 240, 250],
    'morning_fasted',
    true
  );
  assert.strictEqual(hiddenTabPvt.isTestValid, false);
  assert.strictEqual(hiddenTabPvt.validResponsesCount, 3);

  // -------------------------------------------------------------------------
  // 3. Pilastro 2: Dual-Testing Protocol comparison
  // -------------------------------------------------------------------------
  const morningOk = computePvtBMetricsFromTrials(
    [225, 232, 240, 235, 228],
    'morning_fasted',
    false
  );
  const preSessionDrop = computePvtBMetricsFromTrials(
    [285, 310, 370, 390, 380],
    'pre_session_acute',
    false
  );
  const dualCmp = compareDualTestingProtocols(morningOk, preSessionDrop);
  assert.strictEqual(dualCmp.acuteNeuralDropDetected, true);
  assert.ok(dualCmp.deltaMedianRtMs > 25);
  assert.ok(dualCmp.deltaMeanSpeedInvRt < 0);
  assert.strictEqual(dualCmp.deltaLapsesCount, 3);

  // -------------------------------------------------------------------------
  // 4. Pilastro 3: 4 Domini Disaccoppiati
  // -------------------------------------------------------------------------
  const fourDomains = mapSubScoresToFourDomains({
    sleepScore: 90,
    hrvRmssdScore: 80,
    neuromuscularScore: 44,
    workloadBalanceScore: 62,
    subjectiveWellnessScore: 76,
  });
  assert.strictEqual(fourDomains.physiologicalScore, 85);
  assert.strictEqual(fourDomains.neuromuscularScore, 44);
  assert.strictEqual(fourDomains.neurocognitiveScore, 44);
  assert.strictEqual(fourDomains.workloadToleranceScore, 62);

  // -------------------------------------------------------------------------
  // 5. Pilastro 4: Robust Z-Score MAD (< 7 campioni & singolarita MAD === 0)
  // -------------------------------------------------------------------------
  const calibratingZ = computeRobustZScoreWindow('HRV', 65, [60, 62, 64, 61, 63, 65]);
  assert.strictEqual(calibratingZ.baselineStatus, 'CALIBRATING_BASELINE');
  assert.strictEqual(calibratingZ.robustZScore, 0);
  assert.strictEqual(calibratingZ.medianAbsoluteDeviation, 0);
  assert.strictEqual(calibratingZ.windowDays, BASELINE_ROLLING_WINDOW_DAYS);

  // Serie con mediana=50 e MAD=0 ma MeanAD > 0 -> fallback 1.2533 * MeanAD
  const flatMadSamples = [50, 50, 50, 50, 50, 50, 60];
  const fallbackMeanAdZ = computeRobustZScoreWindow('CMJ', 55, flatMadSamples);
  assert.strictEqual(fallbackMeanAdZ.baselineStatus, 'CALIBRATED');
  assert.strictEqual(fallbackMeanAdZ.medianAbsoluteDeviation, 0);
  assert.strictEqual(fallbackMeanAdZ.usedMeanAdFallback, true);
  const expectedMeanAd = 10 / 7;
  const expectedZ = Number(
    ((55 - 50) / (MEAN_AD_CONSISTENCY_CONSTANT * expectedMeanAd)).toFixed(3)
  );
  assert.strictEqual(fallbackMeanAdZ.robustZScore, expectedZ);

  // Serie completamente identica: MAD === 0 e MeanAD === 0 -> robustZScore === 0 (no NaN / Infinity)
  const zeroVarianceZ = computeRobustZScoreWindow(
    'CMJ',
    55,
    [50, 50, 50, 50, 50, 50, 50]
  );
  assert.strictEqual(zeroVarianceZ.baselineStatus, 'CALIBRATED');
  assert.strictEqual(zeroVarianceZ.robustZScore, 0);
  assert.strictEqual(Number.isFinite(zeroVarianceZ.robustZScore), true);

  // Serie normale con MAD > 0
  const normalZ = computeRobustZScoreWindow(
    'PVT',
    3.4,
    [4.1, 4.2, 4.3, 4.0, 4.4, 4.2, 4.1]
  );
  assert.strictEqual(normalZ.baselineStatus, 'CALIBRATED');
  assert.strictEqual(normalZ.usedMeanAdFallback, false);
  assert.ok(normalZ.medianAbsoluteDeviation > 0);
  assert.ok(normalZ.robustZScore < -1.5);

  // -------------------------------------------------------------------------
  // 6. Pilastri 5 & 6: Red Flag Asimmetria > 15%, ACWR > 1.50, Neural Deficit
  // -------------------------------------------------------------------------
  const redFlagEval = evaluateTwoPhaseInjuryRisk({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'head_coach',
    athleteId: 'ath_test_01',
    athleteName: 'Marco Rossi',
    subScores: {
      sleepScore: 82,
      hrvRmssdScore: 78,
      neuromuscularScore: 60,
      workloadBalanceScore: 52,
      subjectiveWellnessScore: 72,
    },
    asymmetryPct: 16.8,
    acwrValue: 1.62,
    pvtMorning: morningOk,
    pvtPreSession: preSessionDrop,
    zScores: [
      {
        ...normalZ,
        metricName: 'PVT Reattività (1/RT)',
        robustZScore: NEURAL_ZSCORE_RED_FLAG - 0.3,
      },
    ],
  });

  assert.strictEqual(redFlagEval.riskEvaluation.hasRedFlags, true);
  assert.strictEqual(redFlagEval.riskEvaluation.medicalReviewRequired, true);
  assert.strictEqual(redFlagEval.riskEvaluation.alertLevel, 'clinical_restriction');
  assert.ok(
    redFlagEval.redFlagTriggers.some((t) => t.code === 'ASYMMETRY_RED_FLAG')
  );
  assert.ok(redFlagEval.redFlagTriggers.some((t) => t.code === 'ACWR_RED_FLAG'));
  assert.ok(
    redFlagEval.redFlagTriggers.some((t) => t.code === 'NEURAL_PVT_DEFICIT')
  );
  assert.ok(redFlagEval.clinicalRedFlagPayload !== null);
  assert.ok(
    redFlagEval.loadModulationRecommendations.some((r) => r.action === 'BLOCKED')
  );
  assert.ok(
    redFlagEval.loadModulationRecommendations.some((r) => r.action === 'REDUCED')
  );

  // -------------------------------------------------------------------------
  // 7. Gating Tier 3 + Silo 2 + Blocco Ruoli 'athlete' & 'researcher'
  // -------------------------------------------------------------------------
  assert.throws(
    () =>
      evaluateTwoPhaseInjuryRisk({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO2_CLUB_BUNKER,
        role: 'head_coach',
        athleteId: 'ath_test_01',
        athleteName: 'Marco Rossi',
        subScores: {
          sleepScore: 80,
          hrvRmssdScore: 80,
          neuromuscularScore: 80,
          workloadBalanceScore: 80,
          subjectiveWellnessScore: 80,
        },
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.details?.errorCode === ERR_READINESS_TIER3_ONLY
  );

  assert.throws(
    () =>
      evaluateTwoPhaseInjuryRisk({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO1_PRO,
        role: 'head_coach',
        athleteId: 'ath_test_01',
        athleteName: 'Marco Rossi',
        subScores: {
          sleepScore: 80,
          hrvRmssdScore: 80,
          neuromuscularScore: 80,
          workloadBalanceScore: 80,
          subjectiveWellnessScore: 80,
        },
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.details?.errorCode === ERR_READINESS_SILO2_REQUIRED
  );

  for (const blockedRole of ['athlete', 'researcher'] as const) {
    assert.throws(
      () =>
        evaluateTwoPhaseInjuryRisk({
          tier: TIER_LEVEL_ELITE,
          siloPartition: SILO2_CLUB_BUNKER,
          role: blockedRole,
          athleteId: 'ath_test_01',
          athleteName: 'Marco Rossi',
          subScores: {
            sleepScore: 80,
            hrvRmssdScore: 80,
            neuromuscularScore: 80,
            workloadBalanceScore: 80,
            subjectiveWellnessScore: 80,
          },
        }),
      (err: unknown) =>
        isApiGatewayError(err) &&
        err.details?.errorCode === ERR_READINESS_ROLE_DENIED
    );
  }

  // Verifica client BFF asincrono + coda offline per submitPvtBTest
  const testStorage = new InMemoryStorageEngine();
  const testSyncQueue = new SyncQueueService(testStorage);
  const client = createReadinessClient({
    cloudEnabled: false,
    syncQueue: testSyncQueue,
  });

  const evalRes = await client.evaluateReadiness({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'team_doctor',
    athleteId: 'ath_01',
    athleteName: 'Marco Rossi',
    subScores: {
      sleepScore: 85,
      hrvRmssdScore: 84,
      neuromuscularScore: 86,
      workloadBalanceScore: 82,
      subjectiveWellnessScore: 84,
    },
  });
  assert.strictEqual(evalRes.data.riskEvaluation.alertLevel, 'optimal');

  const submitRes = await client.submitPvtBTest({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'sc_coach',
    athleteId: 'ath_01',
    context: 'morning_fasted',
    trials: [230, 240, 245],
    wasTabHidden: false,
    simulateOffline: true,
  });
  assert.strictEqual(submitRes.data.acceptedForBaseline, true);
  assert.strictEqual(submitRes.data.metrics.isTestValid, true);
  const pendingQueue = await testSyncQueue.peekPending(10);
  assert.strictEqual(pendingQueue.length, 1);
  assert.strictEqual(pendingQueue[0].endpoint, '/api/v1/club/readiness/pvtb-submit');
  assert.strictEqual(ENDPOINT_READINESS_EVALUATE, '/api/v1/club/readiness/evaluate');

  // -------------------------------------------------------------------------
  // 8. Rendering SSR ReadinessDashboardView (Tier 3 Staff vs Tier 2 vs Blocked Roles)
  // -------------------------------------------------------------------------
  const tier3StaffHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'head_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false, defaultAthleteId: 'ath_01' },
        React.createElement(ReadinessDashboardView)
      )
    )
  );
  assertCleanSsrHtml(tier3StaffHtml, 'ReadinessDashboardView Tier 3 Staff', true);
  assert.ok(
    tier3StaffHtml.includes('Valutazione Readiness &amp; Rischio Infortuni')
  );
  assert.ok(tier3StaffHtml.includes('Avvia Test PVT-B (3 min)'));
  assert.ok(tier3StaffHtml.includes('Riferimenti metodologici'));
  assert.ok(tier3StaffHtml.includes('4 Domini Disaccoppiati'));
  assert.ok(tier3StaffHtml.includes('Protocollo Doppio Test'));
  assert.strictEqual(tier3StaffHtml.includes('t7-feature-gate-lock'), false);
  // Il pannello riferimenti deve essere chiuso di default (zero citazioni visibili all'apertura)
  assert.strictEqual(tier3StaffHtml.includes('Basner &amp; Dinges'), false);
  assert.strictEqual(tier3StaffHtml.includes('Rousseeuw &amp; Croux'), false);

  // Atleta in rehab (ath_03): visualizza badge Calibrazione baseline (< 7 campioni) e ClinicalRedFlagAlert
  const tier3RehabHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_ELITE,
        defaultRole: 'physiotherapist',
        defaultClinicalLicense: true,
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        { persistState: false, defaultAthleteId: 'ath_03' },
        React.createElement(ReadinessDashboardView)
      )
    )
  );
  assertCleanSsrHtml(tier3RehabHtml, 'ReadinessDashboardView Tier 3 Rehab', true);
  assert.ok(tier3RehabHtml.includes('Calibrazione baseline'));
  assert.ok(tier3RehabHtml.includes('t7-clinical-red-flag-alert'));

  // Tier 2 -> bloccato da FeatureGate
  const tier2LockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(ReadinessDashboardView)
      )
    )
  );
  assertCleanSsrHtml(tier2LockedHtml, 'ReadinessDashboardView Tier 2 Locked', false);
  assert.ok(tier2LockedHtml.includes('t7-feature-gate-lock'));
  assert.ok(tier2LockedHtml.includes('data-gated-tier="tier3"'));
  assert.strictEqual(tier2LockedHtml.includes('4 Domini Disaccoppiati'), false);

  // Tier 1 -> bloccato da FeatureGate
  const tier1LockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_CONSUMER, defaultRole: 'athlete', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(ReadinessDashboardView)
      )
    )
  );
  assert.ok(tier1LockedHtml.includes('t7-feature-gate-lock'));

  // Tier 3 con ruoli 'athlete' e 'researcher' -> bloccati da FeatureGate blockedRoles
  for (const blockedRole of ['athlete', 'researcher'] as const) {
    const blockedRoleHtml = renderToStaticMarkup(
      React.createElement(
        TierProvider,
        { defaultTier: TIER_LEVEL_ELITE, defaultRole: blockedRole, persistState: false },
        React.createElement(
          AthleteProvider,
          { persistState: false },
          React.createElement(ReadinessDashboardView)
        )
      )
    );
    assert.ok(
      blockedRoleHtml.includes('t7-feature-gate-lock'),
      `Ruolo ${blockedRole} deve risultare bloccato da FeatureGate`
    );
    assert.strictEqual(
      blockedRoleHtml.includes('4 Domini Disaccoppiati'),
      false,
      `Ruolo ${blockedRole} non deve accedere ai 4 Domini Disaccoppiati`
    );
  }

  console.log(
    '[TASK-023] Tutti i test unitari, RBAC/Silo 2, statistica MAD, PVT-B, SSR e Regola 11 superati con successo.'
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
