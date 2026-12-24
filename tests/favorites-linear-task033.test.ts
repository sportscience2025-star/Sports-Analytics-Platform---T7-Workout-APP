/**
 * tests/favorites-linear-task033.test.ts
 * Suite di test unitari, storage scoping, policy Tier 1, SyncQueue offline e SSR
 * per TASK-033 (FLOW-6A #06 — Linear Relational Bookmarks, Tier 1).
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
  ERR_TIER1_FEATURE_LOCKED,
  createFavoritesClient,
} from '../src/services/api/favorites-client.ts';
import { formatBadgeCount } from '../src/components/layout/navigation-config.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { BookmarkToggleBtn } from '../src/features/favorites/BookmarkToggleBtn.tsx';
import {
  FavoritesView,
  formatFavoritesCountLabel,
} from '../src/features/favorites/FavoritesView.tsx';
import { PrebuiltProgramsCatalog } from '../src/features/programming/PrebuiltProgramsCatalog.tsx';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN =
  /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit)\b/i;

/**
 * Verifica la persistenza separata e isolata dei puntatori di schede pre-confezionate
 * rispetto agli esercizi e tra diversi scope `{ athleteId, siloPartition }`.
 */
async function testScopedProgramBookmarksStorage(): Promise<void> {
  const engine = new InMemoryStorageEngine();
  const storage = new AthleteScopedStorageService(engine);
  const scopeA = { athleteId: 'ath_alpha', siloPartition: SILO1_CONSUMER };
  const scopeB = { athleteId: 'ath_beta', siloPartition: SILO1_CONSUMER };

  await storage.addFavorite(scopeA, 'ex_001');
  await storage.addFavoriteProgram(scopeA, 'prog_full_body_1');
  await storage.addFavoriteProgram(scopeA, 'prog_full_body_1'); // duplicato ignorato
  await storage.addFavoriteProgram(scopeA, 'prog_upper_lower_2');
  await storage.addFavoriteProgram(scopeB, 'prog_other_user');

  assert.deepStrictEqual(await storage.getFavorites(scopeA), ['ex_001']);
  assert.deepStrictEqual(await storage.getFavoritePrograms(scopeA), [
    'prog_full_body_1',
    'prog_upper_lower_2',
  ]);
  assert.deepStrictEqual(await storage.getFavoritePrograms(scopeB), ['prog_other_user']);

  // Rimozione scheda non intacca esercizi
  await storage.removeFavoriteProgram(scopeA, 'prog_full_body_1');
  assert.deepStrictEqual(await storage.getFavoritePrograms(scopeA), ['prog_upper_lower_2']);
  assert.deepStrictEqual(await storage.getFavorites(scopeA), ['ex_001']);

  // Purge azzera tutto
  await storage.purgeSessionStorage();
  assert.deepStrictEqual(await storage.getFavoritePrograms(scopeA), []);
  assert.deepStrictEqual(await storage.getFavorites(scopeA), []);
}

/**
 * Verifica la whitelist rigorosa del Piano Base in `FavoritesClient` e l'accodamento offline.
 */
