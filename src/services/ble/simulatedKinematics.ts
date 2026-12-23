/**
 * src/services/ble/simulatedKinematics.ts
 * Scopo: Catalogo dispositivi BLE simulati e generatori cinematici/telemetrici a 10 Hz
 *        conformi alla legge inversa Forza-Velocita e ai vincoli SI (ADR-03).
 * Usato da: src/context/BleContext.tsx, src/services/ble/index.ts.
 * Dipende da: src/types, src/utils/metrology-guard, src/services/ble/blePolicy.
 */

import {
  BleDeviceInfo,
  LiveTelemetryState,
  LinearTransducerRepetition,
  VbtTelemetryFrame,
  HeartRateTelemetryFrame,
  TierLevel,
  MIN_HEART_RATE_BPM,
  MAX_HEART_RATE_BPM,
  MIN_ECCENTRIC_VELOCITY_MPS,
  MAX_VALID_VELOCITY_MPS,
  asMetersPerSecond,
  asWatts,
  asNewtons,
  asMilliseconds
} from '../../types';
import { sanitizeNumeric, clampToRange } from '../../utils/metrology-guard';
import {
  SIMULATOR_INTERVAL_MS,
  T7_VENDOR_ID,
  isBleEnabledForTier
} from './blePolicy';

// ============================================================================
// COSTANTI CINEMATICHE E CATALOGO DISPOSITIVI SIMULATI (REGOLA 02)
// ============================================================================

const MS_PER_MINUTE = 60000;
const MS_PER_SECOND = 1000;
const MM_PER_METER = 1000;
const TWO_PI = Math.PI * 2;

const SIM_CYCLE_TICKS = 20; // Ciclo completo concentrico + eccentrico da 2.0 s a 10 Hz
const SIM_DISPLACEMENT_AMPLITUDE_MM = 240; // Escursione totale 480 mm (0.48 m)
const SIM_DISPLACEMENT_FALLBACK_MM = 240;
const SIM_BASELINE_FORCE_N = 900; // Forza isometrica/carico di riferimento (N)
const SIM_FV_SLOPE_N_PER_MPS = 260; // Pendenza inversa Forza-Velocita (N / (m/s))
const SIM_MIN_FORCE_N = 100;
const SIM_MAX_FORCE_N = 5000;
const SIM_MIN_POWER_W = 0;
const SIM_MAX_POWER_W = 8000;

const SIM_HR_BASELINE_BPM = 142;
const SIM_HR_AMPLITUDE_BPM = 8;
const SIM_HR_FREQUENCY_RAD = 0.15;

const MOCK_REP_BASE_VELOCITY_MPS = 0.72;
const MOCK_REP_VELOCITY_STEP_MPS = 0.04;
const MOCK_REP_VELOCITY_MODULO = 4;
const MOCK_REP_MIN_VELOCITY_MPS = 0.2;
const MOCK_REP_MAX_VELOCITY_MPS = 2.5;
const MOCK_REP_PEAK_VELOCITY_RATIO = 1.38;
const MOCK_REP_MIN_PEAK_VELOCITY_MPS = 0.3;
const MOCK_REP_MAX_PEAK_VELOCITY_MPS = 3.5;
const MOCK_REP_BASELINE_FORCE_N = 920;
const MOCK_REP_FV_SLOPE_N_PER_MPS = 240;
const MOCK_REP_MIN_FORCE_N = 100;
const MOCK_REP_MAX_FORCE_N = 3000;
const MOCK_REP_POWER_FACTOR = 1.15;
const MOCK_REP_MIN_POWER_W = 100;
const MOCK_REP_MAX_POWER_W = 4000;
const MOCK_REP_ROM_METERS = 0.48;
const MOCK_REP_DURATION_MS = 620;

