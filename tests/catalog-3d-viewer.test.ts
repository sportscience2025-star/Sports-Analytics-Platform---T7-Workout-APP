/**
 * tests/catalog-3d-viewer.test.ts
 * Suite di test unitari ed SSR per TASK-017:
 * - Consolidamento di tutti i 328 esercizi certificati (296 base + 32 cli_01..cli_32)
 * - Normalizzazione attrezzatura 'Corpo Libero' sui 32 protocolli clinici ginocchio
 * - Risoluzione asset 3D Draco self-hosted (/draco/), cache LRU runtime e debounce 250ms
 * - Pool WebGL limitato a 8 contesti iOS Safari e rilascio deterministico (dispose)
 * - Classificazione HUD muscolare (Target Primario, Sinergici, Stabilizzatori) e SVG 2D
 * - Sezione Why & Fix, pannelli ExerciseBiomechanicsModal e blocco scrittura Tier 1 su CatalogView
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { allExercises, getAllExercises } from '../src/data/exercises/index';
import { kneeClinicalExercises } from '../src/data/exercises/clinical-knee';
import {
  SEARCH_DEBOUNCE_MS,
  DRACO_DECODER_PATH,
  MAX_MODEL_LRU_CACHE_ENTRIES,
  EXPECTED_CERTIFIED_EXERCISE_COUNT,
  ExerciseModelLruCache,
  resolveExerciseModelAsset,
} from '../src/hooks/useExerciseCatalog';
import {
  MuscularHeatmapHUD,
  classifyExerciseMuscleGroups,
} from '../src/features/catalog/MuscularHeatmapHUD';
import { WhyAndFixSection } from '../src/features/catalog/WhyAndFixSection';
import {
  Exercise3DViewer,
  MAX_WEBGL_CONTEXTS_IOS,
  getActiveWebGlContextCount,
  acquireWebGlContextSlot,
  releaseWebGlContextSlot,
  resetWebGlContextPoolForTests,
  normalizeOrbitYaw,
  resolve2DFallbackProjection,
} from '../src/features/catalog/Exercise3DViewer';
import { ExerciseBiomechanicsModal } from '../src/features/catalog/ExerciseBiomechanicsModal';
import { CatalogView } from '../src/features/catalog/CatalogView';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';

async function main(): Promise<void> {
  // 1. Verifica consolidamento completo dei 328 esercizi certificati (296 + 32 clinici)
  const catalogExercises = getAllExercises();
  assert.strictEqual(allExercises.length, EXPECTED_CERTIFIED_EXERCISE_COUNT);
  assert.strictEqual(catalogExercises.length, 328);
  assert.strictEqual(kneeClinicalExercises.length, 32);

  const uniqueIds = new Set(catalogExercises.map((ex) => ex.id));
  assert.strictEqual(uniqueIds.size, 328, 'Tutti i 328 esercizi devono avere ID univoco');

  const ALLOWED_CLINICAL_EQUIPMENTS = [
    'Corpo Libero',
    'Manubri',
    'Macchine',
    'Cavi',
    'Bilanciere',
    'Attrezzi',
  ];
  for (let i = 1; i <= 32; i++) {
    const expectedId = `cli_${String(i).padStart(2, '0')}`;
    const clinicalEx = catalogExercises.find((ex) => ex.id === expectedId);
    assert.ok(clinicalEx, `Protocollo clinico mancante: ${expectedId}`);
    assert.ok(
      ALLOWED_CLINICAL_EQUIPMENTS.includes(clinicalEx.equipment),
      `Attrezzatura normalizzata non valida per ${expectedId}: ${clinicalEx.equipment}`
    );
  }
  for (const bodyweightId of ['cli_01', 'cli_02', 'cli_03']) {
    const bodyweightEx = catalogExercises.find((ex) => ex.id === bodyweightId);
    assert.strictEqual(
      bodyweightEx?.equipment,
      'Corpo Libero',
      `Attrezzatura 'Corpo Libero' attesa per ${bodyweightId}`
    );
  }

  // 2. Verifica costante debounce 250ms, decoder Draco self-hosted e cache LRU runtime
  assert.strictEqual(SEARCH_DEBOUNCE_MS, 250);
  assert.strictEqual(DRACO_DECODER_PATH, '/draco/');
  assert.strictEqual(MAX_MODEL_LRU_CACHE_ENTRIES, 24);

  const isolatedCache = new ExerciseModelLruCache(3);
  const a1 = resolveExerciseModelAsset('cli_01', isolatedCache);
  assert.strictEqual(a1.glbUrl, '/models/exercises/cli_01.glb');
  assert.strictEqual(a1.dracoDecoderPath, '/draco/');
  assert.strictEqual(a1.fallbackSvgAvailable, true);
  assert.strictEqual(a1.cachePolicy, 'runtime-lru-only');

  resolveExerciseModelAsset('cli_02', isolatedCache);
  resolveExerciseModelAsset('cli_03', isolatedCache);
  // Accesso a cli_01 per aggiornarne la recency prima dello sforamento
  resolveExerciseModelAsset('cli_01', isolatedCache);
  resolveExerciseModelAsset('cli_04', isolatedCache);

  assert.strictEqual(isolatedCache.size(), 3);
  assert.strictEqual(isolatedCache.has('cli_02'), false, 'La voce LRU meno recente deve essere rimossa');
  assert.strictEqual(isolatedCache.has('cli_01'), true);
  assert.strictEqual(isolatedCache.has('cli_04'), true);

  // 3. Verifica tetto pool WebGL iOS Safari (MAX = 8) e rilascio deterministico
  assert.strictEqual(MAX_WEBGL_CONTEXTS_IOS, 8);
  resetWebGlContextPoolForTests();
  assert.strictEqual(getActiveWebGlContextCount(), 0);

  for (let slot = 0; slot < MAX_WEBGL_CONTEXTS_IOS; slot++) {
    assert.strictEqual(acquireWebGlContextSlot(), true, `Slot ${slot + 1} dovrebbe essere acquisibile`);
  }
  assert.strictEqual(getActiveWebGlContextCount(), 8);
  assert.strictEqual(acquireWebGlContextSlot(), false, 'Oltre 8 contesti WebGL deve scattare il cap iOS');

  releaseWebGlContextSlot();
  assert.strictEqual(getActiveWebGlContextCount(), 7);
  assert.strictEqual(acquireWebGlContextSlot(), true);
  resetWebGlContextPoolForTests();
  assert.strictEqual(getActiveWebGlContextCount(), 0);

  // Verifica normalizzazione orbita 360 deg e proiezioni SVG 2D di fallback
  assert.strictEqual(normalizeOrbitYaw(0), 0);
  assert.strictEqual(normalizeOrbitYaw(-15), 345);
  assert.strictEqual(normalizeOrbitYaw(375), 15);
  assert.strictEqual(resolve2DFallbackProjection(0), 'anteriore');
  assert.strictEqual(resolve2DFallbackProjection(90), 'laterale');
  assert.strictEqual(resolve2DFallbackProjection(180), 'posteriore');
  assert.strictEqual(resolve2DFallbackProjection(270), 'laterale');

  // 4. Verifica classificazione muscolare HUD e rendering SSR
  const squatLikeExercise =
    catalogExercises.find(
      (ex) => ex.id === 'cli_01' || ex.name.toLowerCase().includes('squat')
    ) ?? catalogExercises[0];

  const classification = classifyExerciseMuscleGroups(squatLikeExercise);
  assert.ok(classification.labels.primary.length > 0, 'Target primario deve essere popolato');
  for (const primaryRegion of classification.primary) {
    assert.strictEqual(
      classification.synergists.includes(primaryRegion),
      false,
      'Regione primaria e sinergica devono essere disgiunte'
    );
    assert.strictEqual(
      classification.stabilizers.includes(primaryRegion),
      false,
      'Regione primaria e stabilizzatrice devono essere disgiunte'
    );
  }

  const heatmapHtml = renderToStaticMarkup(
    React.createElement(MuscularHeatmapHUD, { exercise: squatLikeExercise })
  );
  assert.ok(heatmapHtml.includes('<svg'), 'MuscularHeatmapHUD deve renderizzare una silhouette SVG');
  assert.ok(heatmapHtml.includes('Target Primario'));
  assert.ok(heatmapHtml.includes('Sinergici'));
  assert.ok(heatmapHtml.includes('Stabilizzatori'));

  // 5. Verifica WhyAndFixSection e Exercise3DViewer (fallback 2D in ambiente senza WebGL / SSR)
  const whyFixHtml = renderToStaticMarkup(
    React.createElement(WhyAndFixSection, { exercise: squatLikeExercise })
  );
  assert.ok(whyFixHtml.includes('Why &amp; Fix - Errori Comuni da Evitare'));

  const viewerHtml = renderToStaticMarkup(
    React.createElement(Exercise3DViewer, { exercise: squatLikeExercise, force2DFallback: true })
  );
  assert.ok(viewerHtml.includes('Modalita 2D Anatomica (Fallback WebGL)'));
  assert.ok(viewerHtml.includes('Draco: /draco/'));
  assert.ok(viewerHtml.includes('Anteriore (0 deg)'));
  assert.ok(viewerHtml.includes('Laterale (90 deg)'));
  assert.ok(viewerHtml.includes('Posteriore (180 deg)'));
  assert.ok(viewerHtml.includes('<svg'), 'Fallback 2D deve renderizzare SVG multivista');

  // 6. Verifica pannelli tab in ExerciseBiomechanicsModal
  const modalOverviewHtml = renderToStaticMarkup(
    React.createElement(ExerciseBiomechanicsModal, {
      exercise: squatLikeExercise,
      isOpen: true,
      onClose: () => {},
      initialTab: 'overview',
    })
  );
  assert.ok(modalOverviewHtml.includes('role="tablist"'));
  assert.ok(modalOverviewHtml.includes('Modello 3D / Anatomia'));
  assert.ok(modalOverviewHtml.includes('Mappa Muscolare HUD'));

  const modal3dHtml = renderToStaticMarkup(
    React.createElement(ExerciseBiomechanicsModal, {
      exercise: squatLikeExercise,
      isOpen: true,
      onClose: () => {},
      initialTab: 'viewer3d',
    })
  );
  assert.ok(modal3dHtml.includes('Modalita 2D Anatomica (Fallback WebGL)'));

  const modalHeatmapHtml = renderToStaticMarkup(
    React.createElement(ExerciseBiomechanicsModal, {
      exercise: squatLikeExercise,
      isOpen: true,
      onClose: () => {},
      initialTab: 'heatmap',
    })
  );
  assert.ok(modalHeatmapHtml.includes('Target Primario'));

  const modalWhyFixHtml = renderToStaticMarkup(
    React.createElement(ExerciseBiomechanicsModal, {
      exercise: squatLikeExercise,
      isOpen: true,
      onClose: () => {},
      initialTab: 'whyfix',
    })
  );
  assert.ok(modalWhyFixHtml.includes('Why &amp; Fix - Errori Comuni da Evitare'));

  // 7. Verifica modalita sola lettura Tier 1 su CatalogView (nessuna creazione custom o upload video)
  const tier1CatalogHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false, enforceSingleAthlete: true },
        React.createElement(CatalogView)
      )
    )
  );
  assert.ok(tier1CatalogHtml.includes('328'), 'Tier 1 deve mostrare tutti i 328 esercizi certificati');
  assert.ok(
    !tier1CatalogHtml.includes('Salva Esercizio nel Catalogo'),
    'In Tier 1 la creazione custom deve restare bloccata'
  );
  assert.ok(
    !tier1CatalogHtml.includes('type="file"'),
    'In Tier 1 non deve esistere alcun upload video'
  );

  console.log('PASS tests/catalog-3d-viewer.test.ts (328 esercizi, Draco/LRU, WebGL cap 8, HUD, Why&Fix, Tier 1)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
