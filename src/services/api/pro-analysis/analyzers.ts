/**
 * src/services/api/pro-analysis/analyzers.ts
 *
 * Scopo:
 * Funzioni helper pure di analisi cinematica 2D (angoli primari/specifici, valgismo reale
 * compensato per aspect ratio, inclinazione pelvica e asimmetria L/R) e interpolazione lineare
 * monotona delle soglie di lattato LT1/LT2 senza estrapolazione fuori intervallo.
 *
 * Usato da:
 * - `src/services/api/pro-analysis-client.ts`
 *
 * Dipende da:
 * - `src/types/device.ts`
 * - `src/services/api/pro-analysis/constants.ts`
 * - `src/services/api/pro-analysis/types.ts`
 *
 * Conforme ad ADR-01, ADR-03, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import {
  MAX_BLOOD_LACTATE_MMOLL,
  MAX_HEART_RATE_BPM,
  MIN_BLOOD_LACTATE_MMOLL,
  MIN_HEART_RATE_BPM,
} from '../../../types/device';
import { TIER_LEVEL_CONSUMER, type TierLevel } from '../../../types/tier';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
} from '../contracts';
import {
  AI_INFERENCE_TIER_PRO_70,
  ALLOWED_T7_SERVICE_UUIDS,
  ASYMMETRY_ALERT_THRESHOLD_PCT,
  DEFAULT_ASPECT_RATIO_16_9,
  DEFAULT_ASYMMETRY_PCT,
  DEFAULT_HIP_ANGLE_DEG,
  DEFAULT_KNEE_FLEXION_DEG,
  DEFAULT_KNEE_VALGUS_DEG,
  DEFAULT_PELVIC_TILT_DEG,
  DEFAULT_PELVIC_TILT_FALLBACK_DEG,
  DEG_CONV,
  ERR_NON_T7_WEARABLE,
  ERR_PRO_TIER_REQUIRED,
  HTTP_STATUS_BAD_REQUEST,
  KNEE_VALGUS_ALERT_THRESHOLD_DEG,
  LT1_MMOLL,
  LT2_MMOLL,
  MIN_ASYMMETRY_BASE,
  MIN_CALIBRATED_LACTATE_SAMPLES,
  MIN_LACTATE_SPAN,
  MIN_PELVIC_DX,
  MIN_VECTOR_MAGNITUDE,
  PELVIC_TILT_ALERT_THRESHOLD_DEG,
  PERCENT_SCALE,
  STRAIGHT_ANGLE_DEG,
  T7_SERIAL_PATTERN,
  UNCALIBRATED_HR_PROXY_WARNING,
} from './constants';
import type {
  PoseLandmark2D,
  ProLiveCorrectionCue,
  ProLiveSessionResponse,
  T7LactateStepResponse,
  T7LactateStepSampleDto,
} from './types';

/** Campione di lattato incrementale con valore ematico numerico verificato */
export type CalibratedLactateSample = T7LactateStepSampleDto & { bloodLactateMmolL: number };

/**
 * Ricerca un landmark 2D nella lista tramite il suo identificativo esatto.
 *
 * @param landmarks - Elenco landmark estratti dal frame
 * @param id - Identificativo anatomico cercato (es. `hip_r`, `knee_r`)
 * @returns Landmark trovato oppure `undefined`
 */
function findLandmark(
  landmarks: readonly PoseLandmark2D[],
  id: string
): PoseLandmark2D | undefined {
  return landmarks.find((lm) => lm.id === id);
}

/**
 * Verifica che un landmark 2D esista e possieda coordinate numeriche finite.
 *
 * @param landmark - Landmark opzionale
 * @returns `true` se definito con `x` e `y` finiti
 */
function isFiniteLandmark(landmark: PoseLandmark2D | undefined): landmark is PoseLandmark2D {
  return (
    landmark !== undefined &&
    Number.isFinite(landmark.x) &&
    Number.isFinite(landmark.y)
  );
}

