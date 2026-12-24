/**
 * src/features/devices/DeviceManagerView.tsx
 * Vista master dell'Hub Dispositivi (`#dispositivi` — TASK-040).
 * Separa esplicitamente:
 * - Sensori Web Bluetooth GATT (con matrice di abilitazione per piano e handshake server T7)
 * - Connettori Cloud API e Import File (Garmin Connect, Catapult, pedane Kistler/Hawkin via USB/SDK/CSV)
 * Integra `BlePlatformCapabilityBanner` per iOS Safari PWA e `DeviceTelemetryDiagnostics` (ADR-03).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useState } from 'react';
import { FeatureGate } from '../../components/common';
import { getBleDeviceTypeLabel } from '../../components/layout/BleStatusPill';
import { useBle } from '../../hooks/useBle';
import { useTier } from '../../hooks/useTier';
import type { AppModuleId } from '../../types';
import {
  BlePlatformCapabilityBanner,
  DeviceScannerModal,
  canPairDeviceOnTier,
  resolveHardwareMatrixPolicy,
  resolveT7ServiceUuidForDevice,
} from './DeviceScannerModal';
import { DeviceTelemetryDiagnostics } from './DeviceTelemetryDiagnostics';

const PAGE_MAX_WIDTH_PX = 1280;
const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_SUCCESS = '#12B76A';

interface CloudConnectorDescriptor {
  readonly key: string;
  readonly name: string;
  readonly transport: string;
  readonly description: string;
  readonly requiresClubPlan: boolean;
}

const CLOUD_CONNECTORS: readonly CloudConnectorDescriptor[] = Object.freeze([
  {
    key: 'garmin',
    name: 'Garmin Connect',
    transport: 'Cloud API',
    description: 'Sincronizzazione automatica di attività outdoor, carico e frequenza cardiaca.',
    requiresClubPlan: true,
  },
  {
    key: 'catapult',
    name: 'Catapult OpenField',
    transport: 'Cloud API / CSV',
    description: 'Importazione metriche GPS, accelerazioni e distanze ad alta velocità.',
    requiresClubPlan: true,
  },
  {
    key: 'kistler',
    name: 'Pedane di forza Kistler',
    transport: 'USB / SDK / CSV',
    description: 'Acquisizione curve forza-tempo e parametri di salto in newton (N).',
    requiresClubPlan: true,
  },
  {
    key: 'hawkin',
    name: 'Hawkin Dynamics',
    transport: 'Cloud API / CSV',
    description: 'Esportazione e importazione test CMJ, RSI modificato e asimmetrie bilaterali.',
    requiresClubPlan: true,
  },
]);

export interface DeviceManagerViewProps {
  /** Callback opzionale per navigare verso moduli collegati (es. `analysis` per import CSV/XLSX). */
  readonly onNavigateModule?: (moduleId: AppModuleId) => void;
}

/**
 * Vista principale dell'Hub Dispositivi protetta da gating per piano Base vs Professionista/Club.
 */
