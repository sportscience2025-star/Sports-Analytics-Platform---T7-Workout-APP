/**
 * src/features/devices/DeviceScannerModal.tsx
 * Modale accessibile WAI-ARIA (`useModalDialog`) per la scansione dei dispositivi Bluetooth (BLE),
 * verifica dell'handshake crittografico server T7 (`/api/v1/telemetry/t7-device-handshake`) e
 * banner esplicito di compatibilità per iOS Safari PWA (`BlePlatformCapabilityBanner`).
 *
 * Sicurezza:
 * - Nessun riconoscimento tramite `name.includes('t7')`: ammessi solo UUID GATT proprietari
 *   (`GATT_T7_VBT_ENCODER_SERVICE_UUID` / `GATT_T7_LACTATE_SENSOR_SERVICE_UUID`) + `vendorId === T7_VENDOR_ID`.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useState, useCallback } from 'react';
import { T7_VENDOR_ID } from '../../context/BleContext';
import { useModalDialog } from '../../hooks/useModalDialog';
import { proAnalysisClient } from '../../services/api/pro-analysis-client';
import {
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID,
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
  type BleDeviceInfo,
} from '../../types/device';
import {
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  type TierLevel,
} from '../../types/tier';

const MIN_TOUCH_HEIGHT_PX = 44;
const Z_INDEX_SCANNER_MODAL = 80;
const MODAL_BG = '#151921';
const SUBTLE_SURFACE = '#1E2430';
const CARD_BORDER = 'rgba(255, 255, 255, 0.12)';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_SUCCESS = '#12B76A';
const COLOR_WARNING = '#F79009';
const COLOR_DANGER = '#F04438';

const FALLBACK_T7_SERIAL_DEFAULT = 'T7-DEV-0001';

export interface HardwareMatrixPolicy {
  readonly tier: TierLevel;
  readonly allowBleConnection: boolean;
  readonly allowThirdPartyDevices: boolean;
  readonly requireT7ServerHandshake: boolean;
  readonly allowCloudConnectors: boolean;
  readonly summaryLabel: string;
}

/**
 * Determina la matrice di autorizzazione hardware in base al piano di abbonamento attivo.
 * @param tier Livello di abbonamento corrente
 * @returns Policy deterministica di connessione BLE, handshake T7 e connettori cloud
 */
export function resolveHardwareMatrixPolicy(tier: TierLevel): HardwareMatrixPolicy {
  if (tier === TIER_LEVEL_CONSUMER) {
    return {
      tier,
      allowBleConnection: false,
      allowThirdPartyDevices: false,
      requireT7ServerHandshake: false,
      allowCloudConnectors: false,
      summaryLabel: 'Collegamento sensori non disponibile sul piano Base.',
    };
  }
  if (tier === TIER_LEVEL_ELITE) {
    return {
      tier,
      allowBleConnection: true,
      allowThirdPartyDevices: true,
      requireT7ServerHandshake: true,
      allowCloudConnectors: true,
      summaryLabel: 'Hub universale attivo: sensori proprietari T7, sensori di terze parti e connettori cloud.',
    };
  }
  return {
    tier,
    allowBleConnection: true,
    allowThirdPartyDevices: false,
    requireT7ServerHandshake: true,
    allowCloudConnectors: false,
    summaryLabel: 'Connessione consentita solo a dispositivi proprietari T7 con verifica crittografica server.',
  };
}

/**
 * Restituisce l'UUID GATT proprietario T7 solo per dispositivi realmente certificati T7
 * (mai tramite controllo testuale sul nome del dispositivo).
 * @param device Metadati del dispositivo rilevato
 * @returns UUID GATT a 128 bit oppure `null` se dispositivo di terze parti
 */
export function resolveT7ServiceUuidForDevice(device: BleDeviceInfo): string | null {
  if (device.isT7Proprietary !== true || device.vendorId !== T7_VENDOR_ID) {
    return null;
  }
  if (device.type === 'lactate_analyzer') {
    return GATT_T7_LACTATE_SENSOR_SERVICE_UUID;
  }
  return GATT_T7_VBT_ENCODER_SERVICE_UUID;
}

/**
 * Verifica in modo rigoroso se un dispositivo è autorizzato alla connessione sul piano corrente.
 * Ignora volontariamente `device.name` per impedire spoofing di nomi contenenti "T7".
 * @param device Dispositivo BLE candidato
 * @param tier Piano attivo
 * @returns `true` se collegabile
 */
export function canPairDeviceOnTier(device: BleDeviceInfo, tier: TierLevel): boolean {
  const policy = resolveHardwareMatrixPolicy(tier);
  if (!policy.allowBleConnection) {
    return false;
  }
  if (policy.allowThirdPartyDevices) {
    return true;
  }
  return resolveT7ServiceUuidForDevice(device) !== null;
}

export interface BlePlatformCapabilityBannerProps {
  /** Callback rapida per aprire l'import CSV/XLSX e l'inserimento manuale in Data Analysis. */
  readonly onOpenManualImport?: () => void;
  /** Callback rapida per aprire i connettori Cloud Sync / Companion Bridge. */
  readonly onOpenCloudSync?: () => void;
}

