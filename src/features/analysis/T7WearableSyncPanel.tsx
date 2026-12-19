/**
 * src/features/analysis/T7WearableSyncPanel.tsx
 * Pannello di sincronizzazione esclusiva Wearable Proprietari T7 & Test Lattato (FLOW-4B #10 - Tier 2).
 * Utilizza `useBle()`, verifica crittografica GATT UUID + `verifyT7DeviceHandshake`,
 * gestisce il fallback esplicito su iOS/iPadOS Safari (`!isBluetoothSupported`)
 * e delega al server l'analisi delle soglie LT1/LT2 (vietando stime dalla sola FC BLE).
 *
 * Conforme ad ADR-01, ADR-03 (bpm, mmol/L, km/h, W in tabular-nums) e Regole 01/02/03.
 */

import React, { useMemo, useState } from 'react';
import { isDeviceAllowedForTier } from '../../context/BleContext';
import { useBle } from '../../hooks/useBle';
import { useTier } from '../../hooks/useTier';
import { ApiGatewayError } from '../../services/api/contracts';
import {
  proAnalysisClient,
  type T7DeviceHandshakeResponse,
  type T7LactateStepResponse,
} from '../../services/api/pro-analysis-client';
import {
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID,
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
  type BleConnectionStatus,
  type BleDeviceInfo,
} from '../../types/device';
import { formatHeartRate, formatNumericValue } from '../../utils/number-format';
import {
  requestLactateThresholdAnalysis,
  validateLactateStepSamples,
  type LactateStepSampleInput,
} from './LactateThresholdEstimator';

// ============================================================================
// COSTANTI & CAMPIONI INCREMENTALI PREDEFINITI (REGOLA 02)
// ============================================================================

const MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_T7_SERIAL = 'T7-BIO-4410';
const LACTATE_DECIMALS = 1;

const CONNECTION_STATUS_LABELS_IT: Readonly<Record<BleConnectionStatus, string>> = Object.freeze({
  disconnected: 'Disconnesso',
  connecting: 'In connessione',
  connected: 'Connesso',
  disconnecting: 'In disconnessione',
  error: 'Errore',
});

const INITIAL_STEP_SAMPLES: readonly LactateStepSampleInput[] = Object.freeze([
  { step: 1, externalLoad: 9.0, externalLoadUnit: 'km/h', hrBpm: 135, bloodLactateMmolL: 1.6 },
  { step: 2, externalLoad: 11.0, externalLoadUnit: 'km/h', hrBpm: 152, bloodLactateMmolL: 2.2 },
  { step: 3, externalLoad: 13.0, externalLoadUnit: 'km/h', hrBpm: 172, bloodLactateMmolL: 4.1 },
]);

/**
 * Risolve l'UUID GATT T7 atteso per il dispositivo selezionato.
 */
function resolveT7ServiceUuid(device: BleDeviceInfo): string {
  if (device.type === 'vbt_encoder') {
    return GATT_T7_VBT_ENCODER_SERVICE_UUID;
  }
  return GATT_T7_LACTATE_SENSOR_SERVICE_UUID;
}

/**
 * Pannello BLE T7 Pro con handshake GATT, rilevamento iOS Safari fallback e analisi test lattato.
 *
 * @returns Elemento React per la gestione wearable T7 e soglie metaboliche
 */
