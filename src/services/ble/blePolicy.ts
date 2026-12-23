/**
 * src/services/ble/blePolicy.ts
 * Scopo: Costanti hardware BLE, policy di Tier gating (Tier 1/2/3), supporto Web Bluetooth,
 *        classificazione dispositivi nativi e persistenza preferenza simulatore.
 * Usato da: src/context/BleContext.tsx, src/services/ble/index.ts,
 *           src/services/ble/simulatedKinematics.ts.
 * Dipende da: src/types, src/utils/storage-safe, src/utils/rbac-policy.
 */

import {
  BleDeviceInfo,
  BleDeviceType,
  BleDeviceNative,
  BleGattCharacteristic,
  TierLevel,
  GATT_HEART_RATE_SERVICE_UUID,
  GATT_CYCLING_POWER_SERVICE_UUID,
  GATT_FITNESS_MACHINE_SERVICE_UUID,
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID
} from '../../types';
import { readStorageSafe, writeStorageSafe } from '../../utils/storage-safe';
import { resolveDefaultSimulatorEnabled } from '../../utils/rbac-policy';

// ============================================================================
// COSTANTI HARDWARE, TEMPISTICHE, GATT UUID E MESSAGGI (REGOLA 02)
// ============================================================================

export const SIMULATOR_INTERVAL_MS = 100; // Frequenza simulatore 10 Hz (100 ms)
export const SIMULATED_SCAN_DURATION_MS = 1500;
export const SIMULATED_CONNECT_DELAY_MS = 400;
export const SIMULATED_DISCONNECT_DELAY_MS = 200;
export const STORAGE_KEY_BLE_SIMULATOR = 't7_ble_simulator_active';

export const DEFAULT_ALLOWED_TIER: TierLevel = 'tier3';
export const T7_VENDOR_ID = 'T7_LABS';
export const SIMULATED_DEVICE_ID_PREFIX = 'sim_';

export const GATT_HEART_RATE_MEASUREMENT_CHAR_UUID = '00002a37-0000-1000-8000-00805f9b34fb';
export const GATT_CYCLING_POWER_MEASUREMENT_CHAR_UUID = '00002a63-0000-1000-8000-00805f9b34fb';
export const GATT_FITNESS_MACHINE_CHAR_UUID = '00002ad2-0000-1000-8000-00805f9b34fb';
export const GATT_T7_VBT_TELEMETRY_CHAR_UUID = '77010002-7437-4000-8000-00805f9b34fb';
export const GATT_T7_LACTATE_TELEMETRY_CHAR_UUID = '77020002-7437-4000-8000-00805f9b34fb';

export const DEFAULT_NATIVE_BATTERY_PCT = 100;
export const DEFAULT_NATIVE_RSSI_DBM = -60;

export const MSG_ERR_TIER1_BLE_BLOCKED = 'Connettività hardware Bluetooth non disponibile nel Piano Base.';
export const MSG_ERR_TIER2_PROPRIETARY_ONLY = 'Il Piano Professionista supporta esclusivamente sensori proprietari T7.';
export const MSG_ERR_DEVICE_NOT_FOUND = 'Dispositivo BLE non trovato nel registro corrente.';
export const MSG_ERR_NO_GATT_SERVER = 'Server GATT Web Bluetooth non disponibile sul dispositivo selezionato.';
export const MSG_ERR_GATT_SERVICE_NOT_FOUND = 'Nessun servizio GATT compatibile rilevato sul dispositivo BLE.';
export const MSG_ERR_GATT_CONNECTION_FAILED = 'Errore durante la connessione GATT Web Bluetooth.';
export const MSG_ERR_SCAN_FAILED = 'Errore durante la scansione Web Bluetooth.';

export const T7_PROPRIETARY_SERVICES: readonly string[] = Object.freeze([
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID
]);

export const UNIVERSAL_GATT_SERVICES: readonly string[] = Object.freeze([
  GATT_HEART_RATE_SERVICE_UUID,
  GATT_CYCLING_POWER_SERVICE_UUID,
  GATT_FITNESS_MACHINE_SERVICE_UUID,
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID
]);

// ============================================================================
// CONTRATTI INTERNI WEB BLUETOOTH (STRICT TYPESCRIPT, ZERO ANY)
// ============================================================================

export interface WebBluetoothFilter {
  readonly services?: readonly (string | number)[];
  readonly namePrefix?: string;
}

export interface WebBluetoothRequestDeviceOptions {
  readonly filters?: readonly WebBluetoothFilter[];
  readonly optionalServices?: readonly (string | number)[];
  readonly acceptAllDevices?: boolean;
}

export interface WebBluetoothNavigator {
  readonly bluetooth?: {
    requestDevice: (options: WebBluetoothRequestDeviceOptions) => Promise<BleDeviceNative>;
  };
}

export interface NativeCharacteristicSubscription {
  readonly characteristic: BleGattCharacteristic;
  readonly onValueChanged: (event: Event) => void;
}

