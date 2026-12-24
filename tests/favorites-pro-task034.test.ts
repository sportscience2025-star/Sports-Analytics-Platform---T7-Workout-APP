/**
 * tests/favorites-pro-task034.test.ts
 * Suite di test unitari, policy RBAC, isolazione Silo 1 Pro, clonazione template 1:1,
 * fallback cross-device `'local_study_note'`, offline SyncQueue e SSR per TASK-034 (FLOW-6B #12).
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 11.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage.ts';
import { AthleteScopedStorageService } from '../src/services/storage/athlete-scoped-storage.ts';
import { SyncQueueService } from '../src/services/storage/sync-queue.ts';
import { STORE_OFFLINE_QUEUE } from '../src/services/storage/constants.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  ERR_DATA_ANALYSIS_ISOLATION_TIER2,
  ERR_PRO_BROADCAST_FORBIDDEN,
  ERR_PRO_FAVORITES_SILO1_PRO_ONLY,
  ERR_PRO_FAVORITES_TIER2_REQUIRED,
  ERR_PRO_NESTED_FOLDER_FORBIDDEN,
  createProFavoritesClient,
  isDataAnalysisPointer,
  normalizeProTag,
} from '../src/services/api/pro-favorites-client.ts';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { ThematicFolderManager } from '../src/features/favorites/ThematicFolderManager.tsx';
import { CustomTagFilter } from '../src/features/favorites/CustomTagFilter.tsx';
import { ProFavoritesView } from '../src/features/favorites/ProFavoritesView.tsx';
import { FavoritesView } from '../src/features/favorites/FavoritesView.tsx';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN =
  /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit)\b/i;

/**
 * Verifica helper puri di normalizzazione tag e deny-list Data Analisi.
 */
function testHelpers(): void {
  assert.strictEqual(normalizeProTag('  Protocolli Ipertrofia! '), 'protocolli-ipertrofia');
  assert.strictEqual(normalizeProTag('Forza -- Massima'), 'forza-massima');
  assert.strictEqual(isDataAnalysisPointer('DATA_ANALYSIS_REPORT_12'), true);
  assert.strictEqual(isDataAnalysisPointer('session_1', 'data_analysis_video'), true);
  assert.strictEqual(isDataAnalysisPointer('prog_hypertrophy_12w', 'program_template'), false);
}

/**
 * Verifica i blocchi di sicurezza Tier 1, Silo 2, cartelle annidate, Data Analisi e broadcast.
 */