/**
 * Calcola l'angolo articolare in gradi tra due vettori 2D usando `Math.acos` con clamping `[-1, 1]`.
 *
 * @param uX - Componente X primo vettore
 * @param uY - Componente Y primo vettore
 * @param vX - Componente X secondo vettore
 * @param vY - Componente Y secondo vettore
 * @returns Angolo in gradi oppure `null` se un vettore è degenere
 */
function computeVectorAngleDeg(uX: number, uY: number, vX: number, vY: number): number | null {
  const mag = Math.hypot(uX, uY) * Math.hypot(vX, vY);
  if (!Number.isFinite(mag) || mag <= MIN_VECTOR_MAGNITUDE) {
    return null;
  }
  const cos = Math.min(1, Math.max(-1, (uX * vX + uY * vY) / mag));
  const angle = Math.acos(cos) * DEG_CONV;
  return Number.isFinite(angle) ? angle : null;
}

/**
 * Filtra i campioni di lattato mantenendo solo misurazioni ematiche e cardiache fisiologicamente valide.
 *
 * @param samples - Campioni grezzi del test incrementale
 * @returns Campioni calibrati con `bloodLactateMmolL`, `externalLoad` e `hrBpm` nei range consentiti
 */
export function filterCalibratedLactateSamples(
  samples: readonly T7LactateStepSampleDto[]
): CalibratedLactateSample[] {
  return samples.filter(
    (s): s is CalibratedLactateSample =>
      typeof s.bloodLactateMmolL === 'number' &&
      Number.isFinite(s.bloodLactateMmolL) &&
      s.bloodLactateMmolL >= MIN_BLOOD_LACTATE_MMOLL &&
      s.bloodLactateMmolL <= MAX_BLOOD_LACTATE_MMOLL &&
      Number.isFinite(s.externalLoad) &&
      s.externalLoad > 0 &&
      Number.isFinite(s.hrBpm) &&
      s.hrBpm >= MIN_HEART_RATE_BPM &&
      s.hrBpm <= MAX_HEART_RATE_BPM
  );
}

/**
 * Interpola linearmente frequenza cardiaca e carico esterno per una concentrazione target di lattato.
 * Richiede una curva monotona ordinata per lattato ematico e non effettua mai estrapolazione oltre
 * l'intervallo osservato: restituisce `null` se la soglia cade fuori dal range dei campioni.
 *
 * @param samples - Campioni ematici calibrati
 * @param targetLactateMmol - Soglia target in mmol/L (es. 2.0 per LT1 o 4.0 per LT2)
 * @returns Coppia `{ hrBpm, externalLoad }` interpolata oppure `null` se fuori intervallo
 */
export function interpolateThresholdFromSamples(
  samples: readonly CalibratedLactateSample[],
  targetLactateMmol: number
): { hrBpm: number; externalLoad: number } | null {
  if (!Number.isFinite(targetLactateMmol) || samples.length < 2) {
    return null;
  }

  const validSamples = samples.filter(
    (s) =>
      Number.isFinite(s.bloodLactateMmolL) &&
      Number.isFinite(s.hrBpm) &&
      Number.isFinite(s.externalLoad)
  );
  if (validSamples.length < 2) {
    return null;
  }

  const sortedByLactate = [...validSamples].sort(
    (a, b) =>
      a.bloodLactateMmolL - b.bloodLactateMmolL ||
      a.externalLoad - b.externalLoad ||
      a.step - b.step
  );

  const minObserved = sortedByLactate[0].bloodLactateMmolL;
  const maxObserved = sortedByLactate[sortedByLactate.length - 1].bloodLactateMmolL;
  if (targetLactateMmol < minObserved || targetLactateMmol > maxObserved) {
    return null;
  }

  for (let i = 0; i < sortedByLactate.length - 1; i += 1) {
    const a = sortedByLactate[i];
    const b = sortedByLactate[i + 1];

    if (targetLactateMmol >= a.bloodLactateMmolL && targetLactateMmol <= b.bloodLactateMmolL) {
      const span = b.bloodLactateMmolL - a.bloodLactateMmolL;
      const ratio =
        Math.abs(span) < MIN_LACTATE_SPAN ? 0.5 : (targetLactateMmol - a.bloodLactateMmolL) / span;
      const hrBpm = Math.round(a.hrBpm + ratio * (b.hrBpm - a.hrBpm));
      const externalLoad = Number(
        (a.externalLoad + ratio * (b.externalLoad - a.externalLoad)).toFixed(1)
      );
      if (!Number.isFinite(hrBpm) || !Number.isFinite(externalLoad)) {
        return null;
      }
      return { hrBpm, externalLoad };
    }
  }

  return null;
}

