/**
 * tests/anamnestic-periodization.test.ts
 * Suite di test strict TypeScript per TASK-021:
 * Triage Anamnestico 119 (FLOW-3B #09 - Tier 2), Guardia Legale Art. 348 c.p.,
 * Classificatore Ternario (EXCLUDED | ADAPTED | AVAILABLE), Periodizzazione DUP & BLOCK 4-24 settimane
 * con scarico -40% (DELOAD_VOLUME_FACTOR = 0.6), Fonti reali da src/data/sources.ts (ragUsed: false),
 * Export unificato nei 4 formati Tier 2 (PDF, XLSX protected: false, DOCX, Notes .txt) e SSR React.
 *
 * Conforme a Regole 01/02/03/04/05 (zero any, zero emoji, costanti MAIUSCOLO, JSDoc).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ExcelJS from 'exceljs';
import { allConditions } from '../src/data/conditions';
import { scientificSources } from '../src/data/sources';
import { allExercises } from '../src/data/exercises';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { EngineApiProvider } from '../src/services/api/useEngineApi';
import { LocalSimulationAdapter } from '../src/services/api/local-simulation-adapter';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  type MacrocycleTier2Response,
} from '../src/services/api/contracts';
import {
  DELOAD_VOLUME_FACTOR,
  DELOAD_VOLUME_REDUCTION_PCT,
  MAX_TIER2_MACROCYCLE_WEEKS,
  MIN_TIER2_MACROCYCLE_WEEKS,
  RESTRICTED_CLINICAL_CATEGORIES,
  TIER2_AI_QUOTA_PCT,
  applyDeloadReductionToSets,
  computeProgramVolumeMetrics,
  createAnamnesticEngineAdapter,
  evaluateClinicalRoleGuard,
  generateTier2Macrocycle,
  runAnamnesticTriage119,
  validateAndClampTier2Weeks,
  verifyNoExcludedExercises,
} from '../src/services/api/anamnestic-periodization-client';
import {
  ALLOWED_EXPORT_FORMATS_BY_TIER,
  EXPORT_MIME_TYPES,
  EXPORT_TIER_DENIED_CODE,
  ExportTierDeniedError,
  UnifiedExportService,
  assertExportFormatAllowed,
  buildNotesContent,
  extractTabularDataFromProgram,
} from '../src/services/export/UnifiedExportService';
import { InMemoryStorageEngine, SyncQueueService } from '../src/services/storage';
import { AnamnesticTriageWizard } from '../src/features/programming/AnamnesticTriageWizard';
import { MacrocyclePeriodizationView } from '../src/features/programming/MacrocyclePeriodizationView';
import { ExerciseSwapModal } from '../src/components/exercises/ExerciseSwapModal';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  isClinicalStaff,
  isOrthopedicRehabClinician,
  type UserRole,
} from '../src/types/tier';
import type { T7EngineAdapter } from '../src/services/api/engine-adapter';

// ============================================================================
// COSTANTI DI TEST (MAIUSCOLO - REGOLA 02)
// ============================================================================

const EXPECTED_CONDITIONS_CATALOG_COUNT = 119;
const TEST_ATHLETE_ID = 'ath_01';
const TEST_ATHLETE_NAME = 'Marco Rossi';
const TEST_WEEKS_SHORT = 4;
const TEST_WEEKS_MEDIUM = 12;
const TEST_WEEKS_LONG = 24;
const TEST_DAYS_PER_WEEK = 3;
const ZIP_MAGIC_BYTE_0 = 0x50;
const ZIP_MAGIC_BYTE_1 = 0x4b;
const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const NON_CLINICAL_ROLES: readonly UserRole[] = Object.freeze([
  'sc_coach',
  'head_coach',
  'athlete',
  'match_analyst',
]);

const CLINICAL_ROLES: readonly UserRole[] = Object.freeze([
  'physiotherapist',
  'team_doctor',
  'sports_doctor',
]);

// ============================================================================
// HELPER DI TEST
// ============================================================================

/**
 * Verifica che il markup HTML SSR non contenga emoji, "undefined", "NaN" o banner pubblicitari TierGatedAdBanner.
 *
 * @param html - Stringa HTML prodotta da renderToStaticMarkup
 * @param label - Nome del contesto verificato
 */
