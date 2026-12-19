/**
 * tests/role-based-rag-task029.test.ts
 * Suite di test unitari e SSR per TASK-029 (Cross-Module Baseline Bridge & Private Role-Based RAG — FLOW-4C #16):
 * 1. Codec audio (`audio/mp4` iOS Safari vs `audio/webm` Chromium, fallback `null`), validazione upload & `buildRlsScopedCitation`
 * 2. Gating `RoleBasedRagClient` (`Tier 3`, `silo2_club_bunker`, divieto upload `athlete`) & upload `FormData` Engine 4 (`VECTOR(768)`)
 * 3. `RLS-Before-LLM` & rilevamento conflitti deterministico `club_conflict_rules` (`team_doctor` vs `sc_coach` mascherato)
 * 4. `CrossModuleBaselineBridge` (separazione readiness acuta + `MAD_IQR_SERVER_SIDE`) & `ClubVaultExerciseSaver` (`FLOW-2C`)
 * 5. Rendering SSR di `ConflictAlertBanner` e `RoleBasedRagProxyPanel` (`Tier 3` vs `Tier 2 FeatureGate`), zero emoji e zero `undefined`/`NaN`.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import {
  ConflictAlertBanner,
  RoleBasedRagProxyPanel,
  createClubVaultExerciseSaver,
  createCrossModuleBaselineBridge,
} from '../src/features/analysis/index.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import { HEADER_AUTHORIZATION, HEADER_CLUB_TENANT_ID, HEADER_CONTENT_TYPE, HEADER_SILO_PARTITION } from '../src/services/api/http-engine-adapter.ts';
import {
  AUDIO_MIME_CHROMIUM_WEBM,
  AUDIO_MIME_IOS_MP4,
  ENDPOINT_CLUB_UNIVERSAL_UPLOAD,
  ERR_BASELINE_BRIDGE_ACUTE_SEPARATED,
  ERR_BASELINE_BRIDGE_INVALID_VALUE,
  ERR_BASELINE_BRIDGE_TIER3_ONLY,
  ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN,
  ERR_RAG_ENCLAVE_SILO2_REQUIRED,
  ERR_RAG_ENCLAVE_TIER3_ONLY,
  ERR_RAG_FILE_TOO_LARGE,
  ERR_RAG_UNSUPPORTED_MEDIA_TYPE,
  ERR_VAULT_SAVER_INVALID_PAYLOAD,
  ERR_VAULT_SAVER_ROLE_FORBIDDEN,
  MAX_UNIVERSAL_UPLOAD_BYTES,
  RAG_EMBEDDING_DIMENSIONS,
  RAG_PRIVACY_LEVEL_KMS,
  buildRlsScopedCitation,
  createRoleBasedRagClient,
  resolvePreferredAudioMimeType,
  validateUniversalUploadFile,
} from '../src/services/api/role-based-rag-client.ts';
import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

/**
 * 1. Verifica resolver codec audio iOS/Chromium, validazione file upload e `buildRlsScopedCitation`.
 */
