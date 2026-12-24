/**
 * src/features/devices/index.ts
 * Barrel export dell'Hub Dispositivi e Matrice Hardware (TASK-040).
 */

export { DeviceManagerView, type DeviceManagerViewProps } from './DeviceManagerView';
export {
  BlePlatformCapabilityBanner,
  DeviceScannerModal,
  canPairDeviceOnTier,
  resolveHardwareMatrixPolicy,
  resolveT7ServiceUuidForDevice,
  type BlePlatformCapabilityBannerProps,
  type DeviceScannerModalProps,
  type HardwareMatrixPolicy,
} from './DeviceScannerModal';
export {
  DeviceTelemetryDiagnostics,
  NOMINAL_SAMPLE_INTERVAL_MS,
  NOMINAL_SAMPLE_RATE_HZ,
  computeTelemetryDiagnostics,
  type TelemetryDiagnosticsSnapshot,
} from './DeviceTelemetryDiagnostics';
