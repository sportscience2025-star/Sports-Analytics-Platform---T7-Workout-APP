/**
 * src/services/ble/gattParsers.ts
 * Scopo: Decodificatori binari DataView per pacchetti GATT Heart Rate (0x2A37),
 *        VBT Encoder (Float32x3) e analizzatore lattato proprietario T7.
 * Usato da: src/context/BleContext.tsx, src/services/ble/index.ts.
 * Dipende da: src/types, src/utils/metrology-guard, src/services/ble/blePolicy.
 */

import {
  BleDeviceNative,
  BleGattCharacteristic,
  LiveTelemetryState,
  VbtTelemetryFrame,
  HeartRateTelemetryFrame,
  LactateAnalyzerTelemetryFrame,
  TierLevel,
  MIN_HEART_RATE_BPM,
  MAX_HEART_RATE_BPM,
  MIN_BLOOD_LACTATE_MMOLL,
  MAX_BLOOD_LACTATE_MMOLL,
  MIN_SAMPLE_TEMP_CELSIUS,
  MAX_SAMPLE_TEMP_CELSIUS,
  MIN_ECCENTRIC_VELOCITY_MPS,
  MAX_VALID_VELOCITY_MPS,
  asMetersPerSecond,
  asWatts,
  asNewtons,
  asMilliseconds
} from '../../types';
import { sanitizeNumeric, clampToRange } from '../../utils/metrology-guard';
import {
  GATT_SUBSCRIPTION_CANDIDATES,
  isT7GattServiceUuid,
  type GattParserKind,
  type NativeCharacteristicSubscription,
  type NativeSubscriptionEntry
} from './blePolicy';

// ============================================================================
// COSTANTI PROTOCOLLO BINARIO GATT (REGOLA 02)
// ============================================================================

const HR_FLAG_16BIT_MASK = 0x01;
const HR_MIN_BYTES_8BIT = 2;
const HR_MIN_BYTES_16BIT = 3;

const VBT_PACKET_MIN_BYTES = 12;
const VBT_DISPLACEMENT_OFFSET_BYTES = 0;
const VBT_VELOCITY_OFFSET_BYTES = 4;
const VBT_FORCE_OFFSET_BYTES = 8;

const LACTATE_PACKET_MIN_BYTES = 4;
const LACTATE_PACKET_WITH_TEMP_BYTES = 8;
const LACTATE_MMOLL_OFFSET_BYTES = 0;
const LACTATE_TEMP_OFFSET_BYTES = 4;

const MS_PER_MINUTE = 60000;
const GATT_MAX_FORCE_N = 5000;
const GATT_MIN_POWER_W = 0;
const GATT_MAX_POWER_W = 8000;

// ============================================================================
// PARSER BINARI GATT
// ============================================================================

/**
 * Decodifica un pacchetto GATT Heart Rate Measurement (UUID 0x2A37) in un frame tipizzato.
 * @param dataView Buffer binario DataView ricevuto dalla caratteristica GATT
 * @param deviceId Identificativo del dispositivo sorgente
 * @param sequenceNumber Numero progressivo del pacchetto ricevuto
 * @returns Frame HeartRateTelemetryFrame valido oppure null se il buffer e incompleto
 */
export function parseHeartRateMeasurement(
  dataView: DataView,
  deviceId: string,
  sequenceNumber: number
): HeartRateTelemetryFrame | null {
  if (dataView.byteLength < HR_MIN_BYTES_8BIT) {
    return null;
  }

  const flags = dataView.getUint8(0);
  const is16Bit = (flags & HR_FLAG_16BIT_MASK) !== 0;

  let rawBpm = 0;
  if (is16Bit) {
    if (dataView.byteLength < HR_MIN_BYTES_16BIT) {
      return null;
    }
    rawBpm = dataView.getUint16(1, true);
  } else {
    rawBpm = dataView.getUint8(1);
  }

  const heartRateBpm = Math.round(clampToRange(rawBpm, MIN_HEART_RATE_BPM, MAX_HEART_RATE_BPM));
  return {
    deviceId,
    deviceType: 'heart_rate_strap',
    timestampMs: asMilliseconds(Date.now()),
    sequenceNumber,
    heartRateBpm,
    rrIntervalsMs: [asMilliseconds(Math.round(MS_PER_MINUTE / heartRateBpm))]
  };
}

/**
 * Decodifica un pacchetto binario GATT VBT (3 x Float32 little-endian: displacementMm, velocityMps, forceN).
 * @param dataView Buffer binario DataView ricevuto dalla caratteristica GATT VBT
 * @param deviceId Identificativo del dispositivo sorgente
 * @param sequenceNumber Numero progressivo del pacchetto ricevuto
 * @returns Frame VbtTelemetryFrame validato in unita SI oppure null se incompleto
 */