function testAudioCodecValidationAndRlsCitation(): void {
  console.log('[1/5] Testing audio codec resolver, upload validation, and RLS citation masking...');

  const iosMime = resolvePreferredAudioMimeType({
    isIosSafari: true,
    isTypeSupported: (mime) => mime === AUDIO_MIME_IOS_MP4 || mime === AUDIO_MIME_CHROMIUM_WEBM,
  });
  assert.strictEqual(iosMime, AUDIO_MIME_IOS_MP4);

  const chromiumMime = resolvePreferredAudioMimeType({
    isIosSafari: false,
    isTypeSupported: (mime) => mime === AUDIO_MIME_IOS_MP4 || mime === AUDIO_MIME_CHROMIUM_WEBM,
  });
  assert.strictEqual(chromiumMime, AUDIO_MIME_CHROMIUM_WEBM);

  const unsupportedMime = resolvePreferredAudioMimeType({
    isIosSafari: false,
    isTypeSupported: () => false,
  });
  assert.strictEqual(unsupportedMime, null);

  assert.strictEqual(
    validateUniversalUploadFile('referto_dr_rossi.pdf', 'application/pdf', 204800).valid,
    true
  );
  assert.strictEqual(
    validateUniversalUploadFile('nota.m4a', 'audio/mp4', 32000).valid,
    true
  );

  const badMime = validateUniversalUploadFile('malware.exe', 'application/x-msdownload', 1024);
  assert.strictEqual(badMime.valid, false);
  assert.strictEqual(badMime.errorCode, ERR_RAG_UNSUPPORTED_MEDIA_TYPE);

  const tooBig = validateUniversalUploadFile(
    'giant.pdf',
    'application/pdf',
    MAX_UNIVERSAL_UPLOAD_BYTES + 1
  );
  assert.strictEqual(tooBig.valid, false);
  assert.strictEqual(tooBig.errorCode, ERR_RAG_FILE_TOO_LARGE);

  const rawCitation = {
    documentId: 'doc_test_01',
    sourceName: 'Referto Ortopedico Riservato',
    clinicianLabel: 'Dr. Bianchi',
    date: '2026-12-10',
  };
  const docCitation = buildRlsScopedCitation(rawCitation, 'team_doctor', true);
  assert.strictEqual(docCitation.isAnonymized, false);
  assert.strictEqual(docCitation.sourceName, 'Referto Ortopedico Riservato');

  const coachCitation = buildRlsScopedCitation(rawCitation, 'sc_coach', false);
  assert.strictEqual(coachCitation.isAnonymized, true);
  assert.strictEqual(coachCitation.sourceName, 'Referto clinico interno protetto');
}

/**
 * 2. Verifica gating Tier 3 / Silo 2 / ruolo uploader e invio multipart FormData verso Engine 4.
 */
