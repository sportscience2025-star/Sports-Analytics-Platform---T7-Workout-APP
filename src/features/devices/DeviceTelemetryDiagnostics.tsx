/**
 * src/features/devices/DeviceTelemetryDiagnostics.tsx
 * Pannello di diagnostica telemetrica SI (ADR-03) su `useBle()`.
 * Monitora frequenza di campionamento (Hz), jitter inter-frame (ms), contatore di sequenza
 * applicativo, pacchetti persi stimati e valori istantanei SI (m/s, W, N, bpm).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useEffect, useRef, useState } from 'react';
import { useBle } from '../../hooks/useBle';
import type { LiveTelemetryState } from '../../types/device';

export const NOMINAL_SAMPLE_INTERVAL_MS = 100;
export const NOMINAL_SAMPLE_RATE_HZ = 10.0;
const MS_PER_SECOND = 1000;
const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_SUCCESS = '#12B76A';
const COLOR_WARNING = '#F79009';
const COLOR_INFO = '#38BDF8';

export interface TelemetryDiagnosticsSnapshot {
  readonly activeSequenceNumber: number | null;
  readonly frameRateHz: number;
  readonly jitterMs: number;
  readonly droppedPackets: number;
  readonly lastIntervalMs: number | null;
}

/**
 * Calcola in modo puro le metriche diagnostiche di continuità del flusso telemetrico.
 * @param telemetry Stato live proveniente da `BleContext`
 * @param prevTimestampMs Timestamp del campione precedente (ms)
 * @param prevSequenceNumber Numero di sequenza del campione precedente
 * @param accumulatedDropped Contatore cumulato dei pacchetti persi rilevati
 * @returns Snapshot aggiornato con Hz, jitter (ms) e sequence counter
 */
export function computeTelemetryDiagnostics(
  telemetry: LiveTelemetryState | null,
  prevTimestampMs: number | null,
  prevSequenceNumber: number | null,
  accumulatedDropped: number = 0
): TelemetryDiagnosticsSnapshot {
  if (!telemetry) {
    return {
      activeSequenceNumber: null,
      frameRateHz: 0,
      jitterMs: 0,
      droppedPackets: accumulatedDropped,
      lastIntervalMs: null,
    };
  }

  const activeFrame = telemetry.vbtFrame ?? telemetry.heartRateFrame ?? telemetry.lactateFrame ?? null;
  const activeSequenceNumber = activeFrame ? activeFrame.sequenceNumber : null;
  const currentTs = Number(telemetry.lastUpdatedMs);

  let lastIntervalMs: number | null = null;
  let frameRateHz = NOMINAL_SAMPLE_RATE_HZ;
  let jitterMs = 0;

  if (prevTimestampMs !== null && currentTs > prevTimestampMs) {
    lastIntervalMs = currentTs - prevTimestampMs;
    frameRateHz = Math.round((MS_PER_SECOND / lastIntervalMs) * 10) / 10;
    jitterMs = Math.round(Math.abs(lastIntervalMs - NOMINAL_SAMPLE_INTERVAL_MS));
  }

  let droppedPackets = accumulatedDropped;
  if (
    prevSequenceNumber !== null &&
    activeSequenceNumber !== null &&
    activeSequenceNumber > prevSequenceNumber + 1
  ) {
    droppedPackets += activeSequenceNumber - prevSequenceNumber - 1;
  }

  return {
    activeSequenceNumber,
    frameRateHz,
    jitterMs,
    droppedPackets,
    lastIntervalMs,
  };
}

/**
 * Scheda compatta KPI per il pannello diagnostico telemetrico.
 */
