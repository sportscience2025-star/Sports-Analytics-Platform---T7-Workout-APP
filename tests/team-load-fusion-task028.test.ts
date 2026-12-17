/**
 * tests/team-load-fusion-task028.test.ts
 * Suite di test unitari e SSR per TASK-028 (Team GPS/HRV Fusion, Dual-Role Weighting & Cold Start — FLOW-4C #16):
 * 1. `normalizeDualRoleWeights` (75/15 -> 0.833/0.167 somma 1.0; 0/0 -> 1.0/0.0 senza NaN; negativi/NaN sanitizzati)
 * 2. `mapTacticalRoleToOpenApi` (tutti i 9 `TacticalRole` canonici -> codici OpenAPI) & `resolveColdStartLevel` (3 livelli)
 * 3. `teamLoadFusionClient.calculateMicrocycleZScore` (gating Tier 3/Silo 2, `lnRmssd`, `compositeReadinessZ`,
 *    coupling lagged 24/48/72h, `roleWeightsApplied`, banda `±20%` Silo 3)
 * 4. `UnifiedExportService`: `.xlsx` sbloccato (`protected: false`), `.pptx` e `.pdf` (`preferCloudEngine5: true`) su Engine 5
 * 5. Rendering SSR di `ColdStartCohortBadge`, `DualRoleWeightingPanel` e `TeamLoadFusionView` (Tier 3 vs Tier 2 `FeatureGate`).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import {
  ColdStartCohortBadge,
  DualRoleWeightingPanel,
  TeamLoadFusionView,
} from '../src/features/analysis/index.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  ERR_TEAM_FUSION_SILO2_REQUIRED,
  ERR_TEAM_FUSION_TIER3_ONLY,
  createTeamLoadFusionClient,
  mapTacticalRoleToOpenApi,
  normalizeDualRoleWeights,
  resolveColdStartLevel,
} from '../src/services/api/team-load-fusion-client.ts';
import {
  CLOUD_EXPORT_ENDPOINT,
  UnifiedExportService,
} from '../src/services/export/UnifiedExportService.ts';
import { InMemoryStorageEngine, SyncQueueService } from '../src/services/storage/index.ts';
import type { TacticalRole } from '../src/types/athlete.ts';
import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

/**
 * 1. Verifica normalizzazione pesi doppio ruolo, mapper canonico OpenAPI e Cold Start 3-livelli.
 */
function testDualRoleWeightsMapperAndColdStart(): void {
  console.log('[1/4] Testing dual-role weighting invariant, OpenAPI mapper, and 3-level Cold Start...');

  const w7515 = normalizeDualRoleWeights(75, 15);
  assert.strictEqual(w7515.primaryWeight, 0.833);
  assert.strictEqual(w7515.secondaryWeight, 0.167);
  assert.ok(Math.abs(w7515.primaryWeight + w7515.secondaryWeight - 1.0) < 1e-6);
  assert.strictEqual(w7515.isZeroMinutesFallback, false);

  const wZero = normalizeDualRoleWeights(0, 0);
  assert.strictEqual(wZero.primaryWeight, 1.0);
  assert.strictEqual(wZero.secondaryWeight, 0.0);
  assert.strictEqual(wZero.isZeroMinutesFallback, true);

  const wNegNan = normalizeDualRoleWeights(-10, Number.NaN);
  assert.strictEqual(wNegNan.primaryWeight, 1.0);
  assert.strictEqual(wNegNan.secondaryWeight, 0.0);

  const allRoles: readonly TacticalRole[] = [
    'goalkeeper',
    'center_back',
    'full_back',
    'defensive_midfielder',
    'central_midfielder',
    'attacking_midfielder',
    'winger',
    'striker',
    'generic_athlete',
  ];
  for (const role of allRoles) {
    assert.ok(mapTacticalRoleToOpenApi(role).length > 0);
  }
  assert.strictEqual(mapTacticalRoleToOpenApi('full_back'), 'TERZINO_FLUIDIFICANTE');
  assert.strictEqual(mapTacticalRoleToOpenApi('winger'), 'ALA_ATTACCO');

  assert.strictEqual(resolveColdStartLevel(30, 1), 'INDIVIDUAL_HISTORICAL');
  assert.strictEqual(resolveColdStartLevel(10, 4), 'CLUB_COHORT_WEIGHTED_MEDIAN');
  assert.strictEqual(resolveColdStartLevel(5, 1), 'SILO3_BENCHMARK_BAND_20');
}

