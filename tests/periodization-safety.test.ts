/**
 * tests/periodization-safety.test.ts
 * Suite di sicurezza clinica, matching su confini di parola, scalatura dinamica del macrociclo
 * e riduzione del volume di scarico (-40%) per T7 Workout Platform.
 * Eseguibile nativamente con: npx tsx tests/periodization-safety.test.ts
 */

import assert from 'node:assert';
import { allExercises, kneeClinicalExercises } from '../src/data/exercises/index.ts';
import { getConditionById } from '../src/data/conditions/index.ts';
import {
  analyzeRiskProfile,
  classifyExercises,
  hasKneeCondition,
  matchesExerciseRule,
} from '../src/logic/risk-analyzer.ts';
import {
  generateWorkoutProgram,
  MIN_PROGRAM_WEEKS,
  MAX_PROGRAM_WEEKS,
} from '../src/logic/periodization.ts';
import {
  DELOAD_VOLUME_FACTOR,
  computeDeloadSets,
  normalizeEquipmentLabel,
} from '../src/logic/session-builder.ts';
import type { ClinicalCondition } from '../src/types/clinical.ts';
import type { Exercise } from '../src/types/exercise.ts';
import type { WorkoutProgram } from '../src/types/program.ts';

// ============================================================================
// COSTANTI DI TEST
// ============================================================================

const TARGET_PROGRAM_WEEKS: readonly number[] = [4, 8, 12, 16, 24, 52] as const;
const EXPECTED_KNEE_CATALOG_COUNT = 32;
const CLINICAL_KNEE_PREFIX = 'cli_';

const REAL_CONDITION_IDS = {
  lumbarHernia: 'hernia_disk',
  aclTear: 'lesione_lca',
  postOpAcl: 'post_op_lca',
  shoulderImpingement: 'impingement',
  rotatorCuffPartial: 'cuffia_rotatori_parziale',
  hypertension: 'hypertension',
  osteoporosis: 'osteoporosi',
} as const;

// ============================================================================
// HELPER DI VERIFICA
// ============================================================================

/**
 * Risolve una condizione clinica reale dal catalogo e fallisce esplicitamente se assente.
 *
 * @param id - Identificatore della condizione clinica in src/data/conditions
 * @returns Oggetto ClinicalCondition garantito definito
 */
function requireCondition(id: string): ClinicalCondition {
  const found = getConditionById(id);
  assert.ok(found, `Condizione clinica obbligatoria non trovata: ${id}`);
  return found;
}

/**
 * Ispeziona ricorsivamente un oggetto WorkoutProgram verificando l'assenza assoluta di
 * NaN, Infinity e della sottostringa letterale 'undefined' in qualsiasi campo serializzabile.
 *
 * @param value - Valore o nodo dell'albero del programma da validare
 * @param path - Percorso descrittivo del nodo per messaggi di errore puntuali
 */