function assertSafeClinicalSsrHtml(html: string, label: string): void {
  assert.ok(html.length > 0, `${label}: markup SSR non deve essere vuoto`);
  assert.strictEqual(EMOJI_PATTERN.test(html), false, `${label}: zero emoji consentite`);
  assert.strictEqual(html.includes('undefined'), false, `${label}: vietato "undefined"`);
  assert.strictEqual(html.includes('NaN'), false, `${label}: vietato "NaN"`);
  assert.strictEqual(
    html.includes('TierGatedAdBanner') || html.includes('t7-tier-gated-ad-banner'),
    false,
    `${label}: GDPR Art. 9 vieta TierGatedAdBanner su viste cliniche`
  );
}

// ============================================================================
// 1. TEST CLASSIFICATORE TERNARIO SU CONDIZIONI REALI (CATALOGO 119)
// ============================================================================

/**
 * Verifica il funzionamento del classificatore ternario (EXCLUDED | ADAPTED | AVAILABLE)
 * sulle condizioni reali del catalogo 119 e l'enforcement Tier 1 -> 403 Forbidden.
 */
async function testTernaryTriage119Classifier(): Promise<void> {
  assert.strictEqual(
    allConditions.length,
    EXPECTED_CONDITIONS_CATALOG_COUNT,
    `Catalogo clinico deve contenere esattamente ${EXPECTED_CONDITIONS_CATALOG_COUNT} patologie`
  );

  const adapter = createAnamnesticEngineAdapter();

  // Tier 1 bloccato con 403 Forbidden
  await assert.rejects(
    () =>
      runAnamnesticTriage119(adapter, {
        athleteId: TEST_ATHLETE_ID,
        selectedConditionIds: ['cervical_pain'],
        injuryHistoryNotes: 'Nessuna nota',
        role: 'athlete',
        hasClinicalLicense: false,
        siloPartition: SILO1_CONSUMER,
        tier: TIER_LEVEL_CONSUMER,
      }),
    (err: Error) =>
      err instanceof ApiGatewayError && err.code === API_ERROR_CODE_FORBIDDEN
  );

  // Tier 2 su patologie reali ortopediche ('cervical_pain' + 'coxarthrosis')
  const triage = await runAnamnesticTriage119(adapter, {
    athleteId: TEST_ATHLETE_ID,
    selectedConditionIds: ['cervical_pain', 'coxarthrosis'],
    injuryHistoryNotes: 'Pregressa distorsione anca destra 2023',
    role: 'sc_coach',
    hasClinicalLicense: false,
    siloPartition: SILO1_PRO,
    tier: TIER_LEVEL_PRO,
  });

  assert.strictEqual(triage.activeConditions.length, 2);
  assert.ok(triage.summary.excludedCount > 0, 'Devono esserci esercizi EXCLUDED');
  assert.ok(triage.summary.adaptedCount > 0, 'Devono esserci esercizi ADAPTED');
  assert.ok(triage.summary.availableCount > 0, 'Devono esserci esercizi AVAILABLE');
  assert.strictEqual(
    triage.summary.excludedCount +
      triage.summary.adaptedCount +
      triage.summary.availableCount,
    allExercises.length,
    'La somma dei 3 bucket ternari deve coprire l intero catalogo esercizi'
  );
  assert.strictEqual(
    triage.requiresClinicalSupervision,
    false,
    'Patologie ortopediche non critiche non devono attivare blocco Art. 348 c.p.'
  );
}

// ============================================================================
// 2. TEST GUARDIA RBAC ART. 348 C.P. (RUOLO NON SANITARIO VS SANITARIO)
// ============================================================================

/**
 * Verifica la distinzione legale Art. 348 c.p. tramite `isClinicalStaff(role)` su patologie
 * neurologiche, sistemiche e post-chirurgiche.
 */
