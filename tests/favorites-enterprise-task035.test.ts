/**
 * tests/favorites-enterprise-task035.test.ts
 * Suite di test unitari, sicurezza Server-Side Medical Secret RLS (GDPR Art. 9),
 * alberi ltree, Team Pinning, purge sessione e SSR per TASK-035 (FLOW-6C #18 — Tier 3).
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 11.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  SENSITIVITY_CLINICAL,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  ERR_ENTERPRISE_FAV_CLINICAL_ROLE_REQUIRED,
  ERR_ENTERPRISE_FAV_SILO2_REQUIRED,
  ERR_ENTERPRISE_FAV_TIER3_ONLY,
  buildLtreeChildPath,
  createEnterpriseFavoritesClient,
  isRoleAuthorizedForClinicalRls,
  isValidLtreePath,
} from '../src/services/api/enterprise-favorites-client.ts';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage.ts';
import { AthleteScopedStorageService } from '../src/services/storage/athlete-scoped-storage.ts';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { TeamPinningSection } from '../src/features/favorites/TeamPinningSection.tsx';
import { LtreeFolderTreeView } from '../src/features/favorites/LtreeFolderTreeView.tsx';
import { HybridSearchBar } from '../src/features/favorites/HybridSearchBar.tsx';
import { EnterpriseFavoritesView } from '../src/features/favorites/EnterpriseFavoritesView.tsx';
import { FavoritesView } from '../src/features/favorites/FavoritesView.tsx';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN =
  /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit|ltree|pgvector|tsvector|CLINICAL_GDPR_ART9)\b/i;

/**
 * Verifica helper ltree e ruoli clinici autorizzati (inclusi nutrizionista e dietista).
 */
function testHelpers(): void {
  assert.strictEqual(isValidLtreePath('stagione_2026'), true);
  assert.strictEqual(isValidLtreePath('stagione_2026.prima_squadra.prevenzione'), true);
  assert.strictEqual(isValidLtreePath('Stagione 2026!'), false);
  assert.strictEqual(isValidLtreePath('a.b.c.d.e.f.g.h.i'), false);
  assert.strictEqual(
    buildLtreeChildPath('stagione_2026', 'Analisi Avversari & Tattica'),
    'stagione_2026.analisi_avversari_tattica'
  );

  assert.strictEqual(isRoleAuthorizedForClinicalRls('team_doctor'), true);
  assert.strictEqual(isRoleAuthorizedForClinicalRls('sports_doctor'), true);
  assert.strictEqual(isRoleAuthorizedForClinicalRls('physiotherapist'), true);
  assert.strictEqual(isRoleAuthorizedForClinicalRls('clinical_nutritionist'), true);
  assert.strictEqual(isRoleAuthorizedForClinicalRls('dietitian'), true);
  assert.strictEqual(isRoleAuthorizedForClinicalRls('head_coach'), false);
  assert.strictEqual(isRoleAuthorizedForClinicalRls('sc_coach'), false);
  assert.strictEqual(isRoleAuthorizedForClinicalRls('match_analyst'), false);
}

/**
 * Verifica il blocco di Tier inferiori, Silo errati e la segregazione silenziosa GDPR Art. 9.
 */
