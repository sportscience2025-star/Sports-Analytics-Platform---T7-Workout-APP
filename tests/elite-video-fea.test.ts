/**
 * tests/elite-video-fea.test.ts
 * Suite di test unitari ed SSR per TASK-019 (Elite Multi-Camera 4K & FEA Muscle Stress Suite):
 * - Policy multi-camera: 4K HLS-DRM desktop (max 4) vs max 2 stream proxy 1080p su mobile/tablet
 * - Sincronizzazione frame-offset [-5000, +5000] ms senza NaN o valori negativi
 * - Mappa stress muscolare FEA pre-calcolata lato server (N / MPa) con isolamento Silo 2 e Tier 3
 * - Workflow doppia firma congiunta FIDO2 (Medico Sociale + Head S&C) su account distinti per Secret Vault
 * - Rendering SSR per DynamicWatermarkOverlay, MultiCamera4KPlayer, FeaStressVisualizer3D,
 *   DualSignApprovalWorkflow ed EliteVideoFeaSuiteView (Tier 3 sbloccato vs Tier 1/2 bloccato)
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MAX_SIMULTANEOUS_STREAMS_MOBILE,
  MAX_SIMULTANEOUS_STREAMS_DESKTOP,
  ELITE_VIDEO_ERROR_TIER3_ONLY,
  ELITE_VIDEO_ERROR_SILO2_REQUIRED,
  ELITE_VIDEO_ERROR_SAME_SIGNER,
  ELITE_VIDEO_ERROR_INVALID_SIGNER_ROLE,
  ELITE_VIDEO_ERROR_FIDO2_REQUIRED,
  FEA_STRESS_UNIT_NEWTON,
  FEA_STRESS_UNIT_MPA,
  resolveStreamPlaybackPolicy,
  computeSyncedFrameTimestampMs,
  buildDemoServerPrecomputedFeaPayload,
  createInitialVaultDualSignRecord,
  eliteVideoFeaClient,
  isApiGatewayError,
} from '../src/services/api';
import { DynamicWatermarkOverlay } from '../src/features/catalog/DynamicWatermarkOverlay';
import { MultiCamera4KPlayer } from '../src/features/catalog/MultiCamera4KPlayer';
import { FeaStressVisualizer3D } from '../src/features/catalog/FeaStressVisualizer3D';
import {
  DualSignApprovalWorkflow,
  isOrthopedicRehabRole,
} from '../src/features/catalog/DualSignApprovalWorkflow';
import {
  EliteVideoFeaSuiteView,
  DEFAULT_ELITE_STREAMS,
} from '../src/features/catalog/EliteVideoFeaSuiteView';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { isEliteVideoCatalogHash } from '../src/App';

async function main(): Promise<void> {
  // 1. Policy multi-camera 4K HLS desktop vs max 2 stream proxy 1080p mobile
  const mobilePolicy = resolveStreamPlaybackPolicy(4, true);
  assert.strictEqual(mobilePolicy.maxActiveStreams, MAX_SIMULTANEOUS_STREAMS_MOBILE);
  assert.strictEqual(mobilePolicy.activeStreamCount, 2);
  assert.strictEqual(mobilePolicy.resolutionLabel, '1080p');

  const desktopPolicy = resolveStreamPlaybackPolicy(3, false);
  assert.strictEqual(desktopPolicy.maxActiveStreams, MAX_SIMULTANEOUS_STREAMS_DESKTOP);
  assert.strictEqual(desktopPolicy.activeStreamCount, 3);
  assert.strictEqual(desktopPolicy.resolutionLabel, '4K');

  // 2. Sincronizzazione offset temporale sub-frame
  assert.strictEqual(computeSyncedFrameTimestampMs(1200, -300), 900);
  assert.strictEqual(computeSyncedFrameTimestampMs(100, -9000), 0);
  assert.strictEqual(computeSyncedFrameTimestampMs(1000, 999999), 6000);
  assert.strictEqual(computeSyncedFrameTimestampMs(Number.NaN, 50), 50);

  // 3. Mappa stress FEA server-side Silo 2 (N / MPa) e blocco Tier < 3
  const feaResp = await eliteVideoFeaClient.fetchPrecomputedFeaStressMap({
    tier: 'tier3',
    siloPartition: 'silo2_club_bunker',
    exerciseId: 'cli_01',
  });
  assert.strictEqual(feaResp.data.computedServerSide, true);
  assert.strictEqual(feaResp.data.siloPartition, 'silo2_club_bunker');
  assert.ok(feaResp.data.samples.length >= 4);
  assert.ok(feaResp.data.samples.every((s) => s.peakForceN > 0 && s.peakStressMpa > 0));

  await assert.rejects(
    async () =>
      eliteVideoFeaClient.fetchPrecomputedFeaStressMap({
        tier: 'tier2',
        siloPartition: 'silo2_club_bunker',
        exerciseId: 'cli_01',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ELITE_VIDEO_ERROR_TIER3_ONLY
  );

  await assert.rejects(
    async () =>
      eliteVideoFeaClient.fetchPrecomputedFeaStressMap({
        tier: 'tier3',
        siloPartition: 'silo1_pro',
        exerciseId: 'cli_01',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ELITE_VIDEO_ERROR_SILO2_REQUIRED
  );

  // 4. Workflow Doppia Firma FIDO2 Secret Vault (Medico Sociale + Head S&C su account distinti)
  const initialVault = createInitialVaultDualSignRecord('cli_01', 'Squat Bunker 4K');
  assert.strictEqual(initialVault.status, 'locked_pending_signatures');
  assert.strictEqual(initialVault.wormLocked, false);

  // Assenza token FIDO2 -> HTTP 422
  await assert.rejects(
    async () =>
      eliteVideoFeaClient.signSecretVaultExercise({
        tier: 'tier3',
        siloPartition: 'silo2_club_bunker',
        currentRecord: initialVault,
        slot: 'team_doctor',
        signerAccountId: 'acc_doc_01',
        signerName: 'Dr. Luca Verdi',
        signerRole: 'team_doctor',
        signerHasClinicalLicense: true,
        fido2AssertionToken: '   ',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 422 &&
      err.details?.errorCode === ELITE_VIDEO_ERROR_FIDO2_REQUIRED
  );

  // Medico privo di licenza clinica -> HTTP 403
  await assert.rejects(
    async () =>
      eliteVideoFeaClient.signSecretVaultExercise({
        tier: 'tier3',
        siloPartition: 'silo2_club_bunker',
        currentRecord: initialVault,
        slot: 'team_doctor',
        signerAccountId: 'acc_doc_01',
        signerName: 'Dr. Senza Licenza',
        signerRole: 'team_doctor',
        signerHasClinicalLicense: false,
        fido2AssertionToken: 'fido2-token-doc',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ELITE_VIDEO_ERROR_INVALID_SIGNER_ROLE
  );

  // Firma Slot 1 Medico Sociale -> partially_signed (Secret Vault ancora chiuso)
  const afterDoc = (
    await eliteVideoFeaClient.signSecretVaultExercise({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      currentRecord: initialVault,
      slot: 'team_doctor',
      signerAccountId: 'acc_doc_01',
      signerName: 'Dr. Luca Verdi',
      signerRole: 'team_doctor',
      signerHasClinicalLicense: true,
      fido2AssertionToken: 'fido2-token-doc-01',
    })
  ).data;
  assert.strictEqual(afterDoc.status, 'partially_signed');
  assert.strictEqual(afterDoc.wormLocked, false);
  assert.ok(afterDoc.doctorSignature);

  // Stesso account prova a firmare anche Slot 2 -> bloccato HTTP 403
  await assert.rejects(
    async () =>
      eliteVideoFeaClient.signSecretVaultExercise({
        tier: 'tier3',
        siloPartition: 'silo2_club_bunker',
        currentRecord: afterDoc,
        slot: 'head_sc',
        signerAccountId: 'acc_doc_01',
        signerName: 'Dr. Luca Verdi',
        signerRole: 'sc_coach',
        signerHasClinicalLicense: false,
        fido2AssertionToken: 'fido2-token-coach-same',
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ELITE_VIDEO_ERROR_SAME_SIGNER
  );

  // Secondo account distinto Head S&C firma Slot 2 -> Secret Vault sbloccato KMS + WORM
  const unlockedVault = (
    await eliteVideoFeaClient.signSecretVaultExercise({
      tier: 'tier3',
      siloPartition: 'silo2_club_bunker',
      currentRecord: afterDoc,
      slot: 'head_sc',
      signerAccountId: 'acc_sc_02',
      signerName: 'Coach Marco Neri',
      signerRole: 'sc_coach',
      signerHasClinicalLicense: false,
      fido2AssertionToken: 'fido2-token-sc-02',
    })
  ).data;
  assert.strictEqual(unlockedVault.status, 'unlocked_in_secret_vault');
  assert.strictEqual(unlockedVault.wormLocked, true);
  assert.ok(unlockedVault.coachSignature);
  assert.ok(unlockedVault.auditHashSha256.length >= 16);

  // 5. Rendering SSR componenti
  const watermarkHtml = renderToStaticMarkup(
    React.createElement(DynamicWatermarkOverlay, {
      userId: 'usr_elite_99',
      clubId: 'CLUB-MIL-01',
      timestampIso: '2026-12-09T21:30:00Z',
      forensicDrmToken: 'DRM-TOK-01',
    })
  );
  assert.ok(watermarkHtml.includes('usr_elite_99 | CLUB-MIL-01 | 2026-12-09T21:30:00Z'));
  assert.ok(watermarkHtml.includes('HLS-DRM: DRM-TOK-01'));

  const mobilePlayerHtml = renderToStaticMarkup(
    React.createElement(MultiCamera4KPlayer, {
      streams: DEFAULT_ELITE_STREAMS,
      userId: 'usr_elite_99',
      clubId: 'CLUB-MIL-01',
      isMobileOrTablet: true,
    })
  );
  assert.ok(mobilePlayerHtml.includes('Stream Attivi: 2/3'));
  assert.ok(mobilePlayerHtml.includes('Proxy 1080p Mobile'));

  const demoFea = buildDemoServerPrecomputedFeaPayload('cli_01');
  const feaNewtonHtml = renderToStaticMarkup(
    React.createElement(FeaStressVisualizer3D, {
      payload: demoFea,
      initialUnit: FEA_STRESS_UNIT_NEWTON,
    })
  );
  assert.ok(feaNewtonHtml.includes('2480 N'));
  assert.ok(feaNewtonHtml.includes('Mappa Biomeccanica Tensioni Muscolari'));

  const feaMpaHtml = renderToStaticMarkup(
    React.createElement(FeaStressVisualizer3D, {
      payload: demoFea,
      initialUnit: FEA_STRESS_UNIT_MPA,
    })
  );
  assert.ok(feaMpaHtml.includes('0.42 MPa'));

  const dualSignHtml = renderToStaticMarkup(
    React.createElement(DualSignApprovalWorkflow, {
      record: unlockedVault,
      currentAccountId: 'acc_sc_02',
      currentSignerName: 'Coach Marco Neri',
      currentRole: 'sc_coach',
      currentHasClinicalLicense: false,
    })
  );
  assert.ok(dualSignHtml.includes('Archivio Sbloccato'));
  assert.ok(dualSignHtml.includes('role="status"'));
  assert.ok(dualSignHtml.includes('min-height:44px'));

  // Verifica predicato ruoli ortopedici/sanitari abilitati per slot team_doctor
  assert.strictEqual(isOrthopedicRehabRole('team_doctor'), true);
  assert.strictEqual(isOrthopedicRehabRole('sports_doctor'), true);
  assert.strictEqual(isOrthopedicRehabRole('physiotherapist'), true);
  assert.strictEqual(isOrthopedicRehabRole('clinical_nutritionist'), false);
  assert.strictEqual(isOrthopedicRehabRole('head_coach'), false);

  const tier3SuiteHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'team_doctor', defaultClinicalLicense: true, persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(EliteVideoFeaSuiteView, { initialExerciseId: 'cli_04' })
      )
    )
  );
  assert.ok(tier3SuiteHtml.includes('Multi-Camera 4K'));
  assert.ok(tier3SuiteHtml.includes('Mappa Biomeccanica Tensioni Muscolari'));
  assert.ok(tier3SuiteHtml.includes('session_team_doctor_account'));
  assert.strictEqual(tier3SuiteHtml.includes('staff_ath_01'), false);

  // Blocco Silo 2 Bunker per ruolo athlete/researcher anche in Tier 3
  const tier3ResearcherBlockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'researcher', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(EliteVideoFeaSuiteView)
      )
    )
  );
  assert.ok(!tier3ResearcherBlockedHtml.includes('Mappa Biomeccanica Tensioni Muscolari'));

  const tier2BlockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier2', defaultRole: 'sc_coach', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(EliteVideoFeaSuiteView)
      )
    )
  );
  assert.ok(!tier2BlockedHtml.includes('Mappa Biomeccanica Tensioni Muscolari'), 'Tier 2 non deve accedere alla Suite Elite 4K');

  // 6. Routing hash App.tsx
  assert.strictEqual(isEliteVideoCatalogHash('#catalog-elite-4k'), true);
  assert.strictEqual(isEliteVideoCatalogHash('#elite-video-fea'), true);
  assert.strictEqual(isEliteVideoCatalogHash('#catalog-pro-video'), false);

  console.log('PASS tests/elite-video-fea.test.ts (4K/1080p stream cap, FEA N/MPa passivo, dual-sign FIDO2 Silo 2)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
