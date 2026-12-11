/**
 * tests/shared-primitives.test.ts
 * Suite di test unitari strict per i 3 primitivi condivisi di TASK-010D:
 * 1. UnifiedExportService (Tier gating, PDF 1.4 binario, CSV anti-injection con BOM, XLSX sbloccato, Cloud Engine 5 + SyncQueue offline)
 * 2. useVideoFrameStepper & VideoTimelineCanvas (geometria/timing frame-accurate, letterbox round-trip, goniometro, filmstrip cap <= 20, SSR)
 * 3. ClinicalRedFlagAlert (mascheramento rigoroso GDPR Art. 9 per ruoli non sanitari / senza licenza, variante modal WAI-ARIA)
 *
 * Conforme a Regole 01/02/03/05 (TypeScript strict, zero any, zero emoji, costanti MAIUSCOLO, JSDoc).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ALLOWED_EXPORT_FORMATS_BY_TIER,
  CLOUD_EXPORT_ENDPOINT,
  EXPORT_MIME_TYPES,
  EXPORT_TIER_DENIED_CODE,
  ExportTierDeniedError,
  UTF8_BOM,
  UnifiedExportService,
  assertExportFormatAllowed,
  buildStaticPdfBytes,
  sanitizeCsvCell,
  type ExportFormat,
} from '../src/services/export/UnifiedExportService';
import { InMemoryStorageEngine, SyncQueueService } from '../src/services/storage';
import type { FetchLike } from '../src/services/api/http-engine-adapter';
import {
  DEFAULT_VIDEO_FPS,
  MAX_FILMSTRIP_FRAMES,
  MAX_VIDEO_FPS,
  MIN_VIDEO_FPS,
  clampFrameIndex,
  computeJointAngleDeg,
  computeLetterboxRect,
  computeSampledFilmstripTimestamps,
  frameToTimeSec,
  projectCanvasToNormalized,
  projectNormalizedToCanvas,
  sanitizeVideoFps,
  timeSecToFrame,
} from '../src/hooks/useVideoFrameStepper';
import { VideoTimelineCanvas } from '../src/components/media/VideoTimelineCanvas';
import {
  ClinicalRedFlagAlert,
  GDPR_ART9_MASKING_NOTICE,
  resolveVisibleClinicalAlertContent,
  type ClinicalRedFlagPayload,
} from '../src/components/common/ClinicalRedFlagAlert';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  type UserRole,
} from '../src/types/tier';

// ============================================================================
// COSTANTI DI TEST (MAIUSCOLO - REGOLA 02)
// ============================================================================

const FLOAT_EPSILON = 1e-6;
const ANGLE_EPSILON = 1e-9;
const ZIP_MAGIC_BYTE_0 = 0x50;
const ZIP_MAGIC_BYTE_1 = 0x4b;
const LONG_VIDEO_DURATION_SEC = 600;
const EXCESSIVE_FILMSTRIP_REQUEST = 100;
const MOCK_CLOUD_API_BASE_URL = 'https://engine5.t7-platform.test';
const MOCK_AUTH_TOKEN = 'test-jwt-token-engine5';
const MOCK_CLUB_ID = 'club-bunker-01';
const MOCK_USER_ID = 'coach-user-01';
const SECRET_DIAGNOSIS_TEXT = 'Lesione parziale LCA ginocchio dx grado II';
const OPERATIONAL_LIMITATION_1 = 'Divieto di pliometria bipodalica';
const OPERATIONAL_LIMITATION_2 = 'Carico assiale max 60% 1RM';
const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const NON_CLINICAL_ROLES: readonly UserRole[] = Object.freeze([
  'athlete',
  'sc_coach',
  'head_coach',
  'match_analyst',
  'researcher',
  'admin',
]);

const LICENSED_CLINICAL_ROLES: readonly UserRole[] = Object.freeze([
  'team_doctor',
  'physiotherapist',
]);

// ============================================================================
// HELPER DI ASSERZIONE E FIXTURE
// ============================================================================

/**
 * Verifica che due numeri in virgola mobile coincidano entro una tolleranza data.
 *
 * @param actual - Valore osservato
 * @param expected - Valore atteso
 * @param epsilon - Tolleranza massima ammessa
 * @param label - Descrizione del controllo in caso di errore
 */
function assertAlmostEqual(
  actual: number,
  expected: number,
  epsilon: number,
  label: string
): void {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= epsilon,
    `${label}: atteso ${expected} +/- ${epsilon}, ottenuto ${actual}`
  );
}

/**
 * Decodifica un Uint8Array in stringa Latin-1 (1 byte = 1 codice carattere) per ispezione PDF.
 *
 * @param bytes - Sequenza binaria PDF
 * @returns Stringa Latin-1 fedele ai byte originali
 */
function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Verifica che una stringa HTML renderizzata SSR sia priva di emoji, "undefined" e "NaN".
 *
 * @param html - Markup HTML prodotto da renderToStaticMarkup
 * @param contextLabel - Etichetta descrittiva del componente testato
 */
