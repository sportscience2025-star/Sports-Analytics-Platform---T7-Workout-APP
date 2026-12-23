/**
 * Scopo: Generatori di tabelle carico-velocità, passi di velocità, progressioni VBT settimanali e zone di forza di Bryan Mann.
 * Usato da: src/physics/physics-engine.ts, src/services/api/local-simulation-adapter.ts.
 * Dipende da: src/types/physics.ts, src/physics/vbt/constants.ts, src/physics/vbt/jumpMetrics.ts.
 */

import type {
  BryanMannZoneRow,
  HybridRegressionResult,
  LoadVelocityTableRow,
  VBTProgressionItem,
  VelocityStepTableRow
} from '../../types/physics';
import {
  DEFAULT_PROGRESSION_WEEKS,
  LOAD_ROUND_STEP_2_5_KG,
  LOAD_ROUND_STEP_5_KG,
  MAX_PROGRESSION_WEEKS,
  MIN_CLAMPED_VELOCITY_MPS,
  STANDARD_GRAVITY_MPS2
} from './constants';
import { calculateForce, calculatePower } from './jumpMetrics';

const PERCENT_SCALE = 100;
const VELOCITY_STEPS_MPS = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3] as const;
const WEEKLY_PROGRESSION_PCTS = [0.70, 0.75, 0.80, 0.85, 0.88, 0.90] as const;

const LOAD_VELOCITY_ZONES = [
  { pct: 0.30, zone: 'Potenza Balistica', color: '#06b6d4' },
  { pct: 0.40, zone: 'Potenza Alta', color: '#10b981' },
  { pct: 0.50, zone: 'Potenza Moderata', color: '#84cc16' },
  { pct: 0.55, zone: 'Ibrida Forza-Vel.', color: '#a3e635' },
  { pct: 0.60, zone: 'Ibrida Forza-Vel.', color: '#eab308' },
  { pct: 0.65, zone: 'Forza-Velocità', color: '#f59e0b' },
  { pct: 0.70, zone: 'Forza-Velocità', color: '#f97316' },
  { pct: 0.75, zone: 'Forza-Resistenza', color: '#f87171' },
  { pct: 0.80, zone: 'Forza Sub-Max', color: '#f43f5e' },
  { pct: 0.85, zone: 'Forza Sub-Max', color: '#fb7185' },
  { pct: 0.90, zone: 'Forza Massimale', color: '#f472b6' },
  { pct: 0.95, zone: 'Forza Massimale', color: '#ff3385' },
  { pct: 1.00, zone: '1RM (MVT)', color: '#ff3366' }
] as const;

/**
 * Genera la tabella carico-velocità per le zone percentuali standard di 1RM (30% - 100%).
 *
 * @param oneRM - 1RM stimato in kg.
 * @param regression - Modello di regressione per calcolare la velocità attesa.
 * @returns Array di righe LoadVelocityTableRow per ogni zona percentuale.
 */
export function generateLoadVelocityTable(
  oneRM: number,
  regression: HybridRegressionResult | null | undefined
): LoadVelocityTableRow[] {
  if (!Number.isFinite(oneRM) || oneRM <= 0 || !regression) return [];

  return LOAD_VELOCITY_ZONES.map((z) => {
    const loadRaw = oneRM * z.pct;
    const load5 = Math.round(loadRaw / LOAD_ROUND_STEP_2_5_KG) * LOAD_ROUND_STEP_2_5_KG;
    const load5kg = Math.round(loadRaw / LOAD_ROUND_STEP_5_KG) * LOAD_ROUND_STEP_5_KG;
    const vel = regression.predictVelocity(loadRaw);
    const velClamped = Number.isFinite(vel) ? Math.max(0, vel) : 0;
    const forceN = loadRaw * STANDARD_GRAVITY_MPS2;
    const power = forceN * velClamped;

    return {
      pct: `${(z.pct * PERCENT_SCALE).toFixed(0)}%`,
      zone: z.zone,
      color: z.color,
      loadRaw: loadRaw.toFixed(1),
      load5kg,
      load2_5kg: load5,
      velocity: velClamped.toFixed(3),
      forceN: forceN.toFixed(0),
      power: power.toFixed(0)
    };
  });
}

/**
 * Genera la tabella carico-velocità per passi fissi di velocità (da 1.0 m/s a 0.3 m/s).
 *
 * @param oneRM - 1RM stimato in kg.
 * @param regression - Modello di regressione per predire il carico.
 * @returns Array di righe VelocityStepTableRow.
 */
export function generateVelocityStepsTable(
  oneRM: number,
  regression: HybridRegressionResult | null | undefined
): VelocityStepTableRow[] {
  if (!regression || typeof regression.predictLoad !== 'function') return [];

  return VELOCITY_STEPS_MPS.map((vTarget) => {
    const rawVal = regression.predictLoad(vTarget);
    const loadRaw = !Number.isFinite(rawVal) ? 0 : Math.max(0, rawVal);
    const load2_5kg = Math.round(loadRaw / LOAD_ROUND_STEP_2_5_KG) * LOAD_ROUND_STEP_2_5_KG;
    const pct1RM = Number.isFinite(oneRM) && oneRM > 0 ? (loadRaw / oneRM) * PERCENT_SCALE : 0;

    return {
      velocity: vTarget.toFixed(1),
      loadRaw: loadRaw.toFixed(1),
      load2_5kg,
      pct: `${pct1RM.toFixed(1)}%`
    };
  });
}

/**
 * Genera una progressione di allenamento settimanale basata su VBT.
 * Limita il numero di settimane a (0, MAX_PROGRESSION_WEEKS] per prevenire allocazioni non finite.
 *
 * @param oneRM - 1RM stimato in kg.
 * @param regression - Modello di regressione per calcolare la velocità attesa.
 * @param weeks - Numero di settimane (default DEFAULT_PROGRESSION_WEEKS, massimo MAX_PROGRESSION_WEEKS).
 * @returns Array di elementi VBTProgressionItem.
 */
