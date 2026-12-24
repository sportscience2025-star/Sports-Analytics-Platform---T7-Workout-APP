/**
 * tests/sources-study-area-task031.test.ts
 * Suite di test unitari, storage offline, API/SyncQueue e SSR per TASK-031 (FLOW-5B #11 — Tier 2).
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 11.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { scientificSources } from '../src/data/sources.ts';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage.ts';
import { AthleteScopedStorageService } from '../src/services/storage/athlete-scoped-storage.ts';
import { SyncQueueService } from '../src/services/storage/sync-queue.ts';
import { STORE_OFFLINE_QUEUE, STORE_STUDY_NOTES } from '../src/services/storage/constants.ts';
import type { StudyNoteRecord } from '../src/services/storage/types.ts';
import {
  MAX_COMMISSION_FILE_SIZE_BYTES,
  MAX_DAILY_COMMISSION_SUBMISSIONS,
  createProSourcesClient,
  parseAcademicIdentifier,
} from '../src/services/api/pro-sources-client.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  MAX_PDF_CANVAS_PIXELS,
  MAX_STUDY_PDF_DPI_SCALE,
  MIN_STUDY_PDF_DPI_SCALE,
  clampStudyDpiScale,
  parseStudyCanvasData,
} from '../src/features/sources/useStudyArea.ts';
import { PremiumSynthesisCard } from '../src/features/sources/PremiumSynthesisCard.tsx';
import { StudyAreaDigitalDesk } from '../src/features/sources/StudyAreaDigitalDesk.tsx';
import { ScientificCommissionSubmissionModal } from '../src/features/sources/ScientificCommissionSubmissionModal.tsx';
import { SourcesView } from '../src/features/sources/SourcesView.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import {
  SILO1_PRO,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

/**
 * Esegue i test di persistenza offline su `STORE_STUDY_NOTES` tramite `AthleteScopedStorageService`.
 */
async function testStudyNotesStorageScoping(): Promise<void> {
  const engine = new InMemoryStorageEngine();
  const storage = new AthleteScopedStorageService(engine);
  const scopeA = { athleteId: 'coach_a', siloPartition: SILO1_PRO };
  const scopeB = { athleteId: 'coach_b', siloPartition: SILO1_PRO };

  const note1: StudyNoteRecord = {
    noteId: 'note_1',
    userId: 'placeholder',
    sourceId: 'src_01',
    sourceTitle: 'Studio 1',
    title: 'Appunti VBT',
    content: 'Loss 10% preserva la potenza',
    tags: ['vbt', 'forza'],
    canvasData: JSON.stringify({
      strokes: [],
      stickyNotes: [],
      conceptNodes: [{ id: 'n1', label: 'Potenza', x: 100, y: 100 }],
      conceptEdges: [],
    }),
    siloPartition: SILO1_PRO,
    createdAt: '2026-12-24T08:00:00.000Z',
    updatedAt: '2026-12-24T08:00:00.000Z',
  };

  await storage.saveStudyNote(scopeA, note1);
  await storage.saveStudyNote(scopeA, {
    ...note1,
    noteId: 'note_2',
    sourceId: 'src_02',
    title: 'Appunti sprint',
  });
  await storage.saveStudyNote(scopeB, {
    ...note1,
    noteId: 'note_3',
    sourceId: 'src_01',
    title: 'Appunti altro profilo',
  });

  const allA = await storage.getStudyNotes(scopeA);
  assert.strictEqual(allA.length, 2);
  const filteredA = await storage.getStudyNotes(scopeA, 'src_01');
  assert.strictEqual(filteredA.length, 1);
  assert.strictEqual(filteredA[0].noteId, 'note_1');

  // Isolamento: coach_b non può eliminare le note di coach_a
  const wrongDelete = await storage.deleteStudyNote(scopeB, 'note_1');
  assert.strictEqual(wrongDelete, false);

  const rightDelete = await storage.deleteStudyNote(scopeA, 'note_1');
  assert.strictEqual(rightDelete, true);
  assert.strictEqual((await storage.getStudyNotes(scopeA)).length, 1);

  // Purge svuota STORE_STUDY_NOTES
  await storage.purgeSessionStorage();
  assert.strictEqual(await engine.count(STORE_STUDY_NOTES), 0);
}

/**
 * Verifica parsing DOI/PMID, gating Tier 1, duplicate detection, file oversize, paternità,
 * offline `SyncQueueService` e quota giornaliera 10 invii/24h.
 */