function assertCleanSsrHtml(html: string, contextLabel: string): void {
  assert.ok(html.length > 0, `${contextLabel}: HTML SSR non deve essere vuoto`);
  assert.strictEqual(
    EMOJI_PATTERN.test(html),
    false,
    `${contextLabel}: HTML SSR non deve contenere emoji`
  );
  assert.strictEqual(
    html.includes('undefined'),
    false,
    `${contextLabel}: HTML SSR non deve contenere la stringa "undefined"`
  );
  assert.strictEqual(
    html.includes('NaN'),
    false,
    `${contextLabel}: HTML SSR non deve contenere la stringa "NaN"`
  );
}

/**
 * Costruisce un payload di allarme clinico standard con diagnosi riservata GDPR Art. 9.
 *
 * @returns Payload clinico completo per i test di mascheramento
 */
function createSampleClinicalPayload(): ClinicalRedFlagPayload {
  return {
    id: 'rf-lca-001',
    athleteName: 'Marco Rossi',
    severity: 'hard_stop',
    rtpColor: 'red',
    operationalSummary: 'Sospendere carichi ad alto impatto fino a rivalutazione ortopedica.',
    motorLimitations: [OPERATIONAL_LIMITATION_1, OPERATIONAL_LIMITATION_2],
    authorizingClinicianLabel: 'Dr.ssa Elena Bianchi',
    restrictedClinicalDetail: SECRET_DIAGNOSIS_TEXT,
    requiresDualSign: true,
    isDoctorSigned: true,
    isCoachSigned: false,
  };
}

// ============================================================================
// 1. TEST UNIFIED EXPORT SERVICE
// ============================================================================

/**
 * Verifica il Tier Gating per Tier 1, Tier 2 e Tier 3 su tutti i 6 formati di esportazione.
 */
async function testUnifiedExportTierGating(): Promise<void> {
  assert.deepStrictEqual(ALLOWED_EXPORT_FORMATS_BY_TIER.tier1, ['pdf']);
  assert.deepStrictEqual(ALLOWED_EXPORT_FORMATS_BY_TIER.tier2, [
    'pdf',
    'xlsx',
    'csv',
    'docx',
    'notes',
  ]);
  assert.deepStrictEqual(ALLOWED_EXPORT_FORMATS_BY_TIER.tier3, [
    'pdf',
    'xlsx',
    'csv',
    'docx',
    'pptx',
    'notes',
  ]);

  // Tier 1: solo PDF consentito
  assertExportFormatAllowed(TIER_LEVEL_CONSUMER, 'pdf');
  const tier1BlockedFormats: readonly ExportFormat[] = ['xlsx', 'csv', 'docx', 'pptx', 'notes'];
  for (const format of tier1BlockedFormats) {
    assert.throws(
      () => assertExportFormatAllowed(TIER_LEVEL_CONSUMER, format),
      (err: Error) =>
        err instanceof ExportTierDeniedError &&
        err.code === EXPORT_TIER_DENIED_CODE &&
        err.tier === TIER_LEVEL_CONSUMER &&
        err.format === format
    );
  }

  // Tier 2: PDF, XLSX, CSV, DOCX, NOTES consentiti; PPTX bloccato
  const tier2AllowedFormats: readonly ExportFormat[] = ['pdf', 'xlsx', 'csv', 'docx', 'notes'];
  for (const format of tier2AllowedFormats) {
    assertExportFormatAllowed(TIER_LEVEL_PRO, format);
  }
  assert.throws(
    () => assertExportFormatAllowed(TIER_LEVEL_PRO, 'pptx'),
    (err: Error) =>
      err instanceof ExportTierDeniedError &&
      err.code === EXPORT_TIER_DENIED_CODE &&
      err.tier === TIER_LEVEL_PRO &&
      err.format === 'pptx'
  );

  // Tier 3: tutti e 6 i formati consentiti
  const tier3AllowedFormats: readonly ExportFormat[] = [
    'pdf',
    'xlsx',
    'csv',
    'docx',
    'pptx',
    'notes',
  ];
  for (const format of tier3AllowedFormats) {
    assertExportFormatAllowed(TIER_LEVEL_ELITE, format);
  }

  // Verifica enforcement anche attraverso service.export()
  const service = new UnifiedExportService({
    syncQueue: new SyncQueueService(new InMemoryStorageEngine()),
    useCloudBackend: false,
  });

  await assert.rejects(
    () =>
      service.export({
        format: 'xlsx',
        filename: 'scheda_tier1',
        tier: TIER_LEVEL_CONSUMER,
        siloPartition: SILO1_CONSUMER,
        title: 'Scheda Bloccata',
      }),
    (err: Error) => err instanceof ExportTierDeniedError && err.code === EXPORT_TIER_DENIED_CODE
  );

  await assert.rejects(
    () =>
      service.export({
        format: 'pptx',
        filename: 'report_tier2',
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        title: 'Presentazione Bloccata',
      }),
    (err: Error) => err instanceof ExportTierDeniedError && err.code === EXPORT_TIER_DENIED_CODE
  );
}

