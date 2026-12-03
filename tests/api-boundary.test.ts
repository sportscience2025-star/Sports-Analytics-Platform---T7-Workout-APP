/**
 * tests/api-boundary.test.ts
 * Suite di test unitari per il confine Thin-Client / API Gateway (ADR-01 / P-18).
 * Verifica:
 * 1. Parita numerica esatta di LocalSimulationAdapter verso physics-engine, pap-stats-engine,
 *    risk-analyzer, periodization (comprese le esclusioni cliniche) e rag/vector-store.
 * 2. Tagging executionSource === 'LOCAL_SIMULATION_DEV_ONLY' e metadati envelope.
 * 3. Mappatura HTTP di HttpEngineAdapter per 200, 401, 403, 409, 422, 429, 503, TIMEOUT e NETWORK_ERROR
 *    tramite fetchFn iniettata (zero chiamate di rete reali).
 * 4. Selezione factory createEngineClient e comportamento SyncDrainWorker (rimozione coda solo su 2xx).
 *
 * Eseguibile con: npx tsx tests/api-boundary.test.ts
 */

import assert from 'node:assert';
import {
  API_ERROR_CODE_CONFLICT,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_RATE_LIMITED,
  API_ERROR_CODE_SERVICE_UNAVAILABLE,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_UNAUTHORIZED,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  ENDPOINT_VBT_CALCULATE_PROFILE,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HttpEngineAdapter,
  LocalSimulationAdapter,
  SYNC_BASE_BACKOFF_MS,
  SYNC_MAX_ATTEMPTS,
  SYNC_MAX_BACKOFF_MS,
  SyncDrainWorker,
  calculateSyncBackoffMs,
  createEngineClient,
  isApiGatewayError,
  type FetchLike,
  type VbtAnalysisResponse,
} from '../src/services/api';
import {
  CM_PER_METER,
  MS_PER_SECOND,
  type LoadVelocityPoint,
} from '../src/types/physics';
import {
  analyzeLoadVelocity,
  calculateRSISi,
  generateBryanMannVBTTable,
} from '../src/physics/physics-engine';
import {
  calculateCohensD,
  calculateCV,
  calculateHedgesG,
  calculatePairedTTest,
  calculatePotentiationResponse,
  evaluateSingleJumpMDC,
} from '../src/physics/pap-stats-engine';
import { analyzeRiskProfile, classifyExercises } from '../src/logic/risk-analyzer';
import { generateWorkoutProgram, type PeriodizationSelectionParams } from '../src/logic/periodization';
import {
  clearStore,
  saveDocumentToStore,
  searchChunksInStore,
} from '../src/rag/vector-store';
import { allExercises } from '../src/data/exercises';
import { clinicalConditions } from '../src/data/conditions';
import { InMemoryStorageEngine, SyncQueueService } from '../src/services/storage';
import { SILO2_CLUB_BUNKER } from '../src/types/tier';

// ============================================================================
// COSTANTI DI TEST
// ============================================================================

const TEST_BASE_URL = 'https://gateway.t7workout.test';
const TEST_AUTH_TOKEN = 'jwt_test_token_abc123';
const TEST_CLUB_ID = 'club_bunker_pro_01';
const TEST_USER_ID = 'usr_coach_01';
const TEST_MVT_SQUAT = 0.30;
const TEST_PAP_POOLED_SD = 1.25;
const TEST_CONTACT_TIME_MS = 210;
const TEST_SJ_CM = 34.0;
const TEST_CMJ_CM = 39.5;
const TEST_ABK_CM = 45.2;
const TEST_BODY_MASS_KG = 75.0;
const TEST_SHORT_TIMEOUT_MS = 25;
const TEST_SLOW_DELAY_MS = 120;
const TEST_PROGRAM_WEEKS = 12;
const TEST_PROGRAM_DAYS = 3;
const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SAMPLE_VBT_POINTS: readonly LoadVelocityPoint[] = [
  { load: 40, velocity: 1.02 },
  { load: 60, velocity: 0.84 },
  { load: 80, velocity: 0.65 },
  { load: 100, velocity: 0.48 },
];

const SAMPLE_BASELINE_JUMPS: readonly number[] = [38.5, 39.0, 38.7, 38.9];
const SAMPLE_POST_JUMPS: readonly number[] = [41.5, 42.0, 41.8, 42.1];
const SAMPLE_CLINICAL_IDS: readonly string[] = ['cervical_pain', 'spondylosis_cervical'];

