/**
 * src/features/nutrition/DynamicEnergyAvailabilityEngine.ts
 * Motore deterministico per il monitoraggio continuo dell'Energy Availability (EA)
 * con medie mobili a 3 e 7 giorni, sottrazione del dispendio basale in allenamento (REE_training)
 * e guardie matematiche contro valori FFM non validi o input negativi.
 *
 * Formula (Loucks et al. / IOC Consensus Statement su REDs):
 * EA = (EI - (EEE - REE_training)) / FFM
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 04.
 */

import {
  LEA_THRESHOLD_KCAL_KG_FFM,
  OPTIMAL_EA_THRESHOLD_KCAL_KG_FFM,
  type EnergyAvailabilityStatus,
} from '../../types/nutrition';

export const MIN_VALID_FFM_KG = 20;
export const ROLLING_SHORT_DAYS = 3;
export const ROLLING_LONG_DAYS = 7;
export const STATUS_INSUFFICIENT_BASELINE = 'INSUFFICIENT_BODY_COMP_BASELINE' as const;
export const STATUS_BASELINE_OK = 'VALIDATED_BASELINE' as const;

export interface DailyEaSample {
  readonly dateIso: string;
  readonly energyIntakeKcal: number;
  readonly exerciseEnergyExpenditureKcal: number;
  readonly reeTrainingKcal?: number;
}

export interface DynamicEaInput {
  readonly ffmKg: number;
  readonly hasValidatedBodyComp?: boolean;
  readonly samples: readonly DailyEaSample[];
}

export interface DynamicEaResult {
  readonly baselineStatus: typeof STATUS_BASELINE_OK | typeof STATUS_INSUFFICIENT_BASELINE;
  readonly dailyValues: readonly { readonly dateIso: string; readonly eaKcalPerKgFfm: number }[];
  readonly rolling3dEa: number | null;
  readonly rolling7dEa: number | null;
  readonly status: EnergyAvailabilityStatus | null;
  readonly hasNegativeEaDay: boolean;
  readonly requiresRedFlagAlert: boolean;
  readonly message: string;
}

/**
 * Arrotonda un valore a 1 cifra decimale evitando `-0`.
 */
function roundOneDecimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Calcola la media mobile sugli ultimi `windowDays` valori disponibili.
 */
function computeRollingMean(values: readonly number[], windowDays: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const slice = values.slice(-windowDays);
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return roundOneDecimal(sum / slice.length);
}

/**
 * Valuta l'Energy Availability (EA) giornaliera e su finestra mobile a 3 e 7 giorni.
 */
export function evaluateDynamicEnergyAvailability(input: DynamicEaInput): DynamicEaResult {
  if (
    !Number.isFinite(input.ffmKg) ||
    input.ffmKg <= 0 ||
    input.ffmKg < MIN_VALID_FFM_KG ||
    input.hasValidatedBodyComp === false
  ) {
    return {
      baselineStatus: STATUS_INSUFFICIENT_BASELINE,
      dailyValues: [],
      rolling3dEa: null,
      rolling7dEa: null,
      status: null,
      hasNegativeEaDay: false,
      requiresRedFlagAlert: false,
      message:
        'Baseline di composizione corporea insufficiente (FFM mancante o inferiore a 20 kg): completare una rilevazione validata prima del calcolo EA.',
    };
  }

  const dailyValues: { dateIso: string; eaKcalPerKgFfm: number }[] = [];
  let hasNegativeEaDay = false;

  for (const sample of input.samples) {
    if (!Number.isFinite(sample.energyIntakeKcal) || sample.energyIntakeKcal < 0) {
      throw new Error("L'introito energetico (EI) non può essere negativo.");
    }
    if (
      !Number.isFinite(sample.exerciseEnergyExpenditureKcal) ||
      sample.exerciseEnergyExpenditureKcal < 0
    ) {
      throw new Error('Il dispendio da esercizio (EEE) non può essere negativo.');
    }
    const reeTraining = sample.reeTrainingKcal ?? 0;
    if (!Number.isFinite(reeTraining) || reeTraining < 0) {
      throw new Error('Il metabolismo basale in allenamento (REE) non può essere negativo.');
    }

    const netExerciseCost = Math.max(0, sample.exerciseEnergyExpenditureKcal - reeTraining);
    const ea = (sample.energyIntakeKcal - netExerciseCost) / input.ffmKg;
    if (sample.exerciseEnergyExpenditureKcal > sample.energyIntakeKcal || ea < 0) {
      hasNegativeEaDay = true;
    }
    dailyValues.push({
      dateIso: sample.dateIso,
      eaKcalPerKgFfm: roundOneDecimal(ea),
    });
  }

  if (dailyValues.length === 0) {
    return {
      baselineStatus: STATUS_BASELINE_OK,
      dailyValues: [],
      rolling3dEa: null,
      rolling7dEa: null,
      status: null,
      hasNegativeEaDay: false,
      requiresRedFlagAlert: false,
      message: 'Nessun dato giornaliero disponibile per calcolare la disponibilità energetica.',
    };
  }

  const numericSeries = dailyValues.map((d) => d.eaKcalPerKgFfm);
  const rolling3dEa = computeRollingMean(numericSeries, ROLLING_SHORT_DAYS);
  const rolling7dEa = computeRollingMean(numericSeries, ROLLING_LONG_DAYS);

  const belowLea =
    hasNegativeEaDay ||
    (rolling3dEa !== null && rolling3dEa < LEA_THRESHOLD_KCAL_KG_FFM) ||
    (rolling7dEa !== null && rolling7dEa < LEA_THRESHOLD_KCAL_KG_FFM);

  const status: EnergyAvailabilityStatus = belowLea
    ? 'high_risk_reds'
    : rolling3dEa !== null && rolling3dEa < OPTIMAL_EA_THRESHOLD_KCAL_KG_FFM
      ? 'suboptimal'
      : 'optimal';

  const message =
    status === 'high_risk_reds'
      ? `Allerta bassa disponibilità energetica (sotto la soglia di ${LEA_THRESHOLD_KCAL_KG_FFM} kcal/kg FFM): attivare verifica clinica Human-in-the-Loop.`
      : status === 'suboptimal'
        ? `Disponibilità energetica subottimale (tra ${LEA_THRESHOLD_KCAL_KG_FFM} e ${OPTIMAL_EA_THRESHOLD_KCAL_KG_FFM} kcal/kg FFM): valutare incremento glucidico nei giorni di carico.`
        : 'Disponibilità energetica ottimale in linea con il carico di lavoro corrente.';

  return {
    baselineStatus: STATUS_BASELINE_OK,
    dailyValues,
    rolling3dEa,
    rolling7dEa,
    status,
    hasNegativeEaDay,
    requiresRedFlagAlert: status === 'high_risk_reds',
    message,
  };
}