/**
 * Verifica la generazione PDF 1.4 binaria statica, l'escape sicuro di (, ), \ e protected: false.
 */
async function testUnifiedExportPdf(): Promise<void> {
  const specialTitle = 'Report Forza (Fase 1) \\ Test';
  const rawPdfBytes = buildStaticPdfBytes(
    specialTitle,
    'Sottotitolo (A\\B)',
    ['Atleta', 'Note (kg)'],
    [['Rossi (1)', 'Carico \\ 100']]
  );
  const rawPdfText = decodeLatin1(rawPdfBytes);

  assert.ok(rawPdfText.startsWith('%PDF-1.4\n'), 'PDF deve iniziare con header %PDF-1.4');
  assert.ok(rawPdfText.trimEnd().endsWith('%%EOF'), 'PDF deve terminare con marker %%EOF');
  assert.ok(
    rawPdfText.includes('Report Forza \\(Fase 1\\) \\\\ Test'),
    'PDF deve eseguire escape di parentesi e backslash'
  );
  assert.ok(
    rawPdfText.includes('Rossi \\(1\\) | Carico \\\\ 100'),
    'PDF deve eseguire escape sicuro anche nelle righe tabellari'
  );
  assert.strictEqual(rawPdfText.includes('document.write'), false);

  const service = new UnifiedExportService({
    syncQueue: new SyncQueueService(new InMemoryStorageEngine()),
    useCloudBackend: false,
  });

  const result = await service.export({
    format: 'pdf',
    filename: 'report_vbt',
    tier: TIER_LEVEL_CONSUMER,
    siloPartition: SILO1_CONSUMER,
    title: specialTitle,
    headers: ['Esercizio', 'Carico (kg)'],
    rows: [['Back Squat', 140]],
  });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.format, 'pdf');
  assert.strictEqual(result.filename, 'report_vbt.pdf');
  assert.strictEqual(result.mimeType, EXPORT_MIME_TYPES.pdf);
  assert.strictEqual(result.deliveryMode, 'LOCAL_BLOB');
  assert.strictEqual(result.protected, false);
  assert.ok(result.bytes instanceof Uint8Array && result.bytes.byteLength > 0);
  const exportedPdfText = decodeLatin1(result.bytes);
  assert.ok(exportedPdfText.startsWith('%PDF-1.4\n'));
  assert.ok(exportedPdfText.trimEnd().endsWith('%%EOF'));
}

/**
 * Verifica la neutralizzazione anti-formula injection CSV e il prefisso UTF-8 BOM.
 */
async function testUnifiedExportCsv(): Promise<void> {
  assert.strictEqual(sanitizeCsvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.strictEqual(sanitizeCsvCell('+cmd'), "'+cmd");
  assert.strictEqual(sanitizeCsvCell('-1'), "'-1");
  assert.strictEqual(sanitizeCsvCell('@evil'), "'@evil");
  assert.strictEqual(sanitizeCsvCell('\tpayload'), "'\tpayload");
  assert.strictEqual(sanitizeCsvCell('\rpayload'), '"\'\rpayload"');
  assert.strictEqual(sanitizeCsvCell('valore,con,virgole'), '"valore,con,virgole"');
  assert.strictEqual(sanitizeCsvCell(Number.NaN), '');
  assert.strictEqual(sanitizeCsvCell(undefined), '');

  const service = new UnifiedExportService({
    syncQueue: new SyncQueueService(new InMemoryStorageEngine()),
    useCloudBackend: false,
  });

  const result = await service.export({
    format: 'csv',
    filename: 'telemetria_vbt',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    title: 'Telemetria VBT',
    headers: ['Atleta', 'Formula', 'Note'],
    rows: [
      ['Rossi', '=SUM(A1)', '+cmd'],
      ['Bianchi', '-1', '@evil'],
    ],
  });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.format, 'csv');
  assert.strictEqual(result.filename, 'telemetria_vbt.csv');
  assert.strictEqual(result.mimeType, EXPORT_MIME_TYPES.csv);
  assert.strictEqual(result.deliveryMode, 'LOCAL_BLOB');
  assert.strictEqual(result.protected, false);
  assert.ok(result.bytes instanceof Uint8Array && result.bytes.byteLength > 0);

  const decodedCsv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(result.bytes);
  assert.ok(decodedCsv.startsWith(UTF8_BOM), 'CSV esportato deve iniziare con UTF-8 BOM \\uFEFF');
  assert.ok(decodedCsv.includes("'=SUM(A1)"));
  assert.ok(decodedCsv.includes("'+cmd"));
  assert.ok(decodedCsv.includes("'-1"));
  assert.ok(decodedCsv.includes("'@evil"));
}