/**
 * Banner di avviso per browser privi di Web Bluetooth (es. iOS Safari PWA).
 * Espone esplicitamente i due percorsi operativi alternativi: Companion Native Bridge / Cloud Sync
 * oppure Import CSV/XLSX e inserimento manuale.
 */
export const BlePlatformCapabilityBanner: React.FC<BlePlatformCapabilityBannerProps> = ({
  onOpenManualImport,
  onOpenCloudSync,
}) => (
  <div
    role="status"
    style={{
      backgroundColor: 'rgba(247, 144, 9, 0.12)',
      border: `1px solid ${COLOR_WARNING}`,
      borderRadius: '14px',
      padding: '1rem 1.125rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.75rem',
    }}
  >
    <div>
      <strong style={{ fontSize: '0.9375rem', color: TEXT_PRIMARY }}>
        Bluetooth diretto non supportato su questo browser
      </strong>
      <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
        Su iOS Safari e su alcuni browser desktop la connessione diretta ai sensori Bluetooth non è
        disponibile. Puoi continuare con una delle due alternative operative:
      </p>
    </div>

    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '0.625rem',
      }}
    >
      <button
        type="button"
        onClick={onOpenCloudSync}
        style={{
          minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
          padding: '0.625rem 0.875rem',
          borderRadius: '10px',
          border: `1px solid ${CARD_BORDER}`,
          backgroundColor: SUBTLE_SURFACE,
          color: TEXT_PRIMARY,
          fontSize: '0.8125rem',
          fontWeight: 600,
          textAlign: 'left',
          cursor: onOpenCloudSync ? 'pointer' : 'default',
        }}
      >
        1. Companion Native Bridge / Cloud Sync
      </button>
      <button
        type="button"
        onClick={onOpenManualImport}
        style={{
          minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
          padding: '0.625rem 0.875rem',
          borderRadius: '10px',
          border: `1px solid ${COLOR_ACCENT}`,
          backgroundColor: 'rgba(94, 106, 210, 0.2)',
          color: TEXT_PRIMARY,
          fontSize: '0.8125rem',
          fontWeight: 600,
          textAlign: 'left',
          cursor: onOpenManualImport ? 'pointer' : 'default',
        }}
      >
        2. Import CSV/XLSX e inserimento manuale
      </button>
    </div>
  </div>
);

export interface DeviceScannerModalProps {
  /** Controlla la visibilità della modale di scansione. */
  readonly isOpen: boolean;
  /** Piano di abbonamento attivo. */
  readonly tier: TierLevel;
  /** Elenco dispositivi BLE rilevati o simulati. */
  readonly devices: readonly BleDeviceInfo[];
  /** Stato di scansione attiva. */
  readonly isScanning: boolean;
  /** Indica se il browser corrente supporta Web Bluetooth API. */
  readonly isBluetoothSupported: boolean;
  /** Avvia la scansione BLE. */
  readonly onStartScan: () => Promise<void> | void;
  /** Interrompe la scansione BLE. */
  readonly onStopScan: () => void;
  /** Collega un dispositivo già verificato. */
  readonly onConnectDevice: (deviceId: string) => Promise<boolean>;
  /** Chiusura della modale. */
  readonly onClose: () => void;
  /** Callback opzionale verso import CSV/XLSX manuale. */
  readonly onOpenManualImport?: () => void;
}

/**
 * Modale WAI-ARIA per scansione e associazione controllata dei sensori Bluetooth con handshake T7.
 */
