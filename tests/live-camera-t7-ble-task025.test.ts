/**
 * tests/live-camera-t7-ble-task025.test.ts
 * Suite di test unitari e SSR per TASK-025 (AI 70% Live Camera & T7 Wearable BLE — FLOW-4B #10):
 * 1. Parsing binario GATT `parseT7LactatePacket` e verifica UUID proprietario `isT7GattServiceUuid`
 * 2. Handshake T7 server-side (`verifyT7DeviceHandshake`): accetta T7, rigetta terze parti (`ERR_NON_T7_WEARABLE`)
 * 3. Isolamento DB (`evaluateLivePoseAndSaveSession`): blocca scrittura su Catalogo (`403 ERR_CATALOG_CROSS_WRITE`),
 *    salva in `DATA_ANALYSIS_VAULT` con `inferenceTier: T7_MODEL_70PCT`
 * 4. Integrita fisiologica lattato (`validateLactateStepSamples` / `analyzeT7LactateStepTest`):
 *    campioni ematici completi -> LT1/LT2 validi; sola FC -> `UNCALIBRATED_HR_PROXY` con soglie null e warning esplicito
 * 5. Condivisione 1:1 (`shareProAnalysisOneToOne`): 1 atleta + GDPR OK; >1 atleti -> `403 ERR_BROADCAST_FORBIDDEN`
 * 6. Rendering SSR di `LiveCameraCorrectionView`, `T7WearableSyncPanel`, `OneToOneAnalysisShareModal` e `AnalysisView` Tier 2
 *    (banner iOS Web Bluetooth fallback visibile, zero emoji, zero undefined/NaN).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import {
  BleProvider,
  isT7GattServiceUuid,
  parseT7LactatePacket,
} from '../src/context/BleContext.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import {
  AnalysisView,
  LiveCameraCorrectionView,
  OneToOneAnalysisShareModal,
  T7WearableSyncPanel,
  buildLiveCameraConstraints,
  validateLactateStepSamples,
} from '../src/features/analysis/index.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  AI_INFERENCE_TIER_PRO_70,
  ERR_BROADCAST_FORBIDDEN,
  ERR_CATALOG_CROSS_WRITE,
  ERR_NON_T7_WEARABLE,
  PRO_ANALYSIS_STORAGE_DESTINATION,
  createProAnalysisClient,
} from '../src/services/api/pro-analysis-client.ts';
import {
  GATT_HEART_RATE_SERVICE_UUID,
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID,
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
} from '../src/types/device.ts';
import { SILO1_PRO, TIER_LEVEL_PRO } from '../src/types/tier.ts';

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

/**
 * 1. Verifica parsing binario GATT T7 lattato e filtro UUID proprietari T7.
 */
function testBleT7GattParsingAndUuid(): void {
  console.log('[1/6] Testing parseT7LactatePacket and isT7GattServiceUuid...');

  assert.strictEqual(isT7GattServiceUuid(GATT_T7_LACTATE_SENSOR_SERVICE_UUID), true);
  assert.strictEqual(isT7GattServiceUuid(GATT_T7_VBT_ENCODER_SERVICE_UUID.toUpperCase()), true);
  assert.strictEqual(isT7GattServiceUuid(GATT_HEART_RATE_SERVICE_UUID), false);

  const shortBuffer = new ArrayBuffer(2);
  assert.strictEqual(parseT7LactatePacket(new DataView(shortBuffer), 't7_dev_1', 1), null);

  const buffer = new ArrayBuffer(8);
  const dv = new DataView(buffer);
  dv.setFloat32(0, 3.85, true);
  dv.setFloat32(4, 36.4, true);

  const parsed = parseT7LactatePacket(dv, 't7_lactate_01', 42);
  assert.ok(parsed !== null);
  assert.strictEqual(parsed.deviceType, 'lactate_analyzer');
  assert.strictEqual(parsed.isT7Wearable, true);
  assert.ok(Math.abs(parsed.bloodLactateMmolL - 3.85) < 0.01);
  assert.ok(parsed.sampleTemperatureCelsius !== undefined && Math.abs(parsed.sampleTemperatureCelsius - 36.4) < 0.01);
}