/**
 * Verifica l'esportazione Excel (.xlsx) sbloccata con magic bytes ZIP/OOXML PK.
 */
async function testUnifiedExportXlsx(): Promise<void> {
  const service = new UnifiedExportService({
    syncQueue: new SyncQueueService(new InMemoryStorageEngine()),
    useCloudBackend: false,
  });

  const result = await service.export({
    format: 'xlsx',
    filename: 'programmazione_forza',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    title: 'Programmazione Forza',
    subtitle: 'Mesociclo Accumulo',
    headers: ['Esercizio', 'Serie', 'Ripetizioni', 'Carico (kg)'],
    rows: [
      ['Back Squat', 4, 6, 130],
      ['Romanian Deadlift', 3, 8, 100],
    ],
  });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.format, 'xlsx');
  assert.strictEqual(result.filename, 'programmazione_forza.xlsx');
  assert.strictEqual(result.mimeType, EXPORT_MIME_TYPES.xlsx);
  assert.strictEqual(result.deliveryMode, 'LOCAL_BLOB');
  assert.strictEqual(result.protected, false);
  assert.ok(result.bytes instanceof Uint8Array && result.bytes.byteLength > 100);
  assert.strictEqual(result.bytes[0], ZIP_MAGIC_BYTE_0, 'XLSX deve iniziare con byte P (0x50)');
  assert.strictEqual(result.bytes[1], ZIP_MAGIC_BYTE_1, 'XLSX deve proseguire con byte K (0x4B)');
}

/**
 * Verifica il routing Cloud Engine 5 per DOCX/PPTX online e il fallback su SyncQueue offline.
 */
async function testUnifiedExportCloudAndOfflineQueue(): Promise<void> {
  const capturedCalls: Array<{ readonly url: string; readonly init?: RequestInit }> = [];
  const mockCloudPayloadBytes = new Uint8Array([ZIP_MAGIC_BYTE_0, ZIP_MAGIC_BYTE_1, 0x03, 0x04]);

  const onlineFetchMock: FetchLike = async (input: string, init?: RequestInit) => {
    capturedCalls.push({ url: input, init });
    return new Response(mockCloudPayloadBytes, {
      status: 200,
      headers: { 'Content-Type': EXPORT_MIME_TYPES.pptx },
    });
  };

  const onlineQueue = new SyncQueueService(new InMemoryStorageEngine());
  const onlineService = new UnifiedExportService({
    syncQueue: onlineQueue,
    apiBaseUrl: MOCK_CLOUD_API_BASE_URL,
    useCloudBackend: true,
    fetchFn: onlineFetchMock,
    isOnlineFn: () => true,
    getAuthToken: () => MOCK_AUTH_TOKEN,
    getClubTenantId: () => MOCK_CLUB_ID,
  });

  const pptxOnlineResult = await onlineService.export({
    format: 'pptx',
    filename: 'match_dossier',
    tier: TIER_LEVEL_ELITE,
    role: 'match_analyst',
    siloPartition: SILO2_CLUB_BUNKER,
    title: 'Match Dossier Serie A',
    headers: ['Metrica', 'Valore'],
    rows: [['xG', 2.4]],
    userId: MOCK_USER_ID,
    clubId: MOCK_CLUB_ID,
  });

  assert.strictEqual(pptxOnlineResult.ok, true);
  assert.strictEqual(pptxOnlineResult.deliveryMode, 'CLOUD_ENGINE_5');
  assert.strictEqual(pptxOnlineResult.protected, false);
  assert.strictEqual(pptxOnlineResult.filename, 'match_dossier.pptx');
  assert.ok(pptxOnlineResult.bytes instanceof Uint8Array);
  assert.strictEqual(pptxOnlineResult.bytes[0], ZIP_MAGIC_BYTE_0);
  assert.strictEqual(pptxOnlineResult.bytes[1], ZIP_MAGIC_BYTE_1);

  assert.strictEqual(capturedCalls.length, 1);
  assert.strictEqual(capturedCalls[0].url, `${MOCK_CLOUD_API_BASE_URL}${CLOUD_EXPORT_ENDPOINT}`);
  const sentHeaders = capturedCalls[0].init?.headers as Record<string, string>;
  assert.strictEqual(sentHeaders['X-Silo-Partition'], SILO2_CLUB_BUNKER);
  assert.strictEqual(sentHeaders['X-Club-Tenant-ID'], MOCK_CLUB_ID);
  assert.strictEqual(sentHeaders['Authorization'], `Bearer ${MOCK_AUTH_TOKEN}`);
  assert.ok(typeof sentHeaders['Idempotency-Key'] === 'string' && sentHeaders['Idempotency-Key'].length > 0);

  // Caso 2: fetchFn fallisce (errore rete) -> fallback automatico su SyncQueue (QUEUED_OFFLINE)
  const failingFetchMock: FetchLike = async () => {
    throw new Error('Network unreachable');
  };
  const offlineStorage = new InMemoryStorageEngine();
  const offlineQueue = new SyncQueueService(offlineStorage);
  const fallbackService = new UnifiedExportService({
    syncQueue: offlineQueue,
    apiBaseUrl: MOCK_CLOUD_API_BASE_URL,
    useCloudBackend: true,
    fetchFn: failingFetchMock,
    isOnlineFn: () => true,
  });

  const docxQueuedResult = await fallbackService.export({
    format: 'docx',
    filename: 'relazione_clinica',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO2_CLUB_BUNKER,
    title: 'Relazione RTP',
    headers: ['Fase', 'Stato'],
    rows: [['RTP Fase 2', 'In corso']],
    userId: MOCK_USER_ID,
    clubId: MOCK_CLUB_ID,
  });

  assert.strictEqual(docxQueuedResult.ok, true);
  assert.strictEqual(docxQueuedResult.deliveryMode, 'QUEUED_OFFLINE');
  assert.strictEqual(docxQueuedResult.protected, false);
  assert.ok(
    typeof docxQueuedResult.queuedTransactionId === 'string' &&
      docxQueuedResult.queuedTransactionId.length > 0,
    'queuedTransactionId deve essere valorizzato in modalita QUEUED_OFFLINE'
  );

  // Caso 3: dispositivo esplicitamente offline -> accodato direttamente senza chiamare fetch
  let offlineFetchCalled = false;
  const neverCalledFetch: FetchLike = async () => {
    offlineFetchCalled = true;
    return new Response(null, { status: 200 });
  };
  const explicitOfflineService = new UnifiedExportService({
    syncQueue: offlineQueue,
    apiBaseUrl: MOCK_CLOUD_API_BASE_URL,
    useCloudBackend: true,
    fetchFn: neverCalledFetch,
    isOnlineFn: () => false,
  });

  const pptxOfflineResult = await explicitOfflineService.export({
    format: 'pptx',
    filename: 'dossier_offline',
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    title: 'Dossier Offline',
    userId: MOCK_USER_ID,
    clubId: MOCK_CLUB_ID,
  });

  assert.strictEqual(offlineFetchCalled, false);
  assert.strictEqual(pptxOfflineResult.ok, true);
  assert.strictEqual(pptxOfflineResult.deliveryMode, 'QUEUED_OFFLINE');
  assert.ok(typeof pptxOfflineResult.queuedTransactionId === 'string');

  const queueStatus = await offlineQueue.getQueueStatus();
  assert.strictEqual(
    queueStatus.pendingCount,
    2,
    'SyncQueue deve contenere le 2 richieste offline accodate'
  );
}