async function testFavoritesClientPolicyAndOfflineQueue(): Promise<void> {
  const engine = new InMemoryStorageEngine();
  const queue = new SyncQueueService(engine);
  const client = createFavoritesClient({ cloudEnabled: false, syncQueue: queue });

  // Esercizio 3D e scheda base ammessi
  const savedEx = await client.saveBookmark({
    tier: TIER_LEVEL_CONSUMER,
    siloPartition: SILO1_CONSUMER,
    userId: 'user_1',
    resourceType: 'CATALOG_EXERCISE_3D',
    resourceId: 'ex_squat_3d',
  });
  assert.strictEqual(savedEx.data.status, 'saved');

  const savedProg = await client.saveBookmark({
    tier: TIER_LEVEL_CONSUMER,
    siloPartition: SILO1_CONSUMER,
    userId: 'user_1',
    resourceType: 'BASE_PROGRAM',
    resourceId: 'prog_base_01',
    simulateOffline: true,
  });
  assert.strictEqual(savedProg.data.status, 'queued_offline');
  assert.ok(savedProg.data.queuedTransactionId);
  assert.strictEqual(await engine.count(STORE_OFFLINE_QUEUE), 1);

  // Rifiuto 403 per cartella in Tier 1
  await assert.rejects(
    async () =>
      client.saveBookmark({
        tier: TIER_LEVEL_CONSUMER,
        siloPartition: SILO1_CONSUMER,
        userId: 'user_1',
        resourceType: 'CATALOG_EXERCISE_3D',
        resourceId: 'ex_squat_3d',
        folderId: 'folder_1',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_TIER1_FEATURE_LOCKED
  );

  // Rifiuto 403 per tag in Tier 1
  await assert.rejects(
    async () =>
      client.saveBookmark({
        tier: TIER_LEVEL_CONSUMER,
        siloPartition: SILO1_CONSUMER,
        userId: 'user_1',
        resourceType: 'CATALOG_EXERCISE_3D',
        resourceId: 'ex_squat_3d',
        tags: ['forza'],
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_TIER1_FEATURE_LOCKED
  );

  // Rifiuto 403 per fonte scientifica, video custom, template e DATA_ANALYSIS_*
  for (const forbiddenType of [
    'SCIENTIFIC_SOURCE',
    'CUSTOM_VIDEO',
    'PROGRAM_TEMPLATE',
    'DATA_ANALYSIS_REPORT',
  ] as const) {
    await assert.rejects(
      async () =>
        client.saveBookmark({
          tier: TIER_LEVEL_CONSUMER,
          siloPartition: SILO1_CONSUMER,
          userId: 'user_1',
          resourceType: forbiddenType,
          resourceId: 'res_01',
        }),
      (err: unknown) =>
        err instanceof ApiGatewayError &&
        err.status === 403 &&
        err.details?.errorCode === ERR_TIER1_FEATURE_LOCKED
    );
  }

  await assert.rejects(
    async () =>
      client.saveBookmark({
        tier: TIER_LEVEL_CONSUMER,
        siloPartition: SILO1_CONSUMER,
        userId: 'user_1',
        resourceType: 'BASE_PROGRAM',
        resourceId: 'DATA_ANALYSIS_SESSION_99',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_TIER1_FEATURE_LOCKED
  );

  // Piano Pro puo salvare fonti scientifiche
  const proSource = await client.saveBookmark({
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    userId: 'coach_1',
    resourceType: 'SCIENTIFIC_SOURCE',
    resourceId: 'src_01',
  });
  assert.strictEqual(proSource.data.status, 'saved');
}

/**
 * Verifica grammatica singolare/plurale e formattazione badge `99+`.
 */
function testGrammarAndBadgeFormatting(): void {
  assert.strictEqual(formatFavoritesCountLabel(0, 0), 'elementi salvati');
  assert.strictEqual(formatFavoritesCountLabel(1, 0), 'esercizio salvato');
  assert.strictEqual(formatFavoritesCountLabel(3, 0), 'esercizi salvati');
  assert.strictEqual(formatFavoritesCountLabel(0, 1), 'scheda salvata');
  assert.strictEqual(formatFavoritesCountLabel(0, 2), 'schede salvate');
  assert.strictEqual(formatFavoritesCountLabel(1, 1), '1 esercizio e 1 scheda salvati');
  assert.strictEqual(formatFavoritesCountLabel(4, 2), '4 esercizi e 2 schede salvati');
  assert.strictEqual(formatBadgeCount(100), '99+');
  assert.strictEqual(formatBadgeCount(12), '12');
}

/**
 * Verifica il rendering SSR di `BookmarkToggleBtn`, `FavoritesView` e `PrebuiltProgramsCatalog`
 * e l'assenza di emoji o termini tecnici vietati da Regola 11.
 */
function testSsrAndRule11(): void {
  const btnSaved = renderToStaticMarkup(
    React.createElement(BookmarkToggleBtn, {
      isSaved: true,
      itemLabel: 'Full Body 3 Giorni',
      itemType: 'program',
      onToggle: () => {
        // no-op
      },
    })
  );
  assert.ok(btnSaved.includes('aria-pressed="true"'));
  assert.ok(btnSaved.includes('Salvato'));

  const btnUnsaved = renderToStaticMarkup(
    React.createElement(BookmarkToggleBtn, {
      isSaved: false,
      itemLabel: 'Full Body 3 Giorni',
      itemType: 'program',
      compact: true,
      onToggle: () => {
        // no-op
      },
    })
  );
  assert.ok(btnUnsaved.includes('aria-pressed="false"'));

  const favoritesTier1 = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_CONSUMER, defaultRole: 'athlete', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(FavoritesView))
    )
  );
  assert.ok(favoritesTier1.includes('LISTA LINEARE'));
  assert.ok(favoritesTier1.includes('Esplora Schede Base'));

  const favoritesTier2 = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(FavoritesView))
    )
  );
  assert.ok(favoritesTier2.includes('LA TUA LIBRERIA'));

  const prebuiltHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_CONSUMER, defaultRole: 'athlete', persistState: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(PrebuiltProgramsCatalog, {
          onStartProgram: () => {
            // no-op
          },
          onStartFreeWorkout: () => {
            // no-op
          },
        })
      )
    )
  );
  assert.ok(prebuiltHtml.includes('nei preferiti'));

  for (const html of [btnSaved, btnUnsaved, favoritesTier1, favoritesTier2, prebuiltHtml]) {
    assert.strictEqual(EMOJI_PATTERN.test(html), false, 'Rilevata emoji non autorizzata in SSR');
    const textOnly = html.replace(/<[^>]+>/g, ' ');
    assert.strictEqual(
      FORBIDDEN_UI_PATTERN.test(textOnly),
      false,
      `Rilevato termine interno vietato da Regola 11: ${textOnly.match(FORBIDDEN_UI_PATTERN)?.[0] ?? ''}`
    );
  }
}

async function runAll(): Promise<void> {
  await testScopedProgramBookmarksStorage();
  await testFavoritesClientPolicyAndOfflineQueue();
  testGrammarAndBadgeFormatting();
  testSsrAndRule11();
  console.log('OK: tutti i test di TASK-033 sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-033 fallito:', err);
  process.exit(1);
});
