/**
 * tests/audit-regressions-d4.test.ts
 * Suite di regressione mirata per tutti i fix Critical/High dell'Audit D4:
 * 1. team-load-fusion-client: guardia NaN -> HTTP 422 e mai 'OPTIMAL'
 * 2. pro-analysis-client: kneeValgusDeg reale in gradi, guardia landmark non finiti, lattato ordinato senza estrapolazione
 * 3. video-biomechanics-client: isCalibrated richiede matrice omografica 3x3 valida (9 valori finiti)
 * 4. readiness-client: coda offline submitPvtBTest compatibile con PvtBSubmissionInput, direction 'lower_is_better', costanti soglia
 * 5. physics-engine: fitLinearOLS rSquared===0 per varianza nulla, slope positiva senza f0 negativo, fitQuadraticOLS massimo locale P'' < 0
 * 6. excel-exporter: neutralizzazione CSV Formula Injection (=, +, -, @, \t, \r)
 * 7. useRag: SUPPORTED_RAG_EXTENSIONS esclude .xls e contiene solo (.xlsx, .txt, .csv, .md, .json)
 * 8. AuthContext: isValidAuthSession respinge siloPartition fuori allowlist canonica
 * 9. home-mock-data: isAuthorizedForTeamAlerts fail-closed su Tier 1/2 e ruoli non-staff
 * 10. SSR RBAC su RosterListView e PrivateStaffChatView (blocco athlete / researcher anche in Tier 3)
 * 11. SplitKinematicViewport: SVG poster privo di 'COCKPIT' e senza <text x="36" y="48">
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, commenti chiari).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  isValidAuthSession,
  buildSimulatedAuthSession,
} from '../src/context/AuthContext';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { DEFAULT_SPRINT_POSTER_DATA_URL, SplitKinematicViewport } from '../src/features/analysis/video-biomechanics/SplitKinematicViewport';
import { PrivateStaffChatView } from '../src/features/communications/PrivateStaffChatView';
import { isAuthorizedForTeamAlerts } from '../src/features/home/home-mock-data';
import { SUPPORTED_RAG_EXTENSIONS } from '../src/features/rag/useRag';
import { RosterListView } from '../src/features/roster/RosterListView';
import { exportProgramToCSV } from '../src/logic/excel-exporter';
import { linearRegressionVBT, quadraticRegressionVBT } from '../src/physics/physics-engine';
import { ApiGatewayError, HTTP_STATUS_UNPROCESSABLE_ENTITY } from '../src/services/api/contracts';
import { createProAnalysisClient } from '../src/services/api/pro-analysis-client';
import {
  ACWR_HARD_STOP_THRESHOLD,
  ACWR_RED_FLAG_THRESHOLD,
  ASYMMETRY_HARD_STOP_PCT,
  ASYMMETRY_RED_FLAG_PCT,
  PVTB_LAPSES_RED_FLAG_COUNT,
  computeRobustZScoreWindow,
  createReadinessClient,
  evaluateTwoPhaseInjuryRisk,
  type PvtBSubmissionInput,
} from '../src/services/api/readiness-client';
import { createTeamLoadFusionClient } from '../src/services/api/team-load-fusion-client';
import {
  createVideoBiomechanicsClient,
  type HomographyMatrix3x3,
} from '../src/services/api/video-biomechanics-client';
import type { EnqueueTransactionParams, SyncQueueService } from '../src/services/storage/sync-queue';
import type { QueuedTransaction } from '../src/services/storage/types';
import type { WorkoutProgram } from '../src/types/program';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  SILO3_RESEARCH,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  type DataSiloPartition,
  type UserRole,
} from '../src/types/tier';

const IDENTITY_HOMOGRAPHY: HomographyMatrix3x3 = [
  1, 0, 0,
  0, 1, 0,
  0, 0, 1,
];

const EXPECTED_PVTB_LAPSES_RED_FLAG = 5;
const EXPECTED_ASYMMETRY_RED_FLAG = 15;
const EXPECTED_ASYMMETRY_HARD_STOP = 20;
const EXPECTED_ACWR_RED_FLAG = 1.5;
const EXPECTED_ACWR_HARD_STOP = 1.75;

/**
 * 1. Verifica che TeamLoadFusionClient rifiuti metriche NaN con HTTP 422
 * e non restituisca mai 'OPTIMAL'.
 */