// ============================================================================
// 2. TEST USE VIDEO FRAME STEPPER & VIDEO TIMELINE CANVAS
// ============================================================================

/**
 * Verifica le funzioni pure di frame timing, clamp e sanitizzazione FPS.
 */
function testVideoFrameTimingBoundaries(): void {
  // sanitizeVideoFps
  assert.strictEqual(sanitizeVideoFps(60), 60);
  assert.strictEqual(sanitizeVideoFps(5), MIN_VIDEO_FPS);
  assert.strictEqual(sanitizeVideoFps(240), MAX_VIDEO_FPS);
  assert.strictEqual(sanitizeVideoFps(0), DEFAULT_VIDEO_FPS);
  assert.strictEqual(sanitizeVideoFps(-30), DEFAULT_VIDEO_FPS);
  assert.strictEqual(sanitizeVideoFps(Number.NaN), DEFAULT_VIDEO_FPS);
  assert.strictEqual(sanitizeVideoFps(Number.POSITIVE_INFINITY), DEFAULT_VIDEO_FPS);

  // clampFrameIndex
  assert.strictEqual(clampFrameIndex(-5, 100), 0);
  assert.strictEqual(clampFrameIndex(0, 100), 0);
  assert.strictEqual(clampFrameIndex(50.4, 100), 50);
  assert.strictEqual(clampFrameIndex(150, 100), 99);
  assert.strictEqual(clampFrameIndex(Number.NaN, 100), 0);
  assert.strictEqual(clampFrameIndex(10, 0), 0);
  assert.strictEqual(clampFrameIndex(10, 1), 0);
  assert.strictEqual(clampFrameIndex(10, Number.NaN), 0);

  // frameToTimeSec & timeSecToFrame
  assert.strictEqual(frameToTimeSec(0, 60), 0);
  assert.strictEqual(frameToTimeSec(-10, 60), 0);
  assert.strictEqual(frameToTimeSec(Number.NaN, 60), 0);
  assertAlmostEqual(frameToTimeSec(30, 60), 0.5, FLOAT_EPSILON, 'frameToTimeSec(30, 60)');
  assertAlmostEqual(frameToTimeSec(60, 30), 2.0, FLOAT_EPSILON, 'frameToTimeSec(60, 30)');

  assert.strictEqual(timeSecToFrame(0, 60), 0);
  assert.strictEqual(timeSecToFrame(-2, 60), 0);
  assert.strictEqual(timeSecToFrame(Number.NaN, 60), 0);
  assert.strictEqual(timeSecToFrame(0.5, 60), 30);
  assert.strictEqual(timeSecToFrame(2.0, 30), 60);
}

