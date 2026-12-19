/**
 * tests/vbt-pap-task026.test.ts
 * Suite di test unitari e SSR per TASK-026 (Universal VBT & Profilo Forza-Velocita — M05 Tier 2/3):
 * 1. Parser CSV/XLSX `ArrayBuffer` (ExcelJS dinamico), preservazione `load === 0` (corpo libero) e sanitizzazione formula-injection
 * 2. Gating encoder Tier 2 (solo manuali CSV/XLSX e T7) vs Tier 3 (Vitruve, GymAware, Beast, Speed4Lifts, ForceDecks)
 * 3. Motore server-equivalent `analyzeLoadVelocity` & `LocalSimulationAdapter.analyzeVbt`:
 *    `regressionModel` (`linear`, `polynomial`, `auto_linear`), `bodyMassKg` e `n = 2 / 3` senza `NaN` in `ci95`
 * 4. `LocalSimulationAdapter.analyzePap`: paired t-Student, `cohenD` (`pooledSD`), `singleJumpMdc` (MDC 95%)
 * 5. Rendering SSR di `ForceVelocityProfiler` e `PAPAnalysisView` (zero emoji, zero undefined/NaN).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ExcelJS from 'exceljs';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { BleProvider } from '../src/context/BleContext.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import { PAPAnalysisView } from '../src/components/pap/PAPAnalysisView.tsx';
import {
  DEFAULT_MVT_VELOCITY_MPS,
  ERR_THIRD_PARTY_ENCODER_TIER3_ONLY,
  ForceVelocityProfiler,
  IQR_MULTIPLIER,
  isThirdPartyEncoderAllowed,
  type VbtCalculatedResults,
} from '../src/features/analysis/index.ts';
import {
  aggregateRepsByLoad,
  parseMeasurementBuffer,
  readDelimitedText,
  sanitizeSpreadsheetCell,
} from '../src/parser/index.ts';
import { analyzeLoadVelocity } from '../src/physics/physics-engine.ts';
import { EXECUTION_SOURCE_LOCAL } from '../src/services/api/contracts.ts';
import { LocalSimulationAdapter } from '../src/services/api/local-simulation-adapter.ts';
import { TIER_LEVEL_ELITE, TIER_LEVEL_PRO } from '../src/types/tier.ts';

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

/**
 * 1. Verifica preservazione carico 0 kg (corpo libero), scarto < 0, sanitizzazione formule e parsing XLSX ArrayBuffer.
 */