async function testServerSideMedicalSecretRlsAndGuards(): Promise<void> {
  const client = createEnterpriseFavoritesClient({ cloudEnabled: false });

  // Tier 2 bloccato
  await assert.rejects(
    async () =>
      client.getWorkspace({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        clubId: 'club_1',
        userId: 'coach_1',
        role: 'head_coach',
        scope: 'TEAM_STAFF',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.reasonCode === ERR_ENTERPRISE_FAV_TIER3_ONLY
  );

  // Silo diverso da silo2_club_bunker bloccato
  await assert.rejects(
    async () =>
      client.getWorkspace({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO1_PRO,
        clubId: 'club_1',
        userId: 'coach_1',
        role: 'head_coach',
        scope: 'TEAM_STAFF',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.reasonCode === ERR_ENTERPRISE_FAV_SILO2_REQUIRED
  );

  // Ruoli non clinici NON vedono mai record o cartelle CLINICAL_GDPR_ART9 (né in workspace né in search)
  for (const role of ['head_coach', 'sc_coach', 'match_analyst'] as const) {
    const ws = await client.getWorkspace({
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'club_1',
      userId: 'staff_1',
      role,
      scope: 'TEAM_STAFF',
    });
    assert.strictEqual(
      ws.data.items.some((item) => item.sensitivityClass === SENSITIVITY_CLINICAL),
      false,
      `Leak clinico rilevato in workspace per ${role}`
    );
    assert.strictEqual(
      ws.data.pinnedItems.some((item) => item.sensitivityClass === SENSITIVITY_CLINICAL),
      false,
      `Leak clinico rilevato in pinning per ${role}`
    );
    assert.strictEqual(
      ws.data.trees.some((node) => node.sensitivityClass === SENSITIVITY_CLINICAL),
      false,
      `Leak cartella clinica rilevato per ${role}`
    );

    const search = await client.searchHybrid({
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'club_1',
      userId: 'staff_1',
      role,
      scope: 'TEAM_STAFF',
      query: 'risonanza ginocchio referto',
    });
    assert.strictEqual(search.data.items.length, 0, `Leak ricerca clinica per ${role}`);
  }

  // Ruoli sanitari (inclusi nutrizionista e dietista) vedono i record clinici
  for (const role of [
    'team_doctor',
    'physiotherapist',
    'clinical_nutritionist',
    'dietitian',
  ] as const) {
    const ws = await client.getWorkspace({
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'club_1',
      userId: 'clin_1',
      role,
      scope: 'TEAM_STAFF',
    });
    assert.ok(
      ws.data.items.some((item) => item.sensitivityClass === SENSITIVITY_CLINICAL),
      `Lo staff sanitario (${role}) dovrebbe vedere i referti autorizzati`
    );
    assert.ok(
      ws.data.trees.some((node) => node.sensitivityClass === SENSITIVITY_CLINICAL),
      `Lo staff sanitario (${role}) dovrebbe vedere la cartella sanitaria`
    );

    const search = await client.searchHybrid({
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'club_1',
      userId: 'clin_1',
      role,
      scope: 'TEAM_STAFF',
      query: 'risonanza ginocchio',
    });
    assert.ok(search.data.items.some((item) => item.domain === 'clinical_report'));
  }

  // Head coach bloccato in scrittura di referto clinico
  await assert.rejects(
    async () =>
      client.saveItem({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'club_1',
        userId: 'coach_1',
        role: 'head_coach',
        scope: 'TEAM_STAFF',
        domain: 'clinical_report',
        resourceId: 'med_fake_01',
        title: 'Tentativo non autorizzato',
        treePath: 'stagione_2026',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_ENTERPRISE_FAV_CLINICAL_ROLE_REQUIRED
  );
}

/**
 * Verifica creazione sottocartelle ltree, isolamento PERSONAL e purgeSessionStorage.
 */
async function testTreePersonalIsolationAndPurge(): Promise<void> {
  const client = createEnterpriseFavoritesClient({ cloudEnabled: false });

  const node = await client.createTreeNode({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_1',
    userId: 'coach_1',
    role: 'head_coach',
    scope: 'TEAM_STAFF',
    parentPath: 'stagione_2026.prima_squadra',
    label: 'Avversari Champions',
  });
  assert.strictEqual(node.data.path, 'stagione_2026.prima_squadra.avversari_champions');

  await client.saveItem({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_1',
    userId: 'user_alpha',
    role: 'head_coach',
    scope: 'PERSONAL',
    domain: 'staff_rag_doc',
    resourceId: 'rag_doc_personal',
    title: 'Note personali allenatore A',
    treePath: 'personale',
  });

  const wsAlpha = await client.getWorkspace({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_1',
    userId: 'user_alpha',
    role: 'head_coach',
    scope: 'PERSONAL',
  });
  assert.strictEqual(wsAlpha.data.items.length, 1);

  const wsBeta = await client.getWorkspace({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_1',
    userId: 'user_beta',
    role: 'head_coach',
    scope: 'PERSONAL',
  });
  assert.strictEqual(wsBeta.data.items.length, 0);

  // Purge sessione su cambio ruolo / logout
  const engine = new InMemoryStorageEngine();
  const storage = new AthleteScopedStorageService(engine);
  await storage.addFavorite({ athleteId: 'doc_1', siloPartition: SILO2_CLUB_BUNKER }, 'ex_1');
  await storage.purgeSessionStorage();
  assert.deepStrictEqual(
    await storage.getFavorites({ athleteId: 'doc_1', siloPartition: SILO2_CLUB_BUNKER }),
    []
  );
}

/**
 * Verifica rendering SSR e conformità Regola 01 / Regola 11.
 */
function testSsrAndRule11(): void {
  const pinningHtml = renderToStaticMarkup(
    React.createElement(TeamPinningSection, {
      pinnedItems: [
        {
          bookmarkId: 'efav_1',
          scope: 'TEAM_STAFF',
          ownerUserId: 'club',
          domain: 'video_4k',
          resourceId: 'v1',
          title: 'Pre-attivazione 4K',
          treePath: 'stagione_2026',
          isPinned: true,
          pinPriority: 100,
          sensitivityClass: 'STANDARD',
          tags: ['matchday'],
          targetHash: '#catalogo',
          updatedAt: '2026-12-24T10:00:00.000Z',
        },
      ],
      canManagePins: true,
      onOpenItem: () => undefined,
      onTogglePin: () => undefined,
    })
  );
  assert.ok(pinningHtml.includes('In evidenza per squadra e staff'));

  const treeHtml = renderToStaticMarkup(
    React.createElement(LtreeFolderTreeView, {
      nodes: [
        {
          nodeId: 'n1',
          path: 'stagione_2026',
          label: 'Stagione 2026-27',
          parentPath: null,
          scope: 'TEAM_STAFF',
          ownerUserId: 'club',
          sensitivityClass: 'STANDARD',
          itemCount: 3,
        },
      ],
      selectedPath: null,
      canCreateFolders: true,
      onSelectPath: () => undefined,
      onCreateSubfolder: () => undefined,
    })
  );
  assert.ok(treeHtml.includes('Stagione 2026-27'));

  const searchCoachHtml = renderToStaticMarkup(
    React.createElement(HybridSearchBar, {
      query: '',
      selectedDomain: 'all',
      isClinicalRole: false,
      isSearching: false,
      onQueryChange: () => undefined,
      onDomainChange: () => undefined,
      onSubmitSearch: () => undefined,
      onReset: () => undefined,
    })
  );
  assert.ok(!searchCoachHtml.includes('Referti sanitari'));

  const searchDoctorHtml = renderToStaticMarkup(
    React.createElement(HybridSearchBar, {
      query: '',
      selectedDomain: 'all',
      isClinicalRole: true,
      isSearching: false,
      onQueryChange: () => undefined,
      onDomainChange: () => undefined,
      onSubmitSearch: () => undefined,
      onReset: () => undefined,
    })
  );
  assert.ok(searchDoctorHtml.includes('Referti sanitari'));

  const entViewHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(EnterpriseFavoritesView))
    )
  );
  assert.ok(entViewHtml.includes('HUB DEL CLUB'));
  assert.ok(entViewHtml.includes('Team e staff'));
  assert.ok(entViewHtml.includes('Personali'));

  const routedViewHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(FavoritesView))
    )
  );
  assert.ok(routedViewHtml.includes('HUB DEL CLUB'));

  for (const html of [
    pinningHtml,
    treeHtml,
    searchCoachHtml,
    searchDoctorHtml,
    entViewHtml,
    routedViewHtml,
  ]) {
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
  await testServerSideMedicalSecretRlsAndGuards();
  await testTreePersonalIsolationAndPurge();
  testSsrAndRule11();
  console.log('OK: tutti i test di TASK-035 sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-035 fallito:', err);
  process.exit(1);
});
