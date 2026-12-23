/**
 * src/logic/session/constants.ts
 * Scopo: Costanti di programmazione, volume, sicurezza clinica, tipi condivisi
 *        e helper puri di normalizzazione attrezzatura e calcolo serie in scarico.
 * Usato da: src/logic/session/clinicalPicker.ts,
 *           src/logic/session/athleticPicker.ts,
 *           src/logic/session/sessionBuilder.ts,
 *           src/logic/session-builder.ts.
 * Dipende da: src/types/program,
 *             src/types/exercise,
 *             src/types/clinical.
 */

import type { FormattedExercise } from '../../types/program';
import type { Exercise } from '../../types/exercise';
import type { ClinicalCondition } from '../../types/clinical';

export interface BuildSessionOptions {
  phaseIndex: number;
  dayIndex: number;
  totalDays: number;
  focus: string;
  isClinical: boolean;
  isDeload?: boolean;
  patientType?: string;
  sport?: string;
  equipment?: string;
  intensityRange: [number, number];
  rpeCap: number;
  availableExercises: Exercise[];
  selectedConditions?: ClinicalCondition[];
  adaptationNotesByExerciseId?: ReadonlyMap<string, string>;
  kneeRomLimitDeg?: number;
}

// ============================================================================
// COSTANTI DI PROGRAMMAZIONE, VOLUME E SICUREZZA CLINICA
// ============================================================================

/**
 * Giorni della settimana standard per la denominazione delle sedute.
 */
export const DAY_NAMES: readonly string[] = [
  'Giorno 1 — Lunedi',
  'Giorno 2 — Mercoledi',
  'Giorno 3 — Venerdi',
  'Giorno 4 — Sabato',
  'Giorno 5 — Martedi',
  'Giorno 6 — Giovedi',
] as const;

/**
 * Fattore di riduzione del volume in fase di scarico (-40% delle serie prescritte).
 * Razionale scientifico (Regola 04): Bosquet et al. (2007, MSSE) e Pritchard et al. (2015, JSCR)
 * dimostrano che una riduzione del volume del 40-60% massimizza la supercompensazione e
 * dissipa la fatica neuromuscolare senza indurre detraining.
 */
export const DELOAD_VOLUME_FACTOR = 0.6;
export const MIN_DELOAD_SETS = 1;

export const MAIN_EXERCISE_SETS = 4;
export const DEFAULT_SETS = 3;
export const CLINICAL_BASE_SETS = 3;
export const DEFAULT_EXERCISES_PER_SESSION = 4;
export const CLINICAL_EXERCISES_PER_SESSION = 3;
export const MAIN_EXERCISE_SLOTS = 2;

export const DEFAULT_REST_SEC = 90;
export const MAIN_REST_SEC = 120;
export const STRENGTH_MAIN_REST_SEC = 150;
export const CLINICAL_REST_SEC = 60;
export const DELOAD_REST_SEC = 60;
export const HYPERTROPHY_ACCESSORY_REST_SEC = 60;

export const DEFAULT_SESSION_DURATION_MIN = 60;
export const CLINICAL_SESSION_DURATION_MIN = 45;
export const DELOAD_INTENSITY_FACTOR = 0.9;
export const DEFAULT_INTENSITY_MIDPOINT_WEIGHT = 0.5;
export const MIN_CLINICAL_LOAD_PCT = 35;
export const MIN_ATHLETIC_DELOAD_LOAD_PCT = 45;

export const DELOAD_RPE_CAP = 5.5;
export const DELOAD_RPE_FALLBACK_THRESHOLD = 6;
export const MIN_ACCESSORY_RPE = 5;
export const HYPERTROPHY_MAIN_LOAD_PCT = 72;
export const HYPERTROPHY_ACCESSORY_LOAD_PCT = 65;
export const POWER_MAIN_LOAD_PCT = 58;
export const POWER_ACCESSORY_LOAD_PCT = 50;
export const STRENGTH_MAIN_MIN_LOAD_PCT = 78;
export const STRENGTH_MAIN_TOP_OFFSET_PCT = 3;
export const STRENGTH_ACCESSORY_MIN_LOAD_PCT = 68;

export const KNEE_ROM_PHASE1_MAX_DEG = 60;
export const KNEE_ROM_PHASE3_MAX_DEG = 80;
export const KNEE_TEST_PHASE_INDEX = 6;
export const CLINICAL_KNEE_ID_PREFIX = 'cli_';

export const BODYWEIGHT_EQUIPMENT_CANONICAL = 'corpo libero';
export const BODYWEIGHT_EQUIPMENT_LEGACY = 'a corpo libero';

