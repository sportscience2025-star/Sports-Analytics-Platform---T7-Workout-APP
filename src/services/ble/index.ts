/**
 * src/services/ble/index.ts
 * Scopo: Barrel export centralizzato per policy BLE, parser GATT binari e simulatore cinematico.
 * Usato da: src/context/BleContext.tsx e moduli di telemetria hardware.
 * Dipende da: src/services/ble/blePolicy, src/services/ble/gattParsers, src/services/ble/simulatedKinematics.
 */

export {
  SIMULATOR_INTERVAL_MS,
  SIMULATED_SCAN_DURATION_MS,
  SIMULATED_CONNECT_DELAY_MS,
  SIMULATED_DISCONNECT_DELAY_MS,
  STORAGE_KEY_BLE_SIMULATOR,
  DEFAULT_ALLOWED_TIER,
  T7_VENDOR_ID,
  SIMULATED_DEVICE_ID_PREFIX,
  GATT_HEART_RATE_MEASUREMENT_CHAR_UUID,
  GATT_CYCLING_POWER_MEASUREMENT_CHAR_UUID,
  GATT_FITNESS_MACHINE_CHAR_UUID,
  GATT_T7_VBT_TELEMETRY_CHAR_UUID,
  GATT_T7_LACTATE_TELEMETRY_CHAR_UUID,
  DEFAULT_NATIVE_BATTERY_PCT,
  DEFAULT_NATIVE_RSSI_DBM,
  MSG_ERR_TIER1_BLE_BLOCKED,
  MSG_ERR_TIER2_PROPRIETARY_ONLY,
  MSG_ERR_DEVICE_NOT_FOUND,
  MSG_ERR_NO_GATT_SERVER,
  MSG_ERR_GATT_SERVICE_NOT_FOUND,
  MSG_ERR_GATT_CONNECTION_FAILED,
  MSG_ERR_SCAN_FAILED,
  T7_PROPRIETARY_SERVICES,
  UNIVERSAL_GATT_SERVICES,
  GATT_SUBSCRIPTION_CANDIDATES,
  checkWebBluetoothSupport,
  isBleEnabledForTier,
  isDeviceAllowedForTier,
  isT7GattServiceUuid,
  isSimulatedDeviceId,
  classifyNativeDevice,
  isBleSimulatorAllowed,
  resolveInitialSimulatorState,
  persistBleSimulatorPreference,
  buildNativeBleDeviceInfo,
  requestNativeBleDevice,
  validateBleConnectTarget,
  resolveDefaultSimulatorEnabled,
  type WebBluetoothFilter,
  type WebBluetoothRequestDeviceOptions,
  type WebBluetoothNavigator,
  type NativeCharacteristicSubscription,
  type NativeSubscriptionEntry,
  type GattParserKind,
  type GattCandidateDescriptor
} from './blePolicy';

export {
  parseHeartRateMeasurement,
  parseVbtTelemetryPacket,
  parseT7LactatePacket,
  buildGattTelemetryUpdater,
  cleanupNativeGattEntry,
  subscribeNativeGattCharacteristics,
  disconnectNativeBleDevice
} from './gattParsers';

export {
  DEFAULT_SIMULATED_DEVICES,
  computeSimulatedKinematics,
  buildInitialSimulatedTelemetry,
  createMockRepetition,
  appendMockRepetitionToTelemetry,
  buildSimulatorTickTelemetry,
  type SimulatedKinematicsSample
} from './simulatedKinematics';