export const DEFAULT_SIMULATED_DEVICES: readonly BleDeviceInfo[] = Object.freeze([
  {
    id: 'sim_vitruve_01',
    name: 'Vitruve Encoder (Simulated)',
    type: 'vbt_encoder',
    connectionStatus: 'disconnected',
    vendorId: 'VITRUVE',
    isT7Proprietary: false,
    batteryLevel: 94,
    rssi: -58,
    firmwareVersion: 'v2.4.1',
    hardwareSerial: 'VIT-SIM-001'
  },
  {
    id: 'sim_polar_01',
    name: 'Polar H10 (Simulated)',
    type: 'heart_rate_strap',
    connectionStatus: 'disconnected',
    vendorId: 'POLAR',
    isT7Proprietary: false,
    batteryLevel: 88,
    rssi: -62,
    firmwareVersion: 'v3.1.0',
    hardwareSerial: 'POL-SIM-002'
  },
  {
    id: 'sim_t7_smartband_01',
    name: 'T7 SmartBand Pro',
    type: 'lactate_analyzer',
    connectionStatus: 'disconnected',
    vendorId: T7_VENDOR_ID,
    isT7Proprietary: true,
    batteryLevel: 96,
    rssi: -52,
    firmwareVersion: 'v1.8.0',
    hardwareSerial: 'T7-SB-PRO-001'
  }
]);

export interface SimulatedKinematicsSample {
  readonly displacementMm: number;
  readonly velocityMps: ReturnType<typeof asMetersPerSecond>;
  readonly forceN: ReturnType<typeof asNewtons>;
  readonly powerW: ReturnType<typeof asWatts>;
}

// ============================================================================
// GENERATORI CINEMATICI E FRAME TELEMETRICI SIMULATI
// ============================================================================

/**
 * Calcola un campione cinematico coerente per fase concentrica/eccentrica e legge inversa Forza-Velocita.
 * Modella lo spostamento y(t) = A(1 - cos(2*pi*phase)) e la derivata v(t) = dy/dt,
 * garantendo F decrescente al crescere di v attorno al carico base e limiti SI rigorosi.
 * @param tick Contatore discreto del timer di simulazione (10 Hz)
 * @returns Campione cinematico validato con unita SI brandizzate
 */
export function computeSimulatedKinematics(tick: number): SimulatedKinematicsSample {
  const phase = (tick % SIM_CYCLE_TICKS) / SIM_CYCLE_TICKS;
  const angleRad = phase * TWO_PI;

  const rawDisplacementMm = SIM_DISPLACEMENT_AMPLITUDE_MM * (1 - Math.cos(angleRad));
  const displacementMm = sanitizeNumeric(rawDisplacementMm, SIM_DISPLACEMENT_FALLBACK_MM);

  // Derivata analitica dello spostamento in m/s: positiva in concentrica (0..0.5), negativa in eccentrica (0.5..1)
  const amplitudeMeters = SIM_DISPLACEMENT_AMPLITUDE_MM / MM_PER_METER;
  const cycleDurationSeconds = (SIM_CYCLE_TICKS * SIMULATOR_INTERVAL_MS) / MS_PER_SECOND;
  const rawVelocityMps = amplitudeMeters * (TWO_PI / cycleDurationSeconds) * Math.sin(angleRad);
  const velocityMps = asMetersPerSecond(
    clampToRange(rawVelocityMps, MIN_ECCENTRIC_VELOCITY_MPS, MAX_VALID_VELOCITY_MPS)
  );

  // Relazione inversa Forza-Velocita: F diminuisce all'aumentare della velocita concentrica
  const rawForceN = SIM_BASELINE_FORCE_N - SIM_FV_SLOPE_N_PER_MPS * velocityMps;
  const forceN = asNewtons(clampToRange(rawForceN, SIM_MIN_FORCE_N, SIM_MAX_FORCE_N));

  const rawPowerW = Math.max(SIM_MIN_POWER_W, forceN * velocityMps);
  const powerW = asWatts(clampToRange(rawPowerW, SIM_MIN_POWER_W, SIM_MAX_POWER_W));

  return {
    displacementMm,
    velocityMps,
    forceN,
    powerW
  };
}