export interface NativeSubscriptionEntry {
  readonly device: BleDeviceNative;
  readonly subscriptions: readonly NativeCharacteristicSubscription[];
  readonly onDisconnected: (event: Event) => void;
}

export type GattParserKind = 'heart_rate' | 'vbt' | 'lactate';

export interface GattCandidateDescriptor {
  readonly serviceUuid: string;
  readonly characteristicUuid: string;
  readonly parserKind: GattParserKind;
}

export const GATT_SUBSCRIPTION_CANDIDATES: readonly GattCandidateDescriptor[] = Object.freeze([
  {
    serviceUuid: GATT_T7_VBT_ENCODER_SERVICE_UUID,
    characteristicUuid: GATT_T7_VBT_TELEMETRY_CHAR_UUID,
    parserKind: 'vbt'
  },
  {
    serviceUuid: GATT_HEART_RATE_SERVICE_UUID,
    characteristicUuid: GATT_HEART_RATE_MEASUREMENT_CHAR_UUID,
    parserKind: 'heart_rate'
  },
  {
    serviceUuid: GATT_CYCLING_POWER_SERVICE_UUID,
    characteristicUuid: GATT_CYCLING_POWER_MEASUREMENT_CHAR_UUID,
    parserKind: 'vbt'
  },
  {
    serviceUuid: GATT_FITNESS_MACHINE_SERVICE_UUID,
    characteristicUuid: GATT_FITNESS_MACHINE_CHAR_UUID,
    parserKind: 'vbt'
  },
  {
    serviceUuid: GATT_T7_LACTATE_SENSOR_SERVICE_UUID,
    characteristicUuid: GATT_T7_LACTATE_TELEMETRY_CHAR_UUID,
    parserKind: 'lactate'
  }
]);

// ============================================================================
// FUNZIONI PURE DI POLICY TIER, RILEVAMENTO RUNTIME E STORAGE
// ============================================================================

/**
 * Rileva il supporto della Web Bluetooth API nel runtime del browser in modo sicuro.
 * @returns true se Web Bluetooth API e disponibile e supportata
 */
export function checkWebBluetoothSupport(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const nav = navigator as unknown as WebBluetoothNavigator;
  return typeof nav.bluetooth !== 'undefined' && typeof nav.bluetooth.requestDevice === 'function';
}

/**
 * Verifica se il piano di abbonamento corrente abilita la connettivita hardware BLE.
 * Tier 1 blocca il BLE; Tier 2 abilita i wearable T7; Tier 3 abilita l'hub universale.
 * @param tier Livello di abbonamento attivo
 * @returns true se la connettivita BLE e consentita dal piano
 */
export function isBleEnabledForTier(tier: TierLevel): boolean {
  return tier !== 'tier1';
}

/**
 * Verifica se uno specifico dispositivo BLE e autorizzato dal Tier di abbonamento attivo.
 * @param device Metadati del dispositivo BLE candidato
 * @param tier Livello di abbonamento attivo
 * @returns true se il dispositivo puo essere collegato nel Tier indicato
 */
export function isDeviceAllowedForTier(device: BleDeviceInfo, tier: TierLevel): boolean {
  if (tier === 'tier1') {
    return false;
  }
  if (tier === 'tier2') {
    return device.isT7Proprietary === true;
  }
  return true;
}

/**
 * Verifica in modo case-insensitive che un UUID di servizio GATT appartenga all'ecosistema proprietario T7.
 * Previene il bypass di dispositivi terzi con solo prefisso nome "T7" in Tier 2.
 *
 * @param serviceUuid UUID 128-bit del servizio GATT esposto dal sensore
 * @returns true se il servizio GATT corrisponde a un servizio proprietario T7 certificato
 */
export function isT7GattServiceUuid(serviceUuid: string): boolean {
  const normalized = serviceUuid.trim().toLowerCase();
  return T7_PROPRIETARY_SERVICES.some((uuid) => uuid.toLowerCase() === normalized);
}

/**
 * Determina se un dispositivo appartiene al set simulato locale.
 * @param deviceId Identificativo univoco del dispositivo
 * @returns true se l'ID identifica un sensore simulato
 */
export function isSimulatedDeviceId(deviceId: string): boolean {
  return deviceId.startsWith(SIMULATED_DEVICE_ID_PREFIX);
}

/**
 * Classifica tipo hardware e proprieta T7 a partire dal dispositivo Web Bluetooth nativo.
 * @param nativeDevice Istanza Web Bluetooth BluetoothDevice nativa
 * @returns Tipo BLE inferito, flag proprietario T7 e vendorId opzionale
 */