/**
 * Deriva gli angoli primari/specifici e le correzioni live AI 70% dai landmark compatti inviati dal Worker.
 *
 * @param landmarks - Array di landmark 2D normalizzati
 * @param aspectRatio - Aspect ratio del frame video (default 16:9)
 * @returns Angoli cinematici, cue correttivi e sintesi testuale
 */
export function deriveLiveCorrectionsFromLandmarks(
  landmarks: readonly PoseLandmark2D[],
  aspectRatio: number = DEFAULT_ASPECT_RATIO_16_9
): {
  primaryAngles: ProLiveSessionResponse['primaryAngles'];
  specificAngles: ProLiveSessionResponse['specificAngles'];
  realtimeCorrections: readonly ProLiveCorrectionCue[];
  summaryConsiderations: string;
} {
  const safeAspect =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? aspectRatio
      : DEFAULT_ASPECT_RATIO_16_9;

  const hipR = findLandmark(landmarks, 'hip_r');
  const hipL = findLandmark(landmarks, 'hip_l');
  const kneeR = findLandmark(landmarks, 'knee_r');
  const kneeL = findLandmark(landmarks, 'knee_l');
  const ankleR = findLandmark(landmarks, 'ankle_r');
  const shoulderR = findLandmark(landmarks, 'shoulder_r');

  let kneeFlexionDeg = DEFAULT_KNEE_FLEXION_DEG;
  let hipAngleDeg = DEFAULT_HIP_ANGLE_DEG;
  let kneeValgusDeg = DEFAULT_KNEE_VALGUS_DEG;
  let pelvicTiltDeg = DEFAULT_PELVIC_TILT_DEG;
  let asymmetryLeftRightPct = DEFAULT_ASYMMETRY_PCT;

  if (isFiniteLandmark(hipR) && isFiniteLandmark(kneeR) && isFiniteLandmark(ankleR)) {
    const uX = hipR.x - kneeR.x;
    const uY = hipR.y - kneeR.y;
    const vX = ankleR.x - kneeR.x;
    const vY = ankleR.y - kneeR.y;
    const rawKneeAngle = computeVectorAngleDeg(uX, uY, vX, vY);
    if (rawKneeAngle !== null) {
      kneeFlexionDeg = Number(rawKneeAngle.toFixed(1));
    }

    // Angolo frontale di valgismo reale in gradi compensato per aspect ratio dell'immagine
    const scaledUX = uX * safeAspect;
    const scaledVX = vX * safeAspect;
    const dot = scaledUX * scaledVX + uY * vY;
    const crossMag = Math.abs(scaledUX * vY - uY * scaledVX);
    const frontalAngleDeg = computeVectorAngleDeg(scaledUX, uY, scaledVX, vY);
    if (frontalAngleDeg !== null && Number.isFinite(dot) && Number.isFinite(crossMag)) {
      const valgusFromAtan2 = Math.atan2(crossMag, -dot) * DEG_CONV;
      const valgusFromAcos = Math.abs(STRAIGHT_ANGLE_DEG - frontalAngleDeg);
      const resolvedValgus = Number.isFinite(valgusFromAtan2) ? valgusFromAtan2 : valgusFromAcos;
      kneeValgusDeg = Number(resolvedValgus.toFixed(1));
    }
  }

  if (isFiniteLandmark(shoulderR) && isFiniteLandmark(hipR) && isFiniteLandmark(kneeR)) {
    const uX = shoulderR.x - hipR.x;
    const uY = shoulderR.y - hipR.y;
    const vX = kneeR.x - hipR.x;
    const vY = kneeR.y - hipR.y;
    const rawHipAngle = computeVectorAngleDeg(uX, uY, vX, vY);
    if (rawHipAngle !== null) {
      hipAngleDeg = Number(rawHipAngle.toFixed(1));
    }
  }

  if (isFiniteLandmark(hipR) && isFiniteLandmark(hipL)) {
    const dx = Math.abs(hipR.x - hipL.x);
    const dy = Math.abs(hipR.y - hipL.y);
    pelvicTiltDeg =
      dx > MIN_PELVIC_DX
        ? Number((Math.atan2(dy, dx) * DEG_CONV).toFixed(1))
        : DEFAULT_PELVIC_TILT_FALLBACK_DEG;
  }

  if (
    isFiniteLandmark(kneeR) &&
    isFiniteLandmark(kneeL) &&
    isFiniteLandmark(hipR) &&
    isFiniteLandmark(hipL)
  ) {
    const diff = Math.abs(Math.abs(kneeR.y - hipR.y) - Math.abs(kneeL.y - hipL.y));
    const base = Math.max(
      MIN_ASYMMETRY_BASE,
      (Math.abs(kneeR.y - hipR.y) + Math.abs(kneeL.y - hipL.y)) / 2
    );
    asymmetryLeftRightPct = Number(((diff / base) * PERCENT_SCALE).toFixed(1));
  }

  const cues: ProLiveCorrectionCue[] = [];
  if (kneeValgusDeg >= KNEE_VALGUS_ALERT_THRESHOLD_DEG) {
    cues.push({
      timestampSec: 0,
      severity: 'critical',
      note: 'Valgismo dinamico ginocchio rilevato: allinea rotula sul secondo dito del piede.',
    });
  }
  if (pelvicTiltDeg >= PELVIC_TILT_ALERT_THRESHOLD_DEG) {
    cues.push({
      timestampSec: 0,
      severity: 'warning',
      note: 'Inclinazione pelvica laterale: stabilizza il bacino in fase di appoggio.',
    });
  }
  if (asymmetryLeftRightPct >= ASYMMETRY_ALERT_THRESHOLD_PCT) {
    cues.push({
      timestampSec: 0,
      severity: 'warning',
      note: `Asimmetria bilaterale ${asymmetryLeftRightPct.toFixed(1)}%: verifica distribuzione carico L/R.`,
    });
  }
  if (cues.length === 0) {
    cues.push({
      timestampSec: 0,
      severity: 'info',
      note: 'Allineamento segmentale entro i parametri fisiologici di riferimento.',
    });
  }

  const summaryConsiderations =
    cues[0].severity === 'info'
      ? 'Controllo cinematico adeguato con deviazione frontale e asimmetria nei limiti di sicurezza.'
      : `Rilevate compensazioni cinematiche (${cues.map((c) => c.note).join(' ')})`;

  return {
    primaryAngles: { kneeFlexionDeg, hipAngleDeg },
    specificAngles: { kneeValgusDeg, pelvicTiltDeg, asymmetryLeftRightPct },
    realtimeCorrections: cues,
    summaryConsiderations,
  };
}