export function T7WearableSyncPanel(): React.ReactElement {
  const { tier, isTier3 } = useTier();
  const {
    devices,
    isScanning,
    isBluetoothSupported,
    isSimulatorActive,
    connectionError,
    liveTelemetry,
    startScan,
    connectDevice,
    disconnectDevice,
    toggleSimulator,
  } = useBle();

  const [handshake, setHandshake] = useState<T7DeviceHandshakeResponse | null>(null);
  const [handshakeError, setHandshakeError] = useState<string | null>(null);
  const [isVerifyingHandshake, setIsVerifyingHandshake] = useState<boolean>(false);

  const [samples, setSamples] = useState<LactateStepSampleInput[]>(() => [...INITIAL_STEP_SAMPLES]);
  const [includeBloodLactate, setIncludeBloodLactate] = useState<boolean>(true);
  const [isAnalyzingLactate, setIsAnalyzingLactate] = useState<boolean>(false);
  const [lactateResult, setLactateResult] = useState<T7LactateStepResponse | null>(null);
  const [lactateError, setLactateError] = useState<string | null>(null);

  const effectiveSamples = useMemo<LactateStepSampleInput[]>(
    () =>
      samples.map((s) => ({
        ...s,
        bloodLactateMmolL: includeBloodLactate ? s.bloodLactateMmolL : null,
      })),
    [samples, includeBloodLactate]
  );

  const validationPreview = useMemo(
    () => validateLactateStepSamples(effectiveSamples),
    [effectiveSamples]
  );

  const connectedT7Device = useMemo(
    () => devices.find((d) => d.connectionStatus === 'connected' && d.isT7Proprietary),
    [devices]
  );

  /**
   * Connette un sensore T7 ed esegue l'handshake crittografico server-side su UUID GATT + seriale.
   */
  const handleConnectAndHandshake = async (device: BleDeviceInfo): Promise<void> => {
    setHandshakeError(null);
    setHandshake(null);

    if (!isDeviceAllowedForTier(device, tier)) {
      setHandshakeError(
        `"${device.name}" non è un dispositivo proprietario T7. Nel Piano Pro sono supportati solo i sensori T7.`
      );
      return;
    }

    const connected = await connectDevice(device.id);
    if (!connected) {
      return;
    }

    setIsVerifyingHandshake(true);
    try {
      const response = await proAnalysisClient.verifyT7DeviceHandshake({
        tier,
        deviceId: device.id,
        deviceSerial: device.hardwareSerial ?? DEFAULT_T7_SERIAL,
        serviceUuid: resolveT7ServiceUuid(device),
      });
      setHandshake(response.data);
    } catch (err: unknown) {
      if (err instanceof ApiGatewayError) {
        setHandshakeError(err.message);
      } else {
        setHandshakeError('Verifica crittografica hardware T7 non riuscita.');
      }
    } finally {
      setIsVerifyingHandshake(false);
    }
  };

  /**
   * Aggiorna un campo numerico di una riga del protocollo incrementale.
   */
  const handleUpdateSample = (
    index: number,
    field: 'externalLoad' | 'hrBpm' | 'bloodLactateMmolL',
    rawValue: string
  ): void => {
    const parsed = Number(rawValue);
    setSamples((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) {
          return row;
        }
        return {
          ...row,
          [field]: Number.isFinite(parsed) ? parsed : 0,
        };
      })
    );
  };

  /**
   * Invia i campioni al server BFF (`POST /api/v1/pro/analysis/wearable-t7/lactate`).
   */
  const handleAnalyzeLactate = async (): Promise<void> => {
    setLactateError(null);
    setIsAnalyzingLactate(true);
    try {
      const serial = handshake?.deviceSerial ?? connectedT7Device?.hardwareSerial ?? DEFAULT_T7_SERIAL;
      const result = await requestLactateThresholdAnalysis({
        tier,
        t7DeviceSerial: serial,
        handshakeToken: handshake?.handshakeToken,
        samples: effectiveSamples,
      });
      setLactateResult(result);
    } catch (err: unknown) {
      if (err instanceof ApiGatewayError) {
        setLactateError(err.message);
      } else {
        setLactateError('Errore durante il calcolo server-side delle soglie lattato T7.');
      }
    } finally {
      setIsAnalyzingLactate(false);
    }
  };

  return (
    <section
      aria-label="Sincronizzazione Wearable T7 e Analisi Lattato"
      style={{
        backgroundColor: '#111827',
        border: '1px solid #1f293d',
        borderRadius: '0.85rem',
        padding: '1.15rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        color: '#f8fafc',
      }}
    >
      {/* Header Pannello T7 BLE */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: '#34d399',
            }}
          >
            {isTier3 ? 'Sensori T7 e dispositivi compatibili' : 'Sensori proprietari T7'}
          </span>
          <h3 style={{ margin: '0.2rem 0 0', fontSize: '1.08rem', color: '#f8fafc' }}>
            Sensori T7 e analisi soglie lattato
          </h3>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => toggleSimulator()}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.85rem',
              borderRadius: '0.55rem',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: isSimulatorActive ? 'rgba(52, 211, 153, 0.15)' : '#1e293b',
              color: isSimulatorActive ? '#34d399' : '#f8fafc',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {isSimulatorActive ? 'Simulatore T7 Attivo' : 'Attiva Simulatore T7'}
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => {
              void startScan();
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.95rem',
              borderRadius: '0.55rem',
              border: 'none',
              backgroundColor: '#38bdf8',
              color: '#0b0e14',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: isScanning ? 'wait' : 'pointer',
            }}
          >
            {isScanning ? 'Scansione GATT...' : 'Cerca Wearable T7'}
          </button>
        </div>
      </div>

      {/* Banner Fallback Esplicito iOS / iPadOS Safari (!isBluetoothSupported) */}
      {!isBluetoothSupported ? (
        <div
          role="status"
          data-testid="ios-ble-fallback-banner"
          style={{
            backgroundColor: 'rgba(251, 191, 36, 0.12)',
            border: '1px solid rgba(251, 191, 36, 0.4)',
            borderRadius: '0.65rem',
            padding: '0.8rem 0.95rem',
            fontSize: '0.82rem',
            color: '#fde68a',
            lineHeight: 1.45,
          }}
        >
          <strong>Web Bluetooth non supportato su questo browser (es. iOS/iPadOS Safari PWA):</strong>{' '}
          l&apos;accoppiamento Bluetooth diretto non è esposto da Apple WebKit. Puoi comunque usare
          il <strong>Simulatore T7</strong> oppure inserire manualmente gli step del test lattato qui sotto.
        </div>
      ) : null}

      {/* Lista Dispositivi BLE con Gating T7 Tier 2 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
          gap: '0.65rem',
        }}
      >
        {devices.map((device) => {
          const allowed = isDeviceAllowedForTier(device, tier);
          const isConnected = device.connectionStatus === 'connected';
          return (
            <div
              key={device.id}
              style={{
                backgroundColor: '#0b0e14',
                border: isConnected ? '1px solid #34d399' : '1px solid #1e293b',
                borderRadius: '0.65rem',
                padding: '0.8rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                <strong style={{ fontSize: '0.86rem', color: '#f8fafc' }}>{device.name}</strong>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '0.15rem 0.45rem',
                    borderRadius: '999px',
                    backgroundColor: device.isT7Proprietary
                      ? 'rgba(52, 211, 153, 0.14)'
                      : 'rgba(244, 63, 94, 0.14)',
                    color: device.isT7Proprietary ? '#34d399' : '#fda4af',
                  }}
                >
                  {device.isT7Proprietary ? 'Certificato T7' : 'Terza parte'}
                </span>
              </div>

              <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                {`Stato: ${CONNECTION_STATUS_LABELS_IT[device.connectionStatus] ?? 'Disconnesso'}`}
              </span>

              <button
                type="button"
                disabled={isVerifyingHandshake}
                onClick={() => {
                  if (isConnected) {
                    void disconnectDevice(device.id);
                  } else {
                    void handleConnectAndHandshake(device);
                  }
                }}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0 0.75rem',
                  borderRadius: '0.5rem',
                  border: allowed ? 'none' : '1px solid rgba(244, 63, 94, 0.4)',
                  backgroundColor: isConnected
                    ? '#1e293b'
                    : allowed
                      ? '#34d399'
                      : 'rgba(244, 63, 94, 0.1)',
                  color: isConnected ? '#f8fafc' : allowed ? '#0b0e14' : '#fda4af',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {isConnected
                  ? 'Disconnetti'
                  : allowed
                    ? 'Connetti e verifica sensore T7'
                    : 'Non disponibile nel Piano Pro'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Stato Handshake e Telemetria Live GATT */}
      {handshake ? (
        <div
          role="status"
          style={{
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            borderRadius: '0.6rem',
            padding: '0.7rem 0.9rem',
            fontSize: '0.8rem',
            color: '#6ee7b7',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span>
            Sensore T7 verificato e connesso
          </span>
          <span>
            {liveTelemetry?.heartRateFrame
              ? `FC Live: ${formatHeartRate(liveTelemetry.heartRateFrame.heartRateBpm)}`
              : 'FC Live: -- bpm'}
            {liveTelemetry?.lactateFrame
              ? ` · Lattato GATT: ${formatNumericValue(
                  liveTelemetry.lactateFrame.bloodLactateMmolL,
                  LACTATE_DECIMALS
                )} mmol/L`
              : ''}
          </span>
        </div>
      ) : null}

      {connectionError || handshakeError ? (
        <div
          role="alert"
          style={{
            backgroundColor: 'rgba(244, 63, 94, 0.12)',
            border: '1px solid rgba(244, 63, 94, 0.4)',
            borderRadius: '0.6rem',
            padding: '0.7rem 0.9rem',
            fontSize: '0.8rem',
            color: '#fda4af',
          }}
        >
          {handshakeError ?? connectionError}
        </div>
      ) : null}

      {/* Protocollo Incrementale Lattato + Guardia Proxy FC */}
      <div
        style={{
          backgroundColor: '#0b0e14',
          border: '1px solid #1e293b',
          borderRadius: '0.75rem',
          padding: '0.95rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <strong style={{ fontSize: '0.9rem', color: '#f8fafc' }}>
              Test Incrementale Soglie Lattato (2.0 / 4.0 mmol/L)
            </strong>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.76rem', color: '#94a3b8' }}>
              Richiede step accoppiati: carico esterno, FC (bpm) e prelievo ematico (mmol/L).
            </p>
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', minHeight: `${MIN_TOUCH_TARGET_PX}px`, fontSize: '0.78rem', color: '#cbd5e1', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeBloodLactate}
              onChange={(event) => setIncludeBloodLactate(event.target.checked)}
              style={{ width: '16px', height: '16px' }}
            />
            <span>Includi campioni ematici (mmol/L)</span>
          </label>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {samples.map((row, index) => (
            <div
              key={row.step}
              style={{
                display: 'grid',
                gridTemplateColumns: '64px repeat(3, minmax(0, 1fr))',
                gap: '0.5rem',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
                {`Step ${row.step}`}
              </span>
              <input
                type="number"
                step="0.5"
                aria-label={`Step ${row.step} carico (${row.externalLoadUnit})`}
                value={row.externalLoad}
                onChange={(e) => handleUpdateSample(index, 'externalLoad', e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#f8fafc',
                  padding: '0 0.55rem',
                  fontSize: '0.8rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
              <input
                type="number"
                aria-label={`Step ${row.step} FC (bpm)`}
                value={row.hrBpm}
                onChange={(e) => handleUpdateSample(index, 'hrBpm', e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#f8fafc',
                  padding: '0 0.55rem',
                  fontSize: '0.8rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
              <input
                type="number"
                step="0.1"
                disabled={!includeBloodLactate}
                aria-label={`Step ${row.step} lattato (mmol/L)`}
                value={includeBloodLactate ? (row.bloodLactateMmolL ?? '') : ''}
                placeholder="mmol/L"
                onChange={(e) => handleUpdateSample(index, 'bloodLactateMmolL', e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: includeBloodLactate ? '#111827' : '#020408',
                  color: includeBloodLactate ? '#fbbf24' : '#64748b',
                  padding: '0 0.55rem',
                  fontSize: '0.8rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
            </div>
          ))}
        </div>

        {validationPreview.warningMessage ? (
          <div
            role="alert"
            data-testid="uncalibrated-hr-proxy-warning"
            style={{
              backgroundColor: 'rgba(251, 191, 36, 0.12)',
              border: '1px solid rgba(251, 191, 36, 0.4)',
              borderRadius: '0.55rem',
              padding: '0.65rem 0.85rem',
              fontSize: '0.78rem',
              color: '#fde68a',
            }}
          >
            {validationPreview.warningMessage}
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <button
            type="button"
            disabled={isAnalyzingLactate}
            onClick={() => {
              void handleAnalyzeLactate();
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 1rem',
              borderRadius: '0.55rem',
              border: 'none',
              backgroundColor: '#fbbf24',
              color: '#0b0e14',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: isAnalyzingLactate ? 'wait' : 'pointer',
            }}
          >
            {isAnalyzingLactate ? 'Calcolo soglie in corso...' : 'Calcola soglie lattato'}
          </button>

          {lactateResult ? (
            <div
              style={{
                display: 'flex',
                gap: '1rem',
                flexWrap: 'wrap',
                fontSize: '0.82rem',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span>
                LT1 (2,0 mmol/L):{' '}
                <strong style={{ color: '#34d399' }}>
                  {formatHeartRate(lactateResult.aerobicThresholdEstHr)}
                </strong>
              </span>
              <span>
                LT2 (4,0 mmol/L):{' '}
                <strong style={{ color: '#fbbf24' }}>
                  {formatHeartRate(lactateResult.anaerobicThresholdEstHr)}
                </strong>
              </span>
            </div>
          ) : null}
        </div>

        {lactateError ? (
          <div role="alert" style={{ fontSize: '0.8rem', color: '#fda4af' }}>
            {lactateError}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default T7WearableSyncPanel;