export function classifyNativeDevice(nativeDevice: BleDeviceNative): {
  type: BleDeviceType;
  isT7Proprietary: boolean;
  vendorId?: string;
} {
  const lowerName = (nativeDevice.name ?? '').toLowerCase();
  if (lowerName.includes('t7')) {
    const isEncoder = lowerName.includes('vbt') || lowerName.includes('encoder');
    return {
      type: isEncoder ? 'vbt_encoder' : 'lactate_analyzer',
      isT7Proprietary: true,
      vendorId: T7_VENDOR_ID
    };
  }
  if (lowerName.includes('polar') || lowerName.includes('h10') || lowerName.includes('heart')) {
    return { type: 'heart_rate_strap', isT7Proprietary: false };
  }
  if (lowerName.includes('vitruve') || lowerName.includes('vbt') || lowerName.includes('encoder')) {
    return { type: 'vbt_encoder', isT7Proprietary: false };
  }
  return { type: 'generic_sensor', isT7Proprietary: false };
}

/**
 * Verifica se l'attivazione del simulatore BLE locale e consentita nell'ambiente corrente.
 * @param autoStartSimulator Override esplicito passato al provider (es. test o demo controllata)
 * @returns true se il simulatore e abilitabile
 */
export function isBleSimulatorAllowed(autoStartSimulator?: boolean): boolean {
  return resolveDefaultSimulatorEnabled() || autoStartSimulator === true;
}

/**
 * Determina lo stato iniziale del simulatore BLE applicando gating Tier, guard di produzione e storage.
 * @param allowedTier Livello di abbonamento attivo
 * @param autoStartSimulator Override booleano opzionale dal provider
 * @returns true se il simulatore deve partire attivo all'avvio
 */
export function resolveInitialSimulatorState(
  allowedTier: TierLevel,
  autoStartSimulator?: boolean
): boolean {
  if (!isBleEnabledForTier(allowedTier)) {
    return false;
  }
  if (typeof autoStartSimulator === 'boolean') {
    return autoStartSimulator;
  }
  if (!resolveDefaultSimulatorEnabled()) {
    return false;
  }
  return readStorageSafe(STORAGE_KEY_BLE_SIMULATOR) === 'true';
}

/**
 * Persiste in sicurezza lo stato attivo/inattivo del simulatore BLE nello storage locale.
 * @param active Stato booleano del simulatore da salvare
 * @returns void
 */
export function persistBleSimulatorPreference(active: boolean): void {
  writeStorageSafe(STORAGE_KEY_BLE_SIMULATOR, String(active));
}

/**
 * Costruisce i metadati tipizzati BleDeviceInfo a partire da un dispositivo Web Bluetooth nativo.
 * @param nativeDevice Istanza Web Bluetooth BluetoothDevice nativa
 * @returns Oggetto BleDeviceInfo pronto per il registro dispositivi
 */
export function buildNativeBleDeviceInfo(nativeDevice: BleDeviceNative): BleDeviceInfo {
  const classification = classifyNativeDevice(nativeDevice);
  return {
    id: nativeDevice.id,
    name: nativeDevice.name ?? `BLE Device (${nativeDevice.id})`,
    type: classification.type,
    connectionStatus: 'disconnected',
    vendorId: classification.vendorId,
    isT7Proprietary: classification.isT7Proprietary,
    batteryLevel: DEFAULT_NATIVE_BATTERY_PCT,
    rssi: DEFAULT_NATIVE_RSSI_DBM
  };
}

/**
 * Invoca il selettore Web Bluetooth filtrato sui servizi GATT consentiti dal Tier corrente.
 * @param allowedTier Tier di abbonamento attivo
 * @returns Dispositivo Web Bluetooth nativo selezionato oppure null se API assente
 */
export async function requestNativeBleDevice(allowedTier: TierLevel): Promise<BleDeviceNative | null> {
  const bluetoothApi = (navigator as unknown as WebBluetoothNavigator).bluetooth;
  if (!bluetoothApi) {
    return null;
  }
  const allowedServices =
    allowedTier === 'tier2' ? T7_PROPRIETARY_SERVICES : UNIVERSAL_GATT_SERVICES;
  return bluetoothApi.requestDevice({
    filters: [{ services: allowedServices }],
    optionalServices: allowedServices
  });
}

/**
 * Valida i prerequisiti Tier e presenza nel registro prima di avviare la connessione a un dispositivo BLE.
 * @param devices Elenco corrente dei dispositivi noti
 * @param deviceId Identificativo del dispositivo target
 * @param allowedTier Tier di abbonamento attivo
 * @returns Dispositivo target valido oppure messaggio di errore localizzato
 */
export function validateBleConnectTarget(
  devices: readonly BleDeviceInfo[],
  deviceId: string,
  allowedTier: TierLevel
): { readonly target: BleDeviceInfo; readonly error: null } | { readonly target: null; readonly error: string } {
  if (!isBleEnabledForTier(allowedTier)) {
    return { target: null, error: MSG_ERR_TIER1_BLE_BLOCKED };
  }
  const target = devices.find((d) => d.id === deviceId);
  if (!target) {
    return { target: null, error: MSG_ERR_DEVICE_NOT_FOUND };
  }
  if (!isDeviceAllowedForTier(target, allowedTier)) {
    return { target: null, error: MSG_ERR_TIER2_PROPRIETARY_ONLY };
  }
  return { target, error: null };
}

export { resolveDefaultSimulatorEnabled };