async function testClinicalRoleGuardArt348(): Promise<void> {
  assert.deepStrictEqual(RESTRICTED_CLINICAL_CATEGORIES, [
    'neurologiche',
    'sistemiche',
    'post_chirurgiche',
  ]);

  const restrictedIds = ['sciatalgia', 'hypertension', 'post_op_lca'] as const;
  const restrictedConditions = allConditions.filter((c) =>
    restrictedIds.includes(c.id as (typeof restrictedIds)[number])
  );
  assert.strictEqual(restrictedConditions.length, 3);

  // PT / Coach non sanitario -> requiresClinicalSupervision === true + messaggio Art. 348 c.p.
  for (const role of NON_CLINICAL_ROLES) {
    assert.strictEqual(isClinicalStaff(role), false);
    const guardNoLicense = evaluateClinicalRoleGuard(role, false, restrictedConditions);
    assert.strictEqual(guardNoLicense.requiresClinicalSupervision, true);
    assert.ok(
      guardNoLicense.warningMessage && guardNoLicense.warningMessage.includes('348'),
      `Messaggio Art. 348 c.p. obbligatorio per ruolo ${role}`
    );

    // Anche se hasClinicalLicense fosse true su ruolo non sanitario, Art. 348 c.p. blocca comunque
    const guardSpoofLicense = evaluateClinicalRoleGuard(role, true, restrictedConditions);
    assert.strictEqual(guardSpoofLicense.requiresClinicalSupervision, true);
  }

  // Staff clinico ortopedico/riabilitativo SENZA licenza -> requiresClinicalSupervision === true
  for (const role of CLINICAL_ROLES) {
    assert.strictEqual(isClinicalStaff(role), true);
    assert.strictEqual(isOrthopedicRehabClinician(role), true);
    const guardWithoutLicense = evaluateClinicalRoleGuard(role, false, restrictedConditions);
    assert.strictEqual(guardWithoutLicense.requiresClinicalSupervision, true);

    // Staff clinico CON licenza attiva -> autorizzato (requiresClinicalSupervision === false)
    const guardLicensed = evaluateClinicalRoleGuard(role, true, restrictedConditions);
    assert.strictEqual(guardLicensed.requiresClinicalSupervision, false);
    assert.strictEqual(guardLicensed.warningMessage, undefined);
  }

  // Nutrizionisti e dietisti (pur appartenendo a isClinicalStaff per la nutrizione) NON possono eseguire atti ortopedici/neurologici/post-chirurgici ex Art. 348 c.p.
  for (const nutritionRole of ['clinical_nutritionist', 'dietitian'] as const) {
    assert.strictEqual(isClinicalStaff(nutritionRole), true);
    assert.strictEqual(isOrthopedicRehabClinician(nutritionRole), false);
    const guardNutrition = evaluateClinicalRoleGuard(nutritionRole, true, restrictedConditions);
    assert.strictEqual(guardNutrition.requiresClinicalSupervision, true);
    assert.ok(guardNutrition.warningMessage?.includes('348'));
  }

  // Verifica integrazione completa dentro runAnamnesticTriage119
  const adapter = createAnamnesticEngineAdapter();
  const coachTriage = await runAnamnesticTriage119(adapter, {
    athleteId: TEST_ATHLETE_ID,
    selectedConditionIds: ['post_op_lca'],
    injuryHistoryNotes: 'Ricostruzione LCA 7 mesi fa',
    role: 'sc_coach',
    hasClinicalLicense: false,
    siloPartition: SILO1_PRO,
    tier: TIER_LEVEL_PRO,
  });
  assert.strictEqual(coachTriage.requiresClinicalSupervision, true);
  assert.ok(coachTriage.clinicalGuardWarning?.includes('348'));

  const physioTriage = await runAnamnesticTriage119(adapter, {
    athleteId: TEST_ATHLETE_ID,
    selectedConditionIds: ['post_op_lca'],
    injuryHistoryNotes: 'Ricostruzione LCA 7 mesi fa',
    role: 'physiotherapist',
    hasClinicalLicense: true,
    siloPartition: SILO1_PRO,
    tier: TIER_LEVEL_PRO,
  });
  assert.strictEqual(physioTriage.requiresClinicalSupervision, false);
  assert.strictEqual(physioTriage.clinicalGuardWarning, undefined);
}

// ============================================================================
// 3. TEST PERIODIZZAZIONE DUP & BLOCK 4..24 SETTIMANE, SCARICO -40% E ANTI-LEAK
// ============================================================================

/**
 * Verifica generazione DUP e BLOCK su 4..24 settimane, riduzione scarico -40% (0.6),
 * verifica anti-leak su esercizi EXCLUDED e citazioni reali con ragUsed: false.
 */