/**
 * Verifica computeLetterboxRect e il round-trip Normalized <-> Canvas su aspect ratio landscape e portrait.
 */
function testLetterboxAndCoordinateRoundTrip(): void {
  // Video landscape 16:9 in canvas quadrato 800x800 (letterboxing verticale)
  const landscapeInSquare = computeLetterboxRect(1920, 1080, 800, 800);
  assert.strictEqual(landscapeInSquare.offsetX, 0);
  assertAlmostEqual(landscapeInSquare.width, 800, FLOAT_EPSILON, 'landscape width');
  assertAlmostEqual(landscapeInSquare.height, 450, FLOAT_EPSILON, 'landscape height');
  assertAlmostEqual(landscapeInSquare.offsetY, 175, FLOAT_EPSILON, 'landscape offsetY');

  // Video portrait 9:16 in canvas landscape 1280x720 (pillarboxing orizzontale)
  const portraitInLandscape = computeLetterboxRect(1080, 1920, 1280, 720);
  assert.strictEqual(portraitInLandscape.offsetY, 0);
  assertAlmostEqual(portraitInLandscape.height, 720, FLOAT_EPSILON, 'portrait height');
  assertAlmostEqual(portraitInLandscape.width, 405, FLOAT_EPSILON, 'portrait width');
  assertAlmostEqual(portraitInLandscape.offsetX, 437.5, FLOAT_EPSILON, 'portrait offsetX');

  // Casi degeneri
  const zeroCanvas = computeLetterboxRect(1920, 1080, 0, 720);
  assert.deepStrictEqual(zeroCanvas, { offsetX: 0, offsetY: 0, width: 0, height: 0 });
  const zeroVideo = computeLetterboxRect(0, 0, 800, 450);
  assert.deepStrictEqual(zeroVideo, { offsetX: 0, offsetY: 0, width: 800, height: 450 });

  // Round-trip Normalized -> Canvas -> Normalized
  const samplePoints = [
    { x: 0, y: 0 },
    { x: 0.25, y: 0.75 },
    { x: 0.5, y: 0.5 },
    { x: 0.88, y: 0.12 },
    { x: 1, y: 1 },
  ];

  for (const rect of [landscapeInSquare, portraitInLandscape]) {
    for (const original of samplePoints) {
      const projected = projectNormalizedToCanvas(original, rect);
      const restored = projectCanvasToNormalized(projected, rect);
      assertAlmostEqual(restored.x, original.x, FLOAT_EPSILON, 'round-trip x');
      assertAlmostEqual(restored.y, original.y, FLOAT_EPSILON, 'round-trip y');
    }
  }
}

/**
 * Verifica computeJointAngleDeg su angoli canonici (90°, 180°, 0°) e protezione zero-NaN su vettori degeneri.
 */
function testJointAngleComputation(): void {
  // Angolo retto 90°
  const rightAngle = computeJointAngleDeg(
    { x: 0.5, y: 0.2 },
    { x: 0.5, y: 0.5 },
    { x: 0.8, y: 0.5 }
  );
  assert.ok(rightAngle !== null);
  assertAlmostEqual(rightAngle, 90, ANGLE_EPSILON, 'angolo retto 90 deg');

  // Linea retta 180°
  const straightAngle = computeJointAngleDeg(
    { x: 0.2, y: 0.5 },
    { x: 0.5, y: 0.5 },
    { x: 0.8, y: 0.5 }
  );
  assert.ok(straightAngle !== null);
  assertAlmostEqual(straightAngle, 180, ANGLE_EPSILON, 'linea retta 180 deg');

  // Segmenti sovrapposti 0°
  const foldedAngle = computeJointAngleDeg(
    { x: 0.8, y: 0.5 },
    { x: 0.5, y: 0.5 },
    { x: 0.9, y: 0.5 }
  );
  assert.ok(foldedAngle !== null);
  assertAlmostEqual(foldedAngle, 0, ANGLE_EPSILON, 'vettori sovrapposti 0 deg');

  // Vettori degeneri a lunghezza zero -> null (mai NaN)
  assert.strictEqual(
    computeJointAngleDeg({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.5 }),
    null
  );
  assert.strictEqual(
    computeJointAngleDeg({ x: 0.2, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }),
    null
  );

  // Coordinate NaN / Infinity -> null (mai NaN)
  assert.strictEqual(
    computeJointAngleDeg({ x: Number.NaN, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.5 }),
    null
  );
  assert.strictEqual(
    computeJointAngleDeg(
      { x: 0.2, y: 0.2 },
      { x: 0.5, y: Number.POSITIVE_INFINITY },
      { x: 0.8, y: 0.5 }
    ),
    null
  );
}