/**
 * Crea una Response HTTP JSON sintetica compatibile con Fetch API senza chiamate di rete.
 *
 * @param status - Codice HTTP da restituire
 * @param body - Oggetto JSON da serializzare nel corpo della risposta
 * @returns Istanza Response configurata
 */
function createMockJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Estrae una chiave header in modo tipizzato da HeadersInit senza ricorrere ad any.
 *
 * @param headers - Oggetto headers passato a fetch
 * @param key - Nome dell'header da leggere
 * @returns Valore stringa dell'header oppure undefined
 */
function readHeaderValue(
  headers: RequestInit['headers'],
  key: string
): string | undefined {
  if (!headers) return undefined;
  if (headers instanceof Headers) {
    return headers.get(key) ?? undefined;
  }
  if (Array.isArray(headers)) {
    const found = headers.find(([name]) => name.toLowerCase() === key.toLowerCase());
    return found ? found[1] : undefined;
  }
  const entries = Object.entries(headers);
  const found = entries.find(([name]) => name.toLowerCase() === key.toLowerCase());
  return found ? found[1] : undefined;
}

/**
 * Verifica la parita numerica tra LocalSimulationAdapter.analyzeVbt e analyzeLoadVelocity diretto.
 */
async function testLocalAdapterVbtParity(): Promise<void> {
  const adapter = new LocalSimulationAdapter();
  const response = await adapter.analyzeVbt({
    athleteId: 'ath_01',
    exerciseName: 'Squat',
    mvt: TEST_MVT_SQUAT,
    points: SAMPLE_VBT_POINTS,
  });

  const direct = analyzeLoadVelocity([...SAMPLE_VBT_POINTS], { mvt: TEST_MVT_SQUAT });
  assert.ok(direct !== null, 'analyzeLoadVelocity diretto deve produrre un risultato valido');
  assert.ok(response.data.result !== null, 'LocalSimulationAdapter deve produrre un risultato VBT valido');

  assert.strictEqual(response.executionSource, EXECUTION_SOURCE_LOCAL);
  assert.ok(UUID_V4_REGEX.test(response.requestId), 'requestId deve essere un UUID v4 valido');
  assert.ok(Number.isFinite(response.latencyMs) && response.latencyMs >= 0);

  assert.strictEqual(response.data.result.modelType, direct.modelType);
  assert.strictEqual(response.data.result.slope, direct.slope);
  assert.strictEqual(response.data.result.intercept, direct.intercept);
  assert.strictEqual(response.data.result.rSquared, direct.rSquared);
  assert.strictEqual(response.data.result.f0, direct.f0);
  assert.strictEqual(response.data.result.f0_N, direct.f0_N);
  assert.strictEqual(response.data.result.v0, direct.v0);
  assert.strictEqual(response.data.result.pmax, direct.pmax);
  assert.deepStrictEqual(response.data.result.rm1, direct.rm1);

  const directZones = generateBryanMannVBTTable(direct.rm1.estimated, direct.regression, 'Squat');
  assert.deepStrictEqual(response.data.bryanMannZones, directZones);
}

/**
 * Verifica la parita numerica tra LocalSimulationAdapter.analyzePap e pap-stats-engine diretto.
 */