export function generateVBTProgression(
  oneRM: number,
  regression: HybridRegressionResult | null | undefined,
  weeks: number = DEFAULT_PROGRESSION_WEEKS
): VBTProgressionItem[] {
  if (!Number.isFinite(weeks) || weeks <= 0 || weeks > MAX_PROGRESSION_WEEKS) {
    return [];
  }

  const safeWeeks = Math.floor(weeks);
  if (safeWeeks <= 0) return [];

  const safeOneRM = Number.isFinite(oneRM) && oneRM > 0 ? oneRM : 0;
  const progression: VBTProgressionItem[] = [];

  for (let i = 0; i < safeWeeks; i++) {
    const targetPct = WEEKLY_PROGRESSION_PCTS[Math.min(i, WEEKLY_PROGRESSION_PCTS.length - 1)];
    const rawLoad = safeOneRM * targetPct;
    const roundedLoad = Math.floor(rawLoad / LOAD_ROUND_STEP_5_KG) * LOAD_ROUND_STEP_5_KG;
    let predictedVel = regression ? regression.predictVelocity(roundedLoad) : 0;
    if (!Number.isFinite(predictedVel)) predictedVel = 0;
    const clampedVel = Math.max(MIN_CLAMPED_VELOCITY_MPS, predictedVel);
    const forceN = roundedLoad * STANDARD_GRAVITY_MPS2;
    const power = forceN * clampedVel;

    progression.push({
      week: i + 1,
      percentage: `${(targetPct * PERCENT_SCALE).toFixed(0)}%`,
      load: roundedLoad,
      velocity: clampedVel.toFixed(3),
      forceN: forceN.toFixed(0),
      force: Math.round(forceN),
      power: Math.round(power),
      powerW: power.toFixed(0)
    });
  }

  return progression;
}

/**
 * Genera la tabella delle 5 zone di forza secondo Bryan Mann.
 * Adatta i cut-off di velocità per esercizi a basso MVT (es. panca o stacco vs squat).
 *
 * @param oneRM - 1RM stimato o noto in kg.
 * @param regression - Modello di regressione per predire la velocità.
 * @param exerciseName - Nome dell'esercizio per la calibrazione MVT.
 * @returns Array di righe BryanMannZoneRow.
 */
export function generateBryanMannVBTTable(
  oneRM: number,
  regression: HybridRegressionResult | null | undefined,
  exerciseName: string = ''
): BryanMannZoneRow[] {
  if (typeof oneRM !== 'number' || !Number.isFinite(oneRM) || oneRM <= 0 || !regression) {
    return [];
  }

  const exStr = typeof exerciseName === 'string' ? exerciseName.toLowerCase() : '';
  const isBenchOrLowMVT =
    exStr.includes('bench') ||
    exStr.includes('panca') ||
    exStr.includes('stacco') ||
    exStr.includes('deadlift') ||
    exStr.includes('chest') ||
    exStr.includes('distensioni');

  const zones = [
    {
      zone: 'Forza Assoluta',
      pctRange: '>90%',
      medianPct: 0.95,
      targetVelocity: isBenchOrLowMVT ? '<0.35 m/s' : '<0.50 m/s',
      color: '#f43f5e'
    },
    {
      zone: 'Forza Accelerativa',
      pctRange: '80-90%',
      medianPct: 0.85,
      targetVelocity: isBenchOrLowMVT ? '0.35 - 0.60 m/s' : '0.50 - 0.75 m/s',
      color: '#f59e0b'
    },
    {
      zone: 'Forza-Velocità',
      pctRange: '60-80%',
      medianPct: 0.70,
      targetVelocity: isBenchOrLowMVT ? '0.60 - 0.85 m/s' : '0.75 - 1.00 m/s',
      color: '#eab308'
    },
    {
      zone: 'Velocità-Forza',
      pctRange: '30-60%',
      medianPct: 0.45,
      targetVelocity: isBenchOrLowMVT ? '0.85 - 1.15 m/s' : '1.00 - 1.30 m/s',
      color: '#10b981'
    },
    {
      zone: 'Forza Iniziale',
      pctRange: '<30%',
      medianPct: 0.225,
      targetVelocity: isBenchOrLowMVT ? '>1.15 m/s' : '>1.30 m/s',
      color: '#06b6d4'
    }
  ];

  return zones.map((z) => {
    let loadRaw = oneRM * z.medianPct;
    if (typeof loadRaw !== 'number' || !Number.isFinite(loadRaw)) loadRaw = 0;

    let load2_5kg = Math.round(loadRaw / LOAD_ROUND_STEP_2_5_KG) * LOAD_ROUND_STEP_2_5_KG;
    if (typeof load2_5kg !== 'number' || !Number.isFinite(load2_5kg)) load2_5kg = 0;

    let velocity = 0;
    if (regression && typeof regression.predictVelocity === 'function') {
      const pv = regression.predictVelocity(load2_5kg);
      if (typeof pv === 'number' && Number.isFinite(pv)) {
        velocity = Math.max(0, pv);
      }
    }

    const forceN = calculateForce(load2_5kg);
    const powerW = calculatePower(forceN, velocity);

    return {
      zone: z.zone,
      pctRange: z.pctRange,
      targetVelocity: z.targetVelocity,
      medianPct: `${(z.medianPct * PERCENT_SCALE).toFixed(1)}%`,
      loadRaw,
      load2_5kg,
      velocity,
      forceN,
      powerW,
      color: z.color
    };
  });
}