async function testProSourcesClientContracts(): Promise<void> {
  assert.deepStrictEqual(parseAcademicIdentifier('10.1519/JSC.0000000000004512'), {
    type: 'doi',
    normalized: '10.1519/JSC.0000000000004512',
  });
  assert.deepStrictEqual(parseAcademicIdentifier('https://doi.org/10.1519/JSC.0000000000004512'), {
    type: 'doi',
    normalized: '10.1519/JSC.0000000000004512',
  });
  assert.deepStrictEqual(parseAcademicIdentifier('PMID: 12345678'), {
    type: 'pmid',
    normalized: '12345678',
  });
  assert.strictEqual(parseAcademicIdentifier('non-valido').type, 'invalid');

  const engine = new InMemoryStorageEngine();
  const queue = new SyncQueueService(engine);
  const samplePaper = scientificSources.find((src) => Boolean(src.doi || src.pmid)) ?? scientificSources[0];

  const client = createProSourcesClient({
    useCloudBackend: false,
    syncQueue: queue,
    catalog: [samplePaper],
  });

  // Tier 1 bloccato con HTTP 403
  await assert.rejects(
    () => client.fetchPremiumSynthesis(samplePaper.id, TIER_LEVEL_CONSUMER),
    (err: unknown) => err instanceof ApiGatewayError && err.status === 403
  );

  // Tier 2 ottiene sintesi strutturata in 5 sezioni
  const synRes = await client.fetchPremiumSynthesis(samplePaper.id, TIER_LEVEL_PRO);
  assert.strictEqual(synRes.data.paperId, samplePaper.id);
  assert.ok(synRes.data.structuredContent.studyObjective.length > 0);
  assert.ok(synRes.data.structuredContent.sampleAndMethodology.length > 0);
  assert.ok(synRes.data.structuredContent.keyFindings.length > 0);
  assert.ok(synRes.data.structuredContent.practicalTakeaways.length > 0);
  assert.strictEqual(synRes.data.structuredContent.verifiedByCommittee, true);

  // DOI non valido -> 400
  await assert.rejects(
    () =>
      client.submitToScientificCommission({
        kind: 'doi_pmid_lookup',
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        userId: 'coach_1',
        identifier: 'abc-123',
      }),
    (err: unknown) => err instanceof ApiGatewayError && err.status === 400
  );

  // Duplicato in catalogo -> 422
  if (samplePaper.doi || samplePaper.pmid) {
    await assert.rejects(
      () =>
        client.submitToScientificCommission({
          kind: 'doi_pmid_lookup',
          tier: TIER_LEVEL_PRO,
          siloPartition: SILO1_PRO,
          userId: 'coach_1',
          identifier: samplePaper.doi ?? samplePaper.pmid ?? '',
        }),
      (err: unknown) => err instanceof ApiGatewayError && err.status === 422
    );
  }

  // Paternità non confermata -> 400
  await assert.rejects(
    () =>
      client.submitToScientificCommission({
        kind: 'unpublished_research',
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        userId: 'coach_1',
        title: 'Tesi forza esplosiva',
        authors: 'M. Rossi',
        abstract: 'Studio sperimentale su trenta atleti agonisti sottoposti a protocollo VBT.',
        authorshipConfirmed: false,
      }),
    (err: unknown) => err instanceof ApiGatewayError && err.status === 400
  );

  // Allegato oltre 25 MB -> 413
  await assert.rejects(
    () =>
      client.submitToScientificCommission({
        kind: 'unpublished_research',
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        userId: 'coach_1',
        title: 'Tesi forza esplosiva',
        authors: 'M. Rossi',
        abstract: 'Studio sperimentale su trenta atleti agonisti sottoposti a protocollo VBT.',
        fileName: 'tesi.pdf',
        fileSizeBytes: MAX_COMMISSION_FILE_SIZE_BYTES + 1,
        authorshipConfirmed: true,
      }),
    (err: unknown) => err instanceof ApiGatewayError && err.status === 413
  );

  // Invio valido accodato in SyncQueueService (STORE_OFFLINE_QUEUE)
  const validReceipt = await client.submitToScientificCommission({
    kind: 'doi_pmid_lookup',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_1',
    identifier: '10.1234/t7.new.paper.2026',
  });
  assert.strictEqual(validReceipt.data.status, 'queued_offline');
  assert.ok(validReceipt.data.queuedTransactionId);
  assert.strictEqual(await engine.count(STORE_OFFLINE_QUEUE), 1);

  // Quota giornaliera: restano 9 invii poi l'11° fallisce con HTTP 429
  for (let i = 0; i < MAX_DAILY_COMMISSION_SUBMISSIONS - 1; i += 1) {
    await client.submitToScientificCommission({
      kind: 'doi_pmid_lookup',
      tier: TIER_LEVEL_PRO,
      siloPartition: SILO1_PRO,
      userId: 'coach_1',
      identifier: `10.1234/t7.quota.${i}`,
    });
  }
  assert.strictEqual(client.getRemainingDailyQuota('coach_1'), 0);
  await assert.rejects(
    () =>
      client.submitToScientificCommission({
        kind: 'doi_pmid_lookup',
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        userId: 'coach_1',
        identifier: '10.1234/t7.quota.overflow',
      }),
    (err: unknown) => err instanceof ApiGatewayError && err.status === 429
  );
}