async function testParserBodyweightXlsxAndSanitization(): Promise<void> {
  console.log('[1/5] Testing parser load=0 preservation, formula sanitization, and XLSX ArrayBuffer...');

  assert.strictEqual(sanitizeSpreadsheetCell('=CMD("calc")'), "'=CMD(\"calc\")");
  assert.strictEqual(sanitizeSpreadsheetCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.strictEqual(sanitizeSpreadsheetCell('-10'), '-10');

  const csvBodyweight = [
    'Athlete,Exercise,Load (kg),Mean Velocity (m/s)',
    'Luca Rossi,Bodyweight Squat,0,1.25',
    'Luca Rossi,Back Squat,40,0.98',
    'Luca Rossi,Back Squat,-10,1.40',
  ].join('\n');

  const parsedCsv = readDelimitedText(csvBodyweight, 'squat_bodyweight.csv');
  assert.strictEqual(parsedCsv.records.length, 2, 'load=0 deve restare, load=-10 deve essere scartato');
  const steps = aggregateRepsByLoad(parsedCsv.records);
  assert.strictEqual(steps[0].load, 0);
  assert.strictEqual(steps[1].load, 40);

  // Genera un vero workbook Excel .xlsx in memoria e verifica il parsing ArrayBuffer dinamico
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('VBT');
  ws.addRow(['Athlete', 'Exercise', 'Load (kg)', 'Mean Velocity (m/s)']);
  ws.addRow(['=HYPERLINK("http://evil")', 'Back Squat', 60, 0.85]);
  ws.addRow(['Marco Verdi', 'Back Squat', 80, 0.68]);
  ws.addRow(['Marco Verdi', 'Back Squat', 100, 0.51]);

  const rawBuf = await wb.xlsx.writeBuffer();
  const arrayBuffer = rawBuf instanceof ArrayBuffer ? rawBuf : Uint8Array.from(rawBuf).buffer;

  const xlsxResult = await parseMeasurementBuffer(arrayBuffer, 'test_vbt_session.xlsx');
  assert.strictEqual(xlsxResult.points.length, 3);
  assert.strictEqual(xlsxResult.points[0].load, 60);
  assert.strictEqual(xlsxResult.points[2].load, 100);
}

/**
 * 2. Verifica gating encoder di terze parti in Tier 2 vs Tier 3.
 */
function testThirdPartyEncoderTierGating(): void {
  console.log('[2/5] Testing Tier 2 vs Tier 3 third-party encoder gating...');

  assert.strictEqual(DEFAULT_MVT_VELOCITY_MPS, 0.30);
  assert.strictEqual(IQR_MULTIPLIER, 1.5);
  assert.ok(ERR_THIRD_PARTY_ENCODER_TIER3_ONLY.length > 0);

  // Tier 2: manuali generici e T7 permessi; terze parti bloccate
  assert.strictEqual(isThirdPartyEncoderAllowed(TIER_LEVEL_PRO, 'squat_manuale.xlsx', 'Generico', ['Load (kg)', 'Velocity']), true);
  assert.strictEqual(isThirdPartyEncoderAllowed(TIER_LEVEL_PRO, 't7_encoder_export.csv', 'VBT T7', ['Load', 'Vmean']), true);
  assert.strictEqual(isThirdPartyEncoderAllowed(TIER_LEVEL_PRO, 'vitruve_session.csv', 'Vitruve Encoder', ['Load', 'Mean Velocity']), false);
  assert.strictEqual(isThirdPartyEncoderAllowed(TIER_LEVEL_PRO, 'session.xlsx', 'Pedana di Forza (Hawkin Dynamics / ForceDecks / Kistler)', ['ForceZ']), false);

  // Tier 3: tutti gli encoder sbloccati
  assert.strictEqual(isThirdPartyEncoderAllowed(TIER_LEVEL_ELITE, 'vitruve_session.csv', 'Vitruve Encoder', ['Load', 'Mean Velocity']), true);
  assert.strictEqual(isThirdPartyEncoderAllowed(TIER_LEVEL_ELITE, 'gymaware_export.csv', 'GymAware', ['Load', 'Velocity']), true);
}

/**
 * 3. Verifica modelli lineare/polinomiale, bodyMassKg e protezione NaN con n = 2 e n = 3.
 */
async function testVbtModelsBodyMassAndSmallN(): Promise<void> {
  console.log('[3/5] Testing regressionModel, bodyMassKg, and n=2/n=3 ci95 zero-NaN...');

  const threePoints = [
    { load: 40, velocity: 1.05 },
    { load: 70, velocity: 0.78 },
    { load: 100, velocity: 0.50 },
  ];

  const twoPoints = [
    { load: 40, velocity: 1.05 },
    { load: 80, velocity: 0.65 },
  ];

  const res2 = analyzeLoadVelocity(twoPoints, { mvt: 0.30, regressionModel: 'linear' });
  assert.ok(res2 !== null);
  assert.ok(Number.isFinite(res2.rm1.estimated));
  assert.ok(Number.isFinite(res2.rm1.ci95Min) && Number.isFinite(res2.rm1.ci95Max));

  const res3Poly = analyzeLoadVelocity(threePoints, { mvt: 0.30, regressionModel: 'polynomial' });
  assert.ok(res3Poly !== null);
  assert.ok(Number.isFinite(res3Poly.rm1.ci95[0]) && Number.isFinite(res3Poly.rm1.ci95[1]));

  const adapter = new LocalSimulationAdapter();
  const baseResp = await adapter.analyzeVbt({
    exerciseName: 'Squat',
    mvt: 0.30,
    regressionModel: 'linear',
    points: threePoints,
  });
  const massResp = await adapter.analyzeVbt({
    exerciseName: 'Squat',
    mvt: 0.30,
    regressionModel: 'linear',
    bodyMassKg: 75,
    points: threePoints,
  });
  assert.ok(baseResp.data.result && massResp.data.result);
  assert.ok(
    (massResp.data.result.f0_N ?? 0) > (baseResp.data.result.f0_N ?? 0),
    'Includere bodyMassKg deve aumentare F0 totale di sistema (N)'
  );
}

/**
 * 4. Verifica adapter PAP server-side (paired t-test, Cohen's d con pooledSD, MDC 95%).
 */
async function testPapAdapterAndStats(): Promise<void> {
  console.log('[4/5] Testing LocalSimulationAdapter.analyzePap (paired t-test, Cohen d, MDC 95%)...');
  const adapter = new LocalSimulationAdapter();

  const papResp = await adapter.analyzePap({
    jumpType: 'CMJ',
    baselineJumps: [38.5, 39.0, 38.7],
    postJumps: [41.5, 42.0, 41.8],
    contactTimeMs: 210,
  });
  assert.ok(papResp.data.potentiation.cohenD !== undefined && Number.isFinite(papResp.data.potentiation.cohenD));
  assert.ok(papResp.data.pairedTTest.df === 2);
  assert.ok(Number.isFinite(papResp.data.pairedTTest.pValue));
  assert.ok(papResp.data.singleJumpMdc.mdcPercent > 0);
}

/**
 * 5. Verifica rendering SSR di ForceVelocityProfiler e PAPAnalysisView.
 */
function testSsrForceVelocityAndPap(): void {
  console.log('[5/5] Testing SSR rendering of ForceVelocityProfiler and PAPAnalysisView...');

  const sampleResults: VbtCalculatedResults = {
    modelType: 'quadratic',
    coefficients: { c2: -0.00002, c1: -0.006, c0: 1.32 },
    outlierCount: 1,
    oneRM: { value: 132.5, ci95Min: 126.0, ci95Max: 139.0, margin: 6.5 },
    f0_N: 1680,
    f0_kg: 171.2,
    v0: 1.32,
    pmax: 554,
    pmaxLoad: 85.6,
    pmaxVelocity: 0.66,
    slope: -0.008,
    intercept: 1.32,
    rSquared: 0.992,
    see: 0.021,
    equation: 'v = -0.00002*L^2 - 0.006*L + 1.32',
    qualityLabel: 'Ottimale',
    sfvPercent: 12,
    imbalanceLabel: 'Profilo Bilanciato',
    mannZones: [],
    velocitySteps: [],
  };

  const fvHtml = renderToStaticMarkup(
    React.createElement(ForceVelocityProfiler, {
      points: [
        { load: 40, velocity: 1.02 },
        { load: 80, velocity: 0.65 },
      ],
      results: sampleResults,
      mvt: 0.30,
      executionSource: EXECUTION_SOURCE_LOCAL,
    })
  );
  assert.ok(fvHtml.includes('Polinomiale 2° grado'));
  assert.ok(fvHtml.includes('Outlier filtrati IQR: 1'));
  assert.ok(fvHtml.includes('Calcolo locale'));
  assert.strictEqual(EMOJI_PATTERN.test(fvHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(fvHtml), false);

  const papHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'sc_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          { allowedTier: TIER_LEVEL_PRO },
          React.createElement(PAPAnalysisView)
        )
      )
    )
  );
  assert.ok(papHtml.includes('t-Student Appaiato'));
  assert.ok(papHtml.includes('Soglia MDC 95%'));
  assert.ok(papHtml.includes("Cohen&#x27;s d") || papHtml.includes("Cohen's d"));
  assert.strictEqual(EMOJI_PATTERN.test(papHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(papHtml), false);
}

async function main(): Promise<void> {
  console.log('=== RUNNING TASK-026 UNIVERSAL VBT & PAP TEST SUITE ===');
  await testParserBodyweightXlsxAndSanitization();
  testThirdPartyEncoderTierGating();
  await testVbtModelsBodyMassAndSmallN();
  await testPapAdapterAndStats();
  testSsrForceVelocityAndPap();
  console.log('ALL TASK-026 UNIVERSAL VBT & PAP TESTS PASSED.');
}

main().catch((err: unknown) => {
  console.error('TASK-026 TEST SUITE FAILED:', err);
  process.exit(1);
});