async function testLocalAdapterPapParity(): Promise<void> {
  const adapter = new LocalSimulationAdapter();
  const response = await adapter.analyzePap({
    jumpType: 'CMJ',
    baselineJumps: SAMPLE_BASELINE_JUMPS,
    postJumps: SAMPLE_POST_JUMPS,
    pooledSD: TEST_PAP_POOLED_SD,
    sjHeightCm: TEST_SJ_CM,
    cmjHeightCm: TEST_CMJ_CM,
    abkHeightCm: TEST_ABK_CM,
    bodyMassKg: TEST_BODY_MASS_KG,
    contactTimeMs: TEST_CONTACT_TIME_MS,
  });

  const expectedMeanPre = calculateCV([...SAMPLE_BASELINE_JUMPS]).mean;
  const expectedMeanPost = calculateCV([...SAMPLE_POST_JUMPS]).mean;
  const expectedPotentiation = calculatePotentiationResponse(
    expectedMeanPre,
    expectedMeanPost,
    { pooledSD: TEST_PAP_POOLED_SD }
  );
  const expectedPaired = calculatePairedTTest(
    [...SAMPLE_BASELINE_JUMPS],
    [...SAMPLE_POST_JUMPS]
  );
  const expectedHedges = calculateHedgesG(
    [...SAMPLE_BASELINE_JUMPS],
    [...SAMPLE_POST_JUMPS]
  );
  const expectedCohensD = calculateCohensD(
    expectedMeanPre,
    expectedMeanPost,
    TEST_PAP_POOLED_SD
  );
  const expectedMdc = evaluateSingleJumpMDC('CMJ', expectedMeanPre, expectedMeanPost);
  const expectedRsi = calculateRSISi(
    TEST_CMJ_CM / CM_PER_METER,
    TEST_CONTACT_TIME_MS / MS_PER_SECOND
  );

  assert.strictEqual(response.executionSource, EXECUTION_SOURCE_LOCAL);
  assert.strictEqual(response.data.meanBaseline, expectedMeanPre);
  assert.strictEqual(response.data.meanPost, expectedMeanPost);
  assert.deepStrictEqual(response.data.potentiation, expectedPotentiation);
  assert.deepStrictEqual(response.data.pairedTTest, expectedPaired);
  assert.deepStrictEqual(response.data.hedgesG, expectedHedges);
  assert.deepStrictEqual(response.data.cohensD, expectedCohensD);
  assert.deepStrictEqual(response.data.singleJumpMdc, expectedMdc);
  assert.strictEqual(response.data.rsiValue, expectedRsi);
  assert.ok(response.data.neuromuscularProfile !== undefined);
  assert.ok(response.data.relativePowerWkg !== undefined && response.data.relativePowerWkg > 0);
}

/**
 * Verifica parita di analyzeClinicalRisk e rigoroso rispetto delle esclusioni cliniche in generateProgram.
 */
async function testLocalAdapterClinicalAndProgramParity(): Promise<void> {
  const adapter = new LocalSimulationAdapter();
  const riskResponse = await adapter.analyzeClinicalRisk({
    selectedConditionIds: SAMPLE_CLINICAL_IDS,
  });

  const directRisk = analyzeRiskProfile([...SAMPLE_CLINICAL_IDS], clinicalConditions);
  const activeConditions = clinicalConditions.filter((c) =>
    SAMPLE_CLINICAL_IDS.includes(c.id)
  );
  const directClassified = classifyExercises(allExercises, activeConditions);

  assert.strictEqual(riskResponse.executionSource, EXECUTION_SOURCE_LOCAL);
  assert.deepStrictEqual(riskResponse.data.riskProfile, directRisk);
  assert.strictEqual(
    riskResponse.data.classifiedExercises.excluded.length,
    directClassified.excluded.length
  );
  assert.strictEqual(
    riskResponse.data.classifiedExercises.adapted.length,
    directClassified.adapted.length
  );
  assert.strictEqual(
    riskResponse.data.classifiedExercises.available.length,
    directClassified.available.length
  );
  assert.ok(
    directClassified.excluded.length > 0,
    'Le patologie cervicali selezionate devono escludere almeno un esercizio del catalogo'
  );

  const selectionParams: PeriodizationSelectionParams = {
    athleteName: 'Paziente Test ADR01',
    patientType: 'Clinico',
    level: 'Intermedio',
    goal: 'Forza',
    sport: 'Riabilitazione',
    weeks: TEST_PROGRAM_WEEKS,
    days: TEST_PROGRAM_DAYS,
  };

  const programResponse = await adapter.generateProgram({
    params: selectionParams,
    riskProfile: riskResponse.data.riskProfile,
    selectedConditions: riskResponse.data.activeConditions,
  });

  const directProgram = generateWorkoutProgram(
    selectionParams,
    directRisk,
    activeConditions
  );

  assert.strictEqual(programResponse.executionSource, EXECUTION_SOURCE_LOCAL);
  assert.strictEqual(programResponse.data.program.durationWeeks, directProgram.durationWeeks);
  assert.strictEqual(
    programResponse.data.program.periodizationMethod,
    directProgram.periodizationMethod
  );
  assert.strictEqual(
    programResponse.data.program.phases.length,
    directProgram.phases.length
  );

  // Verifica inviolabile: nessun esercizio escluso dal triage clinico puo comparire nel programma
  const excludedIds = new Set(directClassified.excluded.map((ex) => ex.id));
  for (const phase of programResponse.data.program.phases) {
    for (const session of phase.sessions) {
      for (const item of session.exercises) {
        const refId = item.exerciseRef?.id ?? item.id;
        assert.ok(
          !excludedIds.has(refId),
          `Esercizio controindicato trovato nel programma generato: ${item.name} (${refId})`
        );
      }
    }
  }
}

