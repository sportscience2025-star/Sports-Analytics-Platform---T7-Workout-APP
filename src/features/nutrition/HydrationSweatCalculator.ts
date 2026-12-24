/**
 * src/features/nutrition/HydrationSweatCalculator.ts
 * Calcolatore deterministico del tasso di sudorazione (Murray & Armstrong) e del reintegro idrico.
 *
 * Formula completa:
 * sweatRate (L/h) = (weightPreKg - weightPostKg + fluidIntakeLiters - urineLossLiters) / (durationMinutes / 60)
 * Reintegro post-esercizio: tra 120% e 150% del deficit idrico (`REHYDRATION_RATIO_MIN`..`MAX`).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 04.
 */

import { REHYDRATION_RATIO_MAX, REHYDRATION_RATIO_MIN } from '../../types/nutrition';

export const MINUTES_PER_HOUR = 60;
export const OVERHYDRATION_WARNING_MESSAGE =
  'Il peso post-allenamento supera il peso pre-allenamento: possibile assunzione eccessiva di liquidi. Non forzare ulteriore reintegro e monitorare l’idratazione.';

export interface HydrationSweatInput {
  readonly weightPreKg: number;
  readonly weightPostKg: number;
  readonly fluidIntakeLiters?: number;
  readonly urineLossLiters?: number;
  readonly durationMinutes: number;
}

export interface HydrationSweatResult {
  readonly netFluidLossLiters: number;
  readonly bodyMassChangePct: number;
  readonly sweatRateLitersPerHour: number;
  readonly rehydrationMinLiters: number;
  readonly rehydrationMaxLiters: number;
  readonly overhydrated: boolean;
  readonly warningMessage: string | null;
}

/**
 * Arrotonda un valore numerico a 2 cifre decimali evitando `-0`.
 */
function roundTwoDecimals(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Calcola tasso di sudorazione orario e intervallo di reintegro idrico post-allenamento
 * con guardie matematiche su durata e pesi.
 */
export function calculateHydrationSweatRate(
  input: HydrationSweatInput
): HydrationSweatResult {
  if (!Number.isFinite(input.durationMinutes) || input.durationMinutes <= 0) {
    throw new Error('La durata della sessione deve essere maggiore di 0 minuti.');
  }
  if (
    !Number.isFinite(input.weightPreKg) ||
    !Number.isFinite(input.weightPostKg) ||
    input.weightPreKg <= 0 ||
    input.weightPostKg <= 0
  ) {
    throw new Error('Il peso pre e post allenamento deve essere maggiore di 0 kg.');
  }

  const fluidIntakeLiters = input.fluidIntakeLiters ?? 0;
  const urineLossLiters = input.urineLossLiters ?? 0;

  if (
    !Number.isFinite(fluidIntakeLiters) ||
    fluidIntakeLiters < 0 ||
    !Number.isFinite(urineLossLiters) ||
    urineLossLiters < 0
  ) {
    throw new Error('I volumi di liquidi assunti e urinari non possono essere negativi.');
  }

  const durationHours = input.durationMinutes / MINUTES_PER_HOUR;
  const massDeltaKg = input.weightPreKg - input.weightPostKg;
  const bodyMassChangePct = roundTwoDecimals(((input.weightPostKg - input.weightPreKg) / input.weightPreKg) * 100);
  const netFluidLossLiters = massDeltaKg + fluidIntakeLiters - urineLossLiters;
  const overhydrated = input.weightPostKg > input.weightPreKg;

  if (overhydrated) {
    return {
      netFluidLossLiters: roundTwoDecimals(Math.max(0, netFluidLossLiters)),
      bodyMassChangePct,
      sweatRateLitersPerHour: roundTwoDecimals(Math.max(0, netFluidLossLiters / durationHours)),
      rehydrationMinLiters: 0,
      rehydrationMaxLiters: 0,
      overhydrated: true,
      warningMessage: OVERHYDRATION_WARNING_MESSAGE,
    };
  }

  const safeLossLiters = Math.max(0, netFluidLossLiters);
  const rawBodyDeficitLiters = Math.max(0, massDeltaKg);

  return {
    netFluidLossLiters: roundTwoDecimals(safeLossLiters),
    bodyMassChangePct,
    sweatRateLitersPerHour: roundTwoDecimals(safeLossLiters / durationHours),
    rehydrationMinLiters: roundTwoDecimals(rawBodyDeficitLiters * REHYDRATION_RATIO_MIN),
    rehydrationMaxLiters: roundTwoDecimals(rawBodyDeficitLiters * REHYDRATION_RATIO_MAX),
    overhydrated: false,
    warningMessage:
      bodyMassChangePct <= -2
        ? 'Perdita di peso pari o superiore al 2%: curare con attenzione il reintegro idrico ed elettrolitico.'
        : null,
  };
}