// Pesi di scoring clinico (funzione scoreClinicalExerciseCandidate)
export const CLINICAL_SCORE_BEGINNER_BONUS = 4;
export const CLINICAL_SCORE_INTERMEDIATE_BONUS = 2;
export const CLINICAL_SCORE_ADVANCED_PENALTY = 3;
export const CLINICAL_SCORE_STABILITY_BONUS = 3;
export const CLINICAL_SCORE_POWER_PENALTY = 4;
export const CLINICAL_SCORE_CONTROLLED_EQ_BONUS = 2;
export const CLINICAL_SCORE_CARDIO_ISO_PENALTY = 6;
export const CLINICAL_SCORE_REGION_MATCH_BONUS = 3;
export const CLINICAL_SCORE_SPINE_BARBELL_PENALTY = 3;
export const CLINICAL_SCORE_SYSTEMIC_COMPOUND_BONUS = 2;
export const CLINICAL_SCORE_DAY_SPLIT_BONUS = 2;
export const CLINICAL_DAY_SPLIT_CYCLE = 3;

export const PULLUP_BAR_EQUIPMENT = 'sbarra trazioni';
export const MINIMAL_HOME_EQUIPMENT: readonly string[] = [
  BODYWEIGHT_EQUIPMENT_CANONICAL,
  'manubri',
  'bilanciere',
  'panca',
] as const;

export const HYPERTENSION_CONDITION_REGEX = /\b(hypertension|ipertensione|ischemic|cardiopatia|scompenso|aritmia)\b/i;

export const SAFE_CLINICAL_WARMUP_FALLBACK: FormattedExercise = {
  id: 'w_safe_01',
  name: 'Mobilita Articolare Controllata e Respirazione Diaframmatica',
  category: 'Warmup',
  sets: 2,
  reps: '60s',
  rpe: 4,
  restSec: 30,
  tempo: 'Controllato',
  notes: 'Attivazione articolare protetta in assenza di dolore e senza manovra di Valsalva.',
};

export const SAFE_CLINICAL_COOLDOWN_FALLBACK: FormattedExercise = {
  id: 'c_safe_01',
  name: 'Respirazione Diaframmatica e Decompressione Dolce',
  category: 'Cooldown',
  sets: 1,
  reps: '2 min',
  rpe: 2,
  restSec: 0,
  tempo: 'Lento',
  notes: 'Ripristino del tono parasimpatico e rilascio miofasciale protetto.',
};

// ============================================================================
// HELPER CONDIVISI DI NORMALIZZAZIONE E SCARICO
// ============================================================================

/**
 * Normalizza l'etichetta attrezzatura gestendo uniformemente varianti di maiuscole e prefissi
 * (es. 'A corpo libero' e 'Corpo Libero' vengono ricondotti a 'corpo libero').
 *
 * @param equipment - Stringa attrezzatura grezza dall'esercizio o dal filtro utente
 * @returns Etichetta normalizzata in minuscolo
 */
export function normalizeEquipmentLabel(equipment: string): string {
  const normalized = equipment.trim().toLowerCase();
  if (normalized === BODYWEIGHT_EQUIPMENT_LEGACY) {
    return BODYWEIGHT_EQUIPMENT_CANONICAL;
  }
  return normalized;
}

/**
 * Verifica la compatibilita dell'attrezzatura di un esercizio rispetto al profilo selezionato.
 *
 * @param exercise - Esercizio del catalogo da valutare
 * @param userEquipment - Profilo attrezzatura dell'utente ('Completa', 'Calisthenics', 'Minimal', ecc.)
 * @returns true se l'esercizio e eseguibile con l'attrezzatura disponibile
 */
export function isEquipmentCompatible(exercise: Exercise, userEquipment: string): boolean {
  if (!userEquipment || userEquipment === 'Completa' || userEquipment === 'Palestra') {
    return true;
  }
  const normalizedEq = normalizeEquipmentLabel(exercise.equipment);
  if (userEquipment === 'Calisthenics') {
    return normalizedEq === BODYWEIGHT_EQUIPMENT_CANONICAL || normalizedEq === PULLUP_BAR_EQUIPMENT;
  }
  if (userEquipment === 'Minimal' || userEquipment === 'Casa') {
    return MINIMAL_HOME_EQUIPMENT.includes(normalizedEq);
  }
  return true;
}

/**
 * Calcola il numero di serie ridotto per le settimane di scarico (-40%, minimo 1 serie).
 *
 * @param baseSets - Numero di serie prescritte in una settimana di carico standard
 * @returns Numero intero di serie per la settimana di scarico (>= 1)
 */
export function computeDeloadSets(baseSets: number): number {
  const safeBase = Number.isFinite(baseSets) && baseSets > 0 ? baseSets : DEFAULT_SETS;
  return Math.max(MIN_DELOAD_SETS, Math.round(safeBase * DELOAD_VOLUME_FACTOR));
}