export function parseVbtTelemetryPacket(
  dataView: DataView,
  deviceId: string,
  sequenceNumber: number
): VbtTelemetryFrame | null {
  if (dataView.byteLength < VBT_PACKET_MIN_BYTES) {
    return null;
  }

  const displacementMm = sanitizeNumeric(
    dataView.getFloat32(VBT_DISPLACEMENT_OFFSET_BYTES, true),
    0
  );
  const rawVelocity = sanitizeNumeric(
    dataView.getFloat32(VBT_VELOCITY_OFFSET_BYTES, true),
    0
  );
  const rawForce = sanitizeNumeric(
    dataView.getFloat32(VBT_FORCE_OFFSET_BYTES, true),
    0
  );

  const velocity = asMetersPerSecond(
    clampToRange(rawVelocity, MIN_ECCENTRIC_VELOCITY_MPS, MAX_VALID_VELOCITY_MPS)
  );
  const force = asNewtons(clampToRange(rawForce, 0, GATT_MAX_FORCE_N));
  const power = asWatts(
    clampToRange(Math.max(GATT_MIN_POWER_W, force * velocity), GATT_MIN_POWER_W, GATT_MAX_POWER_W)
  );

  return {
    deviceId,
    deviceType: 'vbt_encoder',
    timestampMs: asMilliseconds(Date.now()),
    sequenceNumber,
    displacementMm,
    instantVelocityMps: velocity,
    instantForceN: force,
    instantPowerW: power
  };
}

/**
 * Decodifica un pacchetto binario GATT Lattato T7 (Float32 little-endian mmol/L + opzionale Float32 temperatura °C).
 *
 * @param dataView Buffer binario DataView ricevuto dalla caratteristica GATT Lattato T7
 * @param deviceId Identificativo del dispositivo sorgente
 * @param sequenceNumber Numero progressivo del pacchetto ricevuto
 * @returns Frame LactateAnalyzerTelemetryFrame validato oppure null se il buffer e incompleto o non valido
 */
export function parseT7LactatePacket(
  dataView: DataView,
  deviceId: string,
  sequenceNumber: number
): LactateAnalyzerTelemetryFrame | null {
  if (dataView.byteLength < LACTATE_PACKET_MIN_BYTES) {
    return null;
  }

  const rawLactate = dataView.getFloat32(LACTATE_MMOLL_OFFSET_BYTES, true);
  if (!Number.isFinite(rawLactate)) {
    return null;
  }

  const bloodLactateMmolL = clampToRange(
    rawLactate,
    MIN_BLOOD_LACTATE_MMOLL,
    MAX_BLOOD_LACTATE_MMOLL
  );

  let sampleTemperatureCelsius: number | undefined;
  if (dataView.byteLength >= LACTATE_PACKET_WITH_TEMP_BYTES) {
    const rawTemp = dataView.getFloat32(LACTATE_TEMP_OFFSET_BYTES, true);
    if (Number.isFinite(rawTemp)) {
      sampleTemperatureCelsius = clampToRange(
        rawTemp,
        MIN_SAMPLE_TEMP_CELSIUS,
        MAX_SAMPLE_TEMP_CELSIUS
      );
    }
  }

  return {
    deviceId,
    deviceType: 'lactate_analyzer',
    timestampMs: asMilliseconds(Date.now()),
    sequenceNumber,
    bloodLactateMmolL,
    sampleTemperatureCelsius,
    isT7Wearable: true
  };
}

/**
 * Decodifica un pacchetto GATT in base al tipo di parser e produce la funzione di aggiornamento
 * immutabile per `LiveTelemetryState`, oppure `null` se il pacchetto e scartato.
 *
 * @param parserKind Tipo di parser GATT (`heart_rate`, `vbt`, `lactate`)
 * @param dataView Buffer binario ricevuto dalla caratteristica
 * @param deviceId Identificativo del dispositivo sorgente
 * @param sequenceNumber Numero progressivo del pacchetto
 * @returns Updater funzionale per LiveTelemetryState oppure null se pacchetto invalido
 */