async function testMacrocycleDupBlockAndAntiLeak(): Promise<MacrocycleTier2Response> {
  assert.strictEqual(MIN_TIER2_MACROCYCLE_WEEKS, 4);
  assert.strictEqual(MAX_TIER2_MACROCYCLE_WEEKS, 24);
  assert.strictEqual(DELOAD_VOLUME_FACTOR, 0.6);
  assert.strictEqual(DELOAD_VOLUME_REDUCTION_PCT, 40);
  assert.strictEqual(TIER2_AI_QUOTA_PCT, 70);

  // Helper scarico -40%
  assert.strictEqual(applyDeloadReductionToSets(5), 3);
  assert.strictEqual(applyDeloadReductionToSets(4), 2);
  assert.strictEqual(applyDeloadReductionToSets(10), 6);
  assert.strictEqual(applyDeloadReductionToSets(1), 1);

  // Validazione e clamp durata 4..24 settimane
  assert.strictEqual(validateAndClampTier2Weeks(2), MIN_TIER2_MACROCYCLE_WEEKS);
  assert.strictEqual(validateAndClampTier2Weeks(36), MAX_TIER2_MACROCYCLE_WEEKS);
  assert.throws(
    () => validateAndClampTier2Weeks(Number.NaN),
    (err: Error) =>
      err instanceof ApiGatewayError && err.code === API_ERROR_CODE_VALIDATION
  );

  const adapter = createAnamnesticEngineAdapter();

  // Caso A: DUP 12 settimane con patologia reale ('cervical_pain')
  const dupResponse = await generateTier2Macrocycle(adapter, {
    athleteId: TEST_ATHLETE_ID,
    athleteName: TEST_ATHLETE_NAME,
    durationWeeks: TEST_WEEKS_MEDIUM,
    daysPerWeek: TEST_DAYS_PER_WEEK,
    model: 'DUP',
    goal: 'Forza',
    level: 'Intermedio',
    sport: 'Calcio',
    patientType: 'Clinico',
    selectedConditionIds: ['cervical_pain', 'coxarthrosis'],
    injuryHistoryNotes: 'Episodio cervicalgia 2025',
    role: 'sc_coach',
    hasClinicalLicense: false,
    siloPartition: SILO1_PRO,
    tier: TIER_LEVEL_PRO,
  });

  assert.strictEqual(dupResponse.program.periodizationMethod, 'DUP');
  assert.strictEqual(dupResponse.program.durationWeeks, TEST_WEEKS_MEDIUM);
  assert.strictEqual(dupResponse.deloadVolumeFactor, DELOAD_VOLUME_FACTOR);
  assert.ok(dupResponse.deloadWeekNumbers.length > 0, 'DUP 12w deve includere settimane di scarico');
  assert.strictEqual(dupResponse.ragUsed, false, 'Tier 2 deve avere ragUsed === false esplicito');
  assert.strictEqual(dupResponse.aiQuotaPct, TIER2_AI_QUOTA_PCT);

  // Verifica anti-leak rigorosa su DUP
  const dupLeakCheck = verifyNoExcludedExercises(
    dupResponse.program,
    dupResponse.triage.classifiedExercises
  );
  assert.strictEqual(dupLeakCheck.valid, true);
  assert.deepStrictEqual(dupLeakCheck.leakedExerciseIds, []);

  // Verifica volume scarico inferiore al carico standard
  const dupMetrics = computeProgramVolumeMetrics(dupResponse.program);
  assert.strictEqual(dupMetrics.totalWeeks, TEST_WEEKS_MEDIUM);
  assert.ok(
    dupMetrics.avgWeeklySetsDeload < dupMetrics.avgWeeklySetsLoading,
    'Volume settimanale in scarico deve essere strettamente inferiore al carico standard'
  );

  // Verifica fonti scientifiche reali da src/data/sources.ts
  assert.ok(dupResponse.groundedSources.length >= 3);
  assert.strictEqual(
    dupResponse.groundedSourceIds.length,
    dupResponse.groundedSources.length
  );
  const catalogSourceIds = new Set(scientificSources.map((s) => s.id));
  for (const source of dupResponse.groundedSources) {
    assert.ok(
      catalogSourceIds.has(source.id),
      `Fonte ${source.id} deve provenire realmente da src/data/sources.ts`
    );
    assert.ok(
      typeof source.url === 'string' && source.url.startsWith('https://'),
      `Fonte ${source.id} deve avere URL reale`
    );
  }

  // Caso B: BLOCK 24 settimane (6 mesi) e 4 settimane
  const block24 = await generateTier2Macrocycle(adapter, {
    athleteId: 'ath_02',
    athleteName: 'Luca Bianchi',
    durationWeeks: TEST_WEEKS_LONG,
    daysPerWeek: 4,
    model: 'BLOCK',
    goal: 'Potenza',
    level: 'Avanzato',
    sport: 'Atletica Leggera',
    patientType: 'Atleta',
    selectedConditionIds: [],
    injuryHistoryNotes: '',
    role: 'head_coach',
    hasClinicalLicense: false,
    siloPartition: SILO2_CLUB_BUNKER,
    tier: TIER_LEVEL_ELITE,
  });

  assert.strictEqual(block24.program.periodizationMethod, 'BLOCK');
  assert.strictEqual(block24.program.durationWeeks, TEST_WEEKS_LONG);
  const sumWeeks24 = block24.program.phases.reduce((acc, p) => acc + p.durationWeeks, 0);
  assert.strictEqual(sumWeeks24, TEST_WEEKS_LONG);
  assert.ok(block24.deloadWeekNumbers.length >= 3, 'Macrociclo 24w deve avere piu blocchi di scarico');
  const metrics24 = computeProgramVolumeMetrics(block24.program);
  assert.ok(
    metrics24.observedDeloadReductionPct >= 30,
    `Riduzione osservata scarico 24w attesa vicino a -40%, ottenuta -${metrics24.observedDeloadReductionPct}%`
  );

  const block4 = await generateTier2Macrocycle(adapter, {
    athleteId: TEST_ATHLETE_ID,
    athleteName: TEST_ATHLETE_NAME,
    durationWeeks: TEST_WEEKS_SHORT,
    daysPerWeek: 2,
    model: 'BLOCK',
    goal: 'Forza',
    level: 'Intermedio',
    sport: 'Calcio',
    patientType: 'Atleta',
    selectedConditionIds: [],
    injuryHistoryNotes: '',
    role: 'sc_coach',
    hasClinicalLicense: false,
    siloPartition: SILO1_PRO,
    tier: TIER_LEVEL_PRO,
  });
  assert.strictEqual(block4.program.durationWeeks, TEST_WEEKS_SHORT);
  assert.ok(block4.deloadWeekNumbers.length >= 1);

  // Caso C: Simulazione adapter malevolo che prova a iniettare un esercizio EXCLUDED -> deve essere filtrato!
  const localAdapter = new LocalSimulationAdapter();
  const baseTriage = await localAdapter.analyzeClinicalRisk({
    athleteId: TEST_ATHLETE_ID,
    selectedConditionIds: ['cervical_pain'],
    allConditions,
    siloPartition: SILO1_PRO,
  });
  const excludedEx = baseTriage.data.classifiedExercises.excluded[0];
  assert.ok(excludedEx, 'Cervicalgia deve avere almeno un esercizio escluso per test anti-leak');

  const leakyAdapter: T7EngineAdapter = {
    executionSource: localAdapter.executionSource,
    analyzeVbt: (req) => localAdapter.analyzeVbt(req),
    analyzePap: (req) => localAdapter.analyzePap(req),
    analyzeClinicalRisk: (req) => localAdapter.analyzeClinicalRisk(req),
    queryRag: (req) => localAdapter.queryRag(req),
    generateProgram: async (req) => {
      const res = await localAdapter.generateProgram(req);
      const tampered = {
        ...res.data.program,
        phases: res.data.program.phases.map((phase, pIdx) =>
          pIdx === 0
            ? {
                ...phase,
                sessions: phase.sessions.map((session, sIdx) =>
                  sIdx === 0
                    ? {
                        ...session,
                        exercises: [
                          ...session.exercises,
                          {
                            id: excludedEx.id,
                            name: excludedEx.name,
                            category: 'Main' as const,
                            sets: 3,
                            reps: 8,
                            rpe: 7,
                            restSec: 90,
                            tempo: '2-0-1',
                          },
                        ],
                      }
                    : session
                ),
              }
            : phase
        ),
      };
      return { ...res, data: { program: tampered } };
    },
  };

  const sanitizedFromLeaky = await generateTier2Macrocycle(leakyAdapter, {
    athleteId: TEST_ATHLETE_ID,
    athleteName: TEST_ATHLETE_NAME,
    durationWeeks: 8,
    daysPerWeek: 3,
    model: 'DUP',
    goal: 'Ipertrofia',
    level: 'Intermedio',
    sport: 'Calcio',
    patientType: 'Clinico',
    selectedConditionIds: ['cervical_pain'],
    injuryHistoryNotes: '',
    role: 'sc_coach',
    hasClinicalLicense: false,
    siloPartition: SILO1_PRO,
    tier: TIER_LEVEL_PRO,
  });

  const postSanitizeCheck = verifyNoExcludedExercises(
    sanitizedFromLeaky.program,
    sanitizedFromLeaky.triage.classifiedExercises
  );
  assert.strictEqual(
    postSanitizeCheck.valid,
    true,
    'Il filtro anti-leak deve rimuovere ogni esercizio EXCLUDED eventualmente restituito dall adapter'
  );

  // Caso D: Preservazione esplicita di 'Clinico_Anziano' fino a generateProgram senza sovrascrittura a 'Clinico'
  let capturedPatientType: string | undefined;
  const spyAdapter: T7EngineAdapter = {
    executionSource: localAdapter.executionSource,
    analyzeVbt: (req) => localAdapter.analyzeVbt(req),
    analyzePap: (req) => localAdapter.analyzePap(req),
    analyzeClinicalRisk: (req) => localAdapter.analyzeClinicalRisk(req),
    queryRag: (req) => localAdapter.queryRag(req),
    generateProgram: async (req) => {
      capturedPatientType = req.params.patientType;
      return localAdapter.generateProgram(req);
    },
  };
  await generateTier2Macrocycle(spyAdapter, {
    athleteId: TEST_ATHLETE_ID,
    athleteName: TEST_ATHLETE_NAME,
    durationWeeks: 8,
    daysPerWeek: 3,
    model: 'DUP',
    goal: 'Forza',
    level: 'Principiante',
    sport: 'Salute & Longevita',
    patientType: 'Clinico_Anziano',
    selectedConditionIds: ['osteoporosi'],
    injuryHistoryNotes: '',
    role: 'physiotherapist',
    hasClinicalLicense: true,
    siloPartition: SILO1_PRO,
    tier: TIER_LEVEL_PRO,
  });
  assert.strictEqual(
    capturedPatientType,
    'Clinico_Anziano',
    'patientType Clinico_Anziano deve essere preservato senza sovrascrittura a Clinico'
  );

  return dupResponse;
}