/**
 * Costruisce il frame telemetrico iniziale subito dopo la connessione di un sensore simulato.
 * @param prev Stato telemetrico precedente (o null)
 * @param target Metadati del dispositivo simulato appena connesso
 * @returns Nuovo stato LiveTelemetryState coerente con il tipo di sensore
 */
export function buildInitialSimulatedTelemetry(
  prev: LiveTelemetryState | null,
  target: BleDeviceInfo
): LiveTelemetryState {
  const nowMs = asMilliseconds(Date.now());
  const initialKinematics = computeSimulatedKinematics(1);
  const initialHrBpm = Math.round(
    clampToRange(SIM_HR_BASELINE_BPM, MIN_HEART_RATE_BPM, MAX_HEART_RATE_BPM)
  );

  const nextVbtFrame: VbtTelemetryFrame | null =
    target.type === 'vbt_encoder'
      ? {
          deviceId: target.id,
          deviceType: 'vbt_encoder',
          timestampMs: nowMs,
          sequenceNumber: 1,
          displacementMm: initialKinematics.displacementMm,
          instantVelocityMps: initialKinematics.velocityMps,
          instantForceN: initialKinematics.forceN,
          instantPowerW: initialKinematics.powerW
        }
      : (prev?.vbtFrame ?? null);

  const nextHrFrame: HeartRateTelemetryFrame | null =
    target.type === 'heart_rate_strap' || target.type === 'lactate_analyzer'
      ? {
          deviceId: target.id,
          deviceType: 'heart_rate_strap',
          timestampMs: nowMs,
          sequenceNumber: 1,
          heartRateBpm: initialHrBpm,
          rrIntervalsMs: [asMilliseconds(Math.round(MS_PER_MINUTE / initialHrBpm))]
        }
      : (prev?.heartRateFrame ?? null);

  return {
    vbtFrame: nextVbtFrame,
    heartRateFrame: nextHrFrame,
    lactateFrame: prev?.lactateFrame ?? null,
    latestRepetition: prev?.latestRepetition ?? null,
    repetitionHistory: prev?.repetitionHistory ?? [],
    lastUpdatedMs: nowMs
  };
}

/**
 * Calcola una ripetizione VBT mock fisicamente coerente con la legge inversa Forza-Velocita.
 * @param repNum Numero progressivo della ripetizione
 * @returns Ripetizione completata tipizzata LinearTransducerRepetition
 */
export function createMockRepetition(repNum: number): LinearTransducerRepetition {
  const rawMeanVel =
    MOCK_REP_BASE_VELOCITY_MPS + (repNum % MOCK_REP_VELOCITY_MODULO) * MOCK_REP_VELOCITY_STEP_MPS;
  const meanVel = asMetersPerSecond(
    clampToRange(rawMeanVel, MOCK_REP_MIN_VELOCITY_MPS, MOCK_REP_MAX_VELOCITY_MPS)
  );
  const peakVel = asMetersPerSecond(
    clampToRange(
      meanVel * MOCK_REP_PEAK_VELOCITY_RATIO,
      MOCK_REP_MIN_PEAK_VELOCITY_MPS,
      MOCK_REP_MAX_PEAK_VELOCITY_MPS
    )
  );
  // Forza media inversamente proporzionale alla velocita media propulsiva
  const rawMeanForce = MOCK_REP_BASELINE_FORCE_N - MOCK_REP_FV_SLOPE_N_PER_MPS * meanVel;
  const meanForce = asNewtons(
    clampToRange(rawMeanForce, MOCK_REP_MIN_FORCE_N, MOCK_REP_MAX_FORCE_N)
  );
  const peakPower = asWatts(
    clampToRange(
      meanForce * meanVel * MOCK_REP_POWER_FACTOR,
      MOCK_REP_MIN_POWER_W,
      MOCK_REP_MAX_POWER_W
    )
  );

  return {
    repNumber: repNum,
    meanPropulsiveVelocityMps: meanVel,
    peakVelocityMps: peakVel,
    meanForceN: meanForce,
    peakPowerW: peakPower,
    romMeters: MOCK_REP_ROM_METERS,
    durationMs: asMilliseconds(MOCK_REP_DURATION_MS)
  };
}

