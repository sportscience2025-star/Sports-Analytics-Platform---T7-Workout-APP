/**
 * src/physics/medicine-ball-physics.ts
 * Motore di Fisica Biomeccanica e Cinematica Balistica per Lanci con Palla Medica.
 * Calcola velocità di uscita, potenza propulsiva media e di picco, lavoro meccanico,
 * regressioni empiriche di Sayers/Harman e traiettoria balistica 2D.
 *
 * Riferimenti scientifici:
 * - Sayers et al. (1999) - Medicine ball throw power estimations
 * - Harman et al. (1995) - Ballistic throw power equations
 * - Linthorne (2001) - Projectile dynamics in sports biomechanics
 *
 * Rispetta la Regola 01 (Zero emoji), Regola 02 (Costanti MAIUSCOLE) e Regola R1 (Zero any, TypeScript strict).
 */

import { STANDARD_GRAVITY_MPS2 } from '../types/physics';

export const DEFAULT_RELEASE_ANGLE_DEG = 45.0;
export const MIN_RELEASE_ANGLE_DEG = 5.0;
export const MAX_RELEASE_ANGLE_DEG = 85.0;
export const DEFAULT_RELEASE_HEIGHT_M = 1.0;
export const DEFAULT_PUSH_DURATION_S = 0.18;
export const TRAJECTORY_SAMPLES_COUNT = 30;
export const COS_THETA_MIN_GUARD = 1e-6;
export const DEGREES_TO_RADIANS_DIVISOR = 180.0;
export const MPS_TO_KMH_FACTOR = 3.6;

export const SAYERS_MB_MASS_DIST_COEFF = 21.67;
export const SAYERS_MB_CONSTANT = 1338.0;
export const HARMAN_MB_DIST_COEFF = 61.9;
export const HARMAN_MB_MASS_COEFF = 36.0;
export const HARMAN_MB_CONSTANT = 1822.0;

export const EXTREME_EXIT_VELOCITY_MPS = 35.0;
export const EXTREME_THROW_DISTANCE_M = 30.0;
export const EXTREME_BALL_MASS_KG = 25.0;

const ROUND_ONE_DECIMAL = 10;
const ROUND_TWO_DECIMALS = 100;
const ROUND_THREE_DECIMALS = 1000;

export interface MedicineBallInput {
  mass: number;
  distance: number;
  flightTime?: number;
  releaseAngle?: number;
  releaseHeight?: number;
  pushDuration?: number;
}

export interface TrajectoryPoint {
  x: number;
  y: number;
}

export interface MedicineBallResult {
  valid: boolean;
  isExtreme: boolean;
  exitVelocity: number;
  exitVelocityKmh: number;
  meanPower: number;
  peakPower: number;
  mechanicalWork: number;
  harmanPower: number;
  sayersPower: number;
  flightTimeCalculated: number;
  peakHeight: number;
  trajectory: TrajectoryPoint[];
}

/**
 * Restituisce un risultato balistico nullo e sicuro (valid: false) per input non validi o non finiti.
 *
 * @returns Struttura MedicineBallResult azzerata priva di NaN/Infinity.
 */
function buildInvalidMedicineBallResult(): MedicineBallResult {
  return {
    valid: false,
    isExtreme: false,
    exitVelocity: 0,
    exitVelocityKmh: 0,
    meanPower: 0,
    peakPower: 0,
    mechanicalWork: 0,
    harmanPower: 0,
    sayersPower: 0,
    flightTimeCalculated: 0,
    peakHeight: 0,
    trajectory: [],
  };
}

/**
 * Arrotonda in modo sicuro un valore numerico finito restituendo 0 se non finito.
 *
 * @param value - Numero da arrotondare.
 * @param factor - Fattore decimale di arrotondamento.
 * @returns Valore finito arrotondato.
 */
function roundFinite(value: number, factor: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * factor) / factor;
}

/**
 * Calcola cinematica e potenza per un lancio balistico di palla medica in unità SI.
 * Applica limiti di sicurezza sull'angolo di rilascio [MIN_RELEASE_ANGLE_DEG, MAX_RELEASE_ANGLE_DEG]
 * e guarda esplicitamente cos(theta) per evitare divisioni per zero a 90 gradi.
 *
 * @param input - Parametri del lancio (massa kg, distanza m, angolo gradi, altezza rilascio m, tempo di spinta s).
 * @returns Risultati cinematici e di potenza privi di NaN/Infinity.
 */