/**
 * Verifica helper DPI/RAM iOS Safari e deserializzazione canvas sicura.
 */
function testStudyAreaHelpers(): void {
  assert.strictEqual(clampStudyDpiScale(3.0, 720, 480), MAX_STUDY_PDF_DPI_SCALE);
  assert.strictEqual(clampStudyDpiScale(0.1, 720, 480), MIN_STUDY_PDF_DPI_SCALE);
  assert.strictEqual(clampStudyDpiScale(Number.NaN, 720, 480), 1.0);

  const largePageScale = clampStudyDpiScale(1.5, 3000, 3000);
  assert.ok(largePageScale * largePageScale * 3000 * 3000 <= MAX_PDF_CANVAS_PIXELS + 100_000);

  const parsedEmpty = parseStudyCanvasData('{invalid-json');
  assert.strictEqual(parsedEmpty.strokes.length, 0);
  assert.strictEqual(parsedEmpty.conceptNodes.length, 0);
}

/**
 * Verifica rendering SSR dei nuovi componenti TASK-031 (Tier 1 bloccato vs Tier 2 attivo)
 * e conformità base a zero emoji / zero `undefined` / zero `NaN`.
 */
function testSsrComponents(): void {
  const samplePaper = scientificSources[0];

  const synthesisHtml = renderToStaticMarkup(
    React.createElement(PremiumSynthesisCard, { source: samplePaper })
  );
  assert.ok(synthesisHtml.includes('Scheda di sintesi'));
  assert.ok(synthesisHtml.includes('Obiettivo dello studio'));
  assert.strictEqual(EMOJI_PATTERN.test(synthesisHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(synthesisHtml), false);

  const deskTier1Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_CONSUMER, persistState: false, simulatorEnabled: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(StudyAreaDigitalDesk, { activeSource: samplePaper })
      )
    )
  );
  assert.strictEqual(deskTier1Html.includes('study-area-digital-desk'), false);
  assert.ok(deskTier1Html.includes('Area Studio Digitale Offline'));

  const deskTier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, persistState: false, simulatorEnabled: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(StudyAreaDigitalDesk, { activeSource: samplePaper })
      )
    )
  );
  assert.ok(deskTier2Html.includes('study-area-digital-desk'));
  assert.ok(deskTier2Html.includes('Evidenziatore'));
  assert.ok(deskTier2Html.includes('Salva appunti offline'));
  assert.strictEqual(EMOJI_PATTERN.test(deskTier2Html), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(deskTier2Html), false);

  const modalHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, persistState: false, simulatorEnabled: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(ScientificCommissionSubmissionModal, {
          isOpen: true,
          onClose: () => undefined,
        })
      )
    )
  );
  assert.ok(modalHtml.includes('Commissione Scientifica T7'));
  assert.ok(modalHtml.includes('Segnala DOI / PMID'));
  assert.strictEqual(EMOJI_PATTERN.test(modalHtml), false);

  const sourcesTier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, persistState: false, simulatorEnabled: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(SourcesView)
      )
    )
  );
  assert.ok(sourcesTier2Html.includes('Area studio offline'));
  assert.ok(sourcesTier2Html.includes('Proponi alla Commissione'));
  assert.strictEqual(EMOJI_PATTERN.test(sourcesTier2Html), false);
}

async function main(): Promise<void> {
  console.log('=== RUNNING TASK-031 STUDY AREA & PRO SOURCES TEST SUITE ===');
  await testStudyNotesStorageScoping();
  await testProSourcesClientContracts();
  testStudyAreaHelpers();
  testSsrComponents();
  console.log('ALL TASK-031 TESTS PASSED.');
}

main().catch((err: unknown) => {
  console.error('TASK-031 TEST SUITE FAILED:', err);
  process.exit(1);
});