/**
 * 2. Verifica client Engine 3 (`POST /api/v1/team/z-score-microcycle`) su gating e calcoli.
 */
async function testTeamLoadFusionClient(): Promise<void> {
  console.log('[2/4] Testing TeamLoadFusionClient Tier 3 / Silo 2 gating and Z-Score DTO...');
  const client = createTeamLoadFusionClient({ cloudEnabled: false });

  let tierRejected = false;
  try {
    await client.calculateMicrocycleZScore({
      tier: TIER_LEVEL_PRO,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'CLUB_01',
      athleteId: 'ath_01',
      athleteHistoryDays: 45,
      clubCohortSize: 5,
      gpsVendor: 'Catapult',
      primaryRole: 'full_back',
      primaryMinutes: 90,
      secondaryMinutes: 0,
      currentMicrocycleMetrics: {
        hrvRmssdMs: 48.5,
        pvtReactionTimeMs: 245,
        totalGpsDistanceM: 28400,
        highSpeedRunningDistanceM: 3200,
        sprintDistanceM: 850,
        accelerationsCount: 64,
      },
    });
  } catch (err: unknown) {
    tierRejected =
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_TEAM_FUSION_TIER3_ONLY;
  }
  assert.strictEqual(tierRejected, true);

  let siloRejected = false;
  try {
    await client.calculateMicrocycleZScore({
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO1_PRO,
      clubId: 'CLUB_01',
      athleteId: 'ath_01',
      athleteHistoryDays: 45,
      clubCohortSize: 5,
      gpsVendor: 'Catapult',
      primaryRole: 'full_back',
      primaryMinutes: 90,
      secondaryMinutes: 0,
      currentMicrocycleMetrics: {
        hrvRmssdMs: 48.5,
        pvtReactionTimeMs: 245,
        totalGpsDistanceM: 28400,
        highSpeedRunningDistanceM: 3200,
        sprintDistanceM: 850,
        accelerationsCount: 64,
      },
    });
  } catch (err: unknown) {
    siloRejected =
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_TEAM_FUSION_SILO2_REQUIRED;
  }
  assert.strictEqual(siloRejected, true);

  const res = await client.calculateMicrocycleZScore({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_01',
    athleteId: 'ath_01',
    athleteHistoryDays: 2,
    clubCohortSize: 1,
    gpsVendor: 'STATSports',
    primaryRole: 'full_back',
    secondaryRole: 'winger',
    primaryMinutes: 75,
    secondaryMinutes: 15,
    currentMicrocycleMetrics: {
      hrvRmssdMs: 48.5,
      pvtReactionTimeMs: 245,
      totalGpsDistanceM: 28400,
      highSpeedRunningDistanceM: 3200,
      sprintDistanceM: 850,
      accelerationsCount: 64,
    },
  });

  assert.strictEqual(res.data.baselineMode, 'SILO3_BENCHMARK_BAND_20');
  assert.strictEqual(res.data.confidenceBandPct, 20);
  assert.ok(Number.isFinite(res.data.lnRmssd) && res.data.lnRmssd > 0);
  assert.ok(Number.isFinite(res.data.compositeReadinessZ));
  assert.ok(Number.isFinite(res.data.laggedCoupling48hR));
  const weightSum = Object.values(res.data.roleWeightsApplied).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(weightSum - 1.0) < 1e-6);
}

/**
 * 3. Verifica instradamento UnifiedExportService (.xlsx sbloccato vs Engine 5 su .pptx/.pdf pesante).
 */