/**
 * 2. Verifica handshake crittografico T7 e rifiuto dispositivi non-T7 in Tier 2.
 */
async function testT7DeviceHandshake(): Promise<void> {
  console.log('[2/6] Testing T7 device handshake verification...');
  const client = createProAnalysisClient({ cloudEnabled: false });

  const okRes = await client.verifyT7DeviceHandshake({
    tier: TIER_LEVEL_PRO,
    deviceId: 'sim_t7_01',
    deviceSerial: 'T7-BIO-4410',
    serviceUuid: GATT_T7_LACTATE_SENSOR_SERVICE_UUID,
  });
  assert.strictEqual(okRes.data.verified, true);
  assert.strictEqual(okRes.data.vendor, 'T7_LABS');
  assert.ok(okRes.data.handshakeToken.startsWith('t7hs_'));

  let rejectedNonT7 = false;
  try {
    await client.verifyT7DeviceHandshake({
      tier: TIER_LEVEL_PRO,
      deviceId: 'fake_polar_01',
      deviceSerial: 'POLAR-999',
      serviceUuid: GATT_HEART_RATE_SERVICE_UUID,
    });
  } catch (err: unknown) {
    rejectedNonT7 =
      err instanceof ApiGatewayError &&
      err.details?.errorCode === ERR_NON_T7_WEARABLE;
  }
  assert.strictEqual(rejectedNonT7, true, 'Non-T7 GATT device must be rejected with ERR_NON_T7_WEARABLE');
}

/**
 * 3. Verifica isolamento Silo 1 Pro Data Analisi (divieto scrittura Catalogo Esercizi).
 */
async function testLivePoseIsolationAndAi70(): Promise<void> {
  console.log('[3/6] Testing live pose AI 70% evaluation and anti-catalog guard...');
  const client = createProAnalysisClient({ cloudEnabled: false });

  const constraints = buildLiveCameraConstraints('environment', 60);
  assert.strictEqual(constraints.audio, false);
  const videoTrackConstraints = constraints.video as MediaTrackConstraints;
  assert.deepStrictEqual(videoTrackConstraints.frameRate, { ideal: 60 });

  const landmarksSample = [
    { id: 'shoulder_r', x: 0.44, y: 0.24 },
    { id: 'hip_r', x: 0.45, y: 0.48 },
    { id: 'hip_l', x: 0.55, y: 0.48 },
    { id: 'knee_r', x: 0.52, y: 0.68 },
    { id: 'knee_l', x: 0.55, y: 0.68 },
    { id: 'ankle_r', x: 0.44, y: 0.87 },
    { id: 'ankle_l', x: 0.56, y: 0.87 },
  ];

  let catalogBlocked = false;
  try {
    await client.evaluateLivePoseAndSaveSession({
      tier: TIER_LEVEL_PRO,
      coachId: 'coa_1',
      athleteId: 'ath_01',
      exerciseName: 'FORWARD_LUNGE',
      catalogSync: true,
      videoMetadata: { durationSec: 30, resolution: '1080p', fps: 60 },
      landmarksSample,
      siloPartition: SILO1_PRO,
    });
  } catch (err: unknown) {
    catalogBlocked =
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_CATALOG_CROSS_WRITE;
  }
  assert.strictEqual(catalogBlocked, true, 'Tier 2 catalogSync must fail with 403 ERR_CATALOG_CROSS_WRITE');

  const saved = await client.evaluateLivePoseAndSaveSession({
    tier: TIER_LEVEL_PRO,
    coachId: 'coa_1',
    athleteId: 'ath_01',
    exerciseName: 'FORWARD_LUNGE',
    catalogSync: false,
    videoMetadata: { durationSec: 30, resolution: '1080p', fps: 60 },
    landmarksSample,
    siloPartition: SILO1_PRO,
  });
  assert.strictEqual(saved.data.storageDestination, PRO_ANALYSIS_STORAGE_DESTINATION);
  assert.strictEqual(saved.data.catalogSyncPermitted, false);
  assert.strictEqual(saved.data.inferenceTier, AI_INFERENCE_TIER_PRO_70);
  assert.ok(saved.data.realtimeCorrections.length >= 1);
}