/**
 * Calcola la risposta completa del test incrementale lattato T7 applicando la soglia
 * minima di 3 campioni ematici reali e senza alcuna estrapolazione fuori intervallo.
 *
 * @param samples - Campioni grezzi del test incrementale
 * @returns Oggetto `T7LactateStepResponse` in modalità calibrata oppure proxy FC non calibrata
 */
export function evaluateLactateStepSamples(
  samples: readonly T7LactateStepSampleDto[]
): T7LactateStepResponse {
  const calibratedSamples = filterCalibratedLactateSamples(samples);
  if (calibratedSamples.length < MIN_CALIBRATED_LACTATE_SAMPLES) {
    return {
      status: 'success',
      mode: 'UNCALIBRATED_HR_PROXY',
      inferenceTier: AI_INFERENCE_TIER_PRO_70,
      aerobicThresholdEstHr: null,
      anaerobicThresholdEstHr: null,
      aerobicThresholdEstLoad: null,
      anaerobicThresholdEstLoad: null,
      warningMessage: UNCALIBRATED_HR_PROXY_WARNING,
      computedAt: new Date().toISOString(),
    };
  }

  const sorted = [...calibratedSamples].sort(
    (a, b) =>
      a.bloodLactateMmolL - b.bloodLactateMmolL ||
      a.externalLoad - b.externalLoad ||
      a.step - b.step
  );
  const minLactate = sorted[0].bloodLactateMmolL;
  const maxLactate = sorted[sorted.length - 1].bloodLactateMmolL;
  const lt1 = interpolateThresholdFromSamples(sorted, LT1_MMOLL);
  const lt2 = interpolateThresholdFromSamples(sorted, LT2_MMOLL);

  const outOfRangeLabels: string[] = [];
  if (lt1 === null) {
    outOfRangeLabels.push(`LT1 (${LT1_MMOLL.toFixed(1)} mmol/L)`);
  }
  if (lt2 === null) {
    outOfRangeLabels.push(`LT2 (${LT2_MMOLL.toFixed(1)} mmol/L)`);
  }
  const warningMessage =
    outOfRangeLabels.length > 0
      ? `Impossibile determinare ${outOfRangeLabels.join(' e ')} senza estrapolazione: i campioni osservati coprono l'intervallo ${minLactate.toFixed(1)}–${maxLactate.toFixed(1)} mmol/L.`
      : null;

  return {
    status: 'success',
    mode: 'CALIBRATED_BLOOD_LACTATE',
    inferenceTier: AI_INFERENCE_TIER_PRO_70,
    aerobicThresholdEstHr: lt1?.hrBpm ?? null,
    anaerobicThresholdEstHr: lt2?.hrBpm ?? null,
    aerobicThresholdEstLoad: lt1?.externalLoad ?? null,
    anaerobicThresholdEstLoad: lt2?.externalLoad ?? null,
    warningMessage,
    computedAt: new Date().toISOString(),
  };
}