export function buildGattTelemetryUpdater(
  parserKind: GattParserKind,
  dataView: DataView,
  deviceId: string,
  sequenceNumber: number
): ((prev: LiveTelemetryState | null) => LiveTelemetryState) | null {
  if (parserKind === 'lactate') {
    const lactateFrame = parseT7LactatePacket(dataView, deviceId, sequenceNumber);
    if (!lactateFrame) {
      return null;
    }
    return (prev) => ({
      vbtFrame: prev?.vbtFrame ?? null,
      heartRateFrame: prev?.heartRateFrame ?? null,
      lactateFrame,
      latestRepetition: prev?.latestRepetition ?? null,
      repetitionHistory: prev?.repetitionHistory ?? [],
      lastUpdatedMs: lactateFrame.timestampMs
    });
  }

  if (parserKind === 'heart_rate') {
    const hrFrame = parseHeartRateMeasurement(dataView, deviceId, sequenceNumber);
    if (!hrFrame) {
      return null;
    }
    return (prev) => ({
      vbtFrame: prev?.vbtFrame ?? null,
      heartRateFrame: hrFrame,
      lactateFrame: prev?.lactateFrame ?? null,
      latestRepetition: prev?.latestRepetition ?? null,
      repetitionHistory: prev?.repetitionHistory ?? [],
      lastUpdatedMs: hrFrame.timestampMs
    });
  }

  const vbtFrame = parseVbtTelemetryPacket(dataView, deviceId, sequenceNumber);
  if (!vbtFrame) {
    return null;
  }
  return (prev) => ({
    vbtFrame,
    heartRateFrame: prev?.heartRateFrame ?? null,
    lactateFrame: prev?.lactateFrame ?? null,
    latestRepetition: prev?.latestRepetition ?? null,
    repetitionHistory: prev?.repetitionHistory ?? [],
    lastUpdatedMs: vbtFrame.timestampMs
  });
}

/**
 * Rimuove listener GATT nativi e arresta le notifiche su tutte le caratteristiche sottoscritte.
 * @param entry Record di sottoscrizione nativa associato al dispositivo
 * @returns void
 */
export function cleanupNativeGattEntry(entry: NativeSubscriptionEntry): void {
  for (const sub of entry.subscriptions) {
    try {
      sub.characteristic.removeEventListener('characteristicvaluechanged', sub.onValueChanged);
    } catch {
      // Rimozione listener tollerante in caso di disconnessione hardware improvvisa
    }
    try {
      void sub.characteristic.stopNotifications().catch(() => undefined);
    } catch {
      // Ignora errori durante stopNotifications su server GATT gia disconnesso
    }
  }
  try {
    entry.device.removeEventListener('gattserverdisconnected', entry.onDisconnected);
  } catch {
    // Rimozione listener tollerante
  }
}

/**
 * Sottoscrive le caratteristiche GATT compatibili con il Tier attivo sul server BLE nativo.
 * @param nativeDevice Dispositivo Web Bluetooth nativo con server GATT connesso
 * @param deviceId Identificativo univoco del dispositivo
 * @param allowedTier Tier di abbonamento corrente
 * @param isMounted Getter che indica se il provider React e ancora montato
 * @param nextSequence Generatore del numero progressivo pacchetto
 * @param onTelemetryUpdater Callback invocata con l'updater immutabile per LiveTelemetryState
 * @returns Lista delle sottoscrizioni attivate sulle caratteristiche GATT
 */
export async function subscribeNativeGattCharacteristics(
  nativeDevice: BleDeviceNative,
  deviceId: string,
  allowedTier: TierLevel,
  isMounted: () => boolean,
  nextSequence: () => number,
  onTelemetryUpdater: (updater: (prev: LiveTelemetryState | null) => LiveTelemetryState) => void
): Promise<NativeCharacteristicSubscription[]> {
  if (!nativeDevice.gatt) {
    return [];
  }
  const server = await nativeDevice.gatt.connect();
  const subscribedEntries: NativeCharacteristicSubscription[] = [];

  for (const candidate of GATT_SUBSCRIPTION_CANDIDATES) {
    if (allowedTier === 'tier2' && !isT7GattServiceUuid(candidate.serviceUuid)) {
      continue;
    }
    try {
      const service = await server.getPrimaryService(candidate.serviceUuid);
      const characteristic = await service.getCharacteristic(candidate.characteristicUuid);
      await characteristic.startNotifications();

      const onValueChanged = (event: Event): void => {
        if (!isMounted()) {
          return;
        }
        const eventTarget = event.target as unknown as BleGattCharacteristic | null;
        const dataView = eventTarget?.value ?? characteristic.value;
        if (!dataView) {
          return;
        }
        const updater = buildGattTelemetryUpdater(
          candidate.parserKind,
          dataView,
          deviceId,
          nextSequence()
        );
        if (updater) {
          onTelemetryUpdater(updater);
        }
      };

      characteristic.addEventListener('characteristicvaluechanged', onValueChanged);
      subscribedEntries.push({ characteristic, onValueChanged });
    } catch {
      // Servizio GATT non esposto da questo sensore: prova il candidato successivo
    }
  }

  return subscribedEntries;
}

/**
 * Chiude in modo tollerante la connessione GATT nativa di un dispositivo BLE.
 * @param nativeDevice Dispositivo Web Bluetooth nativo da disconnettere
 * @returns void
 */
export function disconnectNativeBleDevice(nativeDevice: BleDeviceNative): void {
  try {
    if (nativeDevice.gatt?.connected) {
      nativeDevice.gatt.disconnect();
    }
  } catch {
    // Tolleranza su errore disconnect in chiusura hardware
  }
}
