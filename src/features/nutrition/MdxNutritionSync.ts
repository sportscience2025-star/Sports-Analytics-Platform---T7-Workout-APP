/**
 * src/features/nutrition/MdxNutritionSync.ts
 * Connettore deterministico tra i carichi GPS del microciclo MD-X e il fabbisogno glucidico/idrico,
 * con payload strutturato di sincronizzazione della massa magra (FFM) verso Data Analisi.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 e Regola 04.
 */

export type MdxDayCode = 'MD-4' | 'MD-3' | 'MD-2' | 'MD-1' | 'MD' | 'MD+1' | 'MD+2';

export interface MdxLoadNutritionInput {
  readonly athleteId: string;
  readonly mdxDay: MdxDayCode;
  readonly bodyMassKg: number;
  readonly ffmKg: number;
  readonly totalDistanceM: number;
  readonly highSpeedRunningM: number;
}

export interface MdxNutritionSyncPlan {
  readonly mdxDay: MdxDayCode;
  readonly carbGramsPerKg: number;
  readonly dailyCarbsGrams: number;
  readonly dailyProteinGrams: number;
  readonly fluidTargetLiters: number;
  readonly focusLabel: string;
  readonly ffmSyncPayload: {
    readonly athleteId: string;
    readonly ffmKg: number;
    readonly targetModule: 'data_analysis';
    readonly syncedAt: string;
  };
}

const BASE_CARB_G_PER_KG: Readonly<Record<MdxDayCode, number>> = Object.freeze({
  'MD-4': 5.5,
  'MD-3': 6.0,
  'MD-2': 5.5,
  'MD-1': 7.5,
  MD: 8.0,
  'MD+1': 6.0,
  'MD+2': 4.5,
});

const MDX_FOCUS_LABELS: Readonly<Record<MdxDayCode, string>> = Object.freeze({
  'MD-4': 'Ricondizionamento aerobico e ripristino glicogeno moderato',
  'MD-3': 'Alto volume tattico: supporto glucidico elevato',
  'MD-2': 'Rifinitura velocità: mantenimento scorte energetiche',
  'MD-1': 'Ricarica glucidica pre-partita e ottimizzazione idratazione',
  MD: 'Giorno di gara: massima disponibilità glucidica rapida',
  'MD+1': 'Recupero post-gara: ripristino glicogeno e sintesi proteica',
  'MD+2': 'Giornata di scarico: controllo calorico e bilancio idrico',
});

const HIGH_DISTANCE_THRESHOLD_M = 8000;
const HIGH_HSR_THRESHOLD_M = 600;
const GPS_CARB_BONUS_G_PER_KG = 0.5;
const PROTEIN_G_PER_KG_FFM = 2.1;

/**
 * Calcola la periodizzazione nutrizionale MD-X modulata sui carichi GPS e il payload sync FFM.
 */
export function computeMdxCarbPeriodization(input: MdxLoadNutritionInput): MdxNutritionSyncPlan {
  const safeBodyMass = Math.max(30, Number.isFinite(input.bodyMassKg) ? input.bodyMassKg : 70);
  const safeFfm = Math.max(20, Number.isFinite(input.ffmKg) ? input.ffmKg : safeBodyMass * 0.85);
  const safeDist = Math.max(0, Number.isFinite(input.totalDistanceM) ? input.totalDistanceM : 0);
  const safeHsr = Math.max(0, Number.isFinite(input.highSpeedRunningM) ? input.highSpeedRunningM : 0);

  let carbGramsPerKg = BASE_CARB_G_PER_KG[input.mdxDay];
  if (safeDist >= HIGH_DISTANCE_THRESHOLD_M || safeHsr >= HIGH_HSR_THRESHOLD_M) {
    carbGramsPerKg += GPS_CARB_BONUS_G_PER_KG;
  }

  const dailyCarbsGrams = Math.round(safeBodyMass * carbGramsPerKg);
  const dailyProteinGrams = Math.round(safeFfm * PROTEIN_G_PER_KG_FFM);
  const fluidTargetLiters = Math.round((safeBodyMass * 0.035 + safeDist / 10000) * 10) / 10;

  return {
    mdxDay: input.mdxDay,
    carbGramsPerKg,
    dailyCarbsGrams,
    dailyProteinGrams,
    fluidTargetLiters,
    focusLabel: MDX_FOCUS_LABELS[input.mdxDay],
    ffmSyncPayload: {
      athleteId: input.athleteId,
      ffmKg: Math.round(safeFfm * 10) / 10,
      targetModule: 'data_analysis',
      syncedAt: new Date().toISOString(),
    },
  };
}