async function testProFavoritesGuards(): Promise<void> {
  const engine = new InMemoryStorageEngine();
  const storage = new AthleteScopedStorageService(engine);
  const queue = new SyncQueueService(engine);
  const client = createProFavoritesClient({ storageService: storage, syncQueue: queue });

  // Tier 1 bloccato
  await assert.rejects(
    async () =>
      client.getWorkspace({
        tier: TIER_LEVEL_CONSUMER,
        siloPartition: SILO1_CONSUMER,
        userId: 'ath_1',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_PRO_FAVORITES_TIER2_REQUIRED
  );

  // Tier 2 su Silo 2 bloccato (solo silo1_pro)
  await assert.rejects(
    async () =>
      client.getWorkspace({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO2_CLUB_BUNKER,
        userId: 'coach_1',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_PRO_FAVORITES_SILO1_PRO_ONLY
  );

  // Cartella annidata bloccata
  await assert.rejects(
    async () =>
      client.createFolder({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        userId: 'coach_1',
        name: 'Sottocartella',
        parentFolderId: 'fld_parent',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_PRO_NESTED_FOLDER_FORBIDDEN
  );

  // Deny-list DATA_ANALYSIS_*
  await assert.rejects(
    async () =>
      client.savePointer({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        userId: 'coach_1',
        itemType: 'custom_video',
        itemId: 'DATA_ANALYSIS_VBT_44',
        title: 'Report VBT',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_DATA_ANALYSIS_ISOLATION_TIER2
  );

  // Creazione template e blocco broadcast su 2 destinatari
  const tpl = await client.savePointer({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_1',
    itemType: 'program_template',
    itemId: 'tpl_ipertrofia_8w',
    title: 'Ipertrofia 8 Settimane',
  });

  await assert.rejects(
    async () =>
      client.cloneTemplateForClient({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        userId: 'coach_1',
        bookmarkId: tpl.data.bookmarkId,
        targetClientIds: ['client_a', 'client_b'],
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_PRO_BROADCAST_FORBIDDEN
  );
}

/**
 * Verifica CRUD cartelle singolo livello, filtro intersezione tag, clonazione 1:1,
 * fallback cross-device `'local_study_note'` e accodamento offline.
 */
async function testWorkflowsAndFallback(): Promise<void> {
  const engine = new InMemoryStorageEngine();
  const storage = new AthleteScopedStorageService(engine);
  const queue = new SyncQueueService(engine);
  const client = createProFavoritesClient({ storageService: storage, syncQueue: queue });

  const folderRes = await client.createFolder({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    name: 'Protocolli Ipertrofia',
    simulateOffline: true,
  });
  assert.ok(folderRes.data.folderId.startsWith('fld_'));
  assert.strictEqual(await engine.count(STORE_OFFLINE_QUEUE), 1);

  const tplRes = await client.savePointer({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    itemType: 'program_template',
    itemId: 'prog_upper_lower_12w',
    title: 'Upper Lower 12 Settimane',
    folderId: folderRes.data.folderId,
    tags: ['Ipertrofia', 'Upper Lower'],
  });

  await client.savePointer({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    itemType: 'source',
    itemId: 'src_hypertrophy_01',
    title: 'Meta-analisi volume muscolare',
    folderId: folderRes.data.folderId,
    tags: ['ipertrofia'],
    sourcePaperId: 'src_hypertrophy_01',
  });

  // Filtro intersezione per cartella + 2 tag -> trova solo il template
  const filtered = await client.getWorkspace({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    folderId: folderRes.data.folderId,
    requiredTags: ['ipertrofia', 'upper-lower'],
  });
  assert.strictEqual(filtered.data.pointers.length, 1);
  assert.strictEqual(filtered.data.pointers[0].itemType, 'program_template');

  // Clonazione 1:1 verso singolo cliente
  const cloneRes = await client.cloneTemplateForClient({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    bookmarkId: tplRes.data.bookmarkId,
    targetClientIds: ['client_single_01'],
  });
  assert.strictEqual(cloneRes.data.targetClientId, 'client_single_01');
  assert.ok(cloneRes.data.programDraftId.startsWith('draft_'));

  // Nota locale salvata sul dispositivo -> risolta localmente
  await storage.saveStudyNote(
    { athleteId: 'coach_pro', siloPartition: SILO1_PRO },
    {
      noteId: 'note_local_01',
      userId: 'placeholder',
      sourceId: 'src_hypertrophy_01',
      title: 'Appunto personale volume',
      content: '12-20 serie settimanali',
      tags: ['ipertrofia'],
      siloPartition: SILO1_PRO,
      createdAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-24T10:00:00.000Z',
    }
  );
  const notePtr = await client.savePointer({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    itemType: 'local_study_note',
    itemId: 'note_local_01',
    title: 'Appunto personale volume',
    sourcePaperId: 'src_hypertrophy_01',
    localStudyNoteId: 'note_local_01',
  });

  const resolvedLocal = await client.resolveLocalStudyNote(
    { athleteId: 'coach_pro', siloPartition: SILO1_PRO },
    notePtr.data
  );
  assert.strictEqual(resolvedLocal.availableLocally, true);
  assert.strictEqual(resolvedLocal.note?.noteId, 'note_local_01');

  // Secondo dispositivo privo dell'appunto locale -> fallback scheda sintesi cloud
  const resolvedRemote = await client.resolveLocalStudyNote(
    { athleteId: 'coach_second_device', siloPartition: SILO1_PRO },
    notePtr.data
  );
  assert.strictEqual(resolvedRemote.availableLocally, false);
  assert.strictEqual(resolvedRemote.fallbackPaperId, 'src_hypertrophy_01');
  assert.strictEqual(resolvedRemote.fallbackHash, '#fonti?paper=src_hypertrophy_01');

  // Eliminazione cartella sposta puntatori in senza cartella
  await client.deleteFolder({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    folderId: folderRes.data.folderId,
  });
  const unfiled = await client.getWorkspace({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_pro',
    folderId: 'unfiled',
  });
  assert.strictEqual(unfiled.data.pointers.length, 3);
}

/**
 * Verifica SSR e conformità Regola 01 / Regola 11.
 */
function testSsrAndRule11(): void {
  const folderHtml = renderToStaticMarkup(
    React.createElement(ThematicFolderManager, {
      folders: [
        {
          folderId: 'fld_1',
          name: 'Protocolli Ipertrofia',
          createdAt: '2026-12-24T10:00:00.000Z',
          updatedAt: '2026-12-24T10:00:00.000Z',
        },
      ],
      selectedFolderId: null,
      pointerCountsByFolder: { fld_1: 2, unfiled: 1 },
      totalPointersCount: 3,
      onSelectFolder: () => undefined,
      onCreateFolder: () => undefined,
      onDeleteFolder: () => undefined,
    })
  );
  assert.ok(folderHtml.includes('Protocolli Ipertrofia'));
  assert.ok(folderHtml.includes('Nuova cartella'));

  const tagHtml = renderToStaticMarkup(
    React.createElement(CustomTagFilter, {
      availableTags: ['ipertrofia', 'forza'],
      selectedTags: ['ipertrofia'],
      onToggleTag: () => undefined,
      onClearTags: () => undefined,
    })
  );
  assert.ok(tagHtml.includes('#ipertrofia'));
  assert.ok(tagHtml.includes('Azzera tag'));

  const proViewHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(ProFavoritesView))
    )
  );
  assert.ok(proViewHtml.includes('LA TUA LIBRERIA'));
  assert.ok(proViewHtml.includes('Cartelle tematiche'));
  assert.ok(proViewHtml.includes('Data Analisi'));

  const favViewTier2 = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(FavoritesView))
    )
  );
  assert.ok(favViewTier2.includes('Cartelle tematiche'));

  for (const html of [folderHtml, tagHtml, proViewHtml, favViewTier2]) {
    assert.strictEqual(EMOJI_PATTERN.test(html), false, 'Rilevata emoji vietata in SSR');
    const textOnly = html.replace(/<[^>]+>/g, ' ');
    assert.strictEqual(
      FORBIDDEN_UI_PATTERN.test(textOnly),
      false,
      `Rilevato termine interno vietato da Regola 11: ${textOnly.match(FORBIDDEN_UI_PATTERN)?.[0] ?? ''}`
    );
  }
}

async function runAll(): Promise<void> {
  testHelpers();
  await testProFavoritesGuards();
  await testWorkflowsAndFallback();
  testSsrAndRule11();
  console.log('OK: tutti i test di TASK-034 sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-034 fallito:', err);
  process.exit(1);
});
