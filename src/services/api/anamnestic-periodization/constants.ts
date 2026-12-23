/**
 * src/services/api/anamnestic-periodization/constants.ts
 *
 * Scopo:
 * Costanti di configurazione Tier 2 (durata macrociclo 4-24 settimane, frequenza, fattore di
 * scarico -40%, quota AI deterministica 70%, categorie cliniche critiche ex Art. 348 c.p.,
 * etichette italiane, rotazione DUP e pesi di selezione fonti scientifiche).
 *
 * Usato da:
 * - `src/services/api/anamnestic-periodization/builders.ts`
 * - `src/services/api/anamnestic-periodization-client.ts`
 *
 * Dipende da:
 * - `src/types/clinical.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE).
 */

import type { ClinicalCategory } from '../../../types/clinical';

// ============================================================================
// COSTANTI ESPORTATE TIER 2, SCARICO -40% E GUARDIA CLINICA
// ============================================================================

/** Durata minima ammessa per il macrociclo Tier 2 in settimane */
export const MIN_TIER2_MACROCYCLE_WEEKS = 4;

/** Durata massima ammessa per il macrociclo Tier 2 in settimane (6 mesi) */
export const MAX_TIER2_MACROCYCLE_WEEKS = 24;

/** Fattore di carico volumetrico applicato nelle settimane di scarico (-40% volume) */
export const DELOAD_VOLUME_FACTOR = 0.6;

/** Percentuale nominale di riduzione del volume nelle fasi di scarico */
export const DELOAD_VOLUME_REDUCTION_PCT = 40;

/** Quota deterministica di spiegazione AI/scientifica esposta in Tier 2 senza RAG */
export const TIER2_AI_QUOTA_PCT = 70;

/** Categorie cliniche critiche soggette a riserva sanitaria ex Art. 348 c.p. */
export const RESTRICTED_CLINICAL_CATEGORIES: readonly ClinicalCategory[] = Object.freeze([
  'neurologiche',
  'sistemiche',
  'post_chirurgiche',
]);

// ============================================================================
// COSTANTI INTERNE DI VALIDAZIONE, VOLUME, DUP E SCORING FONTI (REGOLA 02)
// ============================================================================

export const MIN_TIER2_DAYS_PER_WEEK = 2;
export const MAX_TIER2_DAYS_PER_WEEK = 6;
export const MIN_DELOAD_SETS = 1;
export const DEFAULT_BASE_SETS = 3;
export const MAIN_EXERCISE_DELOAD_BASE_SETS = 4;
export const MAX_GROUNDED_SOURCES = 6;
export const MIN_GROUNDED_SOURCES = 3;
export const ONE_DECIMAL_SCALE = 10;
export const PERCENT_FULL = 100;

export const SCORE_WEIGHT_DOI = 3;
export const SCORE_WEIGHT_PMID = 2;
export const SCORE_WEIGHT_CEBM_HIGH = 2;
export const SCORE_WEIGHT_PATIENT_TYPE = 3;
export const SCORE_WEIGHT_CLINICAL_AREA = 4;
export const SCORE_WEIGHT_SPORT_MATCH = 3;
export const SCORE_WEIGHT_GOAL_MATCH = 2;
export const SCORE_WEIGHT_MODEL_MATCH = 3;

export const CATEGORY_LABELS_IT: Readonly<Record<ClinicalCategory, string>> = Object.freeze({
  arti_inferiori: 'Arti inferiori',
  sistemiche: 'Sistemiche',
  colonna: 'Colonna vertebrale',
  arti_superiori: 'Arti superiori',
  neurologiche: 'Neurologiche',
  post_chirurgiche: 'Post-chirurgiche',
  speciali: 'Speciali',
  altri_distretti: 'Altri distretti',
  reumatologiche: 'Reumatologiche',
});

export const DUP_FOCUS_ROTATION: readonly string[] = Object.freeze([
  'DUP Forza Massimale & Controllo',
  'DUP Ipertrofia & Tensione Meccanica',
  'DUP Potenza & Velocità Esecutiva',
  'DUP Forza & Stabilità Distrettuale',
  'DUP Ipertrofia & Capacità Metabolica',
  'DUP Potenza & Coordinazione',
]);

export const FALLBACK_CITATION_SOURCE_IDS: readonly string[] = Object.freeze([
  'sci_vbt_gonzalez_2017',
  'sci_physiol_schoenfeld_2016',
  'sci_sprint_morin_2011',
  'sci_indiv_tourny_2019',
]);
