/**
 * src/services/api/pro-analysis/constants.ts
 *
 * Scopo:
 * Costanti di endpoint REST, codici errore, UUID GATT T7 consentiti, soglie cinematiche/lattato
 * e messaggi di policy per FLOW-4B #10 (Tier 2 Pro Data Analisi).
 *
 * Usato da:
 * - `src/services/api/pro-analysis/types.ts`
 * - `src/services/api/pro-analysis/analyzers.ts`
 * - `src/services/api/pro-analysis-client.ts`
 *
 * Dipende da:
 * - `src/types/device.ts`
 * - `src/services/api/contracts.ts`
 *
 * Conforme ad ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE).
 */

import {
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID,
  GATT_T7_VBT_ENCODER_SERVICE_UUID,
} from '../../../types/device';
import { API_BASE_PATH } from '../contracts';

// ============================================================================
// ENDPOINT REST E CODICI ERRORE FLOW-4B #10
// ============================================================================

export const PRO_ANALYSIS_LIVE_SESSION_ENDPOINT = `${API_BASE_PATH}/pro/analysis/live-session`;
export const PRO_ANALYSIS_LACTATE_ENDPOINT = `${API_BASE_PATH}/pro/analysis/wearable-t7/lactate`;
export const PRO_ANALYSIS_SHARE_1TO1_ENDPOINT = `${API_BASE_PATH}/pro/analysis/share-1to1`;
export const T7_DEVICE_HANDSHAKE_ENDPOINT = `${API_BASE_PATH}/telemetry/t7-device-handshake`;

export const ERR_NON_T7_WEARABLE = 'ERR_NON_T7_WEARABLE';
export const ERR_CATALOG_CROSS_WRITE = 'ERR_CATALOG_CROSS_WRITE';
export const ERR_BROADCAST_FORBIDDEN = 'ERR_BROADCAST_FORBIDDEN';
export const ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED = 'ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED';
export const ERR_PRO_TIER_REQUIRED = 'ERR_PRO_TIER_REQUIRED';

export const AI_INFERENCE_TIER_PRO_70 = 'T7_MODEL_70PCT' as const;
export const PRO_ANALYSIS_STORAGE_DESTINATION = 'DATA_ANALYSIS_VAULT' as const;
export const T7_SERIAL_PATTERN = /^T7-[A-Z0-9-]{3,32}$/i;

export const UNCALIBRATED_HR_PROXY_WARNING =
  'Proxy FC non calibrato: in assenza di campioni ematici di lattato (mmol/L) accoppiati a carico esterno, non è fisiologicamente valido stimare soglie fisse a 2.0 e 4.0 mmol/L dalla sola frequenza cardiaca BLE.';

// ============================================================================
// COSTANTI INTERNE GATT, LATTATO, CINEMATICA E IDENTIFICATIVI (REGOLA 02)
// ============================================================================

export const ALLOWED_T7_SERVICE_UUIDS: readonly string[] = Object.freeze([
  GATT_T7_VBT_ENCODER_SERVICE_UUID.toLowerCase(),
  GATT_T7_LACTATE_SENSOR_SERVICE_UUID.toLowerCase(),
]);

export const HTTP_STATUS_BAD_REQUEST = 400;

export const LT1_MMOLL = 2.0;
export const LT2_MMOLL = 4.0;
export const MIN_CALIBRATED_LACTATE_SAMPLES = 3;
export const MAX_PRO_SHARE_RECIPIENTS = 1;

export const KNEE_VALGUS_ALERT_THRESHOLD_DEG = 10.0;
export const ASYMMETRY_ALERT_THRESHOLD_PCT = 10.0;
export const PELVIC_TILT_ALERT_THRESHOLD_DEG = 6.0;
export const DEFAULT_KNEE_FLEXION_DEG = 148.0;
export const DEFAULT_HIP_ANGLE_DEG = 160.0;
export const DEFAULT_KNEE_VALGUS_DEG = 4.2;
export const DEFAULT_PELVIC_TILT_DEG = 2.4;
export const DEFAULT_PELVIC_TILT_FALLBACK_DEG = 2.0;
export const DEFAULT_ASYMMETRY_PCT = 3.8;
export const DEG_CONV = 180 / Math.PI;
export const PERCENT_SCALE = 100;
export const DEFAULT_ASPECT_RATIO_16_9 = 16 / 9;
export const STRAIGHT_ANGLE_DEG = 180;
export const MIN_VECTOR_MAGNITUDE = 1e-6;
export const MIN_PELVIC_DX = 1e-4;
export const MIN_ASYMMETRY_BASE = 0.05;
export const MIN_LACTATE_SPAN = 1e-6;
export const HANDSHAKE_TOKEN_PREFIX = 't7hs_';
export const HANDSHAKE_TOKEN_SLICE = 24;
export const ANALYSIS_SESSION_ID_PREFIX = 'an_sess_';
export const ANALYSIS_SESSION_ID_SLICE = 10;
export const SHARE_RECEIPT_ID_PREFIX = 'shr_pro_';
export const SHARE_RECEIPT_ID_SLICE = 10;
