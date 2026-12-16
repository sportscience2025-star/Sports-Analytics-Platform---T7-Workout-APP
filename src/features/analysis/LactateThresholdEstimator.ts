/**
 * src/features/analysis/LactateThresholdEstimator.ts
 * Adapter Thin-Client di validazione per protocolli incrementali di lattato T7 (FLOW-4B #10 - Tier 2).
 * Verifica la completezza fisiologica dei campioni `{ step, externalLoad, hrBpm, bloodLactateMmolL }`,
 * vieta la stima di soglie fisse (2.0 / 4.0 mmol/L) dalla sola frequenza cardiaca BLE
 * ed esegue la chiamata server-side tramite `proAnalysisClient.analyzeT7LactateStepTest`.
 *
 * Conforme ad ADR-01 (nessuna formula proprietaria lato client), ADR-03 e Regole 01/02/03.
 */

import {
  proAnalysisClient,
  UNCALIBRATED_HR_PROXY_WARNING,
  type ProAnalysisClient,
  type T7LactateStepResponse,
  type T7LactateStepSampleDto,
} from '../../services/api/pro-analysis-client';
import {
  MAX_BLOOD_LACTATE_MMOLL,
  MAX_HEART_RATE_BPM,
  MIN_BLOOD_LACTATE_MMOLL,
  MIN_HEART_RATE_BPM,
} from '../../types/device';
import type { TierLevel } from '../../types/tier';

// ============================================================================
// COSTANTI FISIOLOGICHE DI VALIDAZIONE CAMPIONI (REGOLA 02)
// ============================================================================

export const LT1_TARGET_MMOLL = 2.0;
export const LT2_TARGET_MMOLL = 4.0;
export const MIN_LACTATE_STEP_STAGES = 3;
export const UNCALIBRATED_HR_PROXY_WARNING_IT = UNCALIBRATED_HR_PROXY_WARNING;

export type LactateValidationMode =
  | 'CALIBRATED_BLOOD_LACTATE'
  | 'UNCALIBRATED_HR_PROXY'
  | 'INSUFFICIENT_DATA';

export interface LactateStepSampleInput {
  readonly step: number;
  readonly externalLoad: number;
  readonly externalLoadUnit: 'km/h' | 'W';
  readonly hrBpm: number;
  readonly bloodLactateMmolL?: number | null;
}

export interface LactateValidationReport {
  readonly mode: LactateValidationMode;
  readonly validCalibratedCount: number;
  readonly validHrOnlyCount: number;
  readonly warningMessage: string | null;
  readonly normalizedSamples: readonly T7LactateStepSampleDto[];
}

export interface RequestLactateThresholdParams {
  readonly tier: TierLevel;
  readonly t7DeviceSerial: string;
  readonly handshakeToken?: string;
  readonly samples: readonly LactateStepSampleInput[];
  readonly client?: ProAnalysisClient;
}

/**
 * Valida una lista di campioni da test incrementale distinguendo tra:
 * - campioni completi con lattato ematico (`CALIBRATED_BLOOD_LACTATE`),
 * - campioni con sola FC e carico esterno (`UNCALIBRATED_HR_PROXY`),
 * - dati insufficienti (`INSUFFICIENT_DATA`).
 *
 * @param samples Array di step incrementali inseriti manualmente o sincronizzati
 * @returns Report strutturato con modalita validata e avviso fisiologico esplicito
 */
export function validateLactateStepSamples(
  samples: readonly LactateStepSampleInput[]
): LactateValidationReport {
  const normalizedSamples: T7LactateStepSampleDto[] = [];
  let validCalibratedCount = 0;
  let validHrOnlyCount = 0;

  for (const sample of samples) {
    const validLoad = Number.isFinite(sample.externalLoad) && sample.externalLoad > 0;
    const validHr =
      Number.isFinite(sample.hrBpm) &&
      sample.hrBpm >= MIN_HEART_RATE_BPM &&
      sample.hrBpm <= MAX_HEART_RATE_BPM;

    if (!validLoad || !validHr) {
      continue;
    }

    const hasBloodLactate =
      typeof sample.bloodLactateMmolL === 'number' &&
      Number.isFinite(sample.bloodLactateMmolL) &&
      sample.bloodLactateMmolL >= MIN_BLOOD_LACTATE_MMOLL &&
      sample.bloodLactateMmolL <= MAX_BLOOD_LACTATE_MMOLL;

    if (hasBloodLactate) {
      validCalibratedCount += 1;
    } else {
      validHrOnlyCount += 1;
    }

    normalizedSamples.push({
      step: Math.max(1, Math.round(sample.step)),
      externalLoad: sample.externalLoad,
      externalLoadUnit: sample.externalLoadUnit,
      hrBpm: Math.round(sample.hrBpm),
      bloodLactateMmolL: hasBloodLactate ? sample.bloodLactateMmolL : null,
    });
  }

  if (validCalibratedCount >= MIN_LACTATE_STEP_STAGES) {
    return {
      mode: 'CALIBRATED_BLOOD_LACTATE',
      validCalibratedCount,
      validHrOnlyCount,
      warningMessage: null,
      normalizedSamples,
    };
  }

  if (normalizedSamples.length > 0) {
    return {
      mode: 'UNCALIBRATED_HR_PROXY',
      validCalibratedCount,
      validHrOnlyCount,
      warningMessage: UNCALIBRATED_HR_PROXY_WARNING_IT,
      normalizedSamples,
    };
  }

  return {
    mode: 'INSUFFICIENT_DATA',
    validCalibratedCount: 0,
    validHrOnlyCount: 0,
    warningMessage:
      'Inserisci almeno 3 step incrementali validi con carico esterno, FC (bpm) e lattato ematico (mmol/L).',
    normalizedSamples: [],
  };
}

/**
 * Inoltra al gateway server-side i campioni validati del test incrementale T7.
 *
 * @param params Parametri del test incrementale e seriale T7
 * @returns Risposta strutturata del BFF con soglie LT1/LT2 o stato proxy FC non calibrato
 */
export async function requestLactateThresholdAnalysis(
  params: RequestLactateThresholdParams
): Promise<T7LactateStepResponse> {
  const client = params.client ?? proAnalysisClient;
  const validation = validateLactateStepSamples(params.samples);

  const response = await client.analyzeT7LactateStepTest({
    tier: params.tier,
    t7DeviceSerial: params.t7DeviceSerial,
    handshakeToken: params.handshakeToken,
    testType: 'INCREMENTAL_LACTATE_STEP',
    samples: validation.normalizedSamples,
  });

  return response.data;
}