export function calculateMedicineBallThrow(input: MedicineBallInput): MedicineBallResult {
  if (!input || typeof input !== 'object') {
    return buildInvalidMedicineBallResult();
  }

  const mass = Number(input.mass);
  const distance = Number(input.distance);
  const g = STANDARD_GRAVITY_MPS2;

  // Controlli rigorosi di finitezza e positività su massa e distanza
  if (!Number.isFinite(mass) || mass <= 0 || !Number.isFinite(distance) || distance <= 0) {
    return buildInvalidMedicineBallResult();
  }

  // Validazione dei parametri opzionali: nessun input non finito è ammesso
  if (input.releaseAngle !== undefined && !Number.isFinite(input.releaseAngle)) {
    return buildInvalidMedicineBallResult();
  }
  if (input.releaseHeight !== undefined && (!Number.isFinite(input.releaseHeight) || input.releaseHeight < 0)) {
    return buildInvalidMedicineBallResult();
  }
  if (input.pushDuration !== undefined && (!Number.isFinite(input.pushDuration) || input.pushDuration <= 0)) {
    return buildInvalidMedicineBallResult();
  }
  if (input.flightTime !== undefined && (!Number.isFinite(input.flightTime) || input.flightTime <= 0)) {
    return buildInvalidMedicineBallResult();
  }

  // Clamping dell'angolo di rilascio all'intervallo fisico sicuro [5°, 85°] per impedire cos(90°) = 0
  const rawThetaDeg = input.releaseAngle ?? DEFAULT_RELEASE_ANGLE_DEG;
  const thetaDeg = Math.max(MIN_RELEASE_ANGLE_DEG, Math.min(MAX_RELEASE_ANGLE_DEG, rawThetaDeg));
  const h0 = input.releaseHeight ?? DEFAULT_RELEASE_HEIGHT_M;
  const pushDuration = input.pushDuration ?? DEFAULT_PUSH_DURATION_S;
  const thetaRad = (thetaDeg * Math.PI) / DEGREES_TO_RADIANS_DIVISOR;

  const cosTheta = Math.cos(thetaRad);
  const sinTheta = Math.sin(thetaRad);
  const tanTheta = Math.tan(thetaRad);

  if (!Number.isFinite(cosTheta) || Math.abs(cosTheta) < COS_THETA_MIN_GUARD) {
    return buildInvalidMedicineBallResult();
  }

  let v0 = 0;
  let flightTime = 0;

  if (input.flightTime !== undefined) {
    flightTime = Number(input.flightTime);
    const denomTime = flightTime * cosTheta;
    v0 = Number.isFinite(denomTime) && denomTime > COS_THETA_MIN_GUARD ? distance / denomTime : 0;
  } else {
    // Risoluzione equazione balistica:
    // y = h0 + x * tan(theta) - (g * x^2) / (2 * v0^2 * cos^2(theta))
    // A terra y = 0:
    // v0 = (x / cos(theta)) * sqrt( g / (2 * (x * tan(theta) + h0)) )
    const denom = 2 * cosTheta * cosTheta * (distance * tanTheta + h0);
    if (Number.isFinite(denom) && denom > COS_THETA_MIN_GUARD) {
      const v0Squared = (g * distance * distance) / denom;
      v0 = v0Squared > 0 ? Math.sqrt(v0Squared) : 0;
      const vy = v0 * sinTheta;
      const discriminant = vy * vy + 2 * g * h0;
      flightTime = discriminant >= 0 ? (vy + Math.sqrt(Math.max(0, discriminant))) / g : 0;
    }
  }

  if (!Number.isFinite(v0) || v0 <= 0) {
    return buildInvalidMedicineBallResult();
  }

  const exitVelocityKmh = roundFinite(v0 * MPS_TO_KMH_FACTOR, ROUND_ONE_DECIMAL);
  const work = 0.5 * mass * v0 * v0 + mass * g * h0;
  const meanPower = pushDuration > 0 ? work / pushDuration : 0;
  const peakPower = 2 * meanPower;

  // Formule empiriche Sayers (1999) e Harman (1995) espresse in Watt
  const sayersPower = Math.max(0, SAYERS_MB_MASS_DIST_COEFF * mass * distance + SAYERS_MB_CONSTANT);
  const harmanPower = Math.max(
    0,
    HARMAN_MB_DIST_COEFF * distance + HARMAN_MB_MASS_COEFF * mass + HARMAN_MB_CONSTANT
  );

  // Calcolo altezza massima di picco della traiettoria (m)
  const vy = v0 * sinTheta;
  const peakHeight = h0 + (vy * vy) / (2 * g);

  // Generazione punti traiettoria 2D con guardia denominatore e campionamento discreto senza drift
  const trajectory: TrajectoryPoint[] = [];
  const stepX = distance / TRAJECTORY_SAMPLES_COUNT;
  const trajectoryDenom = 2 * v0 * v0 * cosTheta * cosTheta;

  if (Number.isFinite(trajectoryDenom) && trajectoryDenom > COS_THETA_MIN_GUARD) {
    for (let i = 0; i <= TRAJECTORY_SAMPLES_COUNT; i++) {
      const currentX = i * stepX;
      const rawY = h0 + currentX * tanTheta - (g * currentX * currentX) / trajectoryDenom;
      trajectory.push({
        x: roundFinite(currentX, ROUND_TWO_DECIMALS),
        y: Math.max(0, roundFinite(rawY, ROUND_TWO_DECIMALS)),
      });
    }
  }

  const isExtreme =
    v0 > EXTREME_EXIT_VELOCITY_MPS ||
    distance > EXTREME_THROW_DISTANCE_M ||
    mass > EXTREME_BALL_MASS_KG;

  return {
    valid: true,
    isExtreme,
    exitVelocity: roundFinite(v0, ROUND_TWO_DECIMALS),
    exitVelocityKmh,
    meanPower: roundFinite(meanPower, ROUND_ONE_DECIMAL),
    peakPower: roundFinite(peakPower, ROUND_ONE_DECIMAL),
    mechanicalWork: roundFinite(work, ROUND_ONE_DECIMAL),
    harmanPower: roundFinite(harmanPower, ROUND_ONE_DECIMAL),
    sayersPower: roundFinite(sayersPower, ROUND_ONE_DECIMAL),
    flightTimeCalculated: roundFinite(flightTime, ROUND_THREE_DECIMALS),
    peakHeight: roundFinite(peakHeight, ROUND_TWO_DECIMALS),
    trajectory,
  };
}
