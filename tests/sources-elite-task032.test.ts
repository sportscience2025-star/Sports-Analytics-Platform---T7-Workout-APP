/**
 * tests/sources-elite-task032.test.ts
 * Suite di test unitari, SSE, SyncQueue offline e SSR per TASK-032 (FLOW-5C #17 — Tier 3).
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 04 e Regola 11.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { scientificSources } from '../src/data/sources.ts';
import type { ScientificSourceRecord } from '../src/types/sources.ts';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage.ts';
import { SyncQueueService } from '../src/services/storage/sync-queue.ts';
import { STORE_OFFLINE_QUEUE } from '../src/services/storage/constants.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  ERR_ELITE_SOURCES_SILO2_REQUIRED,
  ERR_ELITE_SOURCES_TIER3_ONLY,
  ERR_INSUFFICIENT_RAG_ROLE,
  ERR_INVALID_SYNC_TARGET,
  RAG_SYNC_EMBEDDING_DIMENSIONS,
  buildRagSyncIdempotencyKey,
  canRoleSyncClubRag,
  createEliteSourcesClient,
  isVerifiedJcrQuartile,
  mapCebmToRomanLevel,
  parseSseDataStream,
  type StudyChatStreamChunk,
} from '../src/services/api/elite-sources-client.ts';
import { TierProvider } from '../src/context/TierContext.tsx';
import { CebmQualityBadges } from '../src/features/sources/CebmQualityBadges.tsx';
import { OneClickRagSyncButton } from '../src/features/sources/OneClickRagSyncButton.tsx';
import { StudyChatbotPanel } from '../src/features/sources/StudyChatbotPanel.tsx';
import { WeeklyScientificBulletin } from '../src/features/sources/WeeklyScientificBulletin.tsx';
import { SourcesView } from '../src/features/sources/SourcesView.tsx';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN = /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit)\b/i;

const SAMPLE_SOURCE: ScientificSourceRecord = scientificSources[0];
const SAMPLE_SOURCE_WITH_JCR: ScientificSourceRecord = {
  ...SAMPLE_SOURCE,
  cebmLevel: '1a',
  jcrQuartile: 'Q1',
};

/**
 * Verifica la mappatura deterministica Oxford CEBM (1a..5 -> I..V)
 * e garantisce che i quartili JCR non vengano mai inventati.
 */
function testCebmAndJcrHelpers(): void {
  assert.strictEqual(mapCebmToRomanLevel('1a')?.romanLevel, 'I');
  assert.strictEqual(mapCebmToRomanLevel('1b')?.romanLevel, 'I');
  assert.strictEqual(mapCebmToRomanLevel('2a')?.romanLevel, 'II');
  assert.strictEqual(mapCebmToRomanLevel('2b')?.romanLevel, 'II');
  assert.strictEqual(mapCebmToRomanLevel('3a')?.romanLevel, 'III');
  assert.strictEqual(mapCebmToRomanLevel('3b')?.romanLevel, 'III');
  assert.strictEqual(mapCebmToRomanLevel('4')?.romanLevel, 'IV');
  assert.strictEqual(mapCebmToRomanLevel('5')?.romanLevel, 'V');
  assert.strictEqual(mapCebmToRomanLevel(undefined), null);

  assert.strictEqual(isVerifiedJcrQuartile('Q1'), true);
  assert.strictEqual(isVerifiedJcrQuartile('Q2'), true);
  assert.strictEqual(isVerifiedJcrQuartile('Q3'), true);
  assert.strictEqual(isVerifiedJcrQuartile('Q4'), true);
  assert.strictEqual(isVerifiedJcrQuartile('Q5'), false);
  assert.strictEqual(isVerifiedJcrQuartile(undefined), false);
  assert.strictEqual(isVerifiedJcrQuartile(null), false);
  assert.strictEqual(isVerifiedJcrQuartile(''), false);

  assert.strictEqual(canRoleSyncClubRag('head_coach'), true);
  assert.strictEqual(canRoleSyncClubRag('team_doctor'), true);
  assert.strictEqual(canRoleSyncClubRag('researcher'), true);
  assert.strictEqual(canRoleSyncClubRag('athlete'), false);
}

/**
 * Verifica gating Tier 3 + Silo 2, blocco ruolo atleta e validazione targetModules.
 */