export const DeviceManagerView: React.FC<DeviceManagerViewProps> = ({ onNavigateModule }) => {
  const { tier, simulatorEnabled } = useTier();
  const {
    devices,
    connectedDevices,
    isScanning,
    isBluetoothSupported,
    isSimulatorActive,
    startScan,
    stopScan,
    connectDevice,
    disconnectDevice,
    toggleSimulator,
  } = useBle();

  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false);
  const policy = resolveHardwareMatrixPolicy(tier);

  const handleOpenManualImport = (): void => {
    setIsScannerOpen(false);
    onNavigateModule?.('analysis');
  };

  return (
    <FeatureGate
      moduleId="devices"
      requiredTier="tier2"
      title="Hub dispositivi riservato al Piano Professionista e Club"
      description="Collega i sensori proprietari T7 nel Piano Professionista oppure sblocca la connettività universale e i connettori cloud nel Piano Club."
    >
      <main
        style={{
          maxWidth: `${PAGE_MAX_WIDTH_PX}px`,
          margin: '0 auto',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
          boxSizing: 'border-box',
        }}
      >
        <header
          style={{
            backgroundColor: CARD_BG,
            border: `1px solid ${CARD_BORDER}`,
            borderRadius: '16px',
            padding: '1.25rem',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: TEXT_PRIMARY }}>
              Hub dispositivi e sensori
            </h1>
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.9375rem', color: TEXT_SECONDARY }}>
              {policy.summaryLabel}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.625rem', flexWrap: 'wrap' }}>
            {simulatorEnabled && (
              <button
                type="button"
                onClick={() => toggleSimulator()}
                style={{
                  minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                  padding: '0.5rem 1rem',
                  borderRadius: '10px',
                  border: `1px solid ${isSimulatorActive ? COLOR_SUCCESS : CARD_BORDER}`,
                  backgroundColor: SUBTLE_SURFACE,
                  color: TEXT_PRIMARY,
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isSimulatorActive ? 'Disattiva simulatore' : 'Attiva simulatore'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                padding: '0.625rem 1.125rem',
                borderRadius: '10px',
                border: `1px solid ${COLOR_ACCENT}`,
                backgroundColor: 'rgba(94, 106, 210, 0.22)',
                color: TEXT_PRIMARY,
                fontSize: '0.875rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Scansiona dispositivi
            </button>
          </div>
        </header>

        {!isBluetoothSupported && (
          <BlePlatformCapabilityBanner
            onOpenManualImport={handleOpenManualImport}
            onOpenCloudSync={handleOpenManualImport}
          />
        )}

        <section
          aria-labelledby="device-ble-section-heading"
          style={{
            backgroundColor: CARD_BG,
            border: `1px solid ${CARD_BORDER}`,
            borderRadius: '16px',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h2 id="device-ble-section-heading" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}>
                Sensori Web Bluetooth GATT
              </h2>
              <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
                Connessione diretta supportata su Chrome, Edge e Android con verifica del dispositivo.
              </p>
            </div>
            <span
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '999px',
                backgroundColor: SUBTLE_SURFACE,
                border: `1px solid ${CARD_BORDER}`,
                fontSize: '0.8125rem',
                fontWeight: 600,
                color: connectedDevices.length > 0 ? COLOR_SUCCESS : TEXT_SECONDARY,
              }}
            >
              {connectedDevices.length} connessi
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '0.75rem',
            }}
          >
            {devices.map((device) => {
              const isConnected = device.connectionStatus === 'connected';
              const isT7 = resolveT7ServiceUuidForDevice(device) !== null;
              const allowed = canPairDeviceOnTier(device, tier);
              return (
                <div
                  key={device.id}
                  style={{
                    backgroundColor: SUBTLE_SURFACE,
                    border: `1px solid ${isConnected ? COLOR_SUCCESS : CARD_BORDER}`,
                    borderRadius: '14px',
                    padding: '1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.625rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <strong style={{ fontSize: '0.9375rem', color: TEXT_PRIMARY }}>{device.name}</strong>
                      <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY, marginTop: '0.2rem' }}>
                        {getBleDeviceTypeLabel(device.type)} · {isT7 ? 'Certificato T7' : 'Terze parti'}
                      </div>
                    </div>
                    <span
                      style={{
                        padding: '0.2rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: isConnected ? COLOR_SUCCESS : TEXT_SECONDARY,
                        border: `1px solid ${isConnected ? COLOR_SUCCESS : CARD_BORDER}`,
                      }}
                    >
                      {isConnected ? 'Connesso' : 'Disconnesso'}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>
                    {device.batteryLevel !== undefined ? `Batteria: ${device.batteryLevel}%` : 'Batteria n.d.'}
                    {device.rssi !== undefined ? ` · Segnale: ${device.rssi} dBm` : ''}
                  </div>

                  <button
                    type="button"
                    disabled={!isConnected && !allowed}
                    onClick={() => {
                      if (isConnected) {
                        void disconnectDevice(device.id);
                      } else {
                        setIsScannerOpen(true);
                      }
                    }}
                    style={{
                      minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                      borderRadius: '10px',
                      border: `1px solid ${isConnected ? CARD_BORDER : allowed ? COLOR_ACCENT : CARD_BORDER}`,
                      backgroundColor: isConnected ? 'transparent' : allowed ? 'rgba(94, 106, 210, 0.2)' : 'transparent',
                      color: TEXT_PRIMARY,
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: isConnected || allowed ? 'pointer' : 'not-allowed',
                      opacity: isConnected || allowed ? 1 : 0.55,
                    }}
                  >
                    {isConnected
                      ? 'Disconnetti'
                      : allowed
                        ? 'Apri verifica e collega'
                        : 'Richiede Piano Club'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-labelledby="device-cloud-section-heading"
          style={{
            backgroundColor: CARD_BG,
            border: `1px solid ${CARD_BORDER}`,
            borderRadius: '16px',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <div>
            <h2 id="device-cloud-section-heading" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}>
              Import file e connettori Cloud API
            </h2>
            <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
              Integrazioni esterne tramite USB, SDK o file CSV/XLSX indipendenti dal Bluetooth del browser.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: '0.75rem',
            }}
          >
            {CLOUD_CONNECTORS.map((connector) => {
              const cloudEnabledForTier = !connector.requiresClubPlan || policy.allowCloudConnectors;
              return (
                <div
                  key={connector.key}
                  style={{
                    backgroundColor: SUBTLE_SURFACE,
                    border: `1px solid ${CARD_BORDER}`,
                    borderRadius: '14px',
                    padding: '1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong style={{ fontSize: '0.9375rem', color: TEXT_PRIMARY }}>{connector.name}</strong>
                      <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>{connector.transport}</span>
                    </div>
                    <p style={{ margin: '0.4rem 0 0', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
                      {connector.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenManualImport}
                    style={{
                      minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                      borderRadius: '10px',
                      border: `1px solid ${cloudEnabledForTier ? COLOR_ACCENT : CARD_BORDER}`,
                      backgroundColor: cloudEnabledForTier ? 'rgba(94, 106, 210, 0.2)' : 'transparent',
                      color: TEXT_PRIMARY,
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {cloudEnabledForTier ? 'Configura o importa CSV' : 'Importa file CSV / XLSX'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <DeviceTelemetryDiagnostics />

        <DeviceScannerModal
          isOpen={isScannerOpen}
          tier={tier}
          devices={devices}
          isScanning={isScanning}
          isBluetoothSupported={isBluetoothSupported}
          onStartScan={startScan}
          onStopScan={stopScan}
          onConnectDevice={connectDevice}
          onClose={() => setIsScannerOpen(false)}
          onOpenManualImport={handleOpenManualImport}
        />
      </main>
    </FeatureGate>
  );
};