const DiagnosticKpi: React.FC<{
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly color?: string;
}> = ({ label, value, detail, color = TEXT_PRIMARY }) => (
  <div
    style={{
      backgroundColor: SUBTLE_SURFACE,
      border: `1px solid ${CARD_BORDER}`,
      borderRadius: '12px',
      padding: '0.875rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.25rem',
    }}
  >
    <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>{label}</span>
    <strong
      style={{
        fontSize: '1.25rem',
        fontWeight: 700,
        color,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {value}
    </strong>
    <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>{detail}</span>
  </div>
);

/**
 * Renderizza la diagnostica telemetrica SI in tempo reale collegata a `useBle()`.
 */
export const DeviceTelemetryDiagnostics: React.FC = () => {
  const {
    liveTelemetry,
    vbtVelocity,
    vbtPower,
    vbtForce,
    heartRateBpm,
    repetitionCount,
    connectionStatusLabel,
    clearTelemetry,
  } = useBle();

  const prevTsRef = useRef<number | null>(null);
  const prevSeqRef = useRef<number | null>(null);
  const droppedRef = useRef<number>(0);

  const [snapshot, setSnapshot] = useState<TelemetryDiagnosticsSnapshot>(() =>
    computeTelemetryDiagnostics(liveTelemetry, null, null, 0)
  );

  useEffect(() => {
    const next = computeTelemetryDiagnostics(
      liveTelemetry,
      prevTsRef.current,
      prevSeqRef.current,
      droppedRef.current
    );
    if (liveTelemetry) {
      prevTsRef.current = Number(liveTelemetry.lastUpdatedMs);
      prevSeqRef.current = next.activeSequenceNumber;
      droppedRef.current = next.droppedPackets;
    } else {
      prevTsRef.current = null;
      prevSeqRef.current = null;
      droppedRef.current = 0;
    }
    setSnapshot(next);
  }, [liveTelemetry]);

  const handleClear = (): void => {
    prevTsRef.current = null;
    prevSeqRef.current = null;
    droppedRef.current = 0;
    clearTelemetry();
  };

  return (
    <section
      aria-labelledby="device-diagnostics-heading"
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
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div>
          <h2
            id="device-diagnostics-heading"
            style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}
          >
            Diagnostica telemetrica
          </h2>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
            Stato attuale: {connectionStatusLabel}
          </p>
        </div>

        <button
          type="button"
          onClick={handleClear}
          disabled={!liveTelemetry}
          style={{
            minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
            padding: '0.5rem 1rem',
            borderRadius: '10px',
            border: `1px solid ${CARD_BORDER}`,
            backgroundColor: SUBTLE_SURFACE,
            color: TEXT_PRIMARY,
            fontSize: '0.8125rem',
            fontWeight: 600,
            cursor: liveTelemetry ? 'pointer' : 'not-allowed',
            opacity: liveTelemetry ? 1 : 0.55,
          }}
        >
          Azzera telemetria
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <DiagnosticKpi
          label="Frequenza di campionamento"
          value={liveTelemetry ? `${snapshot.frameRateHz.toFixed(1)} Hz` : '—'}
          detail={`Riferimento ${NOMINAL_SAMPLE_RATE_HZ.toFixed(0)} Hz`}
          color={COLOR_INFO}
        />
        <DiagnosticKpi
          label="Jitter inter-frame"
          value={liveTelemetry ? `${snapshot.jitterMs} ms` : '—'}
          detail="Scostamento rispetto a 100 ms"
          color={snapshot.jitterMs > 30 ? COLOR_WARNING : COLOR_SUCCESS}
        />
        <DiagnosticKpi
          label="Contatore di sequenza"
          value={snapshot.activeSequenceNumber !== null ? `#${snapshot.activeSequenceNumber}` : '—'}
          detail={`Pacchetti persi: ${snapshot.droppedPackets}`}
          color={snapshot.droppedPackets > 0 ? COLOR_WARNING : TEXT_PRIMARY}
        />
        <DiagnosticKpi
          label="Ripetizioni acquisite"
          value={`${repetitionCount}`}
          detail="Serie attiva in memoria"
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <DiagnosticKpi
          label="Velocità istantanea"
          value={vbtVelocity !== null ? `${Number(vbtVelocity).toFixed(2)} m/s` : '—'}
          detail="Encoder lineare VBT"
        />
        <DiagnosticKpi
          label="Potenza istantanea"
          value={vbtPower !== null ? `${Math.round(Number(vbtPower))} W` : '—'}
          detail="Unità SI watt"
        />
        <DiagnosticKpi
          label="Forza istantanea"
          value={vbtForce !== null ? `${Math.round(Number(vbtForce))} N` : '—'}
          detail="Unità SI newton"
        />
        <DiagnosticKpi
          label="Frequenza cardiaca"
          value={heartRateBpm !== null ? `${Math.round(heartRateBpm)} bpm` : '—'}
          detail="Fascia cardio"
        />
      </div>
    </section>
  );
};
