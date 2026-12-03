/**
 * tests/athlete-scoped-storage.test.ts
 * Test suite per AthleteScopedStorageService, isolamento multi-atleta e multi-silo ADR-02,
 * migrazione non distruttiva una tantum da localStorage legacy, data-persistence scoped
 * e gating Tier 1 su useFavorites.
 * Eseguibile con: npx tsx tests/athlete-scoped-storage.test.ts
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AthleteScopedStorageService,
  InMemoryStorageEngine,
  IndexedDBService,
  LEGACY_CUSTOM_EXERCISES_STORAGE_KEY,
  LEGACY_FAVORITES_STORAGE_KEY,
  buildScopeUserKey,
  normalizeAthleteScope,
} from '../src/services/storage';
import {
  createBackupSnapshot,
  restoreFromSnapshot,
  buildScopedStorageKey,
  STORAGE_KEYS,
} from '../src/logic/data-persistence';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { useFavorites } from '../src/hooks/useFavorites';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
} from '../src/types/tier';
import type { Exercise } from '../src/types/exercise';

// ============================================================================
// COSTANTI DI TEST
// ============================================================================

const ATHLETE_A_ID = 'ath_01';
const ATHLETE_B_ID = 'ath_02';
const EX_SQUAT_ID = 'ex_back_squat';
const EX_BENCH_ID = 'ex_bench_press';
const EX_DEADLIFT_ID = 'ex_deadlift';
const EX_RDL_CUSTOM_ID = 'custom_rdl_01';

const SAMPLE_CUSTOM_EXERCISE: Exercise = {
  id: EX_RDL_CUSTOM_ID,
  name: 'Romanian Deadlift Tempo 3-1-1',
  primaryMuscle: 'Ischiocrurali',
  muscles: ['Ischiocrurali', 'Grande Gluteo'],
  type: 'Multiarticolare',
  level: 'Intermedio',
  equipment: 'Bilanciere',
  quality: 'Forza',
  execution: {
    steps: ['Sblocca le ginocchia', 'Esegui hinge dell anca controllato'],
  },
  errors: [],
  description: 'Esercizio custom per catena posteriore.',
};

/**
 * Simula `window.localStorage` in ambiente Node durante l'esecuzione di una callback asincrona.
 *
 * @param initialEntries - Coppie chiave-valore iniziali del localStorage mockato
 * @param fn - Callback asincrona da eseguire con `window.localStorage` attivo
 */
async function withMockWindowLocalStorage(
  initialEntries: Record<string, string>,
  fn: (store: Map<string, string>) => Promise<void>
): Promise<void> {
  const store = new Map<string, string>(Object.entries(initialEntries));
  const mockStorage: Storage = {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
  };

  const globalRef = globalThis as unknown as { window?: { localStorage?: Storage } };
  const prevWindow = globalRef.window;
  globalRef.window = { ...(prevWindow ?? {}), localStorage: mockStorage };

  try {
    await fn(store);
  } finally {
    if (prevWindow === undefined) {
      delete globalRef.window;
    } else {
      globalRef.window = prevWindow;
    }
  }
}

/**
 * Esegue tutti i test della suite AthleteScopedStorage.
 */
