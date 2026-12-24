/**
 * src/features/nutrition/BmrCaloricCalculator.ts
 * Calcolatore deterministico del metabolismo basale (BMR) e del fabbisogno giornaliero (TDEE).
 *
 * Riferimenti scientifici:
 * - Mifflin MD, St Jeor ST et al. (1990). Am J Clin Nutr, 51(2):241-247.
 * - Roza AM, Shizgal HM (1984). Revised Harris-Benedict equation. Am J Clin Nutr, 40(1):168-182.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 04.
 */

import type { BiologicalSex } from '../../types/nutrition';

// Coefficienti Mifflin-St Jeor (1990)
export const MIFFLIN_WEIGHT_COEFF = 10;
export const MIFFLIN_HEIGHT_COEFF = 6.25;
export const MIFFLIN_AGE_COEFF = 5;
export const MIFFLIN_MALE_CONSTANT = 5;
export const MIFFLIN_FEMALE_CONSTANT = -161;

// Coefficienti Harris-Benedict rivista (Roza & Shizgal, 1984)
export const HB_MALE_BASE = 88.362;
export const HB_MALE_WEIGHT_COEFF = 13.397;
export const HB_MALE_HEIGHT_COEFF = 4.799;
export const HB_MALE_AGE_COEFF = 5.677;

export const HB_FEMALE_BASE = 447.593;
export const HB_FEMALE_WEIGHT_COEFF = 9.247;
export const HB_FEMALE_HEIGHT_COEFF = 3.098;
export const HB_FEMALE_AGE_COEFF = 4.33;

export type ActivityLevelId =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

export const ACTIVITY_LEVEL_FACTORS: Readonly<Record<ActivityLevelId, number>> = Object.freeze({
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
});

export const ACTIVITY_LEVEL_LABELS: Readonly<Record<ActivityLevelId, string>> = Object.freeze({
  sedentary: 'Sedentario (poco o nessun esercizio)',
  light: 'Leggermente attivo (1-3 giorni/settimana)',
  moderate: 'Moderatamente attivo (3-5 giorni/settimana)',
  active: 'Molto attivo (6-7 giorni/settimana)',
  very_active: 'Estremamente attivo (doppie sedute / lavoro fisico)',
});

export interface BmrCalculationInput {
  readonly sex: BiologicalSex;
  readonly weightKg: number;
  readonly heightCm: number;
  readonly ageYears: number;
  readonly activityLevel?: ActivityLevelId;
}

export interface BmrCalculationResult {
  readonly mifflinBmrKcal: number;
  readonly harrisBenedictBmrKcal: number;
  readonly tdeeMifflinKcal: number;
  readonly tdeeHarrisKcal: number;
  readonly activityFactor: number;
}

/**
 * Valida i parametri antropometrici obbligatori prima del calcolo BMR/TDEE.
 */
function assertValidBmrInput(input: BmrCalculationInput): void {
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0) {
    throw new Error('Il peso corporeo deve essere maggiore di 0 kg.');
  }
  if (!Number.isFinite(input.heightCm) || input.heightCm <= 0) {
    throw new Error("L'altezza deve essere maggiore di 0 cm.");
  }
  if (!Number.isFinite(input.ageYears) || input.ageYears <= 0) {
    throw new Error("L'età deve essere maggiore di 0 anni.");
  }
  if (input.sex !== 'male' && input.sex !== 'female') {
    throw new Error('Selezionare il sesso biologico (maschio o femmina).');
  }
}

/**
 * Calcola il metabolismo basale (kcal/die) secondo la formula di Mifflin-St Jeor (1990).
 */
export function calculateMifflinStJeorBmr(input: BmrCalculationInput): number {
  assertValidBmrInput(input);
  const constant = input.sex === 'male' ? MIFFLIN_MALE_CONSTANT : MIFFLIN_FEMALE_CONSTANT;
  const raw =
    MIFFLIN_WEIGHT_COEFF * input.weightKg +
    MIFFLIN_HEIGHT_COEFF * input.heightCm -
    MIFFLIN_AGE_COEFF * input.ageYears +
    constant;
  return Math.max(0, Math.round(raw));
}

/**
 * Calcola il metabolismo basale (kcal/die) secondo la formula Harris-Benedict rivista (1984).
 */
export function calculateHarrisBenedictBmr(input: BmrCalculationInput): number {
  assertValidBmrInput(input);
  const raw =
    input.sex === 'male'
      ? HB_MALE_BASE +
        HB_MALE_WEIGHT_COEFF * input.weightKg +
        HB_MALE_HEIGHT_COEFF * input.heightCm -
        HB_MALE_AGE_COEFF * input.ageYears
      : HB_FEMALE_BASE +
        HB_FEMALE_WEIGHT_COEFF * input.weightKg +
        HB_FEMALE_HEIGHT_COEFF * input.heightCm -
        HB_FEMALE_AGE_COEFF * input.ageYears;
  return Math.max(0, Math.round(raw));
}

/**
 * Calcola BMR (Mifflin-St Jeor e Harris-Benedict) e relativo fabbisogno energetico giornaliero TDEE.
 */
export function calculateBmrAndTdee(input: BmrCalculationInput): BmrCalculationResult {
  assertValidBmrInput(input);
  const activityLevel: ActivityLevelId = input.activityLevel ?? 'moderate';
  const activityFactor = ACTIVITY_LEVEL_FACTORS[activityLevel];
  const mifflinBmrKcal = calculateMifflinStJeorBmr(input);
  const harrisBenedictBmrKcal = calculateHarrisBenedictBmr(input);

  return {
    mifflinBmrKcal,
    harrisBenedictBmrKcal,
    tdeeMifflinKcal: Math.round(mifflinBmrKcal * activityFactor),
    tdeeHarrisKcal: Math.round(harrisBenedictBmrKcal * activityFactor),
    activityFactor,
  };
}