/**
 * Verifica il cap iOS Safari della filmstrip (<= MAX_FILMSTRIP_FRAMES = 20) e i casi limite.
 */
function testSampledFilmstripTimestamps(): void {
  const longVideoTimestamps = computeSampledFilmstripTimestamps(
    LONG_VIDEO_DURATION_SEC,
    EXCESSIVE_FILMSTRIP_REQUEST
  );
  assert.strictEqual(
    longVideoTimestamps.length,
    MAX_FILMSTRIP_FRAMES,
    `Filmstrip deve essere cappata rigorosamente a ${MAX_FILMSTRIP_FRAMES} frame`
  );
  assert.strictEqual(longVideoTimestamps[0], 0);
  assert.strictEqual(longVideoTimestamps[longVideoTimestamps.length - 1], LONG_VIDEO_DURATION_SEC);

  for (let i = 1; i < longVideoTimestamps.length; i += 1) {
    assert.ok(
      longVideoTimestamps[i] > longVideoTimestamps[i - 1],
      'Timestamp filmstrip devono essere strettamente crescenti'
    );
  }

  // Durate <= 0 o NaN -> []
  assert.deepStrictEqual(computeSampledFilmstripTimestamps(0), []);
  assert.deepStrictEqual(computeSampledFilmstripTimestamps(-12), []);
  assert.deepStrictEqual(computeSampledFilmstripTimestamps(Number.NaN), []);
  assert.deepStrictEqual(computeSampledFilmstripTimestamps(60, 0), []);
}

/**
 * Verifica il rendering SSR di VideoTimelineCanvas senza emoji, "undefined" o "NaN".
 */
function testVideoTimelineCanvasSsr(): void {
  const html = renderToStaticMarkup(
    React.createElement(VideoTimelineCanvas, {
      src: 'https://cdn.t7-platform.test/sprint_60fps.mp4',
      fps: 60,
      initialSplitMode: true,
      initialSplitPct: 45,
      watermarkText: 'T7 BIOMECHANICS LAB',
      stickmanLandmarks: [
        { id: 'hip_r', x: 0.45, y: 0.5, side: 'R' },
        { id: 'knee_r', x: 0.5, y: 0.72, side: 'R' },
      ],
      stickmanEdges: [{ fromId: 'hip_r', toId: 'knee_r' }],
      telestratorStrokes: [
        {
          id: 'stroke-1',
          points: [
            { x: 0.2, y: 0.2 },
            { x: 0.8, y: 0.8 },
          ],
        },
      ],
      eventMarkers: [{ id: 'td-1', timeSec: 1.25, label: 'Touchdown DX', side: 'R' }],
    })
  );

  assertCleanSsrHtml(html, 'VideoTimelineCanvas');
  assert.ok(html.includes('T7 BIOMECHANICS LAB'), 'Watermark UI deve essere presente nel markup SSR');
  assert.ok(html.includes('<video'), 'Elemento <video> deve essere renderizzato');
  assert.ok(html.includes('<canvas'), 'Elemento <canvas> overlay deve essere renderizzato');
}

// ============================================================================
// 3. TEST CLINICAL RED FLAG ALERT (GDPR ART. 9 ROLE MASKING)
// ============================================================================

/**
 * Verifica il mascheramento GDPR Art. 9 per tutti i ruoli non clinici, per team_doctor senza licenza,
 * per staff sanitario abilitato e per la variante modal WAI-ARIA.
 */