async function testTeamLoadFusionNanGuard(): Promise<void> {
  console.log('[1/11] Testing team-load-fusion-client NaN rejection (HTTP 422)...');
  const client = createTeamLoadFusionClient({ cloudEnabled: false });

  await assert.rejects(
    async () =>
      client.calculateMicrocycleZScore({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'club_d4',
        athleteId: 'ath_d4',
        athleteHistoryDays: 35,
        clubCohortSize: 10,
        gpsVendor: 'Catapult',
        primaryRole: 'central_midfielder',
        primaryMinutes: 90,
        secondaryMinutes: 0,
        currentMicrocycleMetrics: {
          hrvRmssdMs: Number.NaN,
          pvtReactionTimeMs: 240,
          totalGpsDistanceM: 25000,
          highSpeedRunningDistanceM: 2600,
          sprintDistanceM: 400,
          accelerationsCount: 45,
        },
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.status === HTTP_STATUS_UNPROCESSABLE_ENTITY
  );

  await assert.rejects(
    async () =>
      client.calculateMicrocycleZScore({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'club_d4',
        athleteId: 'ath_d4',
        athleteHistoryDays: 35,
        clubCohortSize: 10,
        gpsVendor: 'Catapult',
        primaryRole: 'central_midfielder',
        primaryMinutes: 90,
        secondaryMinutes: 0,
        currentMicrocycleMetrics: {
          hrvRmssdMs: 55,
          pvtReactionTimeMs: 240,
          totalGpsDistanceM: 25000,
          highSpeedRunningDistanceM: Number.NaN,
          sprintDistanceM: 400,
          accelerationsCount: 45,
        },
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.status === HTTP_STATUS_UNPROCESSABLE_ENTITY
  );
}

/**
 * 2. Verifica angolo di valgismo reale, guardia landmark non finiti e interpolazione lattato ordinata
 * senza estrapolazione fuori intervallo in pro-analysis-client.
 */
async function testProAnalysisBiomechanicsAndLactate(): Promise<void> {
  console.log('[2/11] Testing pro-analysis-client kneeValgusDeg, non-finite landmarks & lactate sorting/bounds...');
  const client = createProAnalysisClient({ cloudEnabled: false });

  // Gamba perfettamente dritta: valgismo atteso === 0 deg
  const straightRes = await client.evaluateLivePoseAndSaveSession({
    tier: TIER_LEVEL_PRO,
    coachId: 'coach_d4',
    athleteId: 'ath_d4',
    exerciseName: 'FORWARD_LUNGE',
    videoMetadata: { durationSec: 5, resolution: '1080p', fps: 60, aspectRatio: 16 / 9 },
    landmarksSample: [
      { id: 'shoulder_r', x: 0.45, y: 0.2 },
      { id: 'hip_r', x: 0.45, y: 0.45 },
      { id: 'hip_l', x: 0.55, y: 0.45 },
      { id: 'knee_r', x: 0.45, y: 0.65 },
      { id: 'knee_l', x: 0.55, y: 0.65 },
      { id: 'ankle_r', x: 0.45, y: 0.85 },
    ],
  });
  assert.strictEqual(straightRes.data.specificAngles.kneeValgusDeg, 0);

  // Spostamento |dx| = 0.05 con aspectRatio 16/9: formula vecchia avrebbe restituito 5.0 deg;
  // la trigonometria reale restituisce ~29.6 deg (molto diverso da 5.0)
  const bentRes = await client.evaluateLivePoseAndSaveSession({
    tier: TIER_LEVEL_PRO,
    coachId: 'coach_d4',
    athleteId: 'ath_d4',
    exerciseName: 'FORWARD_LUNGE',
    videoMetadata: { durationSec: 5, resolution: '1080p', fps: 60, aspectRatio: 16 / 9 },
    landmarksSample: [
      { id: 'shoulder_r', x: 0.45, y: 0.2 },
      { id: 'hip_r', x: 0.45, y: 0.45 },
      { id: 'hip_l', x: 0.55, y: 0.45 },
      { id: 'knee_r', x: 0.50, y: 0.65 },
      { id: 'knee_l', x: 0.55, y: 0.65 },
      { id: 'ankle_r', x: 0.45, y: 0.85 },
    ],
  });
  assert.ok(bentRes.data.specificAngles.kneeValgusDeg > 20);
  assert.ok(Math.abs(bentRes.data.specificAngles.kneeValgusDeg - 5) > 15);

  // Landmark non finito: nessun NaN/Infinity restituito
  const nanRes = await client.evaluateLivePoseAndSaveSession({
    tier: TIER_LEVEL_PRO,
    coachId: 'coach_d4',
    athleteId: 'ath_d4',
    exerciseName: 'BACK_SQUAT',
    videoMetadata: { durationSec: 5, resolution: '1080p', fps: 60 },
    landmarksSample: [
      { id: 'hip_r', x: Number.NaN, y: 0.45 },
      { id: 'knee_r', x: 0.48, y: Number.POSITIVE_INFINITY },
      { id: 'ankle_r', x: 0.45, y: 0.85 },
    ],
  });
  assert.strictEqual(Number.isFinite(nanRes.data.specificAngles.kneeValgusDeg), true);
  assert.strictEqual(Number.isFinite(nanRes.data.primaryAngles.kneeFlexionDeg), true);

  // Campioni lattato fuori ordine: devono essere ordinati per lattato prima dell'interpolazione
  const unorderedLactate = await client.analyzeT7LactateStepTest({
    tier: TIER_LEVEL_PRO,
    t7DeviceSerial: 'T7-LAC-9001',
    testType: 'INCREMENTAL_LACTATE_STEP',
    samples: [
      { step: 3, externalLoad: 16, externalLoadUnit: 'km/h', hrBpm: 180, bloodLactateMmolL: 5.0 },
      { step: 1, externalLoad: 10, externalLoadUnit: 'km/h', hrBpm: 140, bloodLactateMmolL: 1.0 },
      { step: 2, externalLoad: 13, externalLoadUnit: 'km/h', hrBpm: 160, bloodLactateMmolL: 3.0 },
    ],
  });
  assert.strictEqual(unorderedLactate.data.mode, 'CALIBRATED_BLOOD_LACTATE');
  assert.strictEqual(unorderedLactate.data.aerobicThresholdEstHr, 150);
  assert.strictEqual(unorderedLactate.data.aerobicThresholdEstLoad, 11.5);
  assert.strictEqual(unorderedLactate.data.anaerobicThresholdEstHr, 170);
  assert.strictEqual(unorderedLactate.data.anaerobicThresholdEstLoad, 14.5);
  assert.strictEqual(unorderedLactate.data.warningMessage, null);

  // Soglie LT1 (2.0) e LT2 (4.0) fuori intervallo osservato [0.8..1.8]: nessuna estrapolazione
  const outOfRangeLactate = await client.analyzeT7LactateStepTest({
    tier: TIER_LEVEL_PRO,
    t7DeviceSerial: 'T7-LAC-9002',
    testType: 'INCREMENTAL_LACTATE_STEP',
    samples: [
      { step: 1, externalLoad: 8, externalLoadUnit: 'km/h', hrBpm: 120, bloodLactateMmolL: 0.8 },
      { step: 2, externalLoad: 10, externalLoadUnit: 'km/h', hrBpm: 132, bloodLactateMmolL: 1.2 },
      { step: 3, externalLoad: 12, externalLoadUnit: 'km/h', hrBpm: 144, bloodLactateMmolL: 1.8 },
    ],
  });
  assert.strictEqual(outOfRangeLactate.data.aerobicThresholdEstHr, null);
  assert.strictEqual(outOfRangeLactate.data.anaerobicThresholdEstHr, null);
  assert.strictEqual(outOfRangeLactate.data.aerobicThresholdEstLoad, null);
  assert.strictEqual(outOfRangeLactate.data.anaerobicThresholdEstLoad, null);
  assert.ok(
    typeof outOfRangeLactate.data.warningMessage === 'string' &&
      outOfRangeLactate.data.warningMessage.length > 0
  );
}

/**
 * 3. Verifica che isCalibrated: true senza homographyMatrix valida (assente o lunghezza errata)
 * non restituisca metriche calibrate in video-biomechanics-client.
 */
async function testVideoBiomechanicsHomographyGate(): Promise<void> {
  console.log('[3/11] Testing video-biomechanics-client homography validation gate...');
  const client = createVideoBiomechanicsClient({ cloudEnabled: false });

  const missingMatrix = await client.analyzeBiomechanics({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_d4',
    athleteId: 'ath_d4',
    fps: 60,
    isCalibrated: true,
    homographyMatrix: undefined,
  });
  assert.strictEqual(missingMatrix.data.isCalibrated, false);
  assert.strictEqual(missingMatrix.data.kpis.tenMeterTimeS, null);
  assert.strictEqual(missingMatrix.data.kpis.stepLengthM, null);

  const wrongLengthMatrix = await client.analyzeBiomechanics({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_d4',
    athleteId: 'ath_d4',
    fps: 60,
    isCalibrated: true,
    homographyMatrix: [1, 0, 0, 0, 1, 0, 0, 1] as unknown as HomographyMatrix3x3,
  });
  assert.strictEqual(wrongLengthMatrix.data.isCalibrated, false);
  assert.strictEqual(wrongLengthMatrix.data.kpis.tenMeterTimeS, null);
  assert.strictEqual(wrongLengthMatrix.data.kpis.stepLengthM, null);

  const nanMatrix = await client.analyzeBiomechanics({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_d4',
    athleteId: 'ath_d4',
    fps: 60,
    isCalibrated: true,
    homographyMatrix: [1, 0, 0, 0, Number.NaN, 0, 0, 0, 1],
  });
  assert.strictEqual(nanMatrix.data.isCalibrated, false);
  assert.strictEqual(nanMatrix.data.kpis.tenMeterTimeS, null);

  const validMatrix = await client.analyzeBiomechanics({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_d4',
    athleteId: 'ath_d4',
    fps: 60,
    isCalibrated: true,
    homographyMatrix: IDENTITY_HOMOGRAPHY,
  });
  assert.strictEqual(validMatrix.data.isCalibrated, true);
  assert.ok(typeof validMatrix.data.kpis.tenMeterTimeS === 'number');
  assert.ok(typeof validMatrix.data.kpis.stepLengthM === 'number');
}

/**
 * 4. Verifica coda offline submitPvtBTest, gestione direction: 'lower_is_better'
 * e invarianti delle costanti Red Flag in readiness-client.
 */
async function testReadinessRegressions(): Promise<void> {
  console.log('[4/11] Testing readiness-client offline payload, lower_is_better Z-score & constants...');

  assert.strictEqual(PVTB_LAPSES_RED_FLAG_COUNT, EXPECTED_PVTB_LAPSES_RED_FLAG);
  assert.strictEqual(ASYMMETRY_RED_FLAG_PCT, EXPECTED_ASYMMETRY_RED_FLAG);
  assert.strictEqual(ASYMMETRY_HARD_STOP_PCT, EXPECTED_ASYMMETRY_HARD_STOP);
  assert.strictEqual(ACWR_RED_FLAG_THRESHOLD, EXPECTED_ACWR_RED_FLAG);
  assert.strictEqual(ACWR_HARD_STOP_THRESHOLD, EXPECTED_ACWR_HARD_STOP);

  const enqueued: EnqueueTransactionParams[] = [];
  const captureQueue = {
    enqueue: async (params: EnqueueTransactionParams): Promise<QueuedTransaction> => {
      enqueued.push(params);
      return {
        transactionId: 'tx_d4',
        idempotencyKey: params.idempotencyKey ?? 'idem_d4',
        endpoint: params.endpoint,
        method: params.method,
        payload: params.payload,
        status: 'pending',
        retryCount: 0,
        maxRetries: 3,
        nextRetryAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        siloPartition: params.siloPartition,
        clubId: params.clubId,
        userId: params.userId,
      };
    },
  } as unknown as SyncQueueService;

  const client = createReadinessClient({ cloudEnabled: false, syncQueue: captureQueue });
  const input: PvtBSubmissionInput = {
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'sc_coach',
    athleteId: 'ath_d4',
    clubId: 'club_d4',
    userId: 'coach_d4',
    context: 'morning_fasted',
    trials: [220, 230, 240, 235, 228],
    wasTabHidden: false,
    testTimestamp: '2026-12-19T08:00:00.000Z',
    simulateOffline: true,
  };

  await client.submitPvtBTest(input);
  assert.strictEqual(enqueued.length, 1);

  const queuedPayload = enqueued[0].payload as Record<string, unknown>;
  assert.strictEqual(queuedPayload.athleteId, input.athleteId);
  assert.strictEqual(queuedPayload.tier, input.tier);
  assert.strictEqual(queuedPayload.siloPartition, input.siloPartition);
  assert.strictEqual(queuedPayload.role, input.role);
  assert.strictEqual(queuedPayload.context, input.context);
  assert.deepStrictEqual(queuedPayload.trials, input.trials);
  assert.strictEqual(queuedPayload.wasTabHidden, input.wasTabHidden);
  assert.strictEqual(queuedPayload.testTimestamp, input.testTimestamp);
  assert.strictEqual(queuedPayload.clubId, input.clubId);
  assert.strictEqual(queuedPayload.userId, input.userId);
  assert.ok(typeof queuedPayload.metrics === 'object' && queuedPayload.metrics !== null);

  // Z-score latenza PVT-B (lower_is_better): latenza più lenta (Z >= +1.5) -> Red Flag
  const slowerLatencyZ = computeRobustZScoreWindow(
    'PVT-B Latenza Mediana (ms)',
    310,
    [225, 230, 232, 228, 235, 229, 231, 227],
    28,
    'lower_is_better'
  );
  assert.ok(slowerLatencyZ.robustZScore >= 1.5);
  const redFlagEval = evaluateTwoPhaseInjuryRisk({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'sc_coach',
    athleteId: 'ath_d4',
    athleteName: 'Atleta Test',
    subScores: {
      sleepScore: 85,
      hrvRmssdScore: 85,
      neuromuscularScore: 85,
      workloadBalanceScore: 85,
      subjectiveWellnessScore: 85,
    },
    zScores: [slowerLatencyZ],
  });
  assert.ok(redFlagEval.redFlagTriggers.some((t) => t.code === 'NEURAL_PVT_DEFICIT'));

  // Latenza più veloce (Z <= -1.5) non deve scattare Red Flag
  const fasterLatencyZ = computeRobustZScoreWindow(
    'PVT-B Latenza Mediana (ms)',
    180,
    [225, 230, 232, 228, 235, 229, 231, 227],
    28,
    'lower_is_better'
  );
  assert.ok(fasterLatencyZ.robustZScore <= -1.5);
  const okEval = evaluateTwoPhaseInjuryRisk({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    role: 'sc_coach',
    athleteId: 'ath_d4',
    athleteName: 'Atleta Test',
    subScores: {
      sleepScore: 85,
      hrvRmssdScore: 85,
      neuromuscularScore: 85,
      workloadBalanceScore: 85,
      subjectiveWellnessScore: 85,
    },
    zScores: [fasterLatencyZ],
  });
  assert.strictEqual(
    okEval.redFlagTriggers.some((t) => t.code === 'NEURAL_PVT_DEFICIT'),
    false
  );
}

/**
 * 5. Verifica invarianti OLS in physics-engine:
 * totalSS < 1e-12 -> rSquared === 0, pendenza positiva senza f0 negativo, massimo locale P'' < 0.
 */
function testPhysicsEngineRegressions(): void {
  console.log('[5/11] Testing physics-engine OLS zero variance, positive slope & quadratic local max...');

  const flatLine = linearRegressionVBT([
    { load: 40, velocity: 0.8 },
    { load: 60, velocity: 0.8 },
    { load: 80, velocity: 0.8 },
  ]);
  if (flatLine === null) {
    throw new Error('Expected non-null flatLine regression');
  }
  assert.strictEqual(flatLine.rSquared, 0);
  assert.strictEqual(flatLine.f0, 0);

  const positiveSlope = linearRegressionVBT([
    { load: 40, velocity: 0.5 },
    { load: 60, velocity: 0.7 },
    { load: 80, velocity: 0.9 },
  ]);
  if (positiveSlope === null) {
    throw new Error('Expected non-null positiveSlope regression');
  }
  assert.ok(positiveSlope.slope > 0);
  assert.strictEqual(positiveSlope.f0, 0);
  assert.strictEqual(positiveSlope.f0_N, 0);
  assert.strictEqual(positiveSlope.pmax, 0);

  const quadCurve = quadraticRegressionVBT([
    { load: 20, velocity: 1.35 },
    { load: 40, velocity: 1.15 },
    { load: 60, velocity: 0.90 },
    { load: 80, velocity: 0.60 },
    { load: 100, velocity: 0.25 },
  ]);
  if (quadCurve === null) {
    throw new Error('Expected non-null quadCurve regression');
  }
  const { c2, c1 } = quadCurve.coefficients;
  const secondDerivAtPmax = 6 * c2 * quadCurve.pmaxLoad + 2 * c1;
  assert.ok(
    secondDerivAtPmax < 0,
    `Expected P''(pmaxLoad) < 0, got ${secondDerivAtPmax}`
  );
}

/**
 * 6. Verifica neutralizzazione CSV formula injection in excel-exporter.
 */
function testCsvFormulaInjectionSanitization(): void {
  console.log('[6/11] Testing excel-exporter CSV formula injection neutralization...');

  const buildProgramWithStrings = (
    athleteName: string,
    phaseName: string,
    weeklyFocus: string,
    exerciseName: string,
    notes: string,
    dayName: string
  ): WorkoutProgram => ({
    id: 'prog_d4',
    athleteName,
    sport: 'Calcio',
    goal: 'Forza',
    durationWeeks: 4,
    periodizationMethod: 'LINEAR',
    riskProfile: {
      level: 'low',
      score: 10,
      activePathologyCount: 0,
      criticalCategoryPresent: false,
      comorbidityBonusApplied: false,
      notes: [],
    },
    phases: [
      {
        phaseIndex: 1,
        name: phaseName,
        durationWeeks: 4,
        volumeTier: 'Medio',
        intensityPctRange: [70, 80],
        rpeCap: 8,
        weeklyFocus,
        sessions: [
          {
            dayName,
            focus: 'Focus Test',
            warmup: [],
            exercises: [
              {
                id: 'ex_1',
                name: exerciseName,
                category: 'Main',
                sets: 3,
                reps: '5',
                rpe: 8,
                restSec: 120,
                tempo: '3-0-1-0',
                notes,
              },
            ],
            cooldown: [],
            estimatedDurationMin: 45,
          },
        ],
      },
    ],
    rationale: {
      athleteProfile: 'Test',
      periodizationArchitecture: 'Test',
      biomechanicalPrescriptions: 'Test',
      vbtStrategy: 'Test',
      citations: [],
    },
    createdAt: '2026-12-19T00:00:00.000Z',
  });

  const csv = exportProgramToCSV(
    buildProgramWithStrings(
      '=CMD|calc',
      '+SUM(A1:A2)',
      '-1+1',
      '@HYPERLINK("x")',
      '\t=1+1',
      '\r=2+2'
    )
  );

  assert.ok(csv.includes("Atleta,'=CMD|calc"));
  assert.ok(csv.includes("'+SUM(A1:A2)"));
  assert.ok(csv.includes("'-1+1"));
  assert.ok(csv.includes("'@HYPERLINK"));
  assert.ok(csv.includes("'\t=1+1"));
  assert.ok(csv.includes('"\'\r=2+2"') || csv.includes("'\r=2+2"));
}

/**
 * 7. Verifica che SUPPORTED_RAG_EXTENSIONS non includa .xls e ammetta solo le 5 estensioni supportate.
 */
function testRagSupportedExtensions(): void {
  console.log('[7/11] Testing useRag SUPPORTED_RAG_EXTENSIONS excludes .xls...');
  assert.strictEqual(SUPPORTED_RAG_EXTENSIONS.includes('.xls'), false);
  assert.deepStrictEqual(
    [...SUPPORTED_RAG_EXTENSIONS],
    ['.xlsx', '.txt', '.csv', '.md', '.json']
  );
}

/**
 * 8. Verifica che isValidAuthSession rifiuti siloPartition fuori dalla allowlist canonica.
 */
function testAuthSessionSiloAllowlist(): void {
  console.log('[8/11] Testing AuthContext isValidAuthSession siloPartition allowlist...');

  const baseSession = buildSimulatedAuthSession({
    email: 'coach@t7.local',
    displayName: 'Coach Test',
    tier: TIER_LEVEL_ELITE,
    role: 'sc_coach',
    hasClinicalLicense: false,
    tenantId: 'club_d4',
  });

  const validSilos: readonly DataSiloPartition[] = [
    SILO1_CONSUMER,
    SILO1_PRO,
    SILO2_CLUB_BUNKER,
    SILO3_RESEARCH,
  ];
  for (const silo of validSilos) {
    assert.strictEqual(
      isValidAuthSession({
        ...baseSession,
        claims: { ...baseSession.claims, siloPartition: silo },
      }),
      true
    );
  }

  const invalidSilos: readonly string[] = [
    'silo_admin',
    'silo99_root',
    'public',
    '',
  ];
  for (const badSilo of invalidSilos) {
    assert.strictEqual(
      isValidAuthSession({
        ...baseSession,
        claims: { ...baseSession.claims, siloPartition: badSilo },
      }),
      false
    );
  }
}

/**
 * 9. Verifica matrice RBAC fail-closed di isAuthorizedForTeamAlerts.
 */
function testTeamAlertsRbacMatrix(): void {
  console.log('[9/11] Testing home-mock-data isAuthorizedForTeamAlerts fail-closed matrix...');

  const staffRoles: readonly UserRole[] = [
    'head_coach',
    'sc_coach',
    'physiotherapist',
    'team_doctor',
    'sports_doctor',
    'match_analyst',
    'admin',
  ];

  for (const role of staffRoles) {
    assert.strictEqual(isAuthorizedForTeamAlerts(TIER_LEVEL_CONSUMER, role), false);
    assert.strictEqual(isAuthorizedForTeamAlerts(TIER_LEVEL_PRO, role), false);
    assert.strictEqual(isAuthorizedForTeamAlerts(TIER_LEVEL_ELITE, role), true);
  }

  assert.strictEqual(isAuthorizedForTeamAlerts(TIER_LEVEL_ELITE, 'athlete'), false);
  assert.strictEqual(isAuthorizedForTeamAlerts(TIER_LEVEL_ELITE, 'researcher'), false);
  assert.strictEqual(isAuthorizedForTeamAlerts(TIER_LEVEL_PRO, 'athlete'), false);
  assert.strictEqual(isAuthorizedForTeamAlerts(TIER_LEVEL_CONSUMER, 'athlete'), false);
}

/**
 * 10. Verifica SSR RBAC su RosterListView e PrivateStaffChatView:
 * athlete e researcher devono ricevere la card di blocco invece del contenuto operativo.
 */
function testSsrRbacRosterAndCommunications(): void {
  console.log('[10/11] Testing SSR RBAC lock cards on RosterListView & PrivateStaffChatView...');

  const blockedRoles: readonly UserRole[] = ['athlete', 'researcher'];
  for (const role of blockedRoles) {
    const rosterBlockedHtml = renderToStaticMarkup(
      React.createElement(
        TierProvider,
        { defaultTier: TIER_LEVEL_ELITE, defaultRole: role, persistState: false },
        React.createElement(
          AthleteProvider,
          { persistState: false },
          React.createElement(RosterListView)
        )
      )
    );
    assert.strictEqual(rosterBlockedHtml.includes('Cerca atleta nel roster'), false);
    assert.ok(
      rosterBlockedHtml.includes('Accesso') || rosterBlockedHtml.includes('riservat')
    );

    const chatBlockedHtml = renderToStaticMarkup(
      React.createElement(
        TierProvider,
        { defaultTier: TIER_LEVEL_ELITE, defaultRole: role, persistState: false },
        React.createElement(PrivateStaffChatView)
      )
    );
    assert.strictEqual(chatBlockedHtml.includes('Testo messaggio privato'), false);
    assert.ok(
      chatBlockedHtml.includes('Accesso') || chatBlockedHtml.includes('riservat')
    );
  }

  const rosterAllowedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'sc_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(RosterListView)
      )
    )
  );
  assert.ok(rosterAllowedHtml.includes('Cerca atleta nel roster'));

  const chatAllowedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'sc_coach', persistState: false },
      React.createElement(PrivateStaffChatView)
    )
  );
  assert.ok(chatAllowedHtml.includes('Canali Cifrati'));
}