async function testUnifiedExportRouting(): Promise<void> {
  console.log('[3/4] Testing UnifiedExportService unlocked XLSX and Cloud Engine 5 routing...');
  const syncQueue = new SyncQueueService(new InMemoryStorageEngine());
  const requestedUrls: string[] = [];

  const exporter = new UnifiedExportService({
    syncQueue,
    apiBaseUrl: 'https://api.t7-test.local',
    useCloudBackend: true,
    isOnlineFn: () => true,
    fetchFn: async (input) => {
      requestedUrls.push(String(input));
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
    },
  });

  const xlsxRes = await exporter.export({
    format: 'xlsx',
    filename: 'team-fusion-test',
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    title: 'Team Fusion XLSX',
    headers: ['Metrica', 'Valore'],
    rows: [['ln(rMSSD)', 3.88]],
  });
  assert.strictEqual(xlsxRes.ok, true);
  assert.strictEqual(xlsxRes.protected, false);
  assert.strictEqual(xlsxRes.deliveryMode, 'LOCAL_BLOB');

  const pptxRes = await exporter.export({
    format: 'pptx',
    filename: 'team-fusion-deck',
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_01',
    title: 'Team Fusion PPTX',
    headers: ['Metrica', 'Valore'],
    rows: [['Z', 0.45]],
  });
  assert.strictEqual(pptxRes.deliveryMode, 'CLOUD_ENGINE_5');

  const heavyPdfRes = await exporter.export({
    format: 'pdf',
    filename: 'team-fusion-dossier',
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_01',
    title: 'Heavy Multi-Athlete Dossier',
    preferCloudEngine5: true,
  });
  assert.strictEqual(heavyPdfRes.deliveryMode, 'CLOUD_ENGINE_5');
  assert.strictEqual(requestedUrls.filter((u) => u.includes(CLOUD_EXPORT_ENDPOINT)).length, 2);
}

/**
 * 4. Verifica rendering SSR di ColdStartCohortBadge, DualRoleWeightingPanel e TeamLoadFusionView.
 */
function testSsrTeamFusionComponents(): void {
  console.log('[4/4] Testing SSR rendering of TASK-028 components and Tier 3 FeatureGate...');

  const badgeHtml = renderToStaticMarkup(
    React.createElement(ColdStartCohortBadge, {
      baselineMode: 'SILO3_BENCHMARK_BAND_20',
      individualHistoryDays: 2,
      clubCohortSize: 1,
      confidenceBandPct: 20,
    })
  );
  assert.ok(badgeHtml.includes('Baseline di ruolo temporanea'));
  assert.ok(badgeHtml.includes('±20%'));

  const dualHtml = renderToStaticMarkup(
    React.createElement(DualRoleWeightingPanel, {
      primaryRole: 'full_back',
      secondaryRole: 'winger',
      primaryMinutes: 0,
      secondaryMinutes: 0,
      onPrimaryRoleChange: () => undefined,
      onSecondaryRoleChange: () => undefined,
      onPrimaryMinutesChange: () => undefined,
      onSecondaryMinutesChange: () => undefined,
    })
  );
  assert.ok(dualHtml.includes('w1 + w2 = 1.000'));
  assert.ok(dualHtml.includes('TERZINO_FLUIDIFICANTE'));
  assert.ok(dualHtml.includes('Guardia 0/0 minuti attiva'));

  const tier3Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'sc_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(TeamLoadFusionView)
      )
    )
  );
  assert.ok(tier3Html.includes('team-load-fusion-root'));
  assert.ok(tier3Html.includes('Excel (.xlsx Sbloccato)'));
  assert.ok(tier3Html.includes('PowerPoint (.pptx Engine 5)'));
  assert.strictEqual(EMOJI_PATTERN.test(tier3Html), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(tier3Html), false);

  const tier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'sc_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(TeamLoadFusionView)
      )
    )
  );
  assert.ok(tier2Html.includes('Tier 3 Elite'));
  assert.strictEqual(tier2Html.includes('team-load-fusion-root'), false);
}

async function main(): Promise<void> {
  console.log('=== RUNNING TASK-028 TEAM GPS/HRV FUSION TEST SUITE ===');
  testDualRoleWeightsMapperAndColdStart();
  await testTeamLoadFusionClient();
  await testUnifiedExportRouting();
  testSsrTeamFusionComponents();
  console.log('ALL TASK-028 TEAM GPS/HRV FUSION TESTS PASSED.');
}

main().catch((err: unknown) => {
  console.error('TASK-028 TEST SUITE FAILED:', err);
  process.exit(1);
});