export const DeviceScannerModal: React.FC<DeviceScannerModalProps> = ({
  isOpen,
  tier,
  devices,
  isScanning,
  isBluetoothSupported,
  onStartScan,
  onStopScan,
  onConnectDevice,
  onClose,
  onOpenManualImport,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({ isOpen, onClose });
  const [handshakeStatus, setHandshakeStatus] = useState<string | null>(null);
  const [handshakeError, setHandshakeError] = useState<string | null>(null);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);

  const policy = resolveHardwareMatrixPolicy(tier);

  const handlePairClick = useCallback(
    async (device: BleDeviceInfo): Promise<void> => {
      setHandshakeStatus(null);
      setHandshakeError(null);

      if (!canPairDeviceOnTier(device, tier)) {
        setHandshakeError(
          'Questo sensore di terze parti non è consentito sul piano attivo: collega un dispositivo certificato T7.'
        );
        return;
      }

      setBusyDeviceId(device.id);
      try {
        const t7Uuid = resolveT7ServiceUuidForDevice(device);
        if (t7Uuid && policy.requireT7ServerHandshake) {
          const serial = device.hardwareSerial?.trim() || FALLBACK_T7_SERIAL_DEFAULT;
          const handshake = await proAnalysisClient.verifyT7DeviceHandshake({
            deviceId: device.id,
            deviceSerial: serial,
            serviceUuid: t7Uuid,
            tier,
          });
          if (!handshake.data.verified) {
            setHandshakeError('Verifica crittografica del dispositivo T7 non riuscita.');
            return;
          }
          setHandshakeStatus(`Verifica crittografica T7 completata per ${device.name}.`);
        }

        const connected = await onConnectDevice(device.id);
        if (connected) {
          setHandshakeStatus(`Dispositivo ${device.name} connesso correttamente.`);
        } else {
          setHandshakeError(`Connessione non riuscita per ${device.name}.`);
        }
      } catch (err) {
        setHandshakeError(
          err instanceof Error ? err.message : 'Errore durante la verifica del dispositivo.'
        );
      } finally {
        setBusyDeviceId(null);
      }
    },
    [onConnectDevice, policy.requireT7ServerHandshake, tier]
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX_SCANNER_MODAL,
        backgroundColor: 'rgba(9, 11, 14, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        style={{
          width: '100%',
          maxWidth: '680px',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: MODAL_BG,
          border: `1px solid ${CARD_BORDER}`,
          borderRadius: '18px',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY }}>
              Scansione sensori Bluetooth
            </h2>
            <p id={descriptionId} style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
              {policy.summaryLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
              minWidth: `${MIN_TOUCH_HEIGHT_PX}px`,
              padding: '0 0.875rem',
              borderRadius: '10px',
              border: `1px solid ${CARD_BORDER}`,
              backgroundColor: SUBTLE_SURFACE,
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chiudi
          </button>
        </div>

        {!isBluetoothSupported && (
          <BlePlatformCapabilityBanner onOpenManualImport={onOpenManualImport} />
        )}

        <div style={{ display: 'flex', gap: '0.625rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={isScanning || !policy.allowBleConnection}
            onClick={() => {
              void onStartScan();
            }}
            style={{
              minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
              padding: '0.5rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${COLOR_ACCENT}`,
              backgroundColor: 'rgba(94, 106, 210, 0.22)',
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: isScanning ? 'wait' : 'pointer',
            }}
          >
            {isScanning ? 'Scansione in corso...' : 'Avvia scansione'}
          </button>
          {isScanning && (
            <button
              type="button"
              onClick={onStopScan}
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                padding: '0.5rem 1rem',
                borderRadius: '10px',
                border: `1px solid ${CARD_BORDER}`,
                backgroundColor: SUBTLE_SURFACE,
                color: TEXT_PRIMARY,
                fontSize: '0.875rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Interrompi
            </button>
          )}
        </div>

        {handshakeStatus && (
          <div
            role="status"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${COLOR_SUCCESS}`,
              backgroundColor: 'rgba(18, 183, 106, 0.14)',
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
            }}
          >
            {handshakeStatus}
          </div>
        )}

        {handshakeError && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${COLOR_DANGER}`,
              backgroundColor: 'rgba(240, 68, 56, 0.14)',
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
            }}
          >
            {handshakeError}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
          {devices.map((device) => {
            const allowed = canPairDeviceOnTier(device, tier);
            const isT7 = resolveT7ServiceUuidForDevice(device) !== null;
            const isConnected = device.connectionStatus === 'connected';
            const isBusy = busyDeviceId === device.id;

            return (
              <div
                key={device.id}
                style={{
                  backgroundColor: SUBTLE_SURFACE,
                  border: `1px solid ${isConnected ? COLOR_SUCCESS : CARD_BORDER}`,
                  borderRadius: '12px',
                  padding: '0.875rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
                    <strong style={{ fontSize: '0.9375rem', color: TEXT_PRIMARY }}>{device.name}</strong>
                    <span
                      style={{
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: isT7 ? COLOR_SUCCESS : TEXT_SECONDARY,
                        border: `1px solid ${isT7 ? COLOR_SUCCESS : CARD_BORDER}`,
                      }}
                    >
                      {isT7 ? 'Certificato T7' : 'Terze parti'}
                    </span>
                  </div>
                  <div style={{ marginTop: '0.25rem', fontSize: '0.75rem', color: TEXT_SECONDARY }}>
                    {device.batteryLevel !== undefined ? `Batteria ${device.batteryLevel}%` : 'Batteria n.d.'}
                    {device.rssi !== undefined ? ` · Segnale ${device.rssi} dBm` : ''}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!allowed || isConnected || isBusy}
                  onClick={() => {
                    void handlePairClick(device);
                  }}
                  style={{
                    minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                    minWidth: '148px',
                    padding: '0.5rem 0.875rem',
                    borderRadius: '10px',
                    border: `1px solid ${allowed ? COLOR_ACCENT : CARD_BORDER}`,
                    backgroundColor: allowed ? 'rgba(94, 106, 210, 0.22)' : 'transparent',
                    color: TEXT_PRIMARY,
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    cursor: allowed && !isConnected ? 'pointer' : 'not-allowed',
                    opacity: allowed ? 1 : 0.55,
                  }}
                >
                  {isConnected
                    ? 'Già connesso'
                    : isBusy
                      ? 'Verifica...'
                      : allowed
                        ? isT7
                          ? 'Verifica e collega'
                          : 'Collega sensore'
                        : 'Non consentito'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