function testClinicalRedFlagAlertGdprMasking(): void {
  const payload = createSampleClinicalPayload();
  const noopOpenMedicalRecord = (): void => {
    // callback di collaudo
  };
  const noopClose = (): void => {
    // callback di collaudo
  };

  // 1) Ruoli non clinici (anche se hasClinicalLicense fosse true) + team_doctor SENZA licenza
  const maskedCases: ReadonlyArray<{ readonly role: UserRole; readonly hasLicense: boolean }> = [
    ...NON_CLINICAL_ROLES.map((role) => ({ role, hasLicense: false })),
    ...NON_CLINICAL_ROLES.map((role) => ({ role, hasLicense: true })),
    { role: 'team_doctor', hasLicense: false },
  ];

  for (const testCase of maskedCases) {
    const resolved = resolveVisibleClinicalAlertContent(
      payload,
      testCase.role,
      testCase.hasLicense
    );
    assert.strictEqual(
      resolved.canViewClinicalDetail,
      false,
      `Ruolo ${testCase.role} (license=${testCase.hasLicense}) non deve vedere dettagli clinici`
    );
    assert.strictEqual(resolved.visibleClinicalDetail, null);
    assert.strictEqual(resolved.maskingNotice, GDPR_ART9_MASKING_NOTICE);

    const html = renderToStaticMarkup(
      React.createElement(ClinicalRedFlagAlert, {
        payload,
        variant: 'banner',
        roleOverride: testCase.role,
        hasClinicalLicenseOverride: testCase.hasLicense,
        onOpenMedicalRecord: noopOpenMedicalRecord,
      })
    );

    assertCleanSsrHtml(html, `ClinicalRedFlagAlert(${testCase.role}, license=${testCase.hasLicense})`);
    assert.strictEqual(
      html.includes(SECRET_DIAGNOSIS_TEXT),
      false,
      `GDPR Art. 9 violato: diagnosi esposta nel DOM per ruolo ${testCase.role} (license=${testCase.hasLicense})`
    );
    assert.ok(
      html.includes(OPERATIONAL_LIMITATION_1) && html.includes(OPERATIONAL_LIMITATION_2),
      `Limitazioni motorie operative devono restare visibili per ruolo ${testCase.role}`
    );
    assert.ok(
      html.includes('data-gdpr-art9="masked"'),
      `Nota di mascheramento GDPR Art. 9 deve essere presente per ruolo ${testCase.role}`
    );
    assert.strictEqual(
      html.includes('Apri Cartella Clinica'),
      false,
      `Pulsante Cartella Clinica non deve essere renderizzato per ruolo ${testCase.role}`
    );
  }

  // 2) Staff sanitario con licenza attiva (team_doctor e physiotherapist)
  for (const clinicalRole of LICENSED_CLINICAL_ROLES) {
    const resolved = resolveVisibleClinicalAlertContent(payload, clinicalRole, true);
    assert.strictEqual(resolved.canViewClinicalDetail, true);
    assert.strictEqual(resolved.visibleClinicalDetail, SECRET_DIAGNOSIS_TEXT);
    assert.strictEqual(resolved.maskingNotice, null);

    const html = renderToStaticMarkup(
      React.createElement(ClinicalRedFlagAlert, {
        payload,
        variant: 'banner',
        roleOverride: clinicalRole,
        hasClinicalLicenseOverride: true,
        onOpenMedicalRecord: noopOpenMedicalRecord,
      })
    );

    assertCleanSsrHtml(html, `ClinicalRedFlagAlert(${clinicalRole}, licensed)`);
    assert.ok(
      html.includes(SECRET_DIAGNOSIS_TEXT),
      `Diagnosi clinica deve essere visibile per ${clinicalRole} con licenza attiva`
    );
    assert.ok(
      html.includes('data-gdpr-art9="clinical-detail"'),
      `Box clinico GDPR Art. 9 deve essere renderizzato per ${clinicalRole}`
    );
    assert.ok(
      html.includes('Apri Cartella Clinica'),
      `Pulsante Apri Cartella Clinica deve essere presente per ${clinicalRole} abilitato`
    );
  }

  // 3) Variante modal WAI-ARIA Dialog
  const modalHtml = renderToStaticMarkup(
    React.createElement(ClinicalRedFlagAlert, {
      payload,
      variant: 'modal',
      isOpen: true,
      roleOverride: 'sc_coach',
      hasClinicalLicenseOverride: false,
      onClose: noopClose,
    })
  );

  assertCleanSsrHtml(modalHtml, 'ClinicalRedFlagAlert(modal)');
  assert.ok(modalHtml.includes('role="dialog"'), 'Variante modal deve esporre role="dialog"');
  assert.ok(modalHtml.includes('aria-modal="true"'), 'Variante modal deve esporre aria-modal="true"');
  assert.ok(modalHtml.includes('data-alert-variant="modal"'));
  assert.strictEqual(
    modalHtml.includes(SECRET_DIAGNOSIS_TEXT),
    false,
    'Variante modal deve mantenere il mascheramento GDPR Art. 9 per sc_coach'
  );

  // 4) Stato chiuso isOpen=false
  const closedHtml = renderToStaticMarkup(
    React.createElement(ClinicalRedFlagAlert, {
      payload,
      variant: 'modal',
      isOpen: false,
      roleOverride: 'team_doctor',
      hasClinicalLicenseOverride: true,
    })
  );
  assert.strictEqual(closedHtml, '');
}

// ============================================================================
// ENTRYPOINT ESECUZIONE SUITE
// ============================================================================

/**
 * Esegue tutti i test della suite TASK-010D in sequenza deterministica.
 */
async function main(): Promise<void> {
  await testUnifiedExportTierGating();
  await testUnifiedExportPdf();
  await testUnifiedExportCsv();
  await testUnifiedExportXlsx();
  await testUnifiedExportCloudAndOfflineQueue();

  testVideoFrameTimingBoundaries();
  testLetterboxAndCoordinateRoundTrip();
  testJointAngleComputation();
  testSampledFilmstripTimestamps();
  testVideoTimelineCanvasSsr();

  testClinicalRedFlagAlertGdprMasking();

  console.log('[PASS] TASK-010D shared-primitives.test.ts: tutte le asserzioni superate.');
}

main().catch((err: unknown) => {
  console.error('[FAIL] TASK-010D shared-primitives.test.ts:', err);
  process.exit(1);
});
