/**
 * tests/parser-suite.test.ts
 * Suite di verifica per il modulo `src/parser/*`:
 * 1. readDelimitedText (CSV virgola, CSV europeo punto-e-virgola + virgola decimale, TSV, righe sporche)
 * 2. detectInstrumentType (Encoder VBT, Pedana di Forza, Optojump, Generale)
 * 3. aggregateRepsByLoad & toLoadVelocityPoints (aggregazione per carico, ordinamento, best vs mean)
 * 4. parseMeasurementFile end-to-end e resilienza su input vuoti/malformati
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti in MAIUSCOLO, JSDoc).
 */

import assert from 'node:assert';
import {
  aggregateRepsByLoad,
  detectInstrumentType,
  parseMeasurementFile,
  readDelimitedText,
  toLoadVelocityPoints,
  type RawRepetition,
} from '../src/parser/index.ts';

const EXPECTED_CSV_STEPS = 3;
const EXPECTED_EU_LOAD_MIN = 80;
const EXPECTED_REPS_AT_100KG = 2;
const EXPECTED_MEAN_VEL_100KG = 0.72;
const EXPECTED_MAX_VEL_100KG = 0.74;
const VELOCITY_TOLERANCE = 1e-3;

const SAMPLE_CSV_VITRUVE = [
  'Athlete,Exercise,Load (kg),Mean Velocity (m/s),Power (W)',
  'Elena Bianchi,Back Squat,60,0.98,576',
  'Elena Bianchi,Back Squat,80,0.82,643',
  'Elena Bianchi,Back Squat,100,0.65,637',
].join('\n');

const SAMPLE_EUROPEAN_SEMICOLON_CSV = [
  'Atleta;Esercizio;Carico (kg);Velocita (m/s)',
  'Marco Verdi;Panca Piana;80,5;0,85',
  'Marco Verdi;Panca Piana;80,5;0,81',
  'Marco Verdi;Panca Piana;95;0,62',
].join('\n');

const SAMPLE_TSV_PREAMBLE = [
  'Export Encoder Session',
  'Date\tDevice\tLoad\tVmean\tReps',
  '2026-12-01\tVitruve\t100\t0.70\t1',
  '2026-12-01\tVitruve\t100\t0.74\t2',
  '2026-12-01\tVitruve\t120\t0.54\t1',
].join('\n');

/**
 * Verifica che due numeri in virgola mobile coincidano entro una tolleranza data.
 *
 * @param actual - Valore calcolato
 * @param expected - Valore atteso
 * @param tolerance - Scarto massimo tollerato
 * @param label - Descrizione dell'asserzione
 */