async function testClientGatingAndCloudUpload(): Promise<void> {
  console.log('[2/5] Testing RoleBasedRagClient gating and Engine 4 FormData upload...');

  const localClient = createRoleBasedRagClient({ cloudEnabled: false });

  await assert.rejects(
    async () =>
      localClient.uploadDocument({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'clb_01',
        uploaderRole: 'team_doctor',
        documentType: 'MEDICAL_REPORT',
        confidentialityLevel: 'RESTRICTED_MEDICAL',
        fileName: 'referto.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 12000,
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_RAG_ENCLAVE_TIER3_ONLY
  );

  await assert.rejects(
    async () =>
      localClient.uploadDocument({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO1_PRO,
        clubId: 'clb_01',
        uploaderRole: 'team_doctor',
        documentType: 'MEDICAL_REPORT',
        confidentialityLevel: 'RESTRICTED_MEDICAL',
        fileName: 'referto.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 12000,
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_RAG_ENCLAVE_SILO2_REQUIRED
  );

  await assert.rejects(
    async () =>
      localClient.uploadDocument({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'clb_01',
        uploaderRole: 'athlete',
        documentType: 'VOICE_NOTE',
        confidentialityLevel: 'ATHLETE_VISIBLE',
        fileName: 'nota.webm',
        mimeType: 'audio/webm',
        sizeBytes: 8000,
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN
  );

  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  const mockCloudClient = createRoleBasedRagClient({
    cloudEnabled: true,
    baseUrl: 'https://gateway.t7.example',
    getAuthToken: () => 'jwt_club_kms_secret',
    getClubTenantId: () => 'clb_real_99',
    fetchImpl: async (input: string, init?: RequestInit): Promise<Response> => {
      capturedUrl = input;
      capturedInit = init;
      return new Response(
        JSON.stringify({
          status: 'success',
          documentId: 'doc_rag_cloud_99',
          privacyLevel: RAG_PRIVACY_LEVEL_KMS,
          chunksCreated: 14,
          embeddingDimensions: RAG_EMBEDDING_DIMENSIONS,
          roleAccessGranted: ['team_doctor'],
          conflictRulesExtracted: [],
          processingEngine: 'ENGINE_4_SERVER_SIDE',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  const uploadRes = await mockCloudClient.uploadDocument({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'clb_real_99',
    uploaderRole: 'team_doctor',
    documentType: 'MEDICAL_REPORT',
    confidentialityLevel: 'RESTRICTED_MEDICAL',
    fileName: 'referto_ecografia.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 42000,
  });

  assert.strictEqual(capturedUrl, `https://gateway.t7.example${ENDPOINT_CLUB_UNIVERSAL_UPLOAD}`);
  assert.ok(capturedInit?.body instanceof FormData);
  const headers = capturedInit?.headers as Record<string, string>;
  assert.strictEqual(headers[HEADER_SILO_PARTITION], SILO2_CLUB_BUNKER);
  assert.strictEqual(headers[HEADER_CLUB_TENANT_ID], 'clb_real_99');
  assert.strictEqual(headers[HEADER_AUTHORIZATION], 'Bearer jwt_club_kms_secret');
  assert.strictEqual(headers[HEADER_CONTENT_TYPE], undefined);
  assert.strictEqual(uploadRes.data.embeddingDimensions, 768);
  assert.strictEqual(uploadRes.data.chunksCreated, 14);
}

/**
 * 3. Verifica RLS-Before-LLM e rilevamento deterministico conflitti scheda/referto.
 */
async function testRlsBeforeLlmAndConflictRules(): Promise<void> {
  console.log('[3/5] Testing RLS-Before-LLM masking and deterministic club_conflict_rules...');

  const client = createRoleBasedRagClient({ cloudEnabled: false });

  const doctorRes = await client.verifyWorkoutPlan({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_ELITE_01',
    athleteId: 'ath_10',
    userRole: 'team_doctor',
    hasClinicalLicense: true,
    exerciseName: 'Back Squat Eccentrico',
    proposedEccentricLoadKg: 140,
  });

  assert.strictEqual(doctorRes.data.status, 'conflict_detected');
  assert.strictEqual(doctorRes.data.rlsEnforced, true);
  assert.strictEqual(doctorRes.data.isRoleMasked, false);
  assert.ok(doctorRes.data.conflictAlert);
  assert.strictEqual(doctorRes.data.conflictAlert.hasConflict, true);
  assert.strictEqual(doctorRes.data.conflictAlert.severity, 'HIGH');
  assert.strictEqual(doctorRes.data.conflictAlert.validatedByClinician, true);
  assert.strictEqual(doctorRes.data.conflictAlert.sourceCitation.isAnonymized, false);
  assert.ok(
    typeof doctorRes.data.conflictAlert.restrictedClinicalDetail === 'string' &&
      doctorRes.data.conflictAlert.restrictedClinicalDetail.includes('Tendinopatia rotulea')
  );

  const coachRes = await client.queryAndVerify({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_ELITE_01',
    athleteId: 'ath_10',
    userRole: 'sc_coach',
    hasClinicalLicense: false,
    query: 'Verifica squat eccentrico a 140 kg',
    proposedExerciseName: 'Back Squat Eccentrico',
    proposedEccentricLoadKg: 140,
    enableCoachStyleCloning: true,
    targetLanguage: 'it',
  });

  assert.strictEqual(coachRes.data.status, 'conflict_detected');
  assert.strictEqual(coachRes.data.rlsEnforced, true);
  assert.strictEqual(coachRes.data.isRoleMasked, true);
  assert.strictEqual(coachRes.data.coachStyleToneApplied, true);
  assert.ok(coachRes.data.conflictAlert);
  assert.strictEqual(coachRes.data.conflictAlert.restrictedClinicalDetail, undefined);
  assert.strictEqual(coachRes.data.conflictAlert.isRoleMasked, true);
  assert.strictEqual(coachRes.data.conflictAlert.sourceCitation.isAnonymized, true);
  assert.strictEqual(
    coachRes.data.conflictAlert.sourceCitation.sourceName,
    'Referto clinico interno protetto'
  );

  const safeRes = await client.verifyWorkoutPlan({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_ELITE_01',
    athleteId: 'ath_10',
    userRole: 'sc_coach',
    hasClinicalLicense: false,
    exerciseName: 'Back Squat Eccentrico',
    proposedEccentricLoadKg: 100,
  });

  assert.strictEqual(safeRes.data.status, 'validated');
  assert.strictEqual(safeRes.data.conflictAlert, null);
}

/**
 * 4. Verifica CrossModuleBaselineBridge (separazione readiness acuta) & ClubVaultExerciseSaver (#14).
 */
async function testCrossModuleBridgeAndVaultSaver(): Promise<void> {
  console.log('[4/5] Testing CrossModuleBaselineBridge and ClubVaultExerciseSaver...');

  const client = createRoleBasedRagClient({ cloudEnabled: false });
  const bridge = createCrossModuleBaselineBridge(client);
  const vaultSaver = createClubVaultExerciseSaver(client);

  await assert.rejects(
    async () =>
      bridge.syncSeasonalBaseline({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'CLUB_ELITE_01',
        athleteId: 'ath_10',
        userRole: 'sc_coach',
        metricKey: 'vbt_mean_velocity_mps',
        metricValue: 0.85,
        unit: 'm/s',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_BASELINE_BRIDGE_TIER3_ONLY
  );

  await assert.rejects(
    async () =>
      bridge.syncSeasonalBaseline({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'CLUB_ELITE_01',
        athleteId: 'ath_10',
        userRole: 'sc_coach',
        scope: 'ACUTE_READINESS',
        metricKey: 'hrv_ln_rmssd',
        metricValue: 3.9,
        unit: 'ln(ms)',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_BASELINE_BRIDGE_ACUTE_SEPARATED
  );

  await assert.rejects(
    async () =>
      bridge.syncSeasonalBaseline({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'CLUB_ELITE_01',
        athleteId: 'ath_10',
        userRole: 'sc_coach',
        scope: 'SEASONAL_BASELINE',
        metricKey: 'vbt_mean_velocity_mps',
        metricValue: Number.NaN,
        unit: 'm/s',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_BASELINE_BRIDGE_INVALID_VALUE
  );

  const synced = await bridge.syncSeasonalBaseline({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_ELITE_01',
    athleteId: 'ath_10',
    userRole: 'sc_coach',
    scope: 'SEASONAL_BASELINE',
    metricKey: 'vbt_mean_velocity_mps',
    metricValue: 0.865,
    unit: 'm/s',
  });
  assert.strictEqual(synced.data.status, 'accepted');
  assert.strictEqual(synced.data.outlierFilterMode, 'MAD_IQR_SERVER_SIDE');
  assert.deepStrictEqual(synced.data.propagatedModules, ['programming', 'readiness']);

  await assert.rejects(
    async () =>
      vaultSaver.saveClipToVault({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'CLUB_ELITE_01',
        athleteId: 'ath_10',
        userRole: 'athlete',
        title: 'Squat Clip',
        videoUri: 'silo2://vault/clip.mp4',
        corrections: [],
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_VAULT_SAVER_ROLE_FORBIDDEN
  );

  await assert.rejects(
    async () =>
      vaultSaver.saveClipToVault({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: 'CLUB_ELITE_01',
        athleteId: 'ath_10',
        userRole: 'sc_coach',
        title: '   ',
        videoUri: 'silo2://vault/clip.mp4',
        corrections: [],
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_VAULT_SAVER_INVALID_PAYLOAD
  );

  const vaultSaved = await vaultSaver.saveClipToVault({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_ELITE_01',
    athleteId: 'ath_10',
    userRole: 'sc_coach',
    title: 'Squat Monopodalico AI',
    videoUri: 'silo2://vault/clip_10.mp4',
    corrections: [
      { timestampSec: -2, jointLabel: 'Ginocchio', note: 'Controllare valgo in discesa' },
    ],
  });
  assert.strictEqual(vaultSaved.data.status, 'saved');
  assert.strictEqual(vaultSaved.data.catalogModule, 'FLOW_2C_CATALOG');
  assert.ok(vaultSaved.data.watermarkToken.startsWith('T7-KMS-WM-'));
}

/**
 * 5. Verifica rendering SSR per `ConflictAlertBanner` e `RoleBasedRagProxyPanel` (Tier 3 vs Tier 2 FeatureGate).
 */
async function testSsrComponentsAndRoleMasking(): Promise<void> {
  console.log('[5/5] Testing SSR rendering of ConflictAlertBanner and RoleBasedRagProxyPanel...');

  const client = createRoleBasedRagClient({ cloudEnabled: false });
  const docCheck = await client.verifyWorkoutPlan({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_ELITE_01',
    athleteId: 'ath_10',
    userRole: 'team_doctor',
    hasClinicalLicense: true,
    exerciseName: 'Squat Eccentrico',
    proposedEccentricLoadKg: 140,
  });

  const doctorHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_ELITE,
        defaultRole: 'team_doctor',
        defaultClinicalLicense: true,
        persistState: false,
      },
      React.createElement(ConflictAlertBanner, {
        conflict: docCheck.data.conflictAlert,
        athleteName: 'Giocatore 10',
        roleOverride: 'team_doctor',
        hasClinicalLicenseOverride: true,
      })
    )
  );
  assert.ok(doctorHtml.includes('conflict-alert-banner-root'));
  assert.ok(doctorHtml.includes('Tendinopatia rotulea sinistra'));
  assert.ok(doctorHtml.includes('Dettagli regola di sicurezza e fonte interna'));

  const coachCheck = await client.verifyWorkoutPlan({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_ELITE_01',
    athleteId: 'ath_10',
    userRole: 'sc_coach',
    hasClinicalLicense: false,
    exerciseName: 'Squat Eccentrico',
    proposedEccentricLoadKg: 140,
  });

  const coachHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_ELITE,
        defaultRole: 'sc_coach',
        defaultClinicalLicense: false,
        persistState: false,
      },
      React.createElement(ConflictAlertBanner, {
        conflict: coachCheck.data.conflictAlert,
        athleteName: 'Giocatore 10',
        roleOverride: 'sc_coach',
        hasClinicalLicenseOverride: false,
      })
    )
  );
  assert.ok(coachHtml.includes('Citazione anonimizzata Art. 348 c.p.'));
  assert.strictEqual(coachHtml.includes('Tendinopatia rotulea'), false);

  const tier3PanelHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_ELITE,
        defaultRole: 'sc_coach',
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(RoleBasedRagProxyPanel)
      )
    )
  );
  assert.ok(tier3PanelHtml.includes('role-based-rag-proxy-root'));
  assert.ok(tier3PanelHtml.includes('Documenti riservati e controllo conflitti'));
  assert.ok(tier3PanelHtml.includes('Interrogazione archivio e controllo conflitti scheda/referto'));
  assert.strictEqual(EMOJI_PATTERN.test(tier3PanelHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(tier3PanelHtml), false);

  const tier2PanelHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(RoleBasedRagProxyPanel)
      )
    )
  );
  assert.ok(tier2PanelHtml.includes('Piano Elite'));
  assert.strictEqual(tier2PanelHtml.includes('role-based-rag-proxy-root'), false);
}

async function main(): Promise<void> {
  console.log('=== RUNNING TASK-029 ROLE-BASED RAG & BRIDGE TEST SUITE ===');
  testAudioCodecValidationAndRlsCitation();
  await testClientGatingAndCloudUpload();
  await testRlsBeforeLlmAndConflictRules();
  await testCrossModuleBridgeAndVaultSaver();
  await testSsrComponentsAndRoleMasking();
  console.log('ALL TASK-029 ROLE-BASED RAG & BRIDGE TESTS PASSED.');
}

main().catch((err: unknown) => {
  console.error('TASK-029 TEST SUITE FAILED:', err);
  process.exit(1);
});