/**
 * Aggiorna lo stato telemetrico live inserendo una ripetizione VBT mock completata.
 * @param prev Stato telemetrico precedente (o null)
 * @param completedRep Ripetizione completata da accodare
 * @returns Nuovo stato LiveTelemetryState aggiornato
 */
export function appendMockRepetitionToTelemetry(
  prev: LiveTelemetryState | null,
  completedRep: LinearTransducerRepetition
): LiveTelemetryState {
  const history = prev?.repetitionHistory ?? [];
  const updatedHistory = [...history, completedRep];
  const nowMs = asMilliseconds(Date.now());
  const mockVbtFrame: VbtTelemetryFrame = {
    deviceId: 'sim_vitruve_01',
    deviceType: 'vbt_encoder',
    timestampMs: nowMs,
    sequenceNumber: completedRep.repNumber,
    displacementMm: Math.round(MOCK_REP_ROM_METERS * MM_PER_METER),
    instantVelocityMps: completedRep.meanPropulsiveVelocityMps,
    instantForceN: completedRep.meanForceN,
    instantPowerW: completedRep.peakPowerW
  };

  return {
    vbtFrame: mockVbtFrame,
    heartRateFrame: prev?.heartRateFrame ?? null,
    lactateFrame: prev?.lactateFrame ?? null,
    latestRepetition: completedRep,
    repetitionHistory: updatedHistory,
    lastUpdatedMs: nowMs
  };
}

/**
 * Genera lo stato telemetrico completo per un tick a 10 Hz del simulatore nel rispetto del Tier attivo.
 * @param tick Contatore progressivo del simulatore
 * @param allowedTier Tier di abbonamento corrente
 * @param prev Stato telemetrico precedente (o null)
 * @returns Nuovo stato LiveTelemetryState per il tick corrente
 */
export function buildSimulatorTickTelemetry(
  tick: number,
  allowedTier: TierLevel,
  prev: LiveTelemetryState | null
): LiveTelemetryState {
  const nowMs = asMilliseconds(Date.now());
  const kinematics = computeSimulatedKinematics(tick);

  const vbtDeviceAllowed = allowedTier === 'tier3';
  const vbtFrame: VbtTelemetryFrame | null = vbtDeviceAllowed
    ? {
        deviceId: 'sim_vitruve_01',
        deviceType: 'vbt_encoder',
        timestampMs: nowMs,
        sequenceNumber: tick,
        displacementMm: kinematics.displacementMm,
        instantVelocityMps: kinematics.velocityMps,
        instantForceN: kinematics.forceN,
        instantPowerW: kinematics.powerW
      }
    : null;

  const rawHr = SIM_HR_BASELINE_BPM + Math.sin(tick * SIM_HR_FREQUENCY_RAD) * SIM_HR_AMPLITUDE_BPM;
  const heartRateBpm = Math.round(clampToRange(rawHr, MIN_HEART_RATE_BPM, MAX_HEART_RATE_BPM));

  // In Tier 2 il wearable proprietario T7 SmartBand Pro trasmette telemetria cardiaca;
  // in Tier 3 l'hub universale trasmette anche VBT encoder e fascia Polar H10.
  const hrDeviceId = vbtDeviceAllowed ? 'sim_polar_01' : 'sim_t7_smartband_01';
  const hrFrame: HeartRateTelemetryFrame | null = isBleEnabledForTier(allowedTier)
    ? {
        deviceId: hrDeviceId,
        deviceType: 'heart_rate_strap',
        timestampMs: nowMs,
        sequenceNumber: tick,
        heartRateBpm,
        rrIntervalsMs: [asMilliseconds(Math.round(MS_PER_MINUTE / heartRateBpm))]
      }
    : null;

  return {
    vbtFrame,
    heartRateFrame: hrFrame,
    lactateFrame: prev?.lactateFrame ?? null,
    latestRepetition: prev?.latestRepetition ?? null,
    repetitionHistory: prev?.repetitionHistory ?? [],
    lastUpdatedMs: nowMs
  };
}
