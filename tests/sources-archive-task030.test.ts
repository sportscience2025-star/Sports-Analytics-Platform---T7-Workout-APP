/**
 * tests/sources-archive-task030.test.ts
 * Suite di test unitari e SSR per TASK-030 (Open Access Scientific Archive — FLOW-5A #05 Tier 1):
 * 1. Dataset unificato `ScientificSourceRecord` (322 studi, `muscleTargets`, `trainingCategory`, zero DOI inventati, `buildDoiUrl`)
 * 2. Ricerca e filtri multi-criterio (`SourcesFilterBar`) con latenza < 50 ms su tutte le 322 fonti
 * 3. `PaperDetailModal` standalone (sola lettura Tier 1 senza `TierProvider` vs sintesi CEBM Tier 2+)
 * 4. `SourcesView` SSR (`Tier 1`: 26 Open Access, `NO AI, NO RAG`, zero download/modifiche vs `Tier 2`: 322 studi + CEBM).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TierProvider } from '../src/context/TierContext.tsx';
import { buildDoiUrl, scientificSources } from '../src/data/sources.ts';
import {
  DEFAULT_SOURCES_FILTER_STATE,
  PaperDetailModal,
  SourcesView,
  extractSourceFilterOptions,
  filterScientificSources,
  formatTaxonomyLabel,
} from '../src/features/sources/index.ts';
import type { ScientificSourceRecord } from '../src/types/sources.ts';
import { TIER_LEVEL_CONSUMER, TIER_LEVEL_PRO } from '../src/types/tier.ts';

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;
const EXPECTED_TOTAL_SOURCES = 322;
const EXPECTED_OPEN_ACCESS_COUNT = 26;
const MAX_SEARCH_LATENCY_MS = 50;

/**
 * 1. Verifica arricchimento deterministico del catalogo unificato e `buildDoiUrl`.
 */
function testUnifiedDatasetEnrichment(): void {
  console.log('[1/4] Testing unified ScientificSourceRecord enrichment across 322 papers...');

  assert.strictEqual(scientificSources.length, EXPECTED_TOTAL_SOURCES);
  const openAccessSources = scientificSources.filter((src) => src.isOpenAccess === true);
  assert.strictEqual(openAccessSources.length, EXPECTED_OPEN_ACCESS_COUNT);

  for (const src of scientificSources) {
    assert.ok(src.id.length > 0);
    assert.ok(src.title.length > 0);
    assert.ok(Array.isArray(src.muscleTargets) && src.muscleTargets.length > 0);
    assert.ok(typeof src.trainingCategory === 'string' && src.trainingCategory.length > 0);
    if (src.doi !== undefined) {
      assert.ok(src.doi.trim().length > 0);
    }
  }

  assert.strictEqual(
    buildDoiUrl('10.1249/MSS.0b013e318207f878'),
    'https://doi.org/10.1249/MSS.0b013e318207f878'
  );
  assert.strictEqual(
    buildDoiUrl('doi: 10.1123/ijspp.2020-0001'),
    'https://doi.org/10.1123/ijspp.2020-0001'
  );
  assert.strictEqual(buildDoiUrl(undefined), undefined);
  assert.strictEqual(buildDoiUrl('   '), undefined);
}

/**
 * 2. Verifica filtri multi-criterio e latenza < 50 ms su tutte le 322 fonti.
 */
function testMultiFacetFilteringAndLatency(): void {
  console.log('[2/4] Testing multi-facet filtering and < 50 ms query latency...');

  const options = extractSourceFilterOptions(scientificSources);
  assert.ok(options.areas.length >= 10);
  assert.ok(options.muscleTargets.length >= 5);
  assert.ok(options.trainingCategories.length >= 5);
  assert.ok(options.years.length >= 10);
  assert.ok(options.years[0] >= options.years[options.years.length - 1]);
  assert.strictEqual(formatTaxonomyLabel('hamstring_strain'), 'Hamstring Strain');

  const startMs = Date.now();
  const byQuery = filterScientificSources(scientificSources, {
    ...DEFAULT_SOURCES_FILTER_STATE,
    query: 'Morin',
  });
  const elapsedMs = Date.now() - startMs;
  assert.ok(byQuery.length >= 1);
  assert.ok(elapsedMs < MAX_SEARCH_LATENCY_MS, `Expected < 50 ms, got ${elapsedMs} ms`);

  const targetCategory = options.trainingCategories[0];
  const byCategory = filterScientificSources(scientificSources, {
    ...DEFAULT_SOURCES_FILTER_STATE,
    trainingCategory: targetCategory,
  });
  assert.ok(byCategory.length >= 1);
  assert.ok(byCategory.every((src) => src.trainingCategory === targetCategory));

  const targetMuscle = options.muscleTargets[0];
  const byMuscle = filterScientificSources(scientificSources, {
    ...DEFAULT_SOURCES_FILTER_STATE,
    muscleTarget: targetMuscle,
  });
  assert.ok(byMuscle.length >= 1);
  assert.ok(byMuscle.every((src) => src.muscleTargets?.includes(targetMuscle)));

  if (options.pathologies.length > 0) {
    const targetPathology = options.pathologies[0];
    const byPathology = filterScientificSources(scientificSources, {
      ...DEFAULT_SOURCES_FILTER_STATE,
      pathology: targetPathology,
    });
    assert.ok(byPathology.length >= 1);
    assert.ok(byPathology.every((src) => src.rules?.injuries?.includes(targetPathology)));
  }

  const targetYear = String(options.years[0]);
  const byYear = filterScientificSources(scientificSources, {
    ...DEFAULT_SOURCES_FILTER_STATE,
    year: targetYear,
  });
  assert.ok(byYear.length >= 1);
  assert.ok(byYear.every((src) => String(src.year) === targetYear));
}