function assertNear(actual: number, expected: number, tolerance: number, label: string): void {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: atteso ${expected} +- ${tolerance}, ricevuto ${actual}`
  );
}

/**
 * Testa il parsing di testo delimitato CSV, CSV europeo con punto e virgola e TSV con preambolo.
 */
function testReadDelimitedTextFormats(): void {
  console.log('[1/4] Testing readDelimitedText (CSV, EU semicolon, TSV with preamble)...');

  const csvDataset = readDelimitedText(SAMPLE_CSV_VITRUVE, 'sessione_squat.csv');
  assert.strictEqual(csvDataset.records.length, EXPECTED_CSV_STEPS);
  assert.strictEqual(csvDataset.athleteName, 'Elena Bianchi');
  assert.strictEqual(csvDataset.exerciseName, 'Squat');

  const euDataset = readDelimitedText(SAMPLE_EUROPEAN_SEMICOLON_CSV, 'test_panca.csv');
  assert.strictEqual(euDataset.records.length, EXPECTED_CSV_STEPS);
  assert.strictEqual(euDataset.athleteName, 'Marco Verdi');
  assert.strictEqual(euDataset.exerciseName, 'Panca Piana');
  assert.ok(euDataset.records[0].load >= EXPECTED_EU_LOAD_MIN);
  assertNear(euDataset.records[0].velocity, 0.85, VELOCITY_TOLERANCE, 'EU decimal comma velocity');

  const tsvDataset = readDelimitedText(SAMPLE_TSV_PREAMBLE, 'Luca_Neri_Squat.tsv');
  assert.strictEqual(tsvDataset.records.length, EXPECTED_CSV_STEPS);
  assertNear(tsvDataset.records[0].velocity, 0.70, VELOCITY_TOLERANCE, 'TSV preamble row 1');
  assertNear(tsvDataset.records[2].load, 120, VELOCITY_TOLERANCE, 'TSV preamble row 3 load');
}

/**
 * Testa la classificazione automatica dello strumento di misura dalle intestazioni e dai record.
 */
function testInstrumentDetection(): void {
  console.log('[2/4] Testing detectInstrumentType...');

  const vbtInstrument = detectInstrumentType(
    ['Load (kg)', 'Mean Velocity (m/s)', 'Peak Velocity'],
    [{ load: 80, velocity: 0.82 }]
  );
  assert.strictEqual(vbtInstrument.type, 'VBT');

  const forceInstrument = detectInstrumentType(['Timestamp', 'ForceZ', 'RFD', 'Impulse']);
  assert.strictEqual(forceInstrument.type, 'FORCE_PLATE');

  const jumpInstrument = detectInstrumentType(['Athlete', 'CMJ', 'Flight_Time', 'Contact_Time']);
  assert.strictEqual(jumpInstrument.type, 'JUMP_TEST');

  const genericInstrument = detectInstrumentType(['ColumnA', 'ColumnB']);
  assert.strictEqual(genericInstrument.type, 'GENERAL_TABULAR');
}

/**
 * Testa l'aggregazione delle ripetizioni per carico e la conversione a LoadVelocityPoint.
 */
function testLoadAggregation(): void {
  console.log('[3/4] Testing aggregateRepsByLoad & toLoadVelocityPoints...');

  const rawReps: RawRepetition[] = [
    { load: 120, velocity: 0.54, power: 635 },
    { load: 100, velocity: 0.70, power: 686 },
    { load: 100, velocity: 0.74, power: 726 },
    { load: -10, velocity: 1.0 },
    { load: 80, velocity: NaN },
  ];

  const steps = aggregateRepsByLoad(rawReps);
  assert.strictEqual(steps.length, 2, 'Solo i carichi validi 100 e 120 devono restare');
  assert.strictEqual(steps[0].load, 100);
  assert.strictEqual(steps[0].repsCount, EXPECTED_REPS_AT_100KG);
  assertNear(steps[0].meanVelocity, EXPECTED_MEAN_VEL_100KG, VELOCITY_TOLERANCE, 'meanVelocity 100kg');
  assertNear(steps[0].maxVelocity, EXPECTED_MAX_VEL_100KG, VELOCITY_TOLERANCE, 'maxVelocity 100kg');
  assert.strictEqual(steps[1].load, 120);

  const meanPoints = toLoadVelocityPoints(steps, false);
  const bestPoints = toLoadVelocityPoints(steps, true);
  assertNear(meanPoints[0].velocity, EXPECTED_MEAN_VEL_100KG, VELOCITY_TOLERANCE, 'toLoadVelocityPoints mean');
  assertNear(bestPoints[0].velocity, EXPECTED_MAX_VEL_100KG, VELOCITY_TOLERANCE, 'toLoadVelocityPoints best');
}

/**
 * Testa parseMeasurementFile end-to-end includendo file vuoti, malformati e righe duplicate.
 */
function testParseMeasurementFileEndToEnd(): void {
  console.log('[4/4] Testing parseMeasurementFile end-to-end & malformed guard...');

  const result = parseMeasurementFile(SAMPLE_EUROPEAN_SEMICOLON_CSV, 'Marco_Verdi_Panca.csv');
  assert.strictEqual(result.instrument.type, 'VBT');
  assert.strictEqual(result.athleteName, 'Marco Verdi');
  assert.strictEqual(result.exerciseName, 'Panca Piana');
  assert.strictEqual(result.rawRecordsCount, EXPECTED_CSV_STEPS);
  assert.strictEqual(result.points.length, 2);

  const emptyResult = parseMeasurementFile('', 'vuoto.csv');
  assert.strictEqual(emptyResult.points.length, 0);
  assert.strictEqual(emptyResult.rawRecordsCount, 0);

  const malformedResult = parseMeasurementFile('foo,bar\nabc,xyz\n12', 'corrotto.csv');
  assert.strictEqual(malformedResult.points.length, 0);
  assert.strictEqual(malformedResult.rawRecordsCount, 0);
}

testReadDelimitedTextFormats();
testInstrumentDetection();
testLoadAggregation();
testParseMeasurementFileEndToEnd();
console.log('ALL PARSER SUITE TESTS PASSED.');
