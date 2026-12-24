/**
 * src/features/nutrition/SupplementSafetyFilter.ts
 * Validatore deterministico per sicurezza integratori, regola unificata curfew caffeina
 * e verifica wearable a marchio T7 (Piano Pro).
 *
 * Riferimenti:
 * - CAFFEINE_CURFEW_HOUR_24H = 16 (src/types/nutrition.ts) + soglia > 200 mg dopo le 17:00.
 * - Tetto giornaliero caffeina: 400 mg (EFSA).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 e Regola 04.
 */

import { CAFFEINE_CURFEW_HOUR_24H } from '../../types/nutrition';
import type { AisEvidenceGroup } from './SupplementsEvidenceGuide';

export const CAFFEINE_LATE_HOUR_24H = 17;
export const CAFFEINE_LATE_DOSE_LIMIT_MG = 200;
export const CAFFEINE_DAILY_MAX_MG = 400;
export const T7_WEARABLE_PREFIX = 'T7';

export interface SupplementIntakeCheck {
  readonly id: string;
  readonly name: string;
  readonly group: AisEvidenceGroup;
  readonly doseMg: number;
  readonly hour24h: number;
  readonly containsCaffeine: boolean;
}

export interface SupplementSafetyViolation {
  readonly intakeId: string;
  readonly severity: 'warning' | 'blocked';
  readonly code: 'GROUP_D_PROHIBITED' | 'CAFFEINE_CURFEW' | 'CAFFEINE_LATE_HIGH_DOSE' | 'CAFFEINE_DAILY_EXCEEDED';
  readonly message: string;
}

export interface SupplementSafetyReport {
  readonly isSafe: boolean;
  readonly totalCaffeineMg: number;
  readonly violations: readonly SupplementSafetyViolation[];
}

/**
 * Verifica che un dispositivo wearable per l'importazione del dispendio calorico
 * appartenga esclusivamente alla gamma a marchio T7 (handshake GATT proprietario).
 */
export function isT7BrandedWearableDevice(deviceName: string): boolean {
  const clean = (deviceName || '').trim().toUpperCase();
  if (!clean) {
    return false;
  }
  return clean === T7_WEARABLE_PREFIX || clean.startsWith(`${T7_WEARABLE_PREFIX}-`) || clean.startsWith(`${T7_WEARABLE_PREFIX} `);
}

/**
 * Valuta un elenco di assunzioni di integratori e caffeina rispetto a curfew orario,
 * dosaggi massimi e tassonomia AIS Gruppo D.
 */
export function evaluateSupplementSafety(
  intakes: readonly SupplementIntakeCheck[]
): SupplementSafetyReport {
  const violations: SupplementSafetyViolation[] = [];
  let totalCaffeineMg = 0;

  for (const item of intakes) {
    if (item.group === 'D') {
      violations.push({
        intakeId: item.id,
        severity: 'blocked',
        code: 'GROUP_D_PROHIBITED',
        message: `${item.name}: sostanza appartenente al Gruppo D (vietata o ad alto rischio contaminazione).`,
      });
    }

    if (item.containsCaffeine && Number.isFinite(item.doseMg) && item.doseMg > 0) {
      totalCaffeineMg += item.doseMg;

      if (item.hour24h >= CAFFEINE_LATE_HOUR_24H && item.doseMg > CAFFEINE_LATE_DOSE_LIMIT_MG) {
        violations.push({
          intakeId: item.id,
          severity: 'blocked',
          code: 'CAFFEINE_LATE_HIGH_DOSE',
          message: `${item.name}: dose di ${item.doseMg} mg dopo le ${CAFFEINE_LATE_HOUR_24H}:00 superiore al limite di ${CAFFEINE_LATE_DOSE_LIMIT_MG} mg.`,
        });
      } else if (item.hour24h >= CAFFEINE_CURFEW_HOUR_24H) {
        violations.push({
          intakeId: item.id,
          severity: 'warning',
          code: 'CAFFEINE_CURFEW',
          message: `${item.name}: assunzione alle ${item.hour24h}:00 oltre l'orario consigliato (${CAFFEINE_CURFEW_HOUR_24H}:00) per la tutela del sonno.`,
        });
      }
    }
  }

  if (totalCaffeineMg > CAFFEINE_DAILY_MAX_MG) {
    violations.push({
      intakeId: 'daily_total',
      severity: 'blocked',
      code: 'CAFFEINE_DAILY_EXCEEDED',
      message: `Caffeina giornaliera totale (${Math.round(totalCaffeineMg)} mg) superiore al tetto di ${CAFFEINE_DAILY_MAX_MG} mg.`,
    });
  }

  return {
    isSafe: violations.every((v) => v.severity !== 'blocked'),
    totalCaffeineMg: Math.round(totalCaffeineMg),
    violations,
  };
}