/**
 * 3. Verifica SSR standalone di `PaperDetailModal` in Tier 1 (sola lettura) e Tier 2+.
 */
function testPaperDetailModalSsr(): void {
  console.log('[3/4] Testing PaperDetailModal standalone Tier 1 read-only vs Tier 2+...');

  const sampleRecord: ScientificSourceRecord = {
    ...scientificSources[0],
    doi: '10.1249/MSS.0b013e318207f878',
    keyFindings: ['SINTESI_RISERVATA_TIER2'],
    practicalTakeaways: ['APPLICAZIONE_RISERVATA_TIER2'],
  };

  const tier1ModalHtml = renderToStaticMarkup(
    React.createElement(PaperDetailModal, {
      paper: sampleRecord,
      isOpen: true,
      onClose: () => undefined,
    })
  );
  assert.ok(tier1ModalHtml.includes('Modalità sola lettura (Piano Base)'));
  assert.ok(tier1ModalHtml.includes('https://doi.org/10.1249/MSS.0b013e318207f878'));
  assert.ok(tier1ModalHtml.includes('Distretti target:'));
  assert.strictEqual(tier1ModalHtml.includes('SINTESI_RISERVATA_TIER2'), false);
  assert.strictEqual(tier1ModalHtml.includes('CEBM '), false);

  const tier2ModalHtml = renderToStaticMarkup(
    React.createElement(PaperDetailModal, {
      paper: sampleRecord,
      isOpen: true,
      isTier1: false,
      onClose: () => undefined,
    })
  );
  assert.ok(tier2ModalHtml.includes('SINTESI_RISERVATA_TIER2'));
  assert.ok(tier2ModalHtml.includes('APPLICAZIONE_RISERVATA_TIER2'));
  assert.ok(tier2ModalHtml.includes('CEBM '));
}

/**
 * 4. Verifica SSR di `SourcesView` per Tier 1 (Open Access sola lettura, NO AI/RAG) vs Tier 2.
 */
function testSourcesViewTierSsr(): void {
  console.log('[4/4] Testing SourcesView SSR for Tier 1 Open Access vs Tier 2 complete archive...');

  const tier1Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_CONSUMER, defaultRole: 'athlete', persistState: false },
      React.createElement(SourcesView)
    )
  );
  assert.ok(tier1Html.includes('SELEZIONE OPEN ACCESS'));
  assert.ok(tier1Html.includes('26'));
  assert.ok(tier1Html.includes('SOLO STUDIO, NO AI'));
  assert.strictEqual(tier1Html.includes('CEBM '), false);
  assert.strictEqual(EMOJI_PATTERN.test(tier1Html), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(tier1Html), false);

  const tier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'sc_coach', persistState: false },
      React.createElement(SourcesView)
    )
  );
  assert.ok(tier2Html.includes('EVIDENZE PEER-REVIEWED'));
  assert.ok(tier2Html.includes('322'));
  assert.ok(tier2Html.includes('CEBM '));
  assert.strictEqual(EMOJI_PATTERN.test(tier2Html), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(tier2Html), false);
}

function main(): void {
  console.log('=== RUNNING TASK-030 OPEN ACCESS SCIENTIFIC ARCHIVE TEST SUITE ===');
  testUnifiedDatasetEnrichment();
  testMultiFacetFilteringAndLatency();
  testPaperDetailModalSsr();
  testSourcesViewTierSsr();
  console.log('ALL TASK-030 OPEN ACCESS SCIENTIFIC ARCHIVE TESTS PASSED.');
}

main();