// ============================================================================
// 4. TEST UNIFIED EXPORT SERVICE: 4 FORMATI TIER 2 (PDF, XLSX, DOCX, NOTES) + BLOCCO TIER 1
// ============================================================================

/**
 * Verifica esportazione nei 4 formati Tier 2 (pdf, xlsx protected: false, docx, notes .txt)
 * e blocco rigoroso in Tier 1.
 */
async function testTier2FourFormatExports(
  macrocycle: MacrocycleTier2Response
): Promise<void> {
  assert.strictEqual(ALLOWED_EXPORT_FORMATS_BY_TIER.tier1.includes('notes'), false);
  assert.strictEqual(ALLOWED_EXPORT_FORMATS_BY_TIER.tier2.includes('notes'), true);
  assert.strictEqual(ALLOWED_EXPORT_FORMATS_BY_TIER.tier3.includes('notes'), true);
  assert.strictEqual(EXPORT_MIME_TYPES.notes, 'text/plain;charset=utf-8');

  // Tier 1 bloccato su notes, xlsx, docx
  for (const blockedFormat of ['notes', 'xlsx', 'docx'] as const) {
    assert.throws(
      () => assertExportFormatAllowed(TIER_LEVEL_CONSUMER, blockedFormat),
      (err: Error) =>
        err instanceof ExportTierDeniedError &&
        err.code === EXPORT_TIER_DENIED_CODE &&
        err.format === blockedFormat
    );
  }

  const queue = new SyncQueueService(new InMemoryStorageEngine());
  const exportService = new UnifiedExportService({
    syncQueue: queue,
    useCloudBackend: false,
  });

  // 1) PDF
  const pdfResult = await exportService.export({
    format: 'pdf',
    filename: 'macrociclo_triage',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    title: 'Macrociclo Tier 2',
    program: macrocycle.program,
  });
  assert.strictEqual(pdfResult.ok, true);
  assert.strictEqual(pdfResult.protected, false);
  assert.strictEqual(pdfResult.filename, 'macrociclo_triage.pdf');

  // 2) XLSX sbloccato (protected: false, Regola 05) con colonna 'Carico (kg)' e numFmt numerici reali
  const programWithLoads = {
    ...macrocycle.program,
    phases: macrocycle.program.phases.map((p, pIdx) =>
      pIdx === 0
        ? {
            ...p,
            sessions: p.sessions.map((s, sIdx) =>
              sIdx === 0
                ? {
                    ...s,
                    exercises: s.exercises.map((ex, eIdx) =>
                      eIdx === 0 ? { ...ex, loadKg: 112.5 } : ex
                    ),
                  }
                : s
            ),
          }
        : p
    ),
  };
  const tabularProgram = extractTabularDataFromProgram(programWithLoads);
  const loadKgColIdx = tabularProgram.headers.indexOf('Carico (kg)');
  assert.ok(loadKgColIdx >= 0, "extractTabularDataFromProgram deve includere la colonna 'Carico (kg)'");
  assert.ok(
    tabularProgram.rows.some((r) => r[loadKgColIdx] === 112.5),
    "extractTabularDataFromProgram deve esportare ex.loadKg numerico nella colonna 'Carico (kg)'"
  );

  const xlsxResult = await exportService.export({
    format: 'xlsx',
    filename: 'macrociclo_triage',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    title: 'Macrociclo Tier 2',
    program: programWithLoads,
  });
  assert.strictEqual(xlsxResult.ok, true);
  assert.strictEqual(xlsxResult.protected, false);
  assert.strictEqual(xlsxResult.filename, 'macrociclo_triage.xlsx');
  assert.ok(xlsxResult.bytes && xlsxResult.bytes[0] === ZIP_MAGIC_BYTE_0 && xlsxResult.bytes[1] === ZIP_MAGIC_BYTE_1);

  const parsedWorkbook = new ExcelJS.Workbook();
  await parsedWorkbook.xlsx.load(xlsxResult.bytes.buffer as ArrayBuffer);
  const sheet = parsedWorkbook.worksheets[0];
  assert.ok(sheet, 'Workbook XLSX deve contenere almeno un foglio');
  let foundLoadKgCell = false;
  let foundRestSecCell = false;
  sheet.eachRow((row) => {
    const kgVal = row.getCell(loadKgColIdx + 1).value;
    const kgFmt = row.getCell(loadKgColIdx + 1).numFmt;
    if (kgVal === 112.5 && kgFmt === '0.0 "kg"') {
      foundLoadKgCell = true;
    }
    const restColIdx = tabularProgram.headers.indexOf('Recupero (s)');
    if (restColIdx >= 0) {
      const restVal = row.getCell(restColIdx + 1).value;
      const restFmt = row.getCell(restColIdx + 1).numFmt;
      if (typeof restVal === 'number' && restFmt === '0 "s"') {
        foundRestSecCell = true;
      }
    }
  });
  assert.ok(foundLoadKgCell, 'XLSX deve scrivere 112.5 come numero reale con numFmt 0.0 "kg"');
  assert.ok(foundRestSecCell, 'XLSX deve scrivere Recupero (s) come numero reale con numFmt 0 "s"');

  // 3) DOCX (accodato offline in assenza di Cloud Run attivo)
  const docxResult = await exportService.export({
    format: 'docx',
    filename: 'macrociclo_triage',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    title: 'Macrociclo Tier 2',
    program: macrocycle.program,
  });
  assert.strictEqual(docxResult.ok, true);
  assert.strictEqual(docxResult.protected, false);
  assert.strictEqual(docxResult.deliveryMode, 'QUEUED_OFFLINE');
  assert.strictEqual(docxResult.filename, 'macrociclo_triage.docx');

  // 4) NOTES (.txt UTF-8)
  const notesPreview = buildNotesContent(
    'Macrociclo DUP 12 Settimane',
    'Testo Apple Notes',
    undefined,
    undefined,
    macrocycle.program
  );
  assert.ok(notesPreview.includes('SCARICO -40% VOLUME'));
  assert.ok(notesPreview.includes('NOTE CLINICHE E ANAMNESTICHE'));
  assert.strictEqual(EMOJI_PATTERN.test(notesPreview), false);

  const notesResult = await exportService.export({
    format: 'notes',
    filename: 'macrociclo_triage',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    title: 'Macrociclo DUP 12 Settimane',
    program: macrocycle.program,
  });
  assert.strictEqual(notesResult.ok, true);
  assert.strictEqual(notesResult.format, 'notes');
  assert.strictEqual(notesResult.filename, 'macrociclo_triage.txt');
  assert.strictEqual(notesResult.mimeType, 'text/plain;charset=utf-8');
  assert.strictEqual(notesResult.deliveryMode, 'LOCAL_BLOB');
  assert.strictEqual(notesResult.protected, false);
  assert.ok(notesResult.bytes && notesResult.bytes.byteLength > 100);
}