/**
 * 4. Verifica validazione fisiologica lattato vs avviso proxy FC non calibrato.
 */
async function testLactateThresholdValidationAndServerAnalysis(): Promise<void> {
  console.log('[4/6] Testing lactate physiological validation and HR-only proxy guard...');
  const client = createProAnalysisClient({ cloudEnabled: false });

  const calibratedReport = validateLactateStepSamples([
    { step: 1, externalLoad: 9.0, externalLoadUnit: 'km/h', hrBpm: 135, bloodLactateMmolL: 1.6 },
    { step: 2, externalLoad: 11.0, externalLoadUnit: 'km/h', hrBpm: 152, bloodLactateMmolL: 2.2 },
    { step: 3, externalLoad: 13.0, externalLoadUnit: 'km/h', hrBpm: 172, bloodLactateMmolL: 4.1 },
  ]);
  assert.strictEqual(calibratedReport.mode, 'CALIBRATED_BLOOD_LACTATE');
  assert.strictEqual(calibratedReport.warningMessage, null);

  const calibratedRes = await client.analyzeT7LactateStepTest({
    tier: TIER_LEVEL_PRO,
    t7DeviceSerial: 'T7-BIO-4410',
    testType: 'INCREMENTAL_LACTATE_STEP',
    samples: calibratedReport.normalizedSamples,
  });
  assert.strictEqual(calibratedRes.data.mode, 'CALIBRATED_BLOOD_LACTATE');
  assert.ok(calibratedRes.data.aerobicThresholdEstHr !== null);
  assert.ok(calibratedRes.data.anaerobicThresholdEstHr !== null);
  assert.ok(calibratedRes.data.anaerobicThresholdEstHr > calibratedRes.data.aerobicThresholdEstHr);

  const hrOnlyReport = validateLactateStepSamples([
    { step: 1, externalLoad: 9.0, externalLoadUnit: 'km/h', hrBpm: 135, bloodLactateMmolL: null },
    { step: 2, externalLoad: 11.0, externalLoadUnit: 'km/h', hrBpm: 152, bloodLactateMmolL: null },
    { step: 3, externalLoad: 13.0, externalLoadUnit: 'km/h', hrBpm: 172, bloodLactateMmolL: null },
  ]);
  assert.strictEqual(hrOnlyReport.mode, 'UNCALIBRATED_HR_PROXY');
  assert.ok(hrOnlyReport.warningMessage && hrOnlyReport.warningMessage.includes('Proxy FC non calibrato'));

  const hrOnlyRes = await client.analyzeT7LactateStepTest({
    tier: TIER_LEVEL_PRO,
    t7DeviceSerial: 'T7-BIO-4410',
    testType: 'INCREMENTAL_LACTATE_STEP',
    samples: hrOnlyReport.normalizedSamples,
  });
  assert.strictEqual(hrOnlyRes.data.mode, 'UNCALIBRATED_HR_PROXY');
  assert.strictEqual(hrOnlyRes.data.aerobicThresholdEstHr, null);
  assert.strictEqual(hrOnlyRes.data.anaerobicThresholdEstHr, null);
  assert.ok(hrOnlyRes.data.warningMessage && hrOnlyRes.data.warningMessage.includes('2.0 e 4.0 mmol/L'));
}

/**
 * 5. Verifica blocco broadcast 403 senza auto-selezione nella condivisione 1:1.
 */
