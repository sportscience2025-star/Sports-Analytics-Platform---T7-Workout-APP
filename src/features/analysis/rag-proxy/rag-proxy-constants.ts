/**
 * src/features/analysis/rag-proxy/rag-proxy-constants.ts
 * Scopo: Costanti di configurazione, opzioni select e validazione MIME per l'enclave RAG privata del club.
 * Usato da: `useRagProxyState.ts`, `RagUploadSection.tsx`, `RagQuerySection.tsx`, `RagCrossModuleSection.tsx`.
 * Dipende da: `role-based-rag-client`.
 */

import {
  ALLOWED_UNIVERSAL_UPLOAD_MIMES,
  type ConfidentialityLevel,
  type SeasonalBaselineMetricKey,
  type UniversalDocumentType,
} from '../../../services/api/role-based-rag-client';

export const DEFAULT_CLUB_ID = 'CLUB_ELITE_01';
export const DEFAULT_ATHLETE_ID = 'ath_10';
export const DEFAULT_UPLOAD_SIZE_BYTES = 148000;
export const DEFAULT_SQUAT_LOAD_KG = 140;
export const DEFAULT_BASELINE_VALUE = 0.86;
export const DEFAULT_VOICE_SAMPLE_BYTES = 48000;
export const DEFAULT_VAULT_CORRECTION_TIMESTAMP_SEC = 1.4;
export const DEFAULT_QUERY_TEXT =
  'Verifica se la progressione di squat eccentrico a 140 kg rispetta i referti del club';
export const DEFAULT_PROPOSED_EXERCISE = 'Back Squat Eccentrico';
export const DEFAULT_VAULT_TITLE = 'Squat Monopodalico Controllato (Corretto AI)';
export const DEFAULT_VAULT_CORRECTION_NOTE =
  'Mantenere valgo ginocchio < 5 gradi in fase eccentrica';

export const DOCUMENT_TYPE_OPTIONS: readonly { readonly value: UniversalDocumentType; readonly label: string }[] =
  Object.freeze([
    { value: 'MEDICAL_REPORT', label: 'Referto Medico (PDF/Word)' },
    { value: 'VOICE_NOTE', label: 'Nota Vocale Staff (Audio)' },
    { value: 'GPS_CSV', label: 'Tracciato GPS / Telemetria (CSV)' },
    { value: 'VBT_RAW', label: 'Esportazione Encoder VBT (Excel)' },
    { value: 'WORKOUT_DOC', label: 'Scheda o Linee Guida Club' },
  ]);

export const CONFIDENTIALITY_OPTIONS: readonly { readonly value: ConfidentialityLevel; readonly label: string }[] =
  Object.freeze([
    { value: 'RESTRICTED_MEDICAL', label: 'Riservato Sanitario (GDPR Art. 9)' },
    { value: 'STAFF_OPERATIONAL', label: 'Operativo Staff Tecnico' },
    { value: 'ATHLETE_VISIBLE', label: 'Visibile anche ad Atleta' },
  ]);

export const EXTENSION_TO_MIME: Readonly<Record<string, string>> = Object.freeze({
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  csv: 'text/csv',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  webm: 'audio/webm',
});

export const BASELINE_METRIC_OPTIONS: readonly {
  readonly value: SeasonalBaselineMetricKey;
  readonly label: string;
  readonly unit: string;
}[] = Object.freeze([
  { value: 'vbt_mean_velocity_mps', label: 'Velocità media VBT al carico di riferimento', unit: 'm/s' },
  { value: 'f0_relative_n_kg', label: 'Forza teorica F0 relativa', unit: 'N/kg' },
  { value: 'pmax_w_kg', label: 'Potenza massima Pmax', unit: 'W/kg' },
  { value: 'hrv_ln_rmssd', label: 'HRV notturna ln(rMSSD)', unit: 'ln(ms)' },
  { value: 'hsr_distance_m', label: 'Distanza corsa ad alta velocità', unit: 'm' },
  { value: 'gait_symmetry_pct', label: 'Simmetria della corsa', unit: '%' },
]);

/**
 * Risolve e valida il tipo MIME di un file caricato senza mai mascherare
 * estensioni sconosciute come PDF.
 *
 * @param file File selezionato dall'utente
 * @returns Tipo MIME valido oppure `null` se il formato non e supportato
 */
export function resolveValidatedMimeType(file: File): string | null {
  const declared = file.type.trim().toLowerCase();
  if (declared && ALLOWED_UNIVERSAL_UPLOAD_MIMES.includes(declared)) {
    return declared;
  }
  const dotIndex = file.name.lastIndexOf('.');
  if (dotIndex < 0) {
    return null;
  }
  const ext = file.name.slice(dotIndex + 1).toLowerCase();
  const mapped = EXTENSION_TO_MIME[ext];
  if (mapped && ALLOWED_UNIVERSAL_UPLOAD_MIMES.includes(mapped)) {
    return mapped;
  }
  return null;
}