// ============================================================================
// 5. TEST RENDERING SSR COMPONENTI REACT (ZERO EMOJI, ZERO TIERGATEDADBANNER)
// ============================================================================

/**
 * Verifica il rendering SSR di AnamnesticTriageWizard e MacrocyclePeriodizationView
 * sia in Tier 1 (bloccato da FeatureGate) sia in Tier 2 (attivo senza TierGatedAdBanner).
 */
function testReactSsrComponents(macrocycle: MacrocycleTier2Response): void {
  const adapter = createAnamnesticEngineAdapter();

  // Tier 1: FeatureGate deve bloccare AnamnesticTriageWizard
  const tier1Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_CONSUMER,
        defaultRole: 'athlete',
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        { persistState: false, enforceSingleAthlete: true },
        React.createElement(EngineApiProvider, {
          adapter,
          children: React.createElement(AnamnesticTriageWizard, {}),
        })
      )
    )
  );
  assertSafeClinicalSsrHtml(tier1Html, 'AnamnesticTriageWizard (Tier 1 Gate)');
  assert.ok(tier1Html.includes('data-gated-tier="tier2"'));

  // Tier 2: AnamnesticTriageWizard attivo con catalogo 119 patologie
  const tier2WizardHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(EngineApiProvider, {
          adapter,
          children: React.createElement(AnamnesticTriageWizard, {}),
        })
      )
    )
  );
  assertSafeClinicalSsrHtml(tier2WizardHtml, 'AnamnesticTriageWizard (Tier 2)');
  assert.ok(tier2WizardHtml.includes('119'));
  assert.ok(tier2WizardHtml.includes('Escluso / Adattato / Idoneo'));

  // Tier 2: MacrocyclePeriodizationView con pannello AI 70%, ragUsed=false e 4 formati export
  const periodizationHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
      },
      React.createElement(MacrocyclePeriodizationView, {
        macrocycle,
        onLaunchSessionInPlayer: () => {
          // noop per test SSR
        },
      })
    )
  );
  assertSafeClinicalSsrHtml(periodizationHtml, 'MacrocyclePeriodizationView');
  assert.ok(periodizationHtml.includes('data-rag-used="false"'));
  assert.ok(periodizationHtml.includes('data-ai-quota-pct="70"'));
  assert.ok(periodizationHtml.includes('Validazione deterministica (70%) ancorata alle fonti scientifiche'));
  assert.ok(periodizationHtml.includes('Esporta PDF'));
  assert.ok(periodizationHtml.includes('Esporta Excel (.xlsx)'));
  assert.ok(periodizationHtml.includes('Esporta Word (.docx)'));
  assert.ok(periodizationHtml.includes('Esporta Notes (.txt)'));
  assert.ok(periodizationHtml.includes('Avvia Seduta nel Workout Player'));
  assert.ok(periodizationHtml.includes('aria-pressed="true"'));

  // ExerciseSwapModal con filtro clinico excludedExerciseIds
  const firstExcluded = macrocycle.triage.classifiedExercises.excluded[0] ?? allExercises[0];
  const swapModalHtml = renderToStaticMarkup(
    React.createElement(ExerciseSwapModal, {
      targetExerciseName: 'Esercizio Test',
      excludedExerciseIds: [firstExcluded.id],
      isOpen: true,
      onClose: () => undefined,
      onSelectReplacement: () => undefined,
    })
  );
  assertSafeClinicalSsrHtml(swapModalHtml, 'ExerciseSwapModal Excluded Filter');
  assert.ok(swapModalHtml.includes('data-clinical-swap-filter="active"'));
  assert.strictEqual(swapModalHtml.includes(firstExcluded.name), false);
}

// ============================================================================
// ESECUZIONE SEQUENZIALE SUITE
// ============================================================================

/**
 * Esegue tutti i casi di test della suite TASK-021 Anamnestic Periodization & Triage 119.
 */
async function runAllTests(): Promise<void> {
  await testTernaryTriage119Classifier();
  await testClinicalRoleGuardArt348();
  const sampleMacrocycle = await testMacrocycleDupBlockAndAntiLeak();
  await testTier2FourFormatExports(sampleMacrocycle);
  testReactSsrComponents(sampleMacrocycle);
  console.log('[TASK-021] Tutti i test anamnestic-periodization superati con successo.');
}

runAllTests().catch((error: unknown) => {
  console.error('[TASK-021] Errore nella suite anamnestic-periodization.test.ts:', error);
  process.exit(1);
});