/**
 * Verifica la parita di LocalSimulationAdapter.queryRag verso searchChunksInStore.
 */
async function testLocalAdapterRagParity(): Promise<void> {
  await clearStore();
  await saveDocumentToStore(
    {
      id: 'doc_vbt_01',
      title: 'Samozino Force-Velocity Profile',
      fileName: 'samozino-2016.pdf',
      fileType: 'pdf',
      rawText: 'Force velocity profiling evaluates f0 v0 pmax and optimal load velocity slope.',
      charCount: 79,
      lineCount: 1,
      uploadedAt: new Date().toISOString(),
    },
    [
      {
        id: 'chunk_vbt_01',
        documentId: 'doc_vbt_01',
        index: 0,
        text: 'Force velocity profiling evaluates f0 v0 pmax and optimal load velocity slope.',
        charStart: 0,
        charEnd: 78,
        tokenEstimate: 20,
      },
    ]
  );

  const adapter = new LocalSimulationAdapter();
  const ragResponse = await adapter.queryRag({ query: 'f0 v0 pmax', limit: 5 });
  const directResults = await searchChunksInStore('f0 v0 pmax', 5);

  assert.strictEqual(ragResponse.executionSource, EXECUTION_SOURCE_LOCAL);
  assert.strictEqual(ragResponse.data.totalMatches, directResults.length);
  assert.ok(ragResponse.data.totalMatches >= 1);
  assert.deepStrictEqual(ragResponse.data.results, directResults);

  await clearStore();
}

/**
 * Verifica gli header di sicurezza/idempotenza e il payload 200 di HttpEngineAdapter con fetchFn iniettata.
 */
async function testHttpAdapterSuccessAndHeaders(): Promise<void> {
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;

  const expectedPayload: VbtAnalysisResponse = {
    result: null,
    bryanMannZones: [],
    loadVelocityTable: [],
    velocityStepsTable: [],
    progression: [],
  };

  const mockFetch: FetchLike = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return createMockJsonResponse(200, expectedPayload);
  };

  const adapter = new HttpEngineAdapter({
    baseUrl: `${TEST_BASE_URL}/`,
    getAuthToken: () => TEST_AUTH_TOKEN,
    getClubTenantId: () => TEST_CLUB_ID,
    fetchFn: mockFetch,
  });

  const response = await adapter.analyzeVbt({
    athleteId: 'ath_cloud_01',
    points: SAMPLE_VBT_POINTS,
    siloPartition: SILO2_CLUB_BUNKER,
  });

  assert.strictEqual(response.executionSource, EXECUTION_SOURCE_CLOUD);
  assert.deepStrictEqual(response.data, expectedPayload);
  assert.strictEqual(capturedUrl, `${TEST_BASE_URL}${ENDPOINT_VBT_CALCULATE_PROFILE}`);
  assert.strictEqual(capturedInit?.method, 'POST');
  assert.strictEqual(
    readHeaderValue(capturedInit?.headers, HEADER_CONTENT_TYPE),
    'application/json'
  );
  assert.strictEqual(
    readHeaderValue(capturedInit?.headers, HEADER_AUTHORIZATION),
    `Bearer ${TEST_AUTH_TOKEN}`
  );
  assert.strictEqual(
    readHeaderValue(capturedInit?.headers, HEADER_CLUB_TENANT_ID),
    TEST_CLUB_ID
  );
  assert.strictEqual(
    readHeaderValue(capturedInit?.headers, HEADER_SILO_PARTITION),
    SILO2_CLUB_BUNKER
  );

  const idempotencyKey = readHeaderValue(capturedInit?.headers, HEADER_IDEMPOTENCY_KEY);
  const requestIdHeader = readHeaderValue(capturedInit?.headers, HEADER_REQUEST_ID);
  assert.ok(idempotencyKey !== undefined && UUID_V4_REGEX.test(idempotencyKey));
  assert.ok(requestIdHeader !== undefined && UUID_V4_REGEX.test(requestIdHeader));
  assert.strictEqual(response.requestId, requestIdHeader);
}

