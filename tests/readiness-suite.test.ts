/**
 * tests/readiness-suite.test.ts
 * Test complementari sui casi limite e di integrazione BFF per TASK-023 (Readiness Section).
 * Nota: la suite primaria sui 6 pilastri, RBAC, SSR e Regola 11 risiede in `tests/readiness-six-pillars.test.ts`.
 *
 * Copertura non ridondante:
 * 1. Sanitizzazione trial PVT-B vuoti/non finiti e risposta `submitPvtBTest` con `wasTabHidden: true`
 * 2. Profili `buildDefaultReadinessInputForAthlete` su tutti gli stati di disponibilità (`fit`, `caution`, `rehab`, `injured`)
 * 3. `evaluateReadiness` offline fallback verso esecuzione locale
 * 4. `getTeamReadinessOverview` con gating RBAC/Tier 3/Silo 2 e mappatura basata sullo stato reale atleta
 */

import assert from 'node:assert';
import type { Athlete } from '../src/types/athlete.ts';
import { asKilograms } from '../src/types/physics.ts';
import {
  ERR_READINESS_ROLE_DENIED,
  ERR_READINESS_SILO2_REQUIRED,
  ERR_READINESS_TIER3_ONLY,
  PVTB_LAPSES_RED_FLAG_COUNT,
  buildDefaultReadinessInputForAthlete,
  computePvtBMetricsFromTrials,
  createReadinessClient,
  evaluateTwoPhaseInjuryRisk,
} from '../src/services/api/readiness-client.ts';
import { EXECUTION_SOURCE_LOCAL, isApiGatewayError } from '../src/services/api/contracts.ts';
import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage.ts';
import { SyncQueueService } from '../src/services/storage/sync-queue.ts';

/**
 * Crea un profilo atleta tipizzato per i test sui casi limite di disponibilità.
 *
 * @param id - Identificativo interno atleta
 * @param name - Nome atleta
 * @param surname - Cognome atleta
 * @param availabilityStatus - Stato di disponibilità sportiva
 * @returns Oggetto `Athlete` conforme al contratto di dominio
 */
function buildMockAthlete(
  id: string,
  name: string,
  surname: string,
  availabilityStatus: Athlete['availabilityStatus']
): Athlete {
  return {
    id,
    name,
    surname,
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    sensitivityClass: 'CLINICAL_GDPR_ART9',
    tacticalRole: 'central_midfielder',
    availabilityStatus,
    currentWeightKg: asKilograms(75),
    optInResearchWarehouse: false,
  };
}

/**
 * Verifica che i trial PVT-B vuoti o non finiti non producano `NaN` o divisioni per zero.
 */
function testEmptyAndNonFiniteTrials(): void {
  const emptyResult = computePvtBMetricsFromTrials([], 'morning_fasted', false);
  assert.strictEqual(emptyResult.validResponsesCount, 0);
  assert.strictEqual(emptyResult.totalStimuliCount, 0);
  assert.strictEqual(emptyResult.isTestValid, false);
  assert.strictEqual(Number.isFinite(Number(emptyResult.medianRtMs)), true);
  assert.strictEqual(Number.isFinite(emptyResult.meanSpeedInvRt), true);

  const nonFiniteResult = computePvtBMetricsFromTrials(
    [Number.NaN, Number.POSITIVE_INFINITY, -10, 220],
    'pre_session_acute',
    false
  );
  assert.strictEqual(nonFiniteResult.validResponsesCount, 1);
  assert.strictEqual(nonFiniteResult.isTestValid, true);
  assert.strictEqual(Number(nonFiniteResult.medianRtMs), 220);
}

/**
 * Verifica il comportamento di `buildDefaultReadinessInputForAthlete` sui quattro stati
 * di disponibilità e il trigger di lapsus PVT-B su soglia canonica (`PVTB_LAPSES_RED_FLAG_COUNT`).
 */