function assertNoNaNOrUndefinedStrings(value: unknown, path: string): void {
  if (typeof value === 'number') {
    assert.strictEqual(Number.isFinite(value), true, `Valore numerico non finito rilevato in ${path}: ${String(value)}`);
    return;
  }
  if (typeof value === 'string') {
    assert.strictEqual(
      value.toLowerCase().includes('undefined'),
      false,
      `Stringa 'undefined' rilevata in ${path}: "${value}"`
    );
    assert.strictEqual(
      /\bNaN\b/.test(value),
      false,
      `Stringa 'NaN' rilevata in ${path}: "${value}"`
    );
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoNaNOrUndefinedStrings(item, `${path}[${idx}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, propVal] of Object.entries(value)) {
      if (propVal !== undefined) {
        assertNoNaNOrUndefinedStrings(propVal, `${path}.${key}`);
      }
    }
  }
}

/**
 * Somma il numero totale di serie prescritte tra tutti gli esercizi target di una fase.
 *
 * @param program - Programma generato
 * @param phaseIndexOneBased - Indice 1-based della fase da analizzare
 * @returns Somma totale delle serie nella fase
 */
function getPhaseTotalSets(program: WorkoutProgram, phaseIndexOneBased: number): number {
  const phase = program.phases[phaseIndexOneBased - 1];
  assert.ok(phase, `Fase ${phaseIndexOneBased} non trovata nel programma`);
  return phase.sessions.reduce(
    (phaseAcc, session) =>
      phaseAcc + session.exercises.reduce((sessAcc, ex) => sessAcc + ex.sets, 0),
    0
  );
}

/**
 * Verifica che nessun esercizio classificato come excluded compaia in alcuna fase o sessione
 * del programma generato per le condizioni cliniche indicate.
 *
 * @param conditions - Elenco delle condizioni cliniche attive
 * @param program - Programma generato da verificare
 * @param label - Etichetta descrittiva del caso di test
 */
function assertZeroExcludedExercisesInProgram(
  conditions: ClinicalCondition[],
  program: WorkoutProgram,
  label: string
): void {
  const classified = classifyExercises(allExercises, conditions);
  const excludedIdSet = new Set(classified.excluded.map((ex) => ex.id));

  for (const phase of program.phases) {
    for (const session of phase.sessions) {
      for (const ex of session.exercises) {
        assert.strictEqual(
          excludedIdSet.has(ex.id),
          false,
          `[${label}] Esercizio escluso prescritto in Fase ${phase.phaseIndex} (${session.dayName}): ${ex.id} (${ex.name})`
        );
      }
    }
  }
}

console.log('=== RUNNING CLINICAL SAFETY & PERIODIZATION SUITE ===');

// ----------------------------------------------------------------------------
// 1. Word-Boundary Rule Matching (zero falsi positivi da sottostringa)
// ----------------------------------------------------------------------------
console.log('[1/7] Testing matchesExerciseRule word-boundary precision...');

const syntheticNarrowBench: Exercise = {
  id: 'test_narrow_01',
  name: 'Narrow Grip Bench Press',
  nameEn: 'Narrow Grip Bench Press',
  primaryMuscle: 'Tricipiti',
  muscles: ['Tricipiti', 'Petto'],
  type: 'Multiarticolare',
  level: 'Intermedio',
  equipment: 'Bilanciere',
  quality: 'Forza',
  execution: { steps: ['Spingi il bilanciere verso l alto con presa stretta.'] },
  errors: [],
  description: 'Panca a presa stretta per tricipiti.',
  tags: ['spinta'],
};

assert.strictEqual(
  matchesExerciseRule(syntheticNarrowBench, 'Row'),
  false,
  "'Row' non deve matchare 'Narrow Grip Bench Press'"
);

const overheadThrow = allExercises.find((e) => e.id === 'pwr_u05');
assert.ok(overheadThrow, 'pwr_u05 (Overhead Med Ball Throw) deve esistere nel catalogo');
assert.strictEqual(
  matchesExerciseRule(overheadThrow, 'Row'),
  false,
  "'Row' non deve matchare 'Overhead Med Ball Throw'"
);

const barbellBench = allExercises.find((e) => e.id === 'ch_b01');
assert.ok(barbellBench, 'ch_b01 (Panca Piana Bilanciere) deve esistere nel catalogo');
assert.strictEqual(
  matchesExerciseRule(barbellBench, 'Lanci'),
  false,
  "'Lanci' non deve matchare 'Panca Piana Bilanciere'"
);

const cableRow = allExercises.find((e) => e.id === 'hyp_bk02');
assert.ok(cableRow, 'hyp_bk02 (Cable Row) deve esistere nel catalogo');
assert.strictEqual(matchesExerciseRule(cableRow, 'Row'), true, "'Row' deve matchare 'Cable Row'");

const heavyPullups = allExercises.find((e) => e.id === 'frc_ps06');
assert.ok(heavyPullups, 'frc_ps06 (Pull-ups Pesanti) deve esistere nel catalogo');
assert.strictEqual(
  matchesExerciseRule(heavyPullups, 'Pull-up'),
  true,
  "'Pull-up' deve matchare il plurale 'Pull-ups Pesanti'"
);

const rehabRdl = allExercises.find((e) => e.id === 'cli_20');
assert.ok(rehabRdl, 'cli_20 (Stacco Rumeno con Bilanciere) deve esistere nel catalogo');
assert.strictEqual(
  matchesExerciseRule(rehabRdl, 'Deadlift'),
  true,
  "'Deadlift' deve matchare cli_20 tramite nameEn bilingue"
);

assert.strictEqual(matchesExerciseRule(barbellBench, ''), false, 'Pattern vuoto non deve escludere');
assert.strictEqual(matchesExerciseRule(barbellBench, '   '), false, 'Pattern blank non deve escludere');
assert.strictEqual(matchesExerciseRule(barbellBench, 'General'), true, "'General' deve matchare sempre");

// ----------------------------------------------------------------------------
// 2. Sicurezza Clinica su 5+ Condizioni Reali (zero esercizi esclusi)
// ----------------------------------------------------------------------------
console.log('[2/7] Testing zero excluded exercises across 5+ real clinical conditions...');

const herniaDisk = requireCondition(REAL_CONDITION_IDS.lumbarHernia);
const aclTear = requireCondition(REAL_CONDITION_IDS.aclTear);
const postOpAcl = requireCondition(REAL_CONDITION_IDS.postOpAcl);
const shoulderImpingement = requireCondition(REAL_CONDITION_IDS.shoulderImpingement);
const rotatorCuff = requireCondition(REAL_CONDITION_IDS.rotatorCuffPartial);
const hypertension = requireCondition(REAL_CONDITION_IDS.hypertension);
const osteoporosis = requireCondition(REAL_CONDITION_IDS.osteoporosis);

const conditionTestCases: ReadonlyArray<{ readonly label: string; readonly conditions: ClinicalCondition[] }> = [
  { label: 'Ernia Discale Lombare', conditions: [herniaDisk] },
  { label: 'Lesione LCA Conservativa', conditions: [aclTear] },
  { label: 'Ricostruzione LCA Post-Op', conditions: [postOpAcl] },
  { label: 'Sindrome Impingement Spalla', conditions: [shoulderImpingement] },
  { label: 'Lesione Parziale Cuffia Rotatori', conditions: [rotatorCuff] },
  { label: 'Ipertensione Arteriosa', conditions: [hypertension] },
  { label: 'Osteoporosi', conditions: [osteoporosis] },
  { label: 'Comorbilita Multi-Distretto (Ernia + Impingement + LCA)', conditions: [herniaDisk, shoulderImpingement, aclTear] },
];

for (const testCase of conditionTestCases) {
  const riskProfile = analyzeRiskProfile(testCase.conditions);
  const program = generateWorkoutProgram(
    {
      athleteName: `Paziente ${testCase.label}`,
      patientType: 'Clinico',
      level: 'Intermedio',
      goal: 'Forza',
      weeks: 12,
      days: 3,
    },
    riskProfile,
    testCase.conditions
  );

  assert.strictEqual(program.periodizationMethod, 'CLINICAL', `[${testCase.label}] Metodo deve essere CLINICAL`);
  assertZeroExcludedExercisesInProgram(testCase.conditions, program, testCase.label);

  // Ogni seduta deve comunque prescrivere esercizi sicuri (inclusi casi con adattamento General come ipertensione/osteoporosi)
  for (const phase of program.phases) {
    for (const session of phase.sessions) {
      assert.ok(
        session.exercises.length > 0,
        `[${testCase.label}] Fase ${phase.phaseIndex} (${session.dayName}) deve contenere esercizi sicuri`
      );
    }
  }

  assertNoNaNOrUndefinedStrings(program, `program(${testCase.label})`);
}

// ----------------------------------------------------------------------------
// 3. Nessuna forzatura cli_* (ginocchio) su condizioni NON-ginocchio
// ----------------------------------------------------------------------------
console.log('[3/7] Testing non-knee conditions never receive forced cli_* knee exercises...');

const nonKneeConditions: readonly ClinicalCondition[] = [
  shoulderImpingement,
  rotatorCuff,
  herniaDisk,
  hypertension,
  osteoporosis,
];

for (const cond of nonKneeConditions) {
  assert.strictEqual(hasKneeCondition([cond]), false, `${cond.id} non deve essere rilevata come patologia ginocchio`);

  const program = generateWorkoutProgram(
    {
      athleteName: `Paziente ${cond.id}`,
      patientType: 'Clinico',
      weeks: 12,
      days: 3,
    },
    analyzeRiskProfile([cond]),
    [cond]
  );

  for (const phase of program.phases) {
    assert.strictEqual(
      phase.kneeRomLimitDeg,
      undefined,
      `[${cond.id}] Fase ${phase.phaseIndex} non deve avere kneeRomLimitDeg`
    );
    for (const session of phase.sessions) {
      for (const ex of session.exercises) {
        assert.strictEqual(
          ex.id.startsWith(CLINICAL_KNEE_PREFIX),
          false,
          `[${cond.id}] Esercizio ginocchio forzato ${ex.id} (${ex.name}) trovato in Fase ${phase.phaseIndex}`
        );
      }
    }
  }
}

// Verifica che una condizione di ginocchio reale (LCA) selezioni esercizi sicuri del ginocchio
assert.strictEqual(hasKneeCondition([aclTear]), true, 'lesione_lca deve essere riconosciuta come patologia ginocchio');
const aclProgram = generateWorkoutProgram(
  { athleteName: 'Paziente LCA', patientType: 'Clinico', weeks: 12, days: 3 },
  analyzeRiskProfile([aclTear]),
  [aclTear]
);
const aclAllIds = aclProgram.phases.flatMap((p) => p.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
assert.ok(
  aclAllIds.some((id) => id.startsWith(CLINICAL_KNEE_PREFIX)),
  'Una patologia reale del ginocchio (lesione_lca) deve includere esercizi riabilitativi sicuri del ginocchio'
);

// ----------------------------------------------------------------------------
// 4. Rimozione fallback non sicuro quando il pool sicuro e vuoto
// ----------------------------------------------------------------------------
console.log('[4/7] Testing safe empty sessions + Italian clinical warning when safe pool is empty...');

const totalExclusionCondition: ClinicalCondition = {
  id: 'synthetic_total_contraindication',
  name: 'Controindicazione Assoluta Test',
  category: 'speciali',
  description: 'Condizione sintetica di stress test con esclusione totale del catalogo.',
  riskLevel: 'high',
  exclusions: ['General'],
  adaptations: [],
};

const exhaustedProgram = generateWorkoutProgram(
  { athleteName: 'Paziente Critico', patientType: 'Clinico', weeks: 8, days: 3 },
  analyzeRiskProfile([totalExclusionCondition], [totalExclusionCondition]),
  [totalExclusionCondition]
);

for (const phase of exhaustedProgram.phases) {
  for (const session of phase.sessions) {
    assert.strictEqual(
      session.exercises.length,
      0,
      `Con pool sicuro esaurito la Fase ${phase.phaseIndex} non deve mai fare fallback su allExercises`
    );
  }
}

assert.ok(
  exhaustedProgram.rationale.biomechanicalPrescriptions.includes('AVVERTENZA CLINICA'),
  'Il rationale deve riportare una chiara avvertenza clinica in italiano quando il pool sicuro e vuoto'
);
assertNoNaNOrUndefinedStrings(exhaustedProgram, 'exhaustedProgram');

// ----------------------------------------------------------------------------
// 5. Scalatura Dinamica della Durata del Macrociclo (4..52 settimane + clamping)
// ----------------------------------------------------------------------------
console.log('[5/7] Testing dynamic macrocycle duration scaling across [4, 8, 12, 16, 24, 52] weeks...');

for (const targetWeeks of TARGET_PROGRAM_WEEKS) {
  // Profilo atletico
  const athleticProgram = generateWorkoutProgram(
    {
      athleteName: `Atleta ${targetWeeks}w`,
      patientType: 'Atleta',
      level: 'Intermedio',
      goal: 'Forza',
      weeks: targetWeeks,
      days: 3,
    },
    analyzeRiskProfile([])
  );

  const athleticSum = athleticProgram.phases.reduce((acc, p) => acc + p.durationWeeks, 0);
  assert.strictEqual(
    athleticSum,
    targetWeeks,
    `[Atleta] Somma durationWeeks (${athleticSum}) deve uguagliare targetWeeks (${targetWeeks})`
  );
  assert.strictEqual(athleticProgram.durationWeeks, targetWeeks);
  assert.strictEqual(athleticProgram.totalWeeks, targetWeeks);
  for (const phase of athleticProgram.phases) {
    assert.ok(phase.durationWeeks >= 1, `[Atleta ${targetWeeks}w] Ogni fase deve avere almeno 1 settimana`);
  }
  assertNoNaNOrUndefinedStrings(athleticProgram, `athleticProgram_${targetWeeks}w`);

  // Profilo clinico
  const clinicalProgram = generateWorkoutProgram(
    {
      athleteName: `Clinico ${targetWeeks}w`,
      patientType: 'Clinico',
      weeks: targetWeeks,
      days: 3,
    },
    analyzeRiskProfile([shoulderImpingement]),
    [shoulderImpingement]
  );

  const clinicalSum = clinicalProgram.phases.reduce((acc, p) => acc + p.durationWeeks, 0);
  assert.strictEqual(
    clinicalSum,
    targetWeeks,
    `[Clinico] Somma durationWeeks (${clinicalSum}) deve uguagliare targetWeeks (${targetWeeks})`
  );
  assertNoNaNOrUndefinedStrings(clinicalProgram, `clinicalProgram_${targetWeeks}w`);
}

// Clamping sotto MIN_PROGRAM_WEEKS e sopra MAX_PROGRAM_WEEKS
const tooShort = generateWorkoutProgram({ patientType: 'Atleta', weeks: 2, days: 3 }, analyzeRiskProfile([]));
assert.strictEqual(tooShort.durationWeeks, MIN_PROGRAM_WEEKS, 'Durate < 4 settimane devono essere clampate a 4');
assert.strictEqual(tooShort.phases.reduce((acc, p) => acc + p.durationWeeks, 0), MIN_PROGRAM_WEEKS);

const tooLong = generateWorkoutProgram({ patientType: 'Atleta', weeks: 80, days: 3 }, analyzeRiskProfile([]));
assert.strictEqual(tooLong.durationWeeks, MAX_PROGRAM_WEEKS, 'Durate > 52 settimane devono essere clampate a 52');
assert.strictEqual(tooLong.phases.reduce((acc, p) => acc + p.durationWeeks, 0), MAX_PROGRAM_WEEKS);

// ----------------------------------------------------------------------------
// 6. Riduzione Volume Deload (-40%, DELOAD_VOLUME_FACTOR = 0.6)
// ----------------------------------------------------------------------------
console.log('[6/7] Testing deload -40% set volume reduction...');

assert.strictEqual(DELOAD_VOLUME_FACTOR, 0.6, 'DELOAD_VOLUME_FACTOR deve essere esattamente 0.6 (-40% volume)');
assert.strictEqual(computeDeloadSets(4), 2, '4 serie * 0.6 = 2.4 -> 2 serie');
assert.strictEqual(computeDeloadSets(3), 2, '3 serie * 0.6 = 1.8 -> 2 serie');
assert.strictEqual(computeDeloadSets(1), 1, 'Minimo 1 serie garantita in scarico');

const athletic12w = generateWorkoutProgram(
  { athleteName: 'Atleta Deload', patientType: 'Atleta', level: 'Intermedio', goal: 'Forza', weeks: 12, days: 3 },
  analyzeRiskProfile([])
);
const athleticLoadSets = getPhaseTotalSets(athletic12w, 1);
const athleticDeloadSets = getPhaseTotalSets(athletic12w, 2);
assert.ok(
  athleticDeloadSets < athleticLoadSets,
  `[Atleta] Le serie in fase di scarico (${athleticDeloadSets}) devono essere inferiori alla fase di carico (${athleticLoadSets})`
);

const clinical12w = generateWorkoutProgram(
  { athleteName: 'Clinico Deload', patientType: 'Clinico', weeks: 12, days: 3 },
  analyzeRiskProfile([herniaDisk]),
  [herniaDisk]
);
const clinicalLoadSets = getPhaseTotalSets(clinical12w, 1);
const clinicalDeloadSets = getPhaseTotalSets(clinical12w, 2);
assert.ok(
  clinicalDeloadSets < clinicalLoadSets,
  `[Clinico] Le serie in fase di scarico (${clinicalDeloadSets}) devono essere inferiori alla fase di carico (${clinicalLoadSets})`
);

// ----------------------------------------------------------------------------
// 7. Coerenza Catalogo clinical-knee.ts & Normalizzazione Attrezzatura
// ----------------------------------------------------------------------------
console.log('[7/7] Testing clinical-knee.ts catalog integrity & equipment normalization...');

assert.strictEqual(
  kneeClinicalExercises.length,
  EXPECTED_KNEE_CATALOG_COUNT,
  `clinical-knee.ts deve mantenere esattamente ${EXPECTED_KNEE_CATALOG_COUNT} esercizi (cli_01..cli_32)`
);

for (let i = 1; i <= EXPECTED_KNEE_CATALOG_COUNT; i++) {
  const expectedId = `cli_${String(i).padStart(2, '0')}`;
  assert.ok(
    kneeClinicalExercises.some((ex) => ex.id === expectedId),
    `Esercizio ${expectedId} mancante da clinical-knee.ts`
  );
}

for (const ex of kneeClinicalExercises) {
  assert.notStrictEqual(
    ex.equipment,
    'A corpo libero',
    `Attrezzatura incoerente 'A corpo libero' ancora presente in ${ex.id}`
  );
}

assert.strictEqual(
  normalizeEquipmentLabel('A corpo libero'),
  normalizeEquipmentLabel('Corpo Libero'),
  "normalizeEquipmentLabel deve trattare 'A corpo libero' e 'Corpo Libero' in modo identico"
);

console.log('SUCCESS: ALL CLINICAL SAFETY & PERIODIZATION TESTS PASSED (100%)!');