/**
 * Verifica che il chiamante non appartenga al piano Base (Tier 1).
 *
 * @param tier - Livello di abbonamento del chiamante
 * @param message - Messaggio di errore contestuale
 * @param endpoint - Endpoint REST di riferimento
 * @param requestId - Identificativo richiesta per correlazione
 */
export function assertNotConsumerTier(
  tier: TierLevel,
  message: string,
  endpoint: string,
  requestId: string
): void {
  if (tier === TIER_LEVEL_CONSUMER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message,
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_PRO_TIER_REQUIRED },
    });
  }
}

/**
 * Valida che il dispositivo BLE esponga un UUID GATT ufficiale T7 e un seriale T7 conforme.
 *
 * @param serviceUuid - UUID servizio GATT dichiarato dal dispositivo
 * @param deviceSerial - Seriale hardware del dispositivo
 * @param endpoint - Endpoint REST di riferimento
 * @param requestId - Identificativo richiesta per correlazione
 * @returns UUID GATT normalizzato in minuscolo
 */
export function assertValidT7Device(
  serviceUuid: string,
  deviceSerial: string,
  endpoint: string,
  requestId: string
): string {
  const normalizedUuid = serviceUuid.trim().toLowerCase();
  const isUuidValid = ALLOWED_T7_SERVICE_UUIDS.includes(normalizedUuid);
  const isSerialValid = T7_SERIAL_PATTERN.test(deviceSerial.trim());
  if (!isUuidValid || !isSerialValid) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_BAD_REQUEST,
      message:
        'Dispositivo non supportato nel piano Professionista: connetti un sensore ufficiale a marchio T7.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_NON_T7_WEARABLE },
    });
  }
  return normalizedUuid;
}

/**
 * Verifica il pattern del seriale T7 per endpoint metabolici/lattato.
 *
 * @param deviceSerial - Seriale hardware del sensore
 * @param endpoint - Endpoint REST di riferimento
 * @param requestId - Identificativo richiesta per correlazione
 */
export function assertValidT7Serial(
  deviceSerial: string,
  endpoint: string,
  requestId: string
): void {
  if (!T7_SERIAL_PATTERN.test(deviceSerial.trim())) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_BAD_REQUEST,
      message: 'Seriale sensore T7 non valido o dispositivo terzo non autorizzato.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_NON_T7_WEARABLE },
    });
  }
}