/**
 * Verifica la mappatura normalizzata ApiGatewayError per HTTP 401, 403, 409, 422, 429, 503.
 */
async function testHttpAdapterStatusErrorMapping(): Promise<void> {
  const cases: ReadonlyArray<{
    readonly status: number;
    readonly expectedCode: ApiGatewayError['code'];
    readonly expectedRetryable: boolean;
  }> = [
    { status: 401, expectedCode: API_ERROR_CODE_UNAUTHORIZED, expectedRetryable: false },
    { status: 403, expectedCode: API_ERROR_CODE_FORBIDDEN, expectedRetryable: false },
    { status: 409, expectedCode: API_ERROR_CODE_CONFLICT, expectedRetryable: false },
    { status: 422, expectedCode: API_ERROR_CODE_VALIDATION, expectedRetryable: false },
    { status: 429, expectedCode: API_ERROR_CODE_RATE_LIMITED, expectedRetryable: true },
    { status: 503, expectedCode: API_ERROR_CODE_SERVICE_UNAVAILABLE, expectedRetryable: true },
  ];

  for (const testCase of cases) {
    const mockFetch: FetchLike = async () =>
      createMockJsonResponse(testCase.status, {
        message: `Errore simulato HTTP ${testCase.status}`,
      });

    const adapter = new HttpEngineAdapter({
      baseUrl: TEST_BASE_URL,
      fetchFn: mockFetch,
    });

    await assert.rejects(
      () => adapter.analyzeVbt({ points: SAMPLE_VBT_POINTS }),
      (error: Error) => {
        assert.ok(isApiGatewayError(error), 'Errore deve essere istanza di ApiGatewayError');
        assert.strictEqual(error.status, testCase.status);
        assert.strictEqual(error.code, testCase.expectedCode);
        assert.strictEqual(error.retryable, testCase.expectedRetryable);
        assert.ok(error.message.includes(String(testCase.status)));
        return true;
      }
    );
  }
}

/**
 * Verifica la gestione del timeout AbortController (code = 'TIMEOUT') e degli errori di rete ('NETWORK_ERROR').
 */
async function testHttpAdapterTimeoutAndNetworkError(): Promise<void> {
  const slowFetch: FetchLike = (_url, init) =>
    new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => {
        resolve(createMockJsonResponse(200, { result: null }));
      }, TEST_SLOW_DELAY_MS);

      init?.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        const abortErr = new Error('The operation was aborted.');
        abortErr.name = 'AbortError';
        reject(abortErr);
      });
    });

  const timeoutAdapter = new HttpEngineAdapter({
    baseUrl: TEST_BASE_URL,
    timeoutMs: TEST_SHORT_TIMEOUT_MS,
    fetchFn: slowFetch,
  });

  await assert.rejects(
    () => timeoutAdapter.queryRag({ query: 'squat' }),
    (error: Error) => {
      assert.ok(isApiGatewayError(error));
      assert.strictEqual(error.code, API_ERROR_CODE_TIMEOUT);
      assert.strictEqual(error.status, null);
      assert.strictEqual(error.retryable, true);
      return true;
    }
  );

  const failingNetworkFetch: FetchLike = async () => {
    throw new TypeError('Failed to fetch');
  };

  const networkAdapter = new HttpEngineAdapter({
    baseUrl: TEST_BASE_URL,
    fetchFn: failingNetworkFetch,
  });

  await assert.rejects(
    () => networkAdapter.queryRag({ query: 'squat' }),
    (error: Error) => {
      assert.ok(isApiGatewayError(error));
      assert.strictEqual(error.code, API_ERROR_CODE_NETWORK);
      assert.strictEqual(error.status, null);
      assert.strictEqual(error.retryable, true);
      return true;
    }
  );
}

/**
 * Verifica che createEngineClient selezioni LocalSimulationAdapter di default e HttpEngineAdapter con cloud flag.
 */
