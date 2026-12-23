/**
 * src/services/api/role-based-rag/constants.ts
 *
 * Scopo:
 * Costanti di endpoint Cloud Run Engine 4, parametri enclave KMS `silo2_club_bunker`,
 * codec audio cross-platform, codici errore e regole deterministiche dev-only (TASK-029).
 *
 * Usato da:
 * - `src/services/api/role-based-rag/types.ts`
 * - `src/services/api/role-based-rag/validatorsAndMasking.ts`
 * - `src/services/api/role-based-rag/conflictEvaluator.ts`
 * - `src/services/api/role-based-rag-client.ts`
 *
 * Dipende da:
 * - `src/services/api/contracts.ts`
 * - `src/services/api/role-based-rag/types.ts`
 */

import { API_BASE_PATH } from '../contracts';
import type { ClubConflictRule, RagSourceCitationRaw } from './types';

// ============================================================================
// COSTANTI PUBBLICHE ENDPOINT, ENCLAVE KMS, CODEC AUDIO & CODICI ERRORE
// ============================================================================

export const ENDPOINT_CLUB_UNIVERSAL_UPLOAD = `${API_BASE_PATH}/club/analysis/universal-upload`;
export const ENDPOINT_CLUB_RAG_QUERY_VERIFY = `${API_BASE_PATH}/club/rag/query-and-verify`;
export const ENDPOINT_CLUB_VERIFY_WORKOUT_PLAN = `${API_BASE_PATH}/club/rag/verify-workout-plan`;
export const ENDPOINT_CLUB_BASELINE_SYNC = `${API_BASE_PATH}/club/analysis/baseline-sync`;
export const ENDPOINT_CLUB_VAULT_SAVE_EXERCISE = `${API_BASE_PATH}/club/catalog/vault-exercises`;

export const RAG_EMBEDDING_DIMENSIONS = 768;
export const RAG_PRIVACY_LEVEL_KMS = '100_PERCENT_PRIVATE_KMS' as const;
export const RAG_RLS_POLICY_LABEL = 'FORCE_ROW_LEVEL_SECURITY_BEFORE_LLM' as const;

export const AUDIO_MIME_IOS_MP4 = 'audio/mp4' as const;
export const AUDIO_MIME_CHROMIUM_WEBM = 'audio/webm' as const;
export const MAX_UNIVERSAL_UPLOAD_BYTES = 25 * 1024 * 1024;

export const ALLOWED_UNIVERSAL_UPLOAD_MIMES: readonly string[] = Object.freeze([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/csv',
  AUDIO_MIME_IOS_MP4,
  AUDIO_MIME_CHROMIUM_WEBM,
]);

export const ERR_RAG_ENCLAVE_TIER3_ONLY = 'ERR_RAG_ENCLAVE_TIER3_ONLY';
export const ERR_RAG_ENCLAVE_SILO2_REQUIRED = 'ERR_RAG_ENCLAVE_SILO2_REQUIRED';
export const ERR_RAG_UNSUPPORTED_MEDIA_TYPE = 'ERR_RAG_UNSUPPORTED_MEDIA_TYPE';
export const ERR_RAG_FILE_TOO_LARGE = 'ERR_RAG_FILE_TOO_LARGE';
export const ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN = 'ERR_RAG_ATHLETE_UPLOAD_FORBIDDEN';

export const ERR_UNPARSABLE_FORMAT = 'ERR_UNPARSABLE_FORMAT';
export const ERR_KMS_AUTH_FAILED = 'ERR_KMS_AUTH_FAILED';
export const ERR_ROLE_MASKED_DATA = 'ERR_ROLE_MASKED_DATA';
export const ERR_PREVENTIVE_CONFLICT = 'ERR_PREVENTIVE_CONFLICT';
export const ERR_MISSING_METRIC_MAP = 'ERR_MISSING_METRIC_MAP';
export const ERR_VECTOR_SEARCH_FAIL = 'ERR_VECTOR_SEARCH_FAIL';

export const ERR_BASELINE_BRIDGE_TIER3_ONLY = 'ERR_BASELINE_BRIDGE_TIER3_ONLY';
export const ERR_BASELINE_BRIDGE_SILO2_REQUIRED = 'ERR_BASELINE_BRIDGE_SILO2_REQUIRED';
export const ERR_BASELINE_BRIDGE_ACUTE_SEPARATED = 'ERR_BASELINE_BRIDGE_ACUTE_SEPARATED';
export const ERR_BASELINE_BRIDGE_INVALID_VALUE = 'ERR_BASELINE_BRIDGE_INVALID_VALUE';

export const ERR_VAULT_SAVER_TIER3_ONLY = 'ERR_VAULT_SAVER_TIER3_ONLY';
export const ERR_VAULT_SAVER_SILO2_REQUIRED = 'ERR_VAULT_SAVER_SILO2_REQUIRED';
export const ERR_VAULT_SAVER_ROLE_FORBIDDEN = 'ERR_VAULT_SAVER_ROLE_FORBIDDEN';
export const ERR_VAULT_SAVER_INVALID_PAYLOAD = 'ERR_VAULT_SAVER_INVALID_PAYLOAD';

// ============================================================================
// COSTANTI INTERNE E REGOLE SANDBOX DEV-ONLY (`club_conflict_rules`)
// ============================================================================

export const HTTP_STATUS_BAD_REQUEST = 400;
export const HTTP_STATUS_INTERNAL_ERROR = 500;
export const ABORT_ERROR_NAME = 'AbortError';
export const DEFAULT_BASELINE_VERSION = 12;
export const DEFAULT_CHUNK_BYTES = 1800;
export const ANONYMIZED_SOURCE_LABEL = 'Referto clinico interno protetto';
export const ANONYMIZED_CLINICIAN_LABEL = 'Staff Sanitario Autorizzato';

export const DEFAULT_CLUB_CONFLICT_RULES: readonly ClubConflictRule[] = Object.freeze([
  {
    ruleId: 'RULE_KNEE_ECC_120',
    targetAthleteId: 'ath_default',
    jointConstraint: 'KNEE_LEFT',
    exercisePattern: 'squat',
    maxEccentricLoadKg: 120,
    validatedByClinician: true,
    originDocumentId: 'doc_rag_4418fa',
    isActive: true,
  },
]);

export const DEFAULT_RAW_CITATION: RagSourceCitationRaw = Object.freeze({
  documentId: 'doc_rag_4418fa',
  sourceName: 'Referto Medico-Funzionale Staff Dr. Rossi',
  clinicianLabel: 'Dr. M. Rossi (Medico Sociale)',
  date: '2026-12-10',
});

export const DEFAULT_RESTRICTED_CLINICAL_DETAIL =
  'Tendinopatia rotulea sinistra grado I-II confermata da ecografia clinica; divieto di carichi eccentrici > 120 kg su flessione ginocchio per 10 giorni.';

export const SQUAT_KEYWORDS: readonly string[] = Object.freeze([
  'squat',
  'eccentric',
  'eccentrico',
  'ginocchio',
  'carico',
]);
