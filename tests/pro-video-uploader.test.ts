/**
 * tests/pro-video-uploader.test.ts
 * Suite di test unitari ed SSR per TASK-018 (Pro Custom Video Uploader, Trimmer & AI Coach Biomechanics):
 * - Validazione 1080p (.mp4, .mov, .webm), 30/60fps ideal (mai exact), mp4-muxer vs Cloud Run FFmpeg
 * - Finestra trimming millimetrico [startMs, endMs] su VideoTimelineCanvas
 * - AI Coach 70% server-side con grounding deterministico 322 paper e blocco RAG vettoriale (HTTP 403)
 * - Condivisione esclusiva 1:1 su Silo 1 Pro, blocco broadcast multi-atleta (HTTP 403) e GDPR Art. 9 (HTTP 422)
 * - Toggle "Video 1080p Reale vs Modello 3D" su ExerciseBiomechanicsModal e gating Tier 1/2
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MAX_PRO_VIDEO_RES,
  CLIENT_MUXER_MAX_BYTES,
  PRO_VIDEO_ERROR_BROADCAST_FORBIDDEN,
  PRO_VIDEO_ERROR_GDPR_CONSENT_REQUIRED,
  PRO_VIDEO_ERROR_RAG_FORBIDDEN_TIER2,
  PRO_VIDEO_ERROR_RESOLUTION_EXCEEDED,
  PRO_VIDEO_ERROR_UNSUPPORTED_FORMAT,
  buildIdealCaptureConstraints,
  validateProVideoFile,
  groundPapersDeterministically,
  proVideoClient,
  isApiGatewayError,
} from '../src/services/api';
import { clampTrimWindow, VideoEditorTrimmer } from '../src/features/catalog/VideoEditorTrimmer';
import { AiCoachRationaleCard } from '../src/features/catalog/AiCoachRationaleCard';
import { OneToOneShareModal } from '../src/features/catalog/OneToOneShareModal';
import { ProVideoUploader } from '../src/features/catalog/ProVideoUploader';
import { ExerciseBiomechanicsModal } from '../src/features/catalog/ExerciseBiomechanicsModal';
import { getAllExercises } from '../src/data/exercises/index';
import type { Exercise } from '../src/types/exercise';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider, DEMO_ATHLETES } from '../src/context/AthleteContext';
import { isProVideoCatalogHash } from '../src/App';

async function main(): Promise<void> {
  // 1. Validazione 1080p, formati ammessi, fps ideal e strategia transcoding
  assert.strictEqual(MAX_PRO_VIDEO_RES, '1080p');

  const constraints = buildIdealCaptureConstraints(60);
  assert.strictEqual(constraints.video.frameRate.ideal, 60);
  assert.strictEqual('exact' in constraints.video.frameRate, false, 'Vietato usare exact: 60 su iOS/mobile');

  const smallMp4 = validateProVideoFile({
    fileName: 'squat_pro.mp4',
    mimeType: 'video/mp4',
    widthPx: 1920,
    heightPx: 1080,
    sizeBytes: 18 * 1024 * 1024,
  });
  assert.strictEqual(smallMp4.valid, true);
  assert.strictEqual(smallMp4.resolution, '1080p');
  assert.strictEqual(smallMp4.transcodingStrategy, 'client-mp4-muxer');

  const largeMov = validateProVideoFile({
    fileName: 'stacco_high.mov',
    mimeType: 'video/quicktime',
    widthPx: 1920,
    heightPx: 1080,
    sizeBytes: CLIENT_MUXER_MAX_BYTES + 1024,
  });
  assert.strictEqual(largeMov.valid, true);
  assert.strictEqual(largeMov.transcodingStrategy, 'cloud-run-ffmpeg-fallback');

  const webmOk = validateProVideoFile({
    fileName: 'lunge.webm',
    mimeType: 'video/webm',
    widthPx: 1280,
    heightPx: 720,
    sizeBytes: 12 * 1024 * 1024,
  });
  assert.strictEqual(webmOk.valid, true);

  const unsupportedAvi = validateProVideoFile({
    fileName: 'legacy.avi',
    mimeType: 'video/x-msvideo',
    widthPx: 1920,
    heightPx: 1080,
    sizeBytes: 5 * 1024 * 1024,
  });
  assert.strictEqual(unsupportedAvi.valid, false);
  assert.strictEqual(unsupportedAvi.errorCode, PRO_VIDEO_ERROR_UNSUPPORTED_FORMAT);

  const over4k = validateProVideoFile({
    fileName: 'ultra4k.mp4',
    mimeType: 'video/mp4',
    widthPx: 3840,
    heightPx: 2160,
    sizeBytes: 25 * 1024 * 1024,
  });
  assert.strictEqual(over4k.valid, false);
  assert.strictEqual(over4k.errorCode, PRO_VIDEO_ERROR_RESOLUTION_EXCEEDED);

  // 2. Verifica clamping trimming millimetrico [startMs, endMs]
  const clamped = clampTrimWindow(-50, 999999, 10000);
  assert.strictEqual(clamped.startMs, 0);
  assert.strictEqual(clamped.endMs, 10000);
  assert.strictEqual(clamped.clipDurationMs, 10000);

  const inverted = clampTrimWindow(5000, 4800, 10000);
  assert.strictEqual(inverted.startMs, 5000);
  assert.ok(inverted.endMs >= 5100);
  assert.ok(inverted.clipDurationMs >= 100);

  // 3. Verifica AI Coach 70% deterministico (NO RAG vettoriale in Tier 2)
  const grounded = groundPapersDeterministically('Back Squat', 'Quadricipiti', 'Forza', 3);
  assert.strictEqual(grounded.length, 3);

  const aiResp = await proVideoClient.generateAiCoachRationale({
    tier: 'tier2',
    exerciseName: 'Squat Eccentrico Pro',
    primaryMuscle: 'Quadricipiti',
    quality: 'Forza',
    coachManualStrengths: 'Ottimo controllo ginocchio',
    coachManualWeaknesses: 'Leggera chiusura talloni',
    useVectorRag: false,
  });
  assert.strictEqual(aiResp.data.draftRatio, 0.7);
  assert.strictEqual(aiResp.data.vectorRagUsed, false);
  assert.strictEqual(aiResp.data.siloPartition, 'silo1_pro');
  assert.ok(aiResp.data.citations.length >= 1);
  assert.strictEqual(aiResp.data.diffEntries.length, 3);

  await assert.rejects(
    async () =>
      proVideoClient.generateAiCoachRationale({
        tier: 'tier2',
        exerciseName: 'Squat Eccentrico Pro',
        primaryMuscle: 'Quadricipiti',
        quality: 'Forza',
        coachManualStrengths: '',
        coachManualWeaknesses: '',
        useVectorRag: true,
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === PRO_VIDEO_ERROR_RAG_FORBIDDEN_TIER2
  );

  // 4. Verifica condivisione rigorosa 1:1 Silo 1 Pro vs blocco broadcast (HTTP 403) & GDPR Art. 9 (HTTP 422)
  const shareOk = await proVideoClient.shareVideoOneToOne({
    tier: 'tier2',
    siloPartition: 'silo1_pro',
    exerciseId: 'pro_sq_01',
    exerciseName: 'Squat 1080p Pro',
    recipientAthleteIds: ['ath_01'],
    gdprArt9ConsentAccepted: true,
  });
  assert.strictEqual(shareOk.data.assignedAthleteId, 'ath_01');
  assert.strictEqual(shareOk.data.siloPartition, 'silo1_pro');
  assert.strictEqual(shareOk.data.gdprArt9ConsentAccepted, true);
  assert.ok(shareOk.data.auditHashSha256.length >= 16);

  await assert.rejects(
    async () =>
      proVideoClient.shareVideoOneToOne({
        tier: 'tier2',
        siloPartition: 'silo1_pro',
        exerciseId: 'pro_sq_01',
        exerciseName: 'Squat 1080p Pro',
        recipientAthleteIds: ['ath_01', 'ath_02'],
        gdprArt9ConsentAccepted: true,
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === PRO_VIDEO_ERROR_BROADCAST_FORBIDDEN
  );

  await assert.rejects(
    async () =>
      proVideoClient.shareVideoOneToOne({
        tier: 'tier2',
        siloPartition: 'silo1_pro',
        exerciseId: 'pro_sq_01',
        exerciseName: 'Squat 1080p Pro',
        recipientAthleteIds: ['ath_01'],
        gdprArt9ConsentAccepted: false,
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 422 &&
      err.details?.errorCode === PRO_VIDEO_ERROR_GDPR_CONSENT_REQUIRED
  );

  // 5. Rendering SSR componenti e gating Tier 1 vs Tier 2
  const trimmerHtml = renderToStaticMarkup(
    React.createElement(VideoEditorTrimmer, {
      src: '/models/pro/demo.mp4',
      durationMs: 12000,
      fps: 60,
      trimStartMs: 500,
      trimEndMs: 6500,
      onTrimChange: () => {},
    })
  );
  assert.ok(trimmerHtml.includes('Trimming Millimetrico'));
  assert.ok(trimmerHtml.includes('6.00 s'));

  const aiCardHtml = renderToStaticMarkup(
    React.createElement(AiCoachRationaleCard, {
      exerciseName: 'Squat Pro',
      primaryMuscle: 'Quadricipiti',
      quality: 'Forza',
    })
  );
  assert.ok(aiCardHtml.includes('Fonti Peer-Reviewed'));
  assert.ok(aiCardHtml.includes('Genera Bozza AI Coach (70%)'));

  const shareModalHtml = renderToStaticMarkup(
    React.createElement(OneToOneShareModal, {
      isOpen: true,
      onClose: () => {},
      exerciseId: 'pro_sq_01',
      exerciseName: 'Squat 1080p Pro',
      athletes: DEMO_ATHLETES,
    })
  );
  assert.ok(shareModalHtml.includes('Condivisione privata 1:1'));
  assert.ok(shareModalHtml.includes('GDPR Art. 9'));

  const tier2StudioHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier2', defaultRole: 'sc_coach', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(ProVideoUploader)
      )
    )
  );
  assert.ok(tier2StudioHtml.includes('Studio Video Pro &amp; Analisi Tecnica'));
  assert.ok(tier2StudioHtml.includes('Assegna 1:1 a Singolo Atleta'));

  const tier1BlockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false, enforceSingleAthlete: true },
        React.createElement(ProVideoUploader)
      )
    )
  );
  assert.ok(!tier1BlockedHtml.includes('Assegna 1:1 a Singolo Atleta'), 'Tier 1 non deve accedere allo Studio Video Pro');

  // 6. Toggle "Video 1080p Reale vs Modello 3D" in ExerciseBiomechanicsModal
  const baseExercise = getAllExercises()[0];
  const customProExercise: Exercise = {
    ...baseExercise,
    id: 'custom_pro_video_01',
    name: 'Squat 1080p Custom Pro',
    baseExerciseId: baseExercise.id,
    customVideo: {
      videoUrl: '/models/pro/squat_1080p.mp4',
      fileName: 'squat_1080p.mp4',
      mimeType: 'video/mp4',
      resolution: '1080p',
      widthPx: 1920,
      heightPx: 1080,
      fps: 60,
      durationMs: 12000,
      trimStartMs: 0,
      trimEndMs: 12000,
      sizeBytes: 18 * 1024 * 1024,
      transcodingStrategy: 'client-mp4-muxer',
      assignedAthleteId: 'ath_01',
      siloPartition: 'silo1_pro',
      gdprArt9ConsentAccepted: true,
    },
  };

  const modalVideoToggleHtml = renderToStaticMarkup(
    React.createElement(ExerciseBiomechanicsModal, {
      exercise: customProExercise,
      isOpen: true,
      onClose: () => {},
      initialTab: 'viewer3d',
    })
  );
  assert.ok(modalVideoToggleHtml.includes('Video 1080p Reale'));
  assert.ok(modalVideoToggleHtml.includes('Modello 3D'));
  assert.ok(modalVideoToggleHtml.includes(baseExercise.name));

  // 7. Verifica helper hash routing App.tsx
  assert.strictEqual(isProVideoCatalogHash('#catalog-pro-video'), true);
  assert.strictEqual(isProVideoCatalogHash('#pro-video-uploader'), true);
  assert.strictEqual(isProVideoCatalogHash('#catalog'), false);

  console.log('PASS tests/pro-video-uploader.test.ts (1080p, trimmer, AI Coach 70% no-RAG, 1:1 Silo 1 Pro)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