function testAvailabilityProfilesAndLapseThreshold(): void {
  const fitAthlete = buildMockAthlete('a1', 'Luca', 'Bianchi', 'fit');
  const cautionAthlete = buildMockAthlete('a2', 'Paolo', 'Verdi', 'caution');
  const rehabAthlete = buildMockAthlete('a3', 'Giulia', 'Neri', 'rehab');
  const injuredAthlete = buildMockAthlete('a4', 'Matteo', 'Conti', 'injured');

  const fitEval = evaluateTwoPhaseInjuryRisk(
    buildDefaultReadinessInputForAthlete(fitAthlete, 'sc_coach', TIER_LEVEL_ELITE, SILO2_CLUB_BUNKER)
  );
  assert.strictEqual(fitEval.riskEvaluation.hasRedFlags, false);
  assert.strictEqual(fitEval.riskEvaluation.alertLevel, 'optimal');

  const cautionEval = evaluateTwoPhaseInjuryRisk(
    buildDefaultReadinessInputForAthlete(cautionAthlete, 'sc_coach', TIER_LEVEL_ELITE, SILO2_CLUB_BUNKER)
  );
  // Il profilo `caution` registra un calo acuto della velocità reattiva PVT-B rispetto alla baseline -> `high_fatigue_overload`
  assert.strictEqual(cautionEval.riskEvaluation.alertLevel, 'high_fatigue_overload');
  assert.ok(cautionEval.redFlagTriggers.some((t) => t.code === 'NEURAL_PVT_DEFICIT'));

  const rehabEval = evaluateTwoPhaseInjuryRisk(
    buildDefaultReadinessInputForAthlete(rehabAthlete, 'physiotherapist', TIER_LEVEL_ELITE, SILO2_CLUB_BUNKER)
  );
  assert.strictEqual(rehabEval.riskEvaluation.hasRedFlags, true);
  assert.strictEqual(rehabEval.baselineStatus, 'CALIBRATING_BASELINE');

  const injuredEval = evaluateTwoPhaseInjuryRisk(
    buildDefaultReadinessInputForAthlete(injuredAthlete, 'team_doctor', TIER_LEVEL_ELITE, SILO2_CLUB_BUNKER)
  );
  assert.strictEqual(injuredEval.riskEvaluation.alertLevel, 'clinical_restriction');
  assert.strictEqual(injuredEval.riskEvaluation.medicalReviewRequired, true);

  // Verifica soglia esatta di hard-stop sui lapsus PVT-B (costante canonica 002840d)
  const excessLapseTrials = Array.from({ length: PVTB_LAPSES_RED_FLAG_COUNT }, () => 400);
  const lapsePvt = computePvtBMetricsFromTrials(excessLapseTrials, 'pre_session_acute', false);
  const lapseEval = evaluateTwoPhaseInjuryRisk({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'head_coach',
    athleteId: 'a5',
    athleteName: 'Test Lapsus',
    subScores: {
      sleepScore: 85,
      hrvRmssdScore: 85,
      neuromuscularScore: 85,
      workloadBalanceScore: 85,
      subjectiveWellnessScore: 85,
    },
    pvtPreSession: lapsePvt,
  });
  const neuralTrigger = lapseEval.redFlagTriggers.find((t) => t.code === 'NEURAL_PVT_DEFICIT');
  assert.ok(neuralTrigger !== undefined);
  assert.strictEqual(neuralTrigger.severity, 'hard_stop');
}

/**
 * Verifica fallback offline di `evaluateReadiness`, invalidazione `submitPvtBTest` su tab nascosta
 * e gating RBAC/Tier 3/Silo 2 su `getTeamReadinessOverview`.
 */
async function testClientOfflineAndTeamOverview(): Promise<void> {
  const storage = new InMemoryStorageEngine();
  const syncQueue = new SyncQueueService(storage);
  const client = createReadinessClient({ cloudEnabled: false, syncQueue });

  const fitAthlete = buildMockAthlete('a1', 'Luca', 'Bianchi', 'fit');
  const rehabAthlete = buildMockAthlete('a3', 'Giulia', 'Neri', 'rehab');

  const hiddenSubmit = await client.submitPvtBTest({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'sc_coach',
    athleteId: fitAthlete.id,
    context: 'morning_fasted',
    trials: [220, 235, 240],
    wasTabHidden: true,
    simulateOffline: true,
  });
  assert.strictEqual(hiddenSubmit.data.acceptedForBaseline, false);
  assert.strictEqual(hiddenSubmit.data.metrics.isTestValid, false);
  assert.strictEqual(hiddenSubmit.executionSource, EXECUTION_SOURCE_LOCAL);

  const evalInput = buildDefaultReadinessInputForAthlete(
    fitAthlete,
    'head_coach',
    TIER_LEVEL_ELITE,
    SILO2_CLUB_BUNKER
  );
  const offlineEval = await client.evaluateReadiness({
    ...evalInput,
    simulateOffline: true,
  });
  assert.strictEqual(offlineEval.executionSource, EXECUTION_SOURCE_LOCAL);
  assert.strictEqual(offlineEval.data.fourDomains.neurocognitiveScore >= 0, true);

  // Team overview valido per staff Tier 3 + Silo 2
  const overview = client.getTeamReadinessOverview(
    TIER_LEVEL_ELITE,
    SILO2_CLUB_BUNKER,
    'head_coach',
    [fitAthlete, rehabAthlete]
  );
  assert.strictEqual(overview.length, 2);
  assert.strictEqual(overview[0].hasRedFlags, false);
  assert.strictEqual(overview[1].hasRedFlags, true);
  assert.strictEqual(overview[1].baselineStatus, 'CALIBRATING_BASELINE');

  // Gating negativo su getTeamReadinessOverview
  assert.throws(
    () =>
      client.getTeamReadinessOverview(
        TIER_LEVEL_PRO,
        SILO2_CLUB_BUNKER,
        'head_coach',
        [fitAthlete]
      ),
    (err: unknown) =>
      isApiGatewayError(err) && err.details?.errorCode === ERR_READINESS_TIER3_ONLY
  );
  assert.throws(
    () =>
      client.getTeamReadinessOverview(
        TIER_LEVEL_ELITE,
        SILO1_PRO,
        'head_coach',
        [fitAthlete]
      ),
    (err: unknown) =>
      isApiGatewayError(err) && err.details?.errorCode === ERR_READINESS_SILO2_REQUIRED
  );
  assert.throws(
    () =>
      client.getTeamReadinessOverview(
        TIER_LEVEL_ELITE,
        SILO2_CLUB_BUNKER,
        'athlete',
        [fitAthlete]
      ),
    (err: unknown) =>
      isApiGatewayError(err) && err.details?.errorCode === ERR_READINESS_ROLE_DENIED
  );
}

async function main(): Promise<void> {
  testEmptyAndNonFiniteTrials();
  testAvailabilityProfilesAndLapseThreshold();
  await testClientOfflineAndTeamOverview();
  console.log('[TASK-023] Suite edge-case & TeamOverview Readiness superata con successo.');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