function testCreateEngineClientFactory(): void {
  const localDefault = createEngineClient({
    useCloudBackend: false,
    apiBaseUrl: TEST_BASE_URL,
  });
  assert.strictEqual(localDefault.executionSource, EXECUTION_SOURCE_LOCAL);

  const localMissingUrl = createEngineClient({
    useCloudBackend: 'true',
    apiBaseUrl: '   ',
  });
  assert.strictEqual(localMissingUrl.executionSource, EXECUTION_SOURCE_LOCAL);

  const mockFetch: FetchLike = async () => createMockJsonResponse(200, {});
  const cloudClient = createEngineClient({
    useCloudBackend: 'true',
    apiBaseUrl: TEST_BASE_URL,
    fetchFn: mockFetch,
  });
  assert.strictEqual(cloudClient.executionSource, EXECUTION_SOURCE_CLOUD);
}

/**
 * Verifica SyncDrainWorker: backoff esponenziale, rimozione dalla coda SOLO su HTTP 2xx e retention su errori.
 */
async function testSyncDrainWorkerSemantics(): Promise<void> {
  // Verifica costanti e progressione backoff esponenziale
  assert.strictEqual(SYNC_BASE_BACKOFF_MS, 1000);
  assert.strictEqual(SYNC_MAX_BACKOFF_MS, 30000);
  assert.strictEqual(SYNC_MAX_ATTEMPTS, 5);
  assert.strictEqual(calculateSyncBackoffMs(0), 1000);
  assert.strictEqual(calculateSyncBackoffMs(1), 2000);
  assert.strictEqual(calculateSyncBackoffMs(2), 4000);
  assert.strictEqual(calculateSyncBackoffMs(10), SYNC_MAX_BACKOFF_MS);

  const storage = new InMemoryStorageEngine();
  const queue = new SyncQueueService(storage);

  await queue.enqueue({
    endpoint: ENDPOINT_VBT_CALCULATE_PROFILE,
    method: 'POST',
    payload: { points: SAMPLE_VBT_POINTS },
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: TEST_CLUB_ID,
    userId: TEST_USER_ID,
  });
  await queue.enqueue({
    endpoint: '/api/v1/sessions/sync-retry',
    method: 'POST',
    payload: { sessionId: 'sess_retry' },
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: TEST_CLUB_ID,
    userId: TEST_USER_ID,
  });
  await queue.enqueue({
    endpoint: '/api/v1/sessions/sync-invalid',
    method: 'POST',
    payload: { sessionId: 'sess_invalid' },
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: TEST_CLUB_ID,
    userId: TEST_USER_ID,
  });

  const mockFetch: FetchLike = async (url) => {
    if (url.endsWith(ENDPOINT_VBT_CALCULATE_PROFILE)) {
      return createMockJsonResponse(200, { ok: true });
    }
    if (url.endsWith('/sync-retry')) {
      return createMockJsonResponse(503, { message: 'Temporary outage' });
    }
    return createMockJsonResponse(422, { message: 'Invalid SI unit' });
  };

  const worker = new SyncDrainWorker({
    syncQueue: queue,
    baseUrl: TEST_BASE_URL,
    fetchFn: mockFetch,
  });

  const summary = await worker.drainOnce();
  assert.strictEqual(summary.processed, 3);
  assert.strictEqual(summary.succeeded, 1);
  assert.strictEqual(summary.retried, 1);
  assert.strictEqual(summary.permanentlyFailed, 1);

  // Solo la transazione 2xx deve essere stata rimossa dalla coda
  const statusAfter = await queue.getQueueStatus();
  assert.strictEqual(statusAfter.totalCount, 2);
  assert.strictEqual(statusAfter.pendingCount, 1);
  assert.strictEqual(statusAfter.failedCount, 1);
}

/**
 * Punto di ingresso della suite di test ADR-01 API Boundary.
 */
async function runAllTests(): Promise<void> {
  await testLocalAdapterVbtParity();
  await testLocalAdapterPapParity();
  await testLocalAdapterClinicalAndProgramParity();
  await testLocalAdapterRagParity();
  await testHttpAdapterSuccessAndHeaders();
  await testHttpAdapterStatusErrorMapping();
  await testHttpAdapterTimeoutAndNetworkError();
  testCreateEngineClientFactory();
  await testSyncDrainWorkerSemantics();
  console.log('ALL API BOUNDARY TESTS PASSED (9/9 suites)');
}

runAllTests().catch((error: unknown) => {
  console.error('API BOUNDARY TEST FAILURE:', error);
  process.exit(1);
});
