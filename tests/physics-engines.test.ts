/**
 * tests/physics-engines.test.ts
 * Suite di verifica metrologica SI e matematica per i motori biomeccanici e statistici T7.
 * Eseguibile nativamente con: npx tsx tests/physics-engines.test.ts
 */

import assert from 'node:assert';
import {
  STANDARD_GRAVITY_MPS2,
  CM_PER_METER,
  MS_PER_SECOND,
  type LoadVelocityPoint,
} from '../src/types/physics.ts';
import {
  linearRegressionVBT,
  autoSelectRegressionVBT,
  estimate1RM,
  analyzeLoadVelocity,
  generateVBTProgression,
  generateBryanMannVBTTable,
  calculateForce,
  calculatePower,
  calculateRSI,
  calculateRSISi,
  MAX_PROGRESSION_WEEKS,
  QUALITY_LABEL_EXCELLENT,
} from '../src/physics/physics-engine.ts';
import {
  analyzePowerCurve,
  convertLoadKgToForceN,
  convertForceNToLoadKg,
} from '../src/physics/power-curve.ts';
import {
  calculatePearsonCorrelation,
  calculatePairedTTest,
  calculateHedgesG,
  calculatePotentiationPercent,
  calculatePotentiationResponse,
  evaluateSingleJumpMDC,
  decomposeRSI,
  linearRegression,
  evaluatePowerVsRsiMatrix,
  DEFAULT_REFERENCE_BODY_MASS_KG,
  MIN_PEARSON_CI_SAMPLES,
} from '../src/physics/pap-stats-engine.ts';
import {
  calculateMedicineBallThrow,
  MIN_RELEASE_ANGLE_DEG,
  MAX_RELEASE_ANGLE_DEG,
} from '../src/physics/medicine-ball-physics.ts';
import {
  TestRegistry,
  normalizeContactTimeToMs,
  convertContactTimeMsToSec,
} from '../src/physics/test-registry.ts';
import { parseJumpCSV } from '../src/physics/pap-benchmark-data.ts';
import { evaluatePAPCoachState } from '../src/physics/pap-coach-engine.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FLOAT_TOLERANCE = 1e-4;

/**
 * Verifica che due numeri siano finiti e vicini entro una tolleranza assoluta.
 *
 * @param actual - Valore osservato.
 * @param expected - Valore atteso.
 * @param tolerance - Tolleranza massima ammessa.
 * @param label - Etichetta descrittiva per diagnostica.
 */