async function runTests(): Promise<void> {
  console.log('--- STARTING ATHLETE SCOPED STORAGE TEST SUITE ---');

  // 1. Normalizzazione scope e costruzione chiavi deterministiche
  const fallbackScope = normalizeAthleteScope({});
  assert.strictEqual(fallbackScope.athleteId, 'default');
  assert.strictEqual(fallbackScope.siloPartition, SILO1_CONSUMER);
  assert.strictEqual(
    buildScopeUserKey({ athleteId: ATHLETE_A_ID, siloPartition: SILO1_PRO }),
    `${SILO1_PRO}::${ATHLETE_A_ID}`
  );

  // 2. Isolamento rigoroso tra athleteA e athleteB nello stesso Silo
  {
    const engine = new InMemoryStorageEngine();
    const scopedStorage = new AthleteScopedStorageService(engine);

    const scopeA = { athleteId: ATHLETE_A_ID, siloPartition: SILO1_PRO };
    const scopeB = { athleteId: ATHLETE_B_ID, siloPartition: SILO1_PRO };

    await scopedStorage.setFavorites(scopeA, [EX_SQUAT_ID, EX_BENCH_ID]);
    await scopedStorage.setFavorites(scopeB, [EX_DEADLIFT_ID]);
    await scopedStorage.saveCustomExercise(scopeA, SAMPLE_CUSTOM_EXERCISE);
    await scopedStorage.setScopedValue(scopeA, 't7_prog_params', { goal: 'Forza' });
    await scopedStorage.setScopedValue(scopeB, 't7_prog_params', { goal: 'Ipertrofia' });

    const favsA = await scopedStorage.getFavorites(scopeA);
    const favsB = await scopedStorage.getFavorites(scopeB);
    assert.deepStrictEqual(favsA, [EX_SQUAT_ID, EX_BENCH_ID]);
    assert.deepStrictEqual(favsB, [EX_DEADLIFT_ID]);

    const customA = await scopedStorage.getCustomExercises(scopeA);
    const customB = await scopedStorage.getCustomExercises(scopeB);
    assert.strictEqual(customA.length, 1);
    assert.strictEqual(customA[0].id, EX_RDL_CUSTOM_ID);
    assert.strictEqual(customB.length, 0);

    const kvA = await scopedStorage.getScopedValue<{ goal: string }>(scopeA, 't7_prog_params');
    const kvB = await scopedStorage.getScopedValue<{ goal: string }>(scopeB, 't7_prog_params');
    assert.strictEqual(kvA?.goal, 'Forza');
    assert.strictEqual(kvB?.goal, 'Ipertrofia');

    // Rimozione su athleteA non tocca athleteB
    await scopedStorage.removeFavorite(scopeA, EX_SQUAT_ID);
    assert.deepStrictEqual(await scopedStorage.getFavorites(scopeA), [EX_BENCH_ID]);
    assert.deepStrictEqual(await scopedStorage.getFavorites(scopeB), [EX_DEADLIFT_ID]);
    console.log('[Test 1] Per-athlete isolation passed.');
  }

  // 3. Isolamento multi-tenant per Tier Silo (stesso athleteId su Silo diversi)
  {
    const idbFallbackService = new IndexedDBService();
    const scopedStorage = new AthleteScopedStorageService(idbFallbackService);

    const consumerScope = { athleteId: ATHLETE_A_ID, siloPartition: SILO1_CONSUMER };
    const proScope = { athleteId: ATHLETE_A_ID, siloPartition: SILO1_PRO };
    const bunkerScope = { athleteId: ATHLETE_A_ID, siloPartition: SILO2_CLUB_BUNKER };

    await scopedStorage.setFavorites(consumerScope, [EX_SQUAT_ID]);
    await scopedStorage.setFavorites(proScope, [EX_BENCH_ID, EX_DEADLIFT_ID]);
    await scopedStorage.setFavorites(bunkerScope, [EX_DEADLIFT_ID]);

    assert.deepStrictEqual(await scopedStorage.getFavorites(consumerScope), [EX_SQUAT_ID]);
    assert.deepStrictEqual(await scopedStorage.getFavorites(proScope), [EX_BENCH_ID, EX_DEADLIFT_ID]);
    assert.deepStrictEqual(await scopedStorage.getFavorites(bunkerScope), [EX_DEADLIFT_ID]);
    console.log('[Test 2] Tier silo isolation with IndexedDBService fallback passed.');
  }

  // 4. Migrazione one-time e non distruttiva dal localStorage legacy
  {
    const engine = new InMemoryStorageEngine();
    const scopedStorage = new AthleteScopedStorageService(engine);

    const legacyFavoritesJson = JSON.stringify([EX_SQUAT_ID, EX_BENCH_ID]);
    const legacyCustomJson = JSON.stringify([SAMPLE_CUSTOM_EXERCISE]);

    await withMockWindowLocalStorage(
      {
        [LEGACY_FAVORITES_STORAGE_KEY]: legacyFavoritesJson,
        [LEGACY_CUSTOM_EXERCISES_STORAGE_KEY]: legacyCustomJson,
      },
      async (store) => {
        const scopeA = { athleteId: ATHLETE_A_ID, siloPartition: SILO1_PRO };
        const scopeB = { athleteId: ATHLETE_B_ID, siloPartition: SILO1_PRO };

        const firstResult = await scopedStorage.migrateLegacyLocalStorage(scopeA);
        assert.strictEqual(firstResult.migrated, true);
        assert.strictEqual(firstResult.favoritesMigratedCount, 2);
        assert.strictEqual(firstResult.customExercisesMigratedCount, 1);

        // Verifica non distruttivita: le chiavi legacy in localStorage restano intatte
        assert.strictEqual(store.get(LEGACY_FAVORITES_STORAGE_KEY), legacyFavoritesJson);
        assert.strictEqual(store.get(LEGACY_CUSTOM_EXERCISES_STORAGE_KEY), legacyCustomJson);

        // Verifica dati migrati in scopeA e isolamento su scopeB
        assert.deepStrictEqual(await scopedStorage.getFavorites(scopeA), [EX_SQUAT_ID, EX_BENCH_ID]);
        assert.strictEqual((await scopedStorage.getCustomExercises(scopeA)).length, 1);
        assert.deepStrictEqual(await scopedStorage.getFavorites(scopeB), []);

        // Seconda chiamata idempotente: non rimigra ne duplica su scopeB
        const secondResult = await scopedStorage.migrateLegacyLocalStorage(scopeB);
        assert.strictEqual(secondResult.migrated, false);
        assert.strictEqual(secondResult.favoritesMigratedCount, 0);
        assert.strictEqual(secondResult.customExercisesMigratedCount, 0);
        assert.deepStrictEqual(await scopedStorage.getFavorites(scopeB), []);
      }
    );
    console.log('[Test 3] One-time non-destructive legacy localStorage migration passed.');
  }

  // 5. Data-persistence backup/restore athlete-scoped con blocco custom exercise in Tier 1
  {
    await withMockWindowLocalStorage({}, async (store) => {
      const scopeTier1 = {
        athleteId: ATHLETE_A_ID,
        siloPartition: SILO1_CONSUMER,
        allowCustomExercises: false,
      };
      const snapshotInput = {
        version: '2.0.0',
        exportedAt: new Date().toISOString(),
        scope: { athleteId: ATHLETE_A_ID, siloPartition: SILO1_CONSUMER },
        data: {
          t7_current_program: { athleteName: 'Marco Rossi' },
          t7_prog_params: { goal: 'Forza' },
          t7_temp_pathologies: [],
          t7_favorites: [EX_SQUAT_ID],
          t7_custom_exercises: [SAMPLE_CUSTOM_EXERCISE],
          t7_last_export: null,
        },
      };

      const restored = restoreFromSnapshot(snapshotInput, scopeTier1);
      assert.strictEqual(restored, true);
      assert.ok(
        store.has(buildScopedStorageKey(STORAGE_KEYS.FAVORITES, scopeTier1)),
        'Scoped favorites key must be written'
      );
      assert.strictEqual(
        store.has(buildScopedStorageKey(STORAGE_KEYS.CUSTOM_EXERCISES, scopeTier1)),
        false,
        'Custom exercises must not be persisted when allowCustomExercises is false (Tier 1)'
      );

      const snapshotOut = createBackupSnapshot(scopeTier1);
      assert.strictEqual(snapshotOut.scope?.athleteId, ATHLETE_A_ID);
      assert.deepStrictEqual(snapshotOut.data.t7_custom_exercises, []);
    });
    console.log('[Test 4] Scoped data-persistence snapshot & Tier 1 custom exercise block passed.');
  }

  // 6. Verifica gating Tier 1 su hook useFavorites via renderToStaticMarkup
  {
    const Probe: React.FC<{ label: string }> = ({ label }) => {
      const { canAddCustomExercise, customExercises, athleteId } = useFavorites();
      return React.createElement(
        'div',
        { 'data-probe': label },
        `${athleteId}:${String(canAddCustomExercise)}:${customExercises.length}`
      );
    };

    const tier1Html = renderToStaticMarkup(
      React.createElement(
        TierProvider,
        { defaultTier: TIER_LEVEL_CONSUMER, defaultRole: 'athlete', persistState: false },
        React.createElement(
          AthleteProvider,
          { enforceSingleAthlete: true, persistState: false },
          React.createElement(Probe, { label: 'tier1' })
        )
      )
    );
    assert.ok(tier1Html.includes('ath_01:false:0'), `Expected Tier 1 lock, got: ${tier1Html}`);

    const tier2Html = renderToStaticMarkup(
      React.createElement(
        TierProvider,
        { defaultTier: TIER_LEVEL_PRO, defaultRole: 'sc_coach', persistState: false },
        React.createElement(
          AthleteProvider,
          { defaultAthleteId: ATHLETE_B_ID, persistState: false },
          React.createElement(Probe, { label: 'tier2' })
        )
      )
    );
    assert.ok(tier2Html.includes('ath_02:true:0'), `Expected Tier 2 unlocked on ath_02, got: ${tier2Html}`);
    console.log('[Test 5] useFavorites Tier gating & AthleteContext binding passed.');
  }

  console.log('=== ALL ATHLETE SCOPED STORAGE TESTS PASSED ===');
}

void runTests().catch((err) => {
  console.error('Athlete scoped storage tests failed:', err);
  process.exit(1);
});
