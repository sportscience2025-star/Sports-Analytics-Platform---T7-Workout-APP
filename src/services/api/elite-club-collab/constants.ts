/**
 * src/services/api/elite-club-collab/constants.ts
 *
 * Scopo:
 * Costanti canoniche per la suite collaborazione Club Bunker Silo 2, batch multi-upload
 * (fino a 30 clip con consenso GDPR Art. 9) e annotazioni telestrator vettoriali (TASK-019B).
 *
 * Usato da:
 * - `src/services/api/elite-club-collab/rbacAndBatch.ts`
 * - `src/services/api/elite-club-collab/telestratorSync.ts`
 * - `src/services/api/elite-club-collab-client.ts`
 *
 * Dipende da:
 * - `src/services/api/contracts.ts`
 * - `src/services/api/elite-club-collab/types.ts`
 */

import { API_BASE_PATH } from '../contracts';
import type { ClubDepartment, TelestratorToolType } from './types';

// ============================================================================
// COSTANTI PUBBLICHE SUITE COLLABORAZIONE CLUB SILO 2, BATCH UPLOAD & TELESTRATOR
// ============================================================================

export const MAX_BATCH_ATHLETES_UPLOAD = 30;

export const ENDPOINT_CLUB_WORKGROUPS = `${API_BASE_PATH}/catalog/elite/workgroups`;
export const ENDPOINT_BATCH_ATHLETE_UPLOAD = `${API_BASE_PATH}/catalog/elite/batch-upload`;
export const ENDPOINT_TELESTRATOR_ANNOTATIONS = `${API_BASE_PATH}/catalog/elite/telestrator`;

export const ERR_COLLAB_TIER3_ONLY = 'ERR_COLLAB_TIER3_ONLY';
export const ERR_COLLAB_SILO2_REQUIRED = 'ERR_COLLAB_SILO2_REQUIRED';
export const ERR_BATCH_LIMIT_EXCEEDED = 'ERR_BATCH_LIMIT_EXCEEDED';
export const ERR_GDPR_CONSENT_REQUIRED = 'ERR_GDPR_CONSENT_REQUIRED';

export const TELESTRATOR_SCHEMA_VERSION = 1 as const;
export const DEFAULT_TELESTRATOR_TIMESTAMP_TOLERANCE_SEC = 0.25;
export const MIN_NORMALIZED_COORD = 0;
export const MAX_NORMALIZED_COORD = 1;
export const FULL_PROGRESS_PCT = 100;
export const ZERO_PROGRESS_PCT = 0;

// ============================================================================
// COSTANTI OPERATIVE INTERNE (CONDIVISE NEL SOTTO-MODULO ELITE-CLUB-COLLAB)
// ============================================================================

export const ARROW_HEAD_LENGTH_NORM = 0.028;
export const ARROW_HEAD_MAX_RATIO = 0.35;
export const ARROW_HEAD_ANGLE_RAD = Math.PI / 6;
export const MIN_VECTOR_EPSILON = 1e-6;
export const MIN_STROKE_POINTS = 2;
export const ANGLE_TOOL_POINT_COUNT = 3;
export const DEFAULT_STROKE_WIDTH_PX = 3;
export const DEFAULT_USER_ID = 'staff_elite_01';
export const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
export const ID_SLICE_LENGTH = 8;

export const VALID_DEPARTMENTS: readonly ClubDepartment[] = Object.freeze([
  'prima_squadra',
  'primavera',
  'riabilitazione',
  'portieri',
  'performance_lab',
]);

export const VALID_TELESTRATOR_TOOLS: readonly TelestratorToolType[] = Object.freeze([
  'line',
  'arrow',
  'angle',
  'focus_zone',
]);

export const AI_BIOMECH_CUES: readonly string[] = Object.freeze([
  'Allineamento ginocchio-caviglia stabile; mantenere controllo eccentrico nella fase di discesa.',
  'Leggera anteriorizzazione del tronco al picco di carico; rafforzare stabilità lombopelvica.',
  'Simmetria spinta bilaterale entro soglia ottimale; ottimizzare estensione tripla in uscita.',
  'Traiettoria verticale regolare; ridurre rimbalzo al punto morto inferiore di 120 ms.',
]);