/**
 * 11. Verifica che il poster SVG di SplitKinematicViewport non contenga 'COCKPIT'
 * ne testo sovrapposto in alto a sinistra (`<text x="36" y="48">`).
 */
function testSplitKinematicViewportPoster(): void {
  console.log('[11/11] Testing SplitKinematicViewport SVG poster compliance...');

  const commaIdx = DEFAULT_SPRINT_POSTER_DATA_URL.indexOf(',');
  assert.ok(commaIdx > 0);
  const decodedSvg = decodeURIComponent(DEFAULT_SPRINT_POSTER_DATA_URL.slice(commaIdx + 1));

  assert.strictEqual(/cockpit/i.test(decodedSvg), false);
  assert.strictEqual(decodedSvg.includes('<text x="36" y="48"'), false);

  const html = renderToStaticMarkup(
    React.createElement(SplitKinematicViewport, {
      videoSrc: '',
      fps: 60,
      stickmanLandmarks: [],
      stickmanEdges: [],
      watermarkText: 'T7-TEST',
      homography: null,
      calibrationPoints: [],
      showGrid: false,
      isCalibrating: false,
    })
  );
  assert.strictEqual(/cockpit/i.test(html), false);
  const posterAttrMatch = /poster="data:image\/svg\+xml[^,]*,([^"]+)"/.exec(html);
  if (posterAttrMatch) {
    const renderedSvg = decodeURIComponent(posterAttrMatch[1]);
    assert.strictEqual(/cockpit/i.test(renderedSvg), false);
    assert.strictEqual(renderedSvg.includes('<text x="36" y="48"'), false);
  }
}

async function main(): Promise<void> {
  console.log('=== RUNNING D4 CRITICAL/HIGH AUDIT REGRESSION SUITE ===');
  await testTeamLoadFusionNanGuard();
  await testProAnalysisBiomechanicsAndLactate();
  await testVideoBiomechanicsHomographyGate();
  await testReadinessRegressions();
  testPhysicsEngineRegressions();
  testCsvFormulaInjectionSanitization();
  testRagSupportedExtensions();
  testAuthSessionSiloAllowlist();
  testTeamAlertsRbacMatrix();
  testSsrRbacRosterAndCommunications();
  testSplitKinematicViewportPoster();
  console.log('ALL 11 D4 AUDIT REGRESSION CHECKS PASSED (100% OK).');
}

main().catch((err: unknown) => {
  console.error('D4 AUDIT REGRESSION SUITE FAILED:', err);
  process.exit(1);
});