async function testOneToOneShareGuard(): Promise<void> {
  console.log('[5/6] Testing 1:1 sharing and 403 ERR_BROADCAST_FORBIDDEN guard...');
  const client = createProAnalysisClient({ cloudEnabled: false });

  let broadcastBlocked = false;
  try {
    await client.shareProAnalysisOneToOne({
      tier: TIER_LEVEL_PRO,
      analysisSessionId: 'an_sess_001',
      coachId: 'coa_1',
      recipientAthleteIds: ['ath_01', 'ath_02'],
      gdprConsentConfirmed: true,
    });
  } catch (err: unknown) {
    broadcastBlocked =
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_BROADCAST_FORBIDDEN;
  }
  assert.strictEqual(broadcastBlocked, true, 'Broadcast sharing (>1 athlete) must return 403 ERR_BROADCAST_FORBIDDEN');

  const okShare = await client.shareProAnalysisOneToOne({
    tier: TIER_LEVEL_PRO,
    analysisSessionId: 'an_sess_001',
    coachId: 'coa_1',
    recipientAthleteIds: ['ath_01'],
    gdprConsentConfirmed: true,
  });
  assert.strictEqual(okShare.data.recipientAthleteId, 'ath_01');
  assert.strictEqual(okShare.data.storageDestination, PRO_ANALYSIS_STORAGE_DESTINATION);
}

/**
 * 6. Verifica rendering SSR in Tier 2 Pro di LiveCameraCorrectionView, T7WearableSyncPanel,
 * OneToOneAnalysisShareModal e AnalysisView.
 */
function testSsrTier2Components(): void {
  console.log('[6/6] Testing SSR rendering of TASK-025 components in Tier 2 Pro...');

  const liveHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
        simulatorEnabled: true,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          { allowedTier: TIER_LEVEL_PRO },
          React.createElement(LiveCameraCorrectionView)
        )
      )
    )
  );
  assert.ok(liveHtml.includes('Fotocamera dal vivo e sensori T7'));
  assert.ok(liveHtml.includes('Sessione privata separata dal catalogo esercizi'));
  assert.ok(liveHtml.includes('ios-ble-fallback-banner'));
  assert.ok(liveHtml.includes('Sensori T7 e analisi soglie lattato'));
  assert.strictEqual(EMOJI_PATTERN.test(liveHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(liveHtml), false);

  const panelHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
        simulatorEnabled: true,
      },
      React.createElement(
        BleProvider,
        { allowedTier: TIER_LEVEL_PRO },
        React.createElement(T7WearableSyncPanel)
      )
    )
  );
  assert.ok(panelHtml.includes('Sensori proprietari T7'));
  assert.ok(panelHtml.includes('Web Bluetooth non supportato'));

  const modalHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
        simulatorEnabled: true,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(OneToOneAnalysisShareModal, {
          isOpen: true,
          analysisSessionId: 'an_sess_ssr_01',
          exerciseName: 'FORWARD_LUNGE',
          onClose: () => undefined,
        })
      )
    )
  );
  assert.ok(modalHtml.includes('role="dialog"'));
  assert.ok(modalHtml.includes('GDPR Art. 9'));
  assert.strictEqual(EMOJI_PATTERN.test(modalHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(modalHtml), false);

  const analysisTier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_PRO,
        defaultRole: 'sc_coach',
        persistState: false,
        simulatorEnabled: true,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          { allowedTier: TIER_LEVEL_PRO },
          React.createElement(AnalysisView)
        )
      )
    )
  );
  assert.ok(analysisTier2Html.includes('Fotocamera dal vivo e sensori T7'));
  assert.ok(analysisTier2Html.includes('Goniometro video'));
  assert.strictEqual(EMOJI_PATTERN.test(analysisTier2Html), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(analysisTier2Html), false);
}

async function main(): Promise<void> {
  console.log('=== RUNNING TASK-025 LIVE CAMERA AI 70% & T7 BLE TEST SUITE ===');
  testBleT7GattParsingAndUuid();
  await testT7DeviceHandshake();
  await testLivePoseIsolationAndAi70();
  await testLactateThresholdValidationAndServerAnalysis();
  await testOneToOneShareGuard();
  testSsrTier2Components();
  console.log('ALL TASK-025 LIVE CAMERA & T7 BLE TESTS PASSED.');
}

main().catch((err: unknown) => {
  console.error('TASK-025 TEST SUITE FAILED:', err);
  process.exit(1);
});