async function testEliteSourcesAccessGuards(): Promise<void> {
  const storage = new InMemoryStorageEngine();
  const queue = new SyncQueueService(storage);
  const client = createEliteSourcesClient({
    cloudEnabled: false,
    syncQueue: queue,
    streamChunkDelayMs: 0,
  });

  // Tier 1 bloccato su Bollettino
  await assert.rejects(
    async () =>
      client.getWeeklyBulletin({
        tier: TIER_LEVEL_CONSUMER,
        siloPartition: SILO1_CONSUMER,
        clubId: 'club_1',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.reasonCode === ERR_ELITE_SOURCES_TIER3_ONLY
  );

  // Tier 2 bloccato su AI Studio
  await assert.rejects(
    async () =>
      client.requestAiStudioAction({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        clubId: 'club_1',
        paperId: SAMPLE_SOURCE.id,
        source: SAMPLE_SOURCE,
        mode: 'executive_summary',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.reasonCode === ERR_ELITE_SOURCES_TIER3_ONLY
  );

  // Tier 3 su Silo errato bloccato
  await assert.rejects(
    async () =>
      client.syncSourceToClubRag({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO1_PRO,
        clubId: 'club_1',
        userId: 'coach_1',
        authorizedByRole: 'head_coach',
        paperId: SAMPLE_SOURCE.id,
        sourceTitle: SAMPLE_SOURCE.title,
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.reasonCode === ERR_ELITE_SOURCES_SILO2_REQUIRED
  );

  // Ruolo athlete bloccato su sync RAG
  await assert.rejects(
    async () =>
      client.syncSourceToClubRag({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'club_1',
        userId: 'ath_1',
        authorizedByRole: 'athlete',
        paperId: SAMPLE_SOURCE.id,
        sourceTitle: SAMPLE_SOURCE.title,
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_INSUFFICIENT_RAG_ROLE
  );

  // targetModules vuoto rifiutato
  await assert.rejects(
    async () =>
      client.syncSourceToClubRag({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'club_1',
        userId: 'coach_1',
        authorizedByRole: 'head_coach',
        paperId: SAMPLE_SOURCE.id,
        sourceTitle: SAMPLE_SOURCE.title,
        targetModules: [],
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 400 &&
      err.details?.errorCode === ERR_INVALID_SYNC_TARGET
  );
}

/**
 * Verifica Bollettino settimanale, AI Studio e sincronizzazione 1-Click RAG online/offline.
 */
async function testBulletinAiStudioAndRagSync(): Promise<void> {
  const storage = new InMemoryStorageEngine();
  const queue = new SyncQueueService(storage);
  const client = createEliteSourcesClient({
    cloudEnabled: false,
    syncQueue: queue,
    streamChunkDelayMs: 0,
  });

  // Bollettino filtrato
  const bulletinRes = await client.getWeeklyBulletin({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_elite',
    disciplineId: 'strength',
    limit: 5,
  });
  assert.strictEqual(bulletinRes.data.disciplineId, 'strength');
  assert.ok(bulletinRes.data.items.length > 0 && bulletinRes.data.items.length <= 5);
  assert.ok(bulletinRes.data.weekLabel.startsWith('Settimana '));

  // AI Studio (tutte e 3 le modalità)
  const summaryRes = await client.requestAiStudioAction({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_elite',
    paperId: SAMPLE_SOURCE.id,
    source: SAMPLE_SOURCE,
    mode: 'executive_summary',
  });
  assert.ok(summaryRes.data.content.length > 20);
  assert.ok(summaryRes.data.sourceCitation.includes(String(SAMPLE_SOURCE.year)));

  const athleteRes = await client.requestAiStudioAction({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_elite',
    paperId: SAMPLE_SOURCE.id,
    source: SAMPLE_SOURCE,
    mode: 'athlete_simplified',
  });
  assert.ok(athleteRes.data.heading.toLowerCase().includes('atleta'));

  const translationRes = await client.requestAiStudioAction({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_elite',
    paperId: SAMPLE_SOURCE.id,
    source: SAMPLE_SOURCE,
    mode: 'technical_translation',
    targetLanguage: 'en',
  });
  assert.strictEqual(translationRes.data.targetLanguage, 'en');
  assert.ok(translationRes.data.heading.includes('Inglese'));

  // 1-Click RAG Sync online
  const syncOnline = await client.syncSourceToClubRag({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_elite',
    userId: 'coach_1',
    authorizedByRole: 'head_coach',
    paperId: SAMPLE_SOURCE.id,
    sourceTitle: SAMPLE_SOURCE.title,
    includePersonalNotes: true,
    includeConceptMap: true,
  });
  assert.strictEqual(syncOnline.data.status, 'synced');
  assert.strictEqual(syncOnline.data.embeddingDimensions, RAG_SYNC_EMBEDDING_DIMENSIONS);
  assert.strictEqual(syncOnline.data.embeddingDimensions, 768);
  assert.strictEqual(
    syncOnline.data.idempotencyKey,
    buildRagSyncIdempotencyKey('club_elite', SAMPLE_SOURCE.id)
  );
  assert.strictEqual(syncOnline.data.crossLinkedModules.programming_section_15, 'active');
  assert.strictEqual(syncOnline.data.crossLinkedModules.data_analysis_section_16, 'active');

  // 1-Click RAG Sync offline -> accodamento in SyncQueueService
  const syncOffline = await client.syncSourceToClubRag({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'club_elite',
    userId: 'coach_1',
    authorizedByRole: 'head_coach',
    paperId: SAMPLE_SOURCE.id,
    sourceTitle: SAMPLE_SOURCE.title,
    simulateOffline: true,
  });
  assert.strictEqual(syncOffline.data.status, 'queued_offline');
  assert.ok(syncOffline.data.queuedTransactionId);
  assert.strictEqual(await storage.count(STORE_OFFLINE_QUEUE), 1);
  assert.strictEqual(syncOffline.data.crossLinkedModules.programming_section_15, 'queued');
}

/**
 * Verifica il parser SSE condiviso e la cancellazione dello streaming tramite AbortController.
 */
async function testSseParserAndChatAbort(): Promise<void> {
  const encoder = new TextEncoder();
  const payload = [
    'data: {"type":"delta","text":"Prima parte "}\n\n',
    'data: {"type":"delta","text":"seconda parte"}\n\n',
    'data: {"type":"citation","citation":{"section":"Metodi","excerpt":"Gruppo controllo RCT"}}\n\n',
    'data: [DONE]\n\n',
  ].join('');

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });

  const events: StudyChatStreamChunk[] = [];
  await parseSseDataStream(stream, (chunk) => {
    events.push(chunk);
  });

  assert.strictEqual(events.filter((e) => e.type === 'delta').length, 2);
  assert.strictEqual(events.filter((e) => e.type === 'citation').length, 1);
  assert.strictEqual(events[events.length - 1].type, 'done');

  const client = createEliteSourcesClient({
    cloudEnabled: false,
    streamChunkDelayMs: 0,
  });

  // Risposta completa
  const receivedChunks: StudyChatStreamChunk[] = [];
  const chatRes = await client.streamStudyChat(
    {
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'club_elite',
      paperId: SAMPLE_SOURCE.id,
      source: SAMPLE_SOURCE,
      question: 'Qual è il protocollo?',
    },
    (chunk) => {
      receivedChunks.push(chunk);
    }
  );
  assert.strictEqual(chatRes.data.aborted, false);
  assert.ok(chatRes.data.answer.length > 20);
  assert.ok(chatRes.data.citations.length >= 1);
  assert.ok(receivedChunks.some((c) => c.type === 'done'));

  // Cancellazione anticipata via AbortController
  const abortedController = new AbortController();
  abortedController.abort();
  const abortedRes = await client.streamStudyChat(
    {
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'club_elite',
      paperId: SAMPLE_SOURCE.id,
      source: SAMPLE_SOURCE,
      question: 'Domanda interrotta',
    },
    () => {
      // no-op
    },
    abortedController.signal
  );
  assert.strictEqual(abortedRes.data.aborted, true);
}

/**
 * Esegue il rendering SSR di tutti i nuovi componenti e verifica la conformità a Regola 01 e Regola 11.
 */
function testSsrAndRule11Compliance(): void {
  const badgesWithJcr = renderToStaticMarkup(
    React.createElement(CebmQualityBadges, { cebmLevel: '1a', jcrQuartile: 'Q1' })
  );
  assert.ok(badgesWithJcr.includes('CEBM I'));
  assert.ok(badgesWithJcr.includes('JCR Q1'));

  const badgesNoJcr = renderToStaticMarkup(
    React.createElement(CebmQualityBadges, { cebmLevel: '2b' })
  );
  assert.ok(badgesNoJcr.includes('CEBM II'));
  assert.ok(!badgesNoJcr.includes('JCR'));

  const renderWithTier = (
    tier: typeof TIER_LEVEL_CONSUMER | typeof TIER_LEVEL_PRO | typeof TIER_LEVEL_ELITE,
    role: 'athlete' | 'head_coach' | 'team_doctor',
    node: React.ReactElement
  ): string =>
    renderToStaticMarkup(
      React.createElement(
        TierProvider,
        { defaultTier: tier, defaultRole: role, persistState: false },
        node
      )
    );

  // Sync button: assente in Tier 2, attivo in Tier 3 coach, disabilitato in Tier 3 athlete
  const syncTier2 = renderWithTier(
    TIER_LEVEL_PRO,
    'head_coach',
    React.createElement(OneClickRagSyncButton, { source: SAMPLE_SOURCE_WITH_JCR })
  );
  assert.strictEqual(syncTier2, '');

  const syncTier3Coach = renderWithTier(
    TIER_LEVEL_ELITE,
    'head_coach',
    React.createElement(OneClickRagSyncButton, { source: SAMPLE_SOURCE_WITH_JCR })
  );
  assert.ok(syncTier3Coach.includes('Invia al RAG del team'));

  const syncTier3Athlete = renderWithTier(
    TIER_LEVEL_ELITE,
    'athlete',
    React.createElement(OneClickRagSyncButton, { source: SAMPLE_SOURCE_WITH_JCR })
  );
  assert.ok(syncTier3Athlete.includes('Richiesto ruolo staff'));

  const chatbotTier3 = renderWithTier(
    TIER_LEVEL_ELITE,
    'team_doctor',
    React.createElement(StudyChatbotPanel, { source: SAMPLE_SOURCE_WITH_JCR })
  );
  assert.ok(chatbotTier3.includes('Sintesi esecutiva'));
  assert.ok(chatbotTier3.includes('Versione per atleta'));
  assert.ok(chatbotTier3.includes('Traduzione tecnica'));

  const chatbotTier2Fallback = renderWithTier(
    TIER_LEVEL_PRO,
    'head_coach',
    React.createElement(StudyChatbotPanel, { source: SAMPLE_SOURCE_WITH_JCR })
  );
  assert.ok(chatbotTier2Fallback.includes('Piano Club'));

  const bulletinTier3 = renderWithTier(
    TIER_LEVEL_ELITE,
    'head_coach',
    React.createElement(WeeklyScientificBulletin, {
      onSelectSource: () => {
        // no-op
      },
    })
  );
  assert.ok(bulletinTier3.includes('Bollettino settimanale accademico'));

  const sourcesViewTier3 = renderWithTier(
    TIER_LEVEL_ELITE,
    'head_coach',
    React.createElement(SourcesView)
  );
  assert.ok(sourcesViewTier3.includes('Bollettino settimanale'));

  const sourcesViewTier1 = renderWithTier(
    TIER_LEVEL_CONSUMER,
    'athlete',
    React.createElement(SourcesView)
  );
  assert.ok(!sourcesViewTier1.includes('Bollettino settimanale'));

  // Verifica assenza emoji e termini tecnici vietati da Regola 11
  const renderedOutputs = [
    badgesWithJcr,
    badgesNoJcr,
    syncTier3Coach,
    syncTier3Athlete,
    chatbotTier3,
    chatbotTier2Fallback,
    bulletinTier3,
    sourcesViewTier3,
    sourcesViewTier1,
  ];
  for (const html of renderedOutputs) {
    assert.strictEqual(EMOJI_PATTERN.test(html), false, 'Rilevata emoji non autorizzata nell’output SSR');
    const textOnly = html.replace(/<[^>]+>/g, ' ');
    assert.strictEqual(
      FORBIDDEN_UI_PATTERN.test(textOnly),
      false,
      `Rilevato termine interno vietato da Regola 11 nel testo visibile: ${textOnly.match(FORBIDDEN_UI_PATTERN)?.[0] ?? ''}`
    );
  }
}

async function runAll(): Promise<void> {
  testCebmAndJcrHelpers();
  await testEliteSourcesAccessGuards();
  await testBulletinAiStudioAndRagSync();
  await testSseParserAndChatAbort();
  testSsrAndRule11Compliance();
  console.log('OK: tutti i test di TASK-032 sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-032 fallito:', err);
  process.exit(1);
});