function assertApprox(actual: number, expected: number, tolerance: number, label: string): void {
  assert.strictEqual(Number.isFinite(actual), true, `${label}: valore non finito (${actual})`);
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: atteso ${expected} +/- ${tolerance}, ottenuto ${actual}`
  );
}

console.log('=== RUNNING PHYSICS & SI METROLOGY TEST SUITE ===');

// ----------------------------------------------------------------------------
// 1. COSTANTE DI GRAVITA SI UNICA (STANDARD_GRAVITY_MPS2 = 9.80665)
// ----------------------------------------------------------------------------
console.log('[1/6] Testing SI gravity constant and elementary mechanics...');
assert.strictEqual(STANDARD_GRAVITY_MPS2, 9.80665, 'STANDARD_GRAVITY_MPS2 deve essere 9.80665 m/s^2');
assertApprox(calculateForce(100), 980.665, FLOAT_TOLERANCE, 'Force(100 kg)');
assert.strictEqual(calculateForce(0), 0);
assert.strictEqual(calculateForce(-20), 0);
assert.strictEqual(calculateForce(NaN), 0);
assert.strictEqual(calculateForce(Infinity), 0);
assertApprox(calculatePower(980.665, 1.0), 980.665, FLOAT_TOLERANCE, 'Power(980.665 N, 1 m/s)');
assert.strictEqual(calculatePower(Infinity, 1.0), 0);
assert.strictEqual(calculatePower(100, NaN), 0);

// ----------------------------------------------------------------------------
// 2. REGRESSIONE OLS CARICO-VELOCITA, 1RM, OUTLIER E PROGRESSIONE VBT
// ----------------------------------------------------------------------------
console.log('[2/6] Testing OLS load-velocity regression, 1RM, outliers, and VBT progression...');
// Profilo lineare noto: V(L) = -0.01 * L + 1.50
// v0 = 1.50 m/s, f0 = 150 kg, F0_N = 150 * 9.80665 = 1470.9975 N
// Pmax = (F0_N * v0) / 4 = 551.6240625 W
// 1RM a MVT = 0.30 m/s => (0.30 - 1.50) / -0.01 = 120.0 kg
const exactLinearData: LoadVelocityPoint[] = [
  { load: 20, velocity: 1.30 },
  { load: 50, velocity: 1.00 },
  { load: 80, velocity: 0.70 },
  { load: 110, velocity: 0.40 },
];

const linReg = linearRegressionVBT(exactLinearData);
if (linReg === null) {
  assert.fail('linearRegressionVBT deve restituire un risultato valido');
}
assertApprox(linReg.slope, -0.01, FLOAT_TOLERANCE, 'OLS slope');
assertApprox(linReg.intercept, 1.5, FLOAT_TOLERANCE, 'OLS intercept');
assertApprox(linReg.v0, 1.5, FLOAT_TOLERANCE, 'OLS v0 (m/s)');
assertApprox(linReg.f0, 150, FLOAT_TOLERANCE, 'OLS f0 (kg)');
assertApprox(linReg.f0_N, 150 * STANDARD_GRAVITY_MPS2, FLOAT_TOLERANCE, 'OLS F0 (N)');
assertApprox(
  linReg.pmax,
  (150 * STANDARD_GRAVITY_MPS2 * 1.5) / 4,
  FLOAT_TOLERANCE,
  'OLS Pmax (W)'
);
assertApprox(linReg.rSquared, 1.0, FLOAT_TOLERANCE, 'OLS R^2');
assert.strictEqual(linReg.qualityLabel, QUALITY_LABEL_EXCELLENT, 'qualityLabel deve essere ECCELLENTE');
assert.strictEqual(EMOJI_PATTERN.test(linReg.qualityLabel), false, 'qualityLabel non deve contenere emoji');
assert.strictEqual(linReg.outlierCount, 0);

const oneRM = estimate1RM(linReg, 0.30);
assertApprox(oneRM.value, 120.0, FLOAT_TOLERANCE, '1RM stimato (kg) a MVT = 0.30 m/s');
assert.ok(Number.isFinite(oneRM.ci95Min) && Number.isFinite(oneRM.ci95Max));

const analysis = analyzeLoadVelocity(exactLinearData, { mvt: 0.30 });
if (analysis === null) {
  assert.fail('analyzeLoadVelocity deve restituire un risultato valido');
}
assertApprox(analysis.rm1.value, 120.0, FLOAT_TOLERANCE, 'analyzeLoadVelocity 1RM');
assertApprox(analysis.f0_N ?? 0, 150 * STANDARD_GRAVITY_MPS2, FLOAT_TOLERANCE, 'analyzeLoadVelocity F0_N');
assert.strictEqual(EMOJI_PATTERN.test(analysis.qualityLabel ?? ''), false, 'Zero emoji in analyzeLoadVelocity qualityLabel');

// Verifica rimozione outlier singola e conteggio coerente in autoSelectRegressionVBT
const noisyData: LoadVelocityPoint[] = [
  { load: 20, velocity: 1.30 },
  { load: 40, velocity: 1.10 },
  { load: 60, velocity: 0.90 },
  { load: 80, velocity: 0.70 },
  { load: 100, velocity: 0.50 },
  { load: 70, velocity: 1.85 }, // outlier evidente
];
const autoWithOutlier = autoSelectRegressionVBT(noisyData);
if (autoWithOutlier === null) {
  assert.fail('autoSelectRegressionVBT deve restituire un risultato valido');
}
assert.strictEqual(autoWithOutlier.outlierCount, 1, 'autoSelectRegressionVBT deve rimuovere 1 outlier una sola volta');
assert.strictEqual(autoWithOutlier.n, 5, 'autoSelectRegressionVBT deve mantenere i 5 punti puliti');

// Guardia settimane generateVBTProgression
assert.strictEqual(generateVBTProgression(120, linReg, 4).length, 4);
assert.strictEqual(generateVBTProgression(120, linReg, MAX_PROGRESSION_WEEKS).length, MAX_PROGRESSION_WEEKS);
assert.strictEqual(generateVBTProgression(120, linReg, 0).length, 0);
assert.strictEqual(generateVBTProgression(120, linReg, -5).length, 0);
assert.strictEqual(generateVBTProgression(120, linReg, MAX_PROGRESSION_WEEKS + 1).length, 0);
assert.strictEqual(generateVBTProgression(120, linReg, NaN).length, 0);
assert.strictEqual(generateVBTProgression(120, linReg, Infinity).length, 0);

// ----------------------------------------------------------------------------
// 3. UNITA RSI, TEST REGISTRY 'tc (s)' -> ms E PARSING CSV
// ----------------------------------------------------------------------------
console.log('[3/6] Testing RSI SI units, TestRegistry tc (s) conversion, and CSV parsing...');
assertApprox(calculateRSISi(0.40, 0.20), 2.0, FLOAT_TOLERANCE, 'calculateRSISi(0.40 m, 0.20 s)');
assertApprox(calculateRSI(40, 0.20), 2.0, FLOAT_TOLERANCE, 'calculateRSI(40 cm, 0.20 s)');
assertApprox(calculateRSI(0.40, 0.20), 2.0, FLOAT_TOLERANCE, 'calculateRSI(0.40 m, 0.20 s)');
assert.strictEqual(calculateRSISi(0, 0.20), 0);
assert.strictEqual(calculateRSISi(0.40, 0), 0);
assert.strictEqual(calculateRSISi(-0.40, 0.20), 0);
assert.strictEqual(calculateRSISi(NaN, 0.20), 0);
assert.strictEqual(calculateRSISi(Infinity, 0.20), 0);
assert.strictEqual(calculateRSI(40, NaN), 0);
assert.strictEqual(calculateRSI(Infinity, 0.20), 0);

const detectedUnits = TestRegistry.detectHeaderUnits(['Atleta', 'Tipo Salto', 'h (cm)', 'tc (s)'], 'JUMP_TEST');
assert.strictEqual(detectedUnits.contactTime, 's', 'detectHeaderUnits deve rilevare tc (s) in secondi');

const validatedFromSecHeader = TestRegistry.validateRecord(
  { athlete: 'Test Athlete', exercise: 'DJ 30cm', jumpHeight: 38.0, contactTime: 0.19 },
  'JUMP_TEST',
  detectedUnits
);
assert.strictEqual(validatedFromSecHeader.valid, true);
assert.strictEqual(validatedFromSecHeader.sanitized.contactTime, 190, '0.19 s deve convertirsi in 190 ms prima del clamping');

const validatedFromAliasKey = TestRegistry.validateRecord(
  { athlete: 'Test Athlete', exercise: 'DJ 30cm', jumpHeight: 38.0, 'tc (s)': 0.20 },
  'JUMP_TEST'
);
assert.strictEqual(validatedFromAliasKey.valid, true);
assert.strictEqual(validatedFromAliasKey.sanitized.contactTime, 200, 'chiave tc (s) = 0.20 deve diventare 200 ms');

const tcSecFromRegistry = convertContactTimeMsToSec(validatedFromAliasKey.sanitized.contactTime as number);
assertApprox(
  calculateRSISi(38.0 / CM_PER_METER, tcSecFromRegistry),
  calculateRSI(38.0, 0.20),
  FLOAT_TOLERANCE,
  'Coerenza unita tra TestRegistry (ms -> s) e calculateRSI'
);
assert.strictEqual(normalizeContactTimeToMs(0.03, 's'), 50, '0.03 s -> 30 ms clampato al minimo 50 ms');
assert.strictEqual(normalizeContactTimeToMs(1.5, 's'), 1000, '1.5 s -> 1500 ms clampato al massimo 1000 ms');
assert.strictEqual(normalizeContactTimeToMs(NaN, 's'), null);

const csvSample = [
  'Atleta,Tipo,Condizione,Altezza (cm),tc (s)',
  'Luca,DJ,pre,38.0,0.20',
  'Luca,DJ,post,40.0,0.20',
].join('\n');
const parsedCsv = parseJumpCSV(csvSample);
assert.strictEqual(parsedCsv.allJumps.length, 2);
assert.strictEqual(parsedCsv.preJumps[0].contactTimeMs, 200, 'CSV tc (s) convertito in ms');
assertApprox(parsedCsv.preJumps[0].rsi ?? 0, 1.9, FLOAT_TOLERANCE, 'CSV RSI coerente con calculateRSISi');
assert.strictEqual(MS_PER_SECOND, 1000);

// ----------------------------------------------------------------------------
// 4. CURVA DI POTENZA SI (F0 IN NEWTON, L0 IN KG) ED EDGE CASES
// ----------------------------------------------------------------------------
console.log('[4/6] Testing Power Curve SI unit consistency and edge cases...');
const f0SiNewtons = convertLoadKgToForceN(150);
assertApprox(convertForceNToLoadKg(f0SiNewtons), 150, FLOAT_TOLERANCE, 'round-trip kg -> N -> kg');

const powerAnalysis = analyzePowerCurve(exactLinearData, f0SiNewtons, 1.5, 0);
assertApprox(powerAnalysis.f0, f0SiNewtons, FLOAT_TOLERANCE, 'PowerCurve F0 (N)');
assertApprox(powerAnalysis.l0, 150, FLOAT_TOLERANCE, 'PowerCurve L0 (kg)');
assertApprox(powerAnalysis.optimalLoad, 75.0, 0.1, 'PowerCurve L_opt (kg)');
assertApprox(powerAnalysis.optimalVelocity, 0.75, 0.01, 'PowerCurve V_opt (m/s)');
assertApprox(powerAnalysis.pmax, 551.6, 0.2, 'PowerCurve Pmax (W) coerente con F0*V0/4');
assert.ok(powerAnalysis.curvePoints.length > 0);
for (const pt of powerAnalysis.curvePoints) {
  assert.ok(
    Number.isFinite(pt.load) && Number.isFinite(pt.velocity) && Number.isFinite(pt.power),
    'Ogni punto della curva deve essere finito'
  );
}

// Edge cases: 0, negativi, NaN, Infinity
const edgeCasesPower = [
  analyzePowerCurve([], 0, 0, 0),
  analyzePowerCurve([], -500, -2, -70),
  analyzePowerCurve([], NaN, NaN, NaN),
  analyzePowerCurve(
    [{ load: NaN, velocity: Infinity }, { load: -5, velocity: 1.2 }],
    Infinity,
    Infinity,
    Infinity
  ),
];
for (const res of edgeCasesPower) {
  assert.ok(Number.isFinite(res.pmax) && res.pmax >= 0, 'pmax finito >= 0 su edge case');
  assert.ok(Number.isFinite(res.optimalLoad) && res.optimalLoad >= 0, 'optimalLoad finito >= 0');
  assert.ok(Number.isFinite(res.optimalVelocity) && res.optimalVelocity >= 0, 'optimalVelocity finito >= 0');
  assert.ok(Number.isFinite(res.f0) && res.f0 > 0, 'f0 fallback finito > 0');
  assert.ok(Number.isFinite(res.l0) && res.l0 > 0, 'l0 fallback finito > 0');
  assert.ok(Number.isFinite(res.v0) && res.v0 > 0, 'v0 fallback finito > 0');
  assert.ok(res.curvePoints.every((p) => Number.isFinite(p.load) && Number.isFinite(p.velocity) && Number.isFinite(p.power)));
}

// ----------------------------------------------------------------------------
// 5. MOTORE STATISTICO PAP: PEARSON (n=2,3,5), PAIRED T-TEST, COHEN'S D, MDC 95%
// ----------------------------------------------------------------------------
console.log('[5/6] Testing PAP stats engine: Pearson n=2/3/5, paired t-test, Cohen d, MDC 95%...');
assert.strictEqual(MIN_PEARSON_CI_SAMPLES, 4);

// Pearson n = 2
const pearsonN2 = calculatePearsonCorrelation([1, 2], [2, 4]);
assert.strictEqual(pearsonN2.n, 2);
assert.strictEqual(pearsonN2.r, 0);
assert.ok(Number.isFinite(pearsonN2.ci95[0]) && Number.isFinite(pearsonN2.ci95[1]));

// Pearson n = 3 (critico: n - 3 = 0 non deve mai produrre NaN in ci95)
const pearsonN3 = calculatePearsonCorrelation([1, 2, 3], [2.1, 3.9, 6.2]);
assert.strictEqual(pearsonN3.n, 3);
assert.ok(Number.isFinite(pearsonN3.r) && pearsonN3.r > 0.9);
assert.ok(Number.isFinite(pearsonN3.ci95[0]) && Number.isFinite(pearsonN3.ci95[1]), 'Pearson n=3 ci95 senza NaN');
assert.deepStrictEqual(pearsonN3.ci95, [-1, 1], 'Pearson n=3 deve restituire intervallo limitato [-1, 1]');

// Pearson n = 5 (Fisher-z CI95 valido)
const pearsonN5 = calculatePearsonCorrelation([1, 2, 3, 4, 5], [2.0, 4.1, 5.9, 8.2, 9.8]);
assert.strictEqual(pearsonN5.n, 5);
assert.ok(pearsonN5.r > 0.99);
assert.ok(
  Number.isFinite(pearsonN5.ci95[0]) &&
    Number.isFinite(pearsonN5.ci95[1]) &&
    pearsonN5.ci95[0] >= -1 &&
    pearsonN5.ci95[1] <= 1 &&
    pearsonN5.ci95[0] < pearsonN5.ci95[1],
  'Pearson n=5 deve calcolare IC95 valido in [-1, 1]'
);
assert.strictEqual(pearsonN5.isSignificant, true);

// Pearson con valori NaN/Infinity filtrati
const pearsonDirty = calculatePearsonCorrelation([1, NaN, 2, 3, 4, Infinity], [2, 5, 4, 6, 8, 10]);
assert.strictEqual(pearsonDirty.n, 4);
assert.ok(Number.isFinite(pearsonDirty.r) && Number.isFinite(pearsonDirty.ci95[0]) && Number.isFinite(pearsonDirty.ci95[1]));

// Paired t-test + Hedges' g pooledSD + Cohen's d in calculatePotentiationResponse
const preSeries = [38.5, 39.0, 38.7, 38.8];
const postSeries = [41.6, 42.1, 41.9, 42.0];
const paired = calculatePairedTTest(preSeries, postSeries);
assert.strictEqual(paired.df, 3);
assert.ok(paired.tStat > 10, 'paired tStat positivo elevato');
assert.ok(paired.pValue < 0.05 && paired.isSignificant, 'paired t-test significativo');
assert.ok(Number.isFinite(paired.cohenD) && paired.cohenD > 0.8);
assert.ok(Number.isFinite(paired.mdc95 ?? 0) && (paired.mdc95 ?? 0) > 0, 'MDC 95% calcolato e finito');

const hedges = calculateHedgesG(preSeries, postSeries);
assert.ok(hedges.pooledSD > 0, 'pooledSD positivo');
const meanPre = preSeries.reduce((a, b) => a + b, 0) / preSeries.length;
const meanPost = postSeries.reduce((a, b) => a + b, 0) / postSeries.length;
const papResp = calculatePotentiationResponse(meanPre, meanPost, { pooledSD: hedges.pooledSD });
assert.strictEqual(papResp.classification, 'Responder');
assert.strictEqual(papResp.isResponder, true);
assert.ok(typeof papResp.cohenD === 'number' && Number.isFinite(papResp.cohenD) && papResp.cohenD > 0.8);
assert.strictEqual(papResp.effectSize, 'Grande');

// Guardie baseline <= 0, MDC 95%, decomposeRSI, linearRegression e matrice Power vs RSI
assert.strictEqual(calculatePotentiationPercent(0, 40), 0);
assert.strictEqual(calculatePotentiationPercent(-10, 40), 0);
assert.strictEqual(calculatePotentiationPercent(NaN, 40), 0);

const mdcReal = evaluateSingleJumpMDC('CMJ', 38.0, 41.0);
assert.strictEqual(mdcReal.isRealChange, true);
assert.strictEqual(mdcReal.classification, 'Potenziamento Reale');
const mdcNoise = evaluateSingleJumpMDC('CMJ', 38.0, 39.0);
assert.strictEqual(mdcNoise.isRealChange, false);
const mdcInvalid = evaluateSingleJumpMDC('CMJ', NaN, Infinity);
assert.strictEqual(mdcInvalid.isRealChange, false);
assert.strictEqual(mdcInvalid.deltaPercent, 0);

const rsiDecompBad = decomposeRSI(NaN, Infinity, 0, -1, NaN, 40);
assert.strictEqual(Number.isFinite(rsiDecompBad.deltaRsiPct), true);
assert.strictEqual(Number.isFinite(rsiDecompBad.deltaTcPct), true);
assert.strictEqual(Number.isFinite(rsiDecompBad.deltaHeightPct), true);

const linBad = linearRegression([1, NaN, 2, 3], [2, 4, Infinity, 6]);
assert.strictEqual(linBad.n, 2);
assert.ok(Number.isFinite(linBad.slope) && Number.isFinite(linBad.intercept));

assert.strictEqual(DEFAULT_REFERENCE_BODY_MASS_KG, 70);
const matrixRes = evaluatePowerVsRsiMatrix(14.0, 1.4, 1.5, NaN);
assert.strictEqual(matrixRes.classification, 'DEFICIT_RFD_PRECOCE');

// ----------------------------------------------------------------------------
// 6. CINEMATICA PALLA MEDICA: 45°, 90°, INFINITY, -10
// ----------------------------------------------------------------------------
console.log('[6/6] Testing Medicine Ball ballistic physics (45 deg, 90 deg, Infinity, -10)...');
assert.strictEqual(MIN_RELEASE_ANGLE_DEG, 5);
assert.strictEqual(MAX_RELEASE_ANGLE_DEG, 85);

// 45° standard
const mb45 = calculateMedicineBallThrow({ mass: 3.0, distance: 10.0, releaseAngle: 45 });
assert.strictEqual(mb45.valid, true);
assert.ok(Number.isFinite(mb45.exitVelocity) && mb45.exitVelocity > 8 && mb45.exitVelocity < 12);
assert.ok(Number.isFinite(mb45.meanPower) && mb45.meanPower > 0);
assertApprox(mb45.peakPower, mb45.meanPower * 2, 0.2, 'med-ball peakPower ~= 2 * meanPower');
assert.ok(mb45.trajectory.length > 0);
assert.ok(mb45.trajectory.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));

// 90° (clamped a 85°, zero divisione per zero e zero NaN)
const mb90 = calculateMedicineBallThrow({ mass: 3.0, distance: 10.0, releaseAngle: 90 });
assert.strictEqual(mb90.valid, true);
assert.ok(Number.isFinite(mb90.exitVelocity) && mb90.exitVelocity > 0, '90 deg non deve produrre NaN/Infinity');
assert.ok(Number.isFinite(mb90.peakHeight) && mb90.peakHeight > 0);
assert.ok(mb90.trajectory.length > 0);
assert.ok(mb90.trajectory.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), 'traiettoria a 90 deg senza NaN');

// Infinity inputs -> invalid sicuro, zero NaN/Infinity
const mbInfDist = calculateMedicineBallThrow({ mass: 3.0, distance: Infinity, releaseAngle: 45 });
assert.strictEqual(mbInfDist.valid, false);
assert.strictEqual(mbInfDist.exitVelocity, 0);
assert.strictEqual(mbInfDist.trajectory.length, 0);

const mbInfAngle = calculateMedicineBallThrow({ mass: 3.0, distance: 10.0, releaseAngle: Infinity });
assert.strictEqual(mbInfAngle.valid, false);
assert.strictEqual(mbInfAngle.exitVelocity, 0);

// -10 inputs: distanza negativa -> invalid; angolo negativo -> clamped a MIN_RELEASE_ANGLE_DEG (5°) senza NaN
const mbNegDist = calculateMedicineBallThrow({ mass: 3.0, distance: -10, releaseAngle: 45 });
assert.strictEqual(mbNegDist.valid, false);
assert.strictEqual(mbNegDist.exitVelocity, 0);

const mbNegAngle = calculateMedicineBallThrow({ mass: 3.0, distance: 10.0, releaseAngle: -10 });
assert.strictEqual(mbNegAngle.valid, true);
assert.ok(Number.isFinite(mbNegAngle.exitVelocity) && mbNegAngle.exitVelocity > 0);
assert.ok(mbNegAngle.trajectory.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));

// ----------------------------------------------------------------------------
// 7. BRYAN MANN VBT TABLE EDGE CASES & PAP COACH ENGINE
// ----------------------------------------------------------------------------
console.log('[7/7] Testing generateBryanMannVBTTable edge cases & evaluatePAPCoachState...');

assert.deepStrictEqual(generateBryanMannVBTTable(0, linReg, 'Squat'), []);
assert.deepStrictEqual(generateBryanMannVBTTable(-50, linReg, 'Squat'), []);
assert.deepStrictEqual(generateBryanMannVBTTable(NaN, linReg, 'Squat'), []);
assert.deepStrictEqual(generateBryanMannVBTTable(Infinity, linReg, 'Squat'), []);
assert.deepStrictEqual(generateBryanMannVBTTable(160, null, 'Squat'), []);
assert.deepStrictEqual(generateBryanMannVBTTable(160, undefined, 'Squat'), []);

const steepNegativeRegression = {
  ...linReg,
  predictVelocity: (loadKg: number): number => 1.5 - 0.02 * loadKg,
};
const steepTable = generateBryanMannVBTTable(160, steepNegativeRegression, 'Squat');
assert.strictEqual(steepTable.length, 5);
assert.ok(
  steepTable.every(
    (row) =>
      Number.isFinite(row.velocity) &&
      row.velocity >= 0 &&
      Number.isFinite(row.forceN) &&
      Number.isFinite(row.powerW) &&
      row.powerW >= 0
  ),
  'generateBryanMannVBTTable con pendenza negativa ripida non deve produrre NaN o velocita negative'
);

const zeroSlopeRegression = {
  ...linReg,
  predictVelocity: (): number => 0.85,
};
const benchTable = generateBryanMannVBTTable(120, zeroSlopeRegression, 'Panca Piana');
assert.strictEqual(benchTable.length, 5);
assert.strictEqual(benchTable[0].targetVelocity, '<0.35 m/s');
const squatTable = generateBryanMannVBTTable(120, zeroSlopeRegression, 'Squat');
assert.strictEqual(squatTable[0].targetVelocity, '<0.50 m/s');

// PAP Coach Engine: Potenziamento Reale, Fatica Reale (stiffness), Invariato (NaN/0)
const coachPotentiation = evaluatePAPCoachState({
  tTest: {
    tStat: 8.5,
    df: 3,
    pValue: 0.002,
    isSignificant: true,
    meanDiff: 3.1,
    meanDifference: 3.1,
    sdDiff: 0.5,
    cohenD: 2.1,
    mdc95: 1.2,
  },
  meanPreHeightCm: 38.0,
  meanPostHeightCm: 41.1,
  athleteAge: 24,
  bodyMassKg: 78,
});
assert.strictEqual(coachPotentiation.diagnosis, 'POTENZIAMENTO_REALE');
assert.strictEqual(coachPotentiation.fatigueType, 'NESSUNA_FATICA');

const coachStiffnessFatigue = evaluatePAPCoachState({
  tTest: {
    tStat: -4.2,
    df: 4,
    pValue: 0.01,
    isSignificant: true,
    meanDiff: -2.4,
    meanDifference: -2.4,
    sdDiff: 0.8,
    cohenD: -1.4,
    mdc95: 1.5,
  },
  rsiDecomposition: {
    deltaRsiPct: -8.0,
    deltaTcPct: 6.5,
    deltaHeightPct: -2.0,
    mechanism: 'Fatica da stiffness',
    interpretation: 'Allungamento tempo di contatto',
    stiffnessDeficitPct: 6.5,
    contractileFatiguePct: 2.0,
  },
  meanPreHeightCm: 40.0,
  meanPostHeightCm: 37.6,
  athleteAge: 32,
  bodyMassKg: 88,
});
assert.strictEqual(coachStiffnessFatigue.diagnosis, 'FATICA_REALE');
assert.strictEqual(coachStiffnessFatigue.fatigueType, 'FATICA_REATTIVA_STIFFNESS');

const coachNoiseNan = evaluatePAPCoachState({
  tTest: {
    tStat: 0,
    df: 0,
    pValue: NaN,
    isSignificant: false,
    meanDiff: NaN,
    meanDifference: NaN,
    sdDiff: NaN,
    cohenD: NaN,
  },
  meanPreHeightCm: 0,
  meanPostHeightCm: NaN,
});
assert.strictEqual(coachNoiseNan.diagnosis, 'INVARIATO_RUMORE');
assert.ok(
  Number.isFinite(coachNoiseNan.optimalRecoveryMinutes[0]) &&
    Number.isFinite(coachNoiseNan.optimalRecoveryMinutes[1])
);

console.log('ALL PHYSICS & SI METROLOGY TESTS PASSED.');
