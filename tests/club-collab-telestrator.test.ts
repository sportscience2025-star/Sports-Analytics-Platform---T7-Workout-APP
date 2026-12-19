/**
 * tests/club-collab-telestrator.test.ts
 * Suite di test unitari ed SSR per TASK-019B (Club Workgroups, Batch Multi-Upload & Vector Telestrator):
 * - Enforcement Tier 3 e isolamento obbligatorio su silo2_club_bunker (HTTP 403)
 * - Cap MAX_BATCH_ATHLETES_UPLOAD = 30 (30 ammessi, 31 rifiutato con ERR_BATCH_LIMIT_EXCEEDED)
 * - Gestione consenso GDPR Art. 9 per-atleta (consent_blocked senza consenso, completed con AI, retry)
 * - Creazione workgroup per reparto e condivisione esercizio + note tecniche su Silo 2
 * - Serializzazione/deserializzazione JSON telestrator (separateFromVideoFrames: true),
 *   guardia anti-NaN/Infinity su coordinate [0..1] e conversione TelestratorStroke[] per tutti e 4 gli strumenti
 * - Rendering SSR per ClubWorkgroupsManager, BatchMultiAthleteUploader e VectorTelestratorOverlay (Tier 3 vs Tier 1/2)
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MAX_BATCH_ATHLETES_UPLOAD,
  ERR_COLLAB_TIER3_ONLY,
  ERR_COLLAB_SILO2_REQUIRED,
  ERR_BATCH_LIMIT_EXCEEDED,
  ERR_GDPR_CONSENT_REQUIRED,
  TELESTRATOR_SCHEMA_VERSION,
  createEliteClubCollabClient,
  serializeTelestratorDocument,
  deserializeTelestratorDocument,
  convertAnnotationsToCanvasStrokes,
  type BatchClipInputItem,
  type TelestratorAnnotationDocument,
  type TelestratorAnnotationItem,
} from '../src/services/api/elite-club-collab-client';
import { isApiGatewayError } from '../src/services/api/contracts';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage';
import { SyncQueueService } from '../src/services/storage/sync-queue';
import { ClubWorkgroupsManager } from '../src/features/catalog/ClubWorkgroupsManager';
import { BatchMultiAthleteUploader } from '../src/features/catalog/BatchMultiAthleteUploader';
import { VectorTelestratorOverlay } from '../src/features/catalog/VectorTelestratorOverlay';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';

async function main(): Promise<void> {
  const storage = new InMemoryStorageEngine();
  const syncQueue = new SyncQueueService(storage);
  const client = createEliteClubCollabClient({ syncQueue, cloudEnabled: false });

  // 1. Enforcement Tier 1/2 (HTTP 403) e Silo != silo2_club_bunker (HTTP 403)
  await assert.rejects(
    async () =>
      client.listWorkgroups({
        tier: 'tier1',
        siloPartition: 'silo2_club_bunker',
        clubId: 'CLUB-ELITE-01',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_COLLAB_TIER3_ONLY
  );

  await assert.rejects(
    async () =>
      client.submitBatchAthleteUpload({
        tier: 'tier2',
        siloPartition: 'silo2_club_bunker',
        clubId: 'CLUB-ELITE-01',
        exerciseId: 'cli_01',
        exerciseName: 'Squat Bunker',
        items: [
          {
            athleteId: 'ath_01',
            athleteName: 'Marco Rossi',
            fileName: 'squat_01.mp4',
            gdprArt9Consent: true,
          },
        ],
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_COLLAB_TIER3_ONLY
  );

  await assert.rejects(
    async () =>
      client.listWorkgroups({
        tier: 'tier3',
        siloPartition: 'silo1_pro',
        clubId: 'CLUB-ELITE-01',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_COLLAB_SILO2_REQUIRED
  );

  await assert.rejects(
    async () =>
      client.loadTelestratorDocument({
        tier: 'tier3',
        siloPartition: 'silo3_research',
        clubId: 'CLUB-ELITE-01',
        exerciseId: 'cli_01',
        streamId: 'cam_front_4k',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_COLLAB_SILO2_REQUIRED
  );

  // 2. Workgroup per reparto & condivisione esercizio
  const createdGroup = (
    await client.createWorkgroup({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      clubId: 'CLUB-ELITE-01',
      name: 'Gruppo Portieri Esplosivita',
      department: 'portieri',
      memberAthleteIds: ['ath_04'],
      staffRoles: ['head_coach', 'sc_coach'],
      technicalNotes: 'Monitoraggio spinta monolaterale in uscita.',
    })
  ).data;

  assert.strictEqual(createdGroup.siloPartition, 'silo2_club_bunker');
  assert.strictEqual(createdGroup.department, 'portieri');
  assert.strictEqual(createdGroup.memberAthleteIds.length, 1);

  const sharedGroup = (
    await client.shareExerciseToWorkgroup({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      clubId: 'CLUB-ELITE-01',
      workgroupId: createdGroup.id,
      exerciseId: 'cli_plyo_gk_01',
      technicalNotes: 'Eseguire 4x4 con recupero 180s.',
    })
  ).data;
  assert.ok(sharedGroup.sharedExerciseIds.includes('cli_plyo_gk_01'));
  assert.strictEqual(sharedGroup.technicalNotes, 'Eseguire 4x4 con recupero 180s.');

  const portieriGroups = (
    await client.listWorkgroups({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      clubId: 'CLUB-ELITE-01',
      department: 'portieri',
    })
  ).data;
  assert.strictEqual(portieriGroups.length, 1);
  assert.strictEqual(portieriGroups[0].id, createdGroup.id);

  // 3. Cap MAX_BATCH_ATHLETES_UPLOAD = 30 (30 ok, 31 rifiutato con ERR_BATCH_LIMIT_EXCEEDED)
  assert.strictEqual(MAX_BATCH_ATHLETES_UPLOAD, 30);

  const thirtyItems: BatchClipInputItem[] = Array.from(
    { length: MAX_BATCH_ATHLETES_UPLOAD },
    (_, i) => ({
      clipId: `clip_${i + 1}`,
      athleteId: `ath_${i + 1}`,
      athleteName: `Atleta ${i + 1}`,
      fileName: `squat_${i + 1}.mp4`,
      gdprArt9Consent: true,
    })
  );

  const batch30Res = await client.submitBatchAthleteUpload({
    tier: 'tier3',
    siloPartition: 'silo2_club_bunker',
    clubId: 'CLUB-ELITE-01',
    exerciseId: 'cli_01',
    exerciseName: 'Squat Bunker 4K',
    items: thirtyItems,
  });
  assert.strictEqual(batch30Res.data.items.length, 30);
  assert.ok(batch30Res.data.items.every((item) => item.status === 'completed'));

  const thirtyOneItems: BatchClipInputItem[] = [
    ...thirtyItems,
    {
      clipId: 'clip_31',
      athleteId: 'ath_31',
      athleteName: 'Atleta 31',
      fileName: 'squat_31.mp4',
      gdprArt9Consent: true,
    },
  ];

  await assert.rejects(
    async () =>
      client.submitBatchAthleteUpload({
        tier: 'tier3',
        siloPartition: 'silo2_club_bunker',
        clubId: 'CLUB-ELITE-01',
        exerciseId: 'cli_01',
        exerciseName: 'Squat Bunker 4K',
        items: thirtyOneItems,
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 422 &&
      err.details?.errorCode === ERR_BATCH_LIMIT_EXCEEDED
  );

  // 4. Consenso GDPR Art. 9 per-atleta & Retry singolo item
  const mixedConsentJob = (
    await client.submitBatchAthleteUpload({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      clubId: 'CLUB-ELITE-01',
      exerciseId: 'cli_01',
      exerciseName: 'Squat Bunker 4K',
      items: [
        {
          clipId: 'clip_ok',
          athleteId: 'ath_01',
          athleteName: 'Marco Rossi',
          fileName: 'rossi.mp4',
          gdprArt9Consent: true,
        },
        {
          clipId: 'clip_no_gdpr',
          athleteId: 'ath_02',
          athleteName: 'Luca Bianchi',
          fileName: 'bianchi.mp4',
          gdprArt9Consent: false,
        },
      ],
    })
  ).data;

  const okItem = mixedConsentJob.items.find((i) => i.clipId === 'clip_ok');
  const blockedItem = mixedConsentJob.items.find((i) => i.clipId === 'clip_no_gdpr');
  assert.strictEqual(okItem?.status, 'completed');
  assert.strictEqual(okItem?.progressPct, 100);
  assert.ok(okItem?.aiCorrectionSummary && okItem.aiCorrectionSummary.includes('Marco Rossi'));

  assert.strictEqual(blockedItem?.status, 'consent_blocked');
  assert.strictEqual(blockedItem?.progressPct, 0);
  assert.strictEqual(blockedItem?.aiCorrectionSummary, null);
  assert.ok(blockedItem?.errorMessage?.includes(ERR_GDPR_CONSENT_REQUIRED));

  // Retry senza consenso -> resta consent_blocked con retryCount = 1
  const retriedStillBlocked = (
    await client.retryBatchClipItem({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      job: mixedConsentJob,
      clipId: 'clip_no_gdpr',
    })
  ).data;
  const stillBlockedClip = retriedStillBlocked.items.find((i) => i.clipId === 'clip_no_gdpr');
  assert.strictEqual(stillBlockedClip?.status, 'consent_blocked');
  assert.strictEqual(stillBlockedClip?.retryCount, 1);

  // Retry con consenso GDPR Art. 9 acquisito -> completed + AI summary
  const retriedCompleted = (
    await client.retryBatchClipItem({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      job: retriedStillBlocked,
      clipId: 'clip_no_gdpr',
      gdprArt9ConsentOverride: true,
    })
  ).data;
  const unblockedClip = retriedCompleted.items.find((i) => i.clipId === 'clip_no_gdpr');
  assert.strictEqual(unblockedClip?.status, 'completed');
  assert.strictEqual(unblockedClip?.retryCount, 2);
  assert.ok(unblockedClip?.aiCorrectionSummary?.includes('Luca Bianchi'));

  // Batch offline accodato su SyncQueueService
  const offlineBatch = (
    await client.submitBatchAthleteUpload({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      clubId: 'CLUB-ELITE-01',
      exerciseId: 'cli_01',
      exerciseName: 'Squat Bunker 4K',
      userId: 'staff_01',
      simulateOffline: true,
      items: [
        {
          clipId: 'clip_off_1',
          athleteId: 'ath_01',
          athleteName: 'Marco Rossi',
          fileName: 'rossi_off.mp4',
          gdprArt9Consent: true,
        },
      ],
    })
  ).data;
  assert.strictEqual(offlineBatch.queuedOffline, true);
  assert.strictEqual(offlineBatch.items[0].status, 'queued');
  assert.strictEqual((await syncQueue.getQueueStatus()).pendingCount, 1);

  // 5. Telestrator JSON serialization/deserialization, guardia anti-NaN & 4 strumenti
  const allAnnotations: TelestratorAnnotationItem[] = [
    {
      id: 'ann_line',
      tool: 'line',
      timestampSec: 1.0,
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.6, y: 0.2 },
      ],
      color: '#fbbf24',
      widthPx: 3,
      authorRole: 'sc_coach',
      createdAtIso: '2026-12-11T10:00:00.000Z',
    },
    {
      id: 'ann_arrow',
      tool: 'arrow',
      timestampSec: 1.1,
      points: [
        { x: 0.2, y: 0.3 },
        { x: 0.5, y: 0.5 },
      ],
      color: '#38bdf8',
      widthPx: 3,
      authorRole: 'head_coach',
      createdAtIso: '2026-12-11T10:00:05.000Z',
    },
    {
      id: 'ann_angle',
      tool: 'angle',
      timestampSec: 1.2,
      points: [
        { x: 0.3, y: 0.2 },
        { x: 0.3, y: 0.5 },
        { x: 0.6, y: 0.5 },
      ],
      color: '#22c55e',
      widthPx: 3,
      measuredAngleDeg: 90,
      authorRole: 'physiotherapist',
      createdAtIso: '2026-12-11T10:00:10.000Z',
    },
    {
      id: 'ann_focus',
      tool: 'focus_zone',
      timestampSec: 2.5,
      points: [
        { x: 0.25, y: 0.25 },
        { x: 0.75, y: 0.75 },
      ],
      color: '#ef4444',
      widthPx: 2,
      authorRole: 'team_doctor',
      createdAtIso: '2026-12-11T10:00:15.000Z',
    },
  ];

  const telDoc: TelestratorAnnotationDocument = {
    documentId: 'tel_doc_01',
    exerciseId: 'cli_01',
    streamId: 'cam_front_4k',
    clubId: 'CLUB-ELITE-01',
    siloPartition: 'silo2_club_bunker',
    separateFromVideoFrames: true,
    schemaVersion: TELESTRATOR_SCHEMA_VERSION,
    annotations: allAnnotations,
    updatedAtIso: '2026-12-11T10:01:00.000Z',
  };

  const serializedJson = serializeTelestratorDocument(telDoc);
  const deserializedDoc = deserializeTelestratorDocument(serializedJson);
  assert.strictEqual(deserializedDoc.separateFromVideoFrames, true);
  assert.strictEqual(deserializedDoc.siloPartition, 'silo2_club_bunker');
  assert.strictEqual(deserializedDoc.annotations.length, 4);

  // Guardia anti-NaN / Infinity / fuori [0..1] in serializzazione e deserializzazione
  const nanDoc: TelestratorAnnotationDocument = {
    ...telDoc,
    annotations: [
      {
        ...allAnnotations[0],
        points: [
          { x: Number.NaN, y: 0.2 },
          { x: 0.5, y: 0.5 },
        ],
      },
    ],
  };
  assert.throws(
    () => serializeTelestratorDocument(nanDoc),
    (err: unknown) => isApiGatewayError(err) && err.status === 422
  );

  const outOfRangeDoc: TelestratorAnnotationDocument = {
    ...telDoc,
    annotations: [
      {
        ...allAnnotations[0],
        points: [
          { x: 1.25, y: 0.2 },
          { x: 0.5, y: 0.5 },
        ],
      },
    ],
  };
  assert.throws(
    () => serializeTelestratorDocument(outOfRangeDoc),
    (err: unknown) => isApiGatewayError(err) && err.status === 422
  );

  const corruptedJson = JSON.stringify({
    ...telDoc,
    annotations: [
      {
        ...allAnnotations[0],
        points: [
          { x: null, y: 0.2 },
          { x: 0.5, y: 0.5 },
        ],
      },
    ],
  });
  assert.throws(
    () => deserializeTelestratorDocument(corruptedJson),
    (err: unknown) => isApiGatewayError(err) && err.status === 422
  );

  const nonSeparateJson = JSON.stringify({
    ...telDoc,
    separateFromVideoFrames: false,
  });
  assert.throws(
    () => deserializeTelestratorDocument(nonSeparateJson),
    (err: unknown) => isApiGatewayError(err) && err.status === 422
  );

  // Salvataggio e caricamento Silo 2
  const savedTel = await client.saveTelestratorDocument({
    tier: 'tier3',
    siloPartition: 'silo2_club_bunker',
    document: telDoc,
    userId: 'staff_01',
    simulateOffline: true,
  });
  assert.strictEqual(savedTel.data.queuedOffline, true);
  assert.strictEqual((await syncQueue.getQueueStatus()).pendingCount, 2);

  const loadedTel = await client.loadTelestratorDocument({
    tier: 'tier3',
    siloPartition: 'silo2_club_bunker',
    clubId: 'CLUB-ELITE-01',
    exerciseId: 'cli_01',
    streamId: 'cam_front_4k',
  });
  assert.strictEqual(loadedTel.data.annotations.length, 4);

  // Conversione TelestratorStroke[] per tutti e 4 gli strumenti
  const allStrokes = convertAnnotationsToCanvasStrokes(allAnnotations);
  // line (1) + arrow (2: shaft + head) + angle (1) + focus_zone (1) = 5 strokes
  assert.strictEqual(allStrokes.length, 5);

  const lineStroke = allStrokes.find((s) => s.id === 'ann_line_line');
  assert.ok(lineStroke && lineStroke.closed === false && lineStroke.points.length === 2);

  const arrowShaft = allStrokes.find((s) => s.id === 'ann_arrow_shaft');
  const arrowHead = allStrokes.find((s) => s.id === 'ann_arrow_head');
  assert.ok(arrowShaft && arrowShaft.points.length === 2);
  assert.ok(arrowHead && arrowHead.points.length === 3 && arrowHead.closed === false);

  const angleStroke = allStrokes.find((s) => s.id === 'ann_angle_angle');
  assert.ok(angleStroke && angleStroke.points.length === 3 && angleStroke.closed === false);

  const zoneStroke = allStrokes.find((s) => s.id === 'ann_focus_zone');
  assert.ok(zoneStroke && zoneStroke.points.length === 4 && zoneStroke.closed === true);

  // Filtro per timestamp attivo (t = 1.1s, tolleranza 0.25s -> esclude ann_focus a 2.5s)
  const filteredStrokes = convertAnnotationsToCanvasStrokes(allAnnotations, 1.1, 0.25);
  assert.strictEqual(filteredStrokes.length, 4);
  assert.ok(!filteredStrokes.some((s) => s.id === 'ann_focus_zone'));

  // 6. Rendering SSR Tier 3 sbloccato vs Tier 2 bloccato
  const tier3WorkgroupsHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'head_coach', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(ClubWorkgroupsManager, {
          exerciseId: 'cli_01',
          exerciseName: 'Squat Bunker 4K',
          clubId: 'CLUB-ELITE-01',
        })
      )
    )
  );
  assert.ok(tier3WorkgroupsHtml.includes('Gruppi di lavoro &amp; Condivisione Reparto'));
  assert.ok(tier3WorkgroupsHtml.includes('Crea Nuovo Gruppo di Lavoro per Reparto'));

  const tier3BatchHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'sc_coach', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(BatchMultiAthleteUploader, {
          exerciseId: 'cli_01',
          exerciseName: 'Squat Bunker 4K',
          clubId: 'CLUB-ELITE-01',
        })
      )
    )
  );
  assert.ok(tier3BatchHtml.includes('4 / 30'));
  assert.ok(tier3BatchHtml.includes('Consenso esplicito GDPR Art. 9'));
  // Strict opt-in GDPR Art. 9: nessun checkbox iniziale deve risultare preselezionato
  assert.strictEqual(
    tier3BatchHtml.includes('checked=""'),
    false,
    'Tutti gli slot iniziali devono avere gdprArt9Consent === false'
  );
  // Touch target >= 44px su input file con boxSizing border-box
  assert.ok(tier3BatchHtml.includes('box-sizing:border-box'));
  assert.ok(tier3WorkgroupsHtml.includes('aria-pressed="true"'));

  // Blocco Silo 2 Bunker anche in Tier 3 per ruoli athlete e researcher (blockedRoles)
  const tier3AthleteBlockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'athlete', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(
          React.Fragment,
          null,
          React.createElement(ClubWorkgroupsManager),
          React.createElement(BatchMultiAthleteUploader),
          React.createElement(VectorTelestratorOverlay)
        )
      )
    )
  );
  assert.ok(!tier3AthleteBlockedHtml.includes('Crea Nuovo Gruppo di Lavoro per Reparto'));
  assert.ok(!tier3AthleteBlockedHtml.includes('Consenso esplicito GDPR Art. 9'));
  assert.ok(!tier3AthleteBlockedHtml.includes('Livello vettoriale non distruttivo'));

  const tier3TelestratorHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'match_analyst', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(VectorTelestratorOverlay, {
          exerciseId: 'cli_01',
          exerciseName: 'Squat Bunker 4K',
          clubId: 'CLUB-ELITE-01',
        })
      )
    )
  );
  assert.ok(tier3TelestratorHtml.includes('Strumenti Telestrator Vettoriale'));
  assert.ok(tier3TelestratorHtml.includes('Livello vettoriale non distruttivo'));

  const tier2BlockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier2', defaultRole: 'sc_coach', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(
          React.Fragment,
          null,
          React.createElement(ClubWorkgroupsManager),
          React.createElement(BatchMultiAthleteUploader),
          React.createElement(VectorTelestratorOverlay)
        )
      )
    )
  );
  assert.ok(!tier2BlockedHtml.includes('Crea Nuovo Gruppo di Lavoro per Reparto'));
  assert.ok(!tier2BlockedHtml.includes('Consenso esplicito GDPR Art. 9'));
  assert.ok(!tier2BlockedHtml.includes('Livello vettoriale non distruttivo'));

  console.log(
    'PASS tests/club-collab-telestrator.test.ts (Tier 3/Silo 2, Batch 30 cap + GDPR Art. 9, Workgroups, Vector Telestrator anti-NaN & 4 tools)'
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
