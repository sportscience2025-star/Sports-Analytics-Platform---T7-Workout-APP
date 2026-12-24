/**
 * tests/device-manager-task040.test.ts
 * Suite di verifica deterministica per TASK-040: Device Manager Hub & Hardware Telemetry Matrix.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TierProvider } from '../src/context/TierContext';
import { BleProvider, T7_VENDOR_ID } from '../src/context/BleContext';
import { resolveModuleFromHash } from '../src/components/layout/navigation-config';
import { isDevicesHash } from '../src/routing/hashRouter';
import { proAnalysisClient } from '../src/services/api/pro-analysis-client';
import {
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
  type BleDeviceInfo,
  type LiveTelemetryState,
} from '../src/types/device';
import {
  asMetersPerSecond,
  asMilliseconds,
  asNewtons,
  asWatts,
} from '../src/types/physics';
import {
  BlePlatformCapabilityBanner,
  DeviceManagerView,
  DeviceScannerModal,
  DeviceTelemetryDiagnostics,
  canPairDeviceOnTier,
  computeTelemetryDiagnostics,
  resolveHardwareMatrixPolicy,
  resolveT7ServiceUuidForDevice,
} from '../src/features/devices';

const FORBIDDEN_RULE11_PATTERNS: readonly RegExp[] = [
  /silo\s*[123]/i,
  /silo[123]_/i,
  /\bpartizion[ei]\b/i,
  /\btier\s*[123]\b/i,
  /TASK-\d+/i,
  /ADR-\d+/i,
  /FLOW-/i,
  /\bCockpit\b/i,
  /\bControl Room\b/i,
  /\bCommand Center\b/i,
];

function assertCondition(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`ASSERTION FAILED: ${message} (expected=${String(expected)}, actual=${String(actual)})`);
  }
}

function assertNoRule11Leak(html: string, label: string): void {
  const plainText = html.replace(/<[^>]+>/g, ' ');
  for (const pattern of FORBIDDEN_RULE11_PATTERNS) {
    assertCondition(
      !pattern.test(plainText),
      `[${label}] Pattern vietato Regola 11 rilevato: ${pattern}`
    );
  }
}

async function runTests(): Promise<void> {
  const genuineT7: BleDeviceInfo = {
    id: 'sim_t7_vbt_01',
    name: 'Encoder Lineare Pro',
    type: 'vbt_encoder',
    connectionStatus: 'disconnected',
    vendorId: T7_VENDOR_ID,
    isT7Proprietary: true,
    hardwareSerial: 'T7-VBT-2026',
    batteryLevel: 92,
    rssi: -58,
  };

  // Spoofed device with "T7" in its name but without proprietary vendor/UUID
  const spoofedThirdParty: BleDeviceInfo = {
    id: 'ble_fake_01',
    name: 'T7 Fake Clone Sensor',
    type: 'heart_rate_strap',
    connectionStatus: 'disconnected',
    vendorId: 'UNKNOWN_VENDOR',
    isT7Proprietary: false,
    batteryLevel: 80,
    rssi: -70,
  };

  // 1. Hardware Matrix policy
  const t1Policy = resolveHardwareMatrixPolicy('tier1');
  const t2Policy = resolveHardwareMatrixPolicy('tier2');
  const t3Policy = resolveHardwareMatrixPolicy('tier3');
  assertEqual(t1Policy.allowBleConnection, false, 'Tier 1 zero BLE');
  assertEqual(t2Policy.allowBleConnection, true, 'Tier 2 BLE attivo');
  assertEqual(t2Policy.allowThirdPartyDevices, false, 'Tier 2 no terze parti');
  assertEqual(t2Policy.requireT7ServerHandshake, true, 'Tier 2 handshake obbligatorio');
  assertEqual(t3Policy.allowThirdPartyDevices, true, 'Tier 3 universale');
  assertEqual(t3Policy.allowCloudConnectors, true, 'Tier 3 connettori cloud');

  // 2. Anti-spoofing: ignores name.includes('t7')
  assertEqual(resolveT7ServiceUuidForDevice(genuineT7), GATT_T7_VBT_ENCODER_SERVICE_UUID, 'T7 genuino riconosciuto da UUID/vendor');
  assertEqual(resolveT7ServiceUuidForDevice(spoofedThirdParty), null, 'Clone con nome T7 rifiutato');
  assertEqual(canPairDeviceOnTier(genuineT7, 'tier1'), false, 'Tier 1 blocca anche T7');
  assertEqual(canPairDeviceOnTier(genuineT7, 'tier2'), true, 'Tier 2 consente T7');
  assertEqual(canPairDeviceOnTier(spoofedThirdParty, 'tier2'), false, 'Tier 2 blocca clone');
  assertEqual(canPairDeviceOnTier(spoofedThirdParty, 'tier3'), true, 'Tier 3 consente terze parti');

  // 3. Server cryptographic handshake T7 (valid on Tier 2, rejected on Tier 1)
  const hsOk = await proAnalysisClient.verifyT7DeviceHandshake({
    deviceId: genuineT7.id,
    deviceSerial: genuineT7.hardwareSerial ?? 'T7-VBT-2026',
    serviceUuid: GATT_T7_VBT_ENCODER_SERVICE_UUID,
    tier: 'tier2',
  });
  assertEqual(hsOk.data.verified, true, 'Handshake T7 valido su Tier 2');
  assertCondition(hsOk.data.handshakeToken.startsWith('t7hs_'), 'Handshake token prefix');

  let tier1HandshakeBlocked = false;
  try {
    await proAnalysisClient.verifyT7DeviceHandshake({
      deviceId: genuineT7.id,
      deviceSerial: 'T7-VBT-2026',
      serviceUuid: GATT_T7_VBT_ENCODER_SERVICE_UUID,
      tier: 'tier1',
    });
  } catch {
    tier1HandshakeBlocked = true;
  }
  assertEqual(tier1HandshakeBlocked, true, 'Handshake T7 bloccato su Tier 1');

  // 4. Telemetry diagnostics: frame rate, jitter, sequence counter, dropped packets
  const sampleTelemetry: LiveTelemetryState = {
    vbtFrame: {
      deviceId: genuineT7.id,
      deviceType: 'vbt_encoder',
      timestampMs: asMilliseconds(1120),
      sequenceNumber: 15,
      displacementMm: 450,
      instantVelocityMps: asMetersPerSecond(0.95),
      instantForceN: asNewtons(820),
      instantPowerW: asWatts(779),
    },
    heartRateFrame: null,
    latestRepetition: null,
    repetitionHistory: [],
    lastUpdatedMs: asMilliseconds(1120),
  };

  const diag = computeTelemetryDiagnostics(sampleTelemetry, 1000, 12, 0);
  assertEqual(diag.activeSequenceNumber, 15, 'Sequence counter');
  assertEqual(diag.droppedPackets, 2, 'Pacchetti persi rilevati (13, 14)');
  assertEqual(diag.lastIntervalMs, 120, 'Intervallo 120 ms');
  assertEqual(diag.jitterMs, 20, 'Jitter 20 ms rispetto a 100 ms');
  assertEqual(diag.frameRateHz, 8.3, 'Frame rate 8.3 Hz');

  // 5. Routing #dispositivi / #devices / #sensori
  assertEqual(resolveModuleFromHash('#dispositivi'), 'devices', '#dispositivi');
  assertEqual(resolveModuleFromHash('#devices'), 'devices', '#devices');
  assertEqual(resolveModuleFromHash('#sensori'), 'devices', '#sensori');
  assertEqual(isDevicesHash('#dispositivi'), true, 'isDevicesHash #dispositivi');
  assertEqual(isDevicesHash('#devices'), true, 'isDevicesHash #devices');
  assertEqual(isDevicesHash('#dashboard'), false, 'isDevicesHash #dashboard');

  // 6. SSR rendering + Rule 11 checks
  const blockedTier1Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', defaultRole: 'athlete', persistState: false, simulatorEnabled: true },
      React.createElement(
        BleProvider,
        { allowedTier: 'tier1', autoStartSimulator: false },
        React.createElement(DeviceManagerView)
      )
    )
  );
  assertCondition(
    blockedTier1Html.includes('Hub dispositivi riservato al Piano Professionista e Club'),
    'Tier 1 gate attivo'
  );
  assertNoRule11Leak(blockedTier1Html, 'DeviceManagerView (tier1 blocked)');

  const tier2Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier2', defaultRole: 'head_coach', persistState: false, simulatorEnabled: true },
      React.createElement(
        BleProvider,
        { allowedTier: 'tier2', autoStartSimulator: false, initialDevices: [genuineT7, spoofedThirdParty] },
        React.createElement(DeviceManagerView)
      )
    )
  );
  assertCondition(tier2Html.includes('Sensori Web Bluetooth GATT'), 'Sezione BLE presente');
  assertCondition(tier2Html.includes('Import file e connettori Cloud API'), 'Sezione Cloud/CSV presente');
  assertCondition(tier2Html.includes('Diagnostica telemetrica'), 'Diagnostica presente');
  assertCondition(tier2Html.includes('Richiede Piano Club'), 'Sensore terzo bloccato in Tier 2');
  assertNoRule11Leak(tier2Html, 'DeviceManagerView (tier2)');

  const iosBannerHtml = renderToStaticMarkup(React.createElement(BlePlatformCapabilityBanner));
  assertCondition(iosBannerHtml.includes('Companion Native Bridge / Cloud Sync'), 'Fallback 1 iOS');
  assertCondition(iosBannerHtml.includes('Import CSV/XLSX e inserimento manuale'), 'Fallback 2 iOS');
  assertNoRule11Leak(iosBannerHtml, 'BlePlatformCapabilityBanner');

  const scannerHtml = renderToStaticMarkup(
    React.createElement(DeviceScannerModal, {
      isOpen: true,
      tier: 'tier2',
      devices: [genuineT7, spoofedThirdParty],
      isScanning: false,
      isBluetoothSupported: false,
      onStartScan: () => undefined,
      onStopScan: () => undefined,
      onConnectDevice: async () => true,
      onClose: () => undefined,
    })
  );
  assertCondition(scannerHtml.includes('Scansione sensori Bluetooth'), 'Titolo modale scanner');
  assertCondition(scannerHtml.includes('Verifica e collega'), 'T7 verificabile');
  assertCondition(scannerHtml.includes('Non consentito'), 'Clone bloccato');
  assertNoRule11Leak(scannerHtml, 'DeviceScannerModal');

  const diagHtml = renderToStaticMarkup(
    React.createElement(
      BleProvider,
      { allowedTier: 'tier3', autoStartSimulator: false },
      React.createElement(DeviceTelemetryDiagnostics)
    )
  );
  assertCondition(diagHtml.includes('Contatore di sequenza'), 'Etichetta sequence counter');
  assertNoRule11Leak(diagHtml, 'DeviceTelemetryDiagnostics');

  console.log('TASK-040 Device Manager Hub tests passed (6/6 groups OK).');
}

runTests().catch((err) => {
  console.error(err);
  throw err;
});
