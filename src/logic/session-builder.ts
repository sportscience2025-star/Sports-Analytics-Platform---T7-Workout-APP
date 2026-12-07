/**
 * src/logic/session-builder.ts
 * Motore Deterministico per la Composizione e Generazione delle Sedute di Allenamento (WorkoutSession).
 * Gestisce:
 * 1. Selezione clinica dinamica dal pool sicuro classificato (rispettando distretto, categoria e ROM).
 * 2. Selezione biomeccanica degli esercizi fondamentali e accessori in base al focus di giornata.
 * 3. Riduzione deterministica del volume di scarico (-40%, DELOAD_VOLUME_FACTOR = 0.6).
 * 4. Integrazione con warmup e cooldown filtrati contro le esclusioni cliniche attive.
 *
 * Conforme a:
 * - Regola 01: Zero emoji, TypeScript strict.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc su ogni funzione.
 * - Regola 03: Zero valori undefined o NaN nei campi formattati.
 * - Regola 04: Razionale scientifico su deload/tapering (Bosquet et al. 2007; Pritchard et al. 2015)
 *   e sicurezza clinica (ACSM Guidelines; Escamilla et al. 2001).
 */

import type { FormattedExercise, WorkoutSession } from '../types/program';
import type { Exercise } from '../types/exercise';
import type { ClinicalCondition } from '../types/clinical';
import { buildWarmupProtocol, buildCooldownProtocol } from './warmup-cooldown';
import { hasKneeCondition, matchesClinicalText } from './risk-analyzer';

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
const DAY_NAMES: readonly string[] = [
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
const MIN_DELOAD_SETS = 1;

const MAIN_EXERCISE_SETS = 4;
const DEFAULT_SETS = 3;
const CLINICAL_BASE_SETS = 3;
const DEFAULT_EXERCISES_PER_SESSION = 4;
const CLINICAL_EXERCISES_PER_SESSION = 3;
const MAIN_EXERCISE_SLOTS = 2;

const DEFAULT_REST_SEC = 90;
const MAIN_REST_SEC = 120;
const STRENGTH_MAIN_REST_SEC = 150;
const CLINICAL_REST_SEC = 60;
const DELOAD_REST_SEC = 60;
const HYPERTROPHY_ACCESSORY_REST_SEC = 60;

const DEFAULT_SESSION_DURATION_MIN = 60;
const CLINICAL_SESSION_DURATION_MIN = 45;
const DELOAD_INTENSITY_FACTOR = 0.9;
const DEFAULT_INTENSITY_MIDPOINT_WEIGHT = 0.5;
const MIN_CLINICAL_LOAD_PCT = 35;
const MIN_ATHLETIC_DELOAD_LOAD_PCT = 45;

const DELOAD_RPE_CAP = 5.5;
const DELOAD_RPE_FALLBACK_THRESHOLD = 6;
const MIN_ACCESSORY_RPE = 5;
const HYPERTROPHY_MAIN_LOAD_PCT = 72;
const HYPERTROPHY_ACCESSORY_LOAD_PCT = 65;
const POWER_MAIN_LOAD_PCT = 58;
const POWER_ACCESSORY_LOAD_PCT = 50;
const STRENGTH_MAIN_MIN_LOAD_PCT = 78;
const STRENGTH_MAIN_TOP_OFFSET_PCT = 3;
const STRENGTH_ACCESSORY_MIN_LOAD_PCT = 68;

const KNEE_ROM_PHASE1_MAX_DEG = 60;
const KNEE_ROM_PHASE3_MAX_DEG = 80;
const KNEE_TEST_PHASE_INDEX = 6;
const CLINICAL_KNEE_ID_PREFIX = 'cli_';

const BODYWEIGHT_EQUIPMENT_CANONICAL = 'corpo libero';
const BODYWEIGHT_EQUIPMENT_LEGACY = 'a corpo libero';

// Pesi di scoring clinico (funzione scoreClinicalExerciseCandidate)
const CLINICAL_SCORE_BEGINNER_BONUS = 4;
const CLINICAL_SCORE_INTERMEDIATE_BONUS = 2;
const CLINICAL_SCORE_ADVANCED_PENALTY = 3;
const CLINICAL_SCORE_STABILITY_BONUS = 3;
const CLINICAL_SCORE_POWER_PENALTY = 4;
const CLINICAL_SCORE_CONTROLLED_EQ_BONUS = 2;
const CLINICAL_SCORE_CARDIO_ISO_PENALTY = 6;
const CLINICAL_SCORE_REGION_MATCH_BONUS = 3;
const CLINICAL_SCORE_SPINE_BARBELL_PENALTY = 3;
const CLINICAL_SCORE_SYSTEMIC_COMPOUND_BONUS = 2;
const CLINICAL_SCORE_DAY_SPLIT_BONUS = 2;
const CLINICAL_DAY_SPLIT_CYCLE = 3;
const PULLUP_BAR_EQUIPMENT = 'sbarra trazioni';
const MINIMAL_HOME_EQUIPMENT: readonly string[] = [
  BODYWEIGHT_EQUIPMENT_CANONICAL,
  'manubri',
  'bilanciere',
  'panca',
] as const;

const HYPERTENSION_CONDITION_REGEX = /\b(hypertension|ipertensione|ischemic|cardiopatia|scompenso|aritmia)\b/i;

const SAFE_CLINICAL_WARMUP_FALLBACK: FormattedExercise = {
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

const SAFE_CLINICAL_COOLDOWN_FALLBACK: FormattedExercise = {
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
// FUNZIONI HELPER DI NORMALIZZAZIONE E SICUREZZA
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
function isEquipmentCompatible(exercise: Exercise, userEquipment: string): boolean {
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

/**
 * Costruisce una nota tecnica pulita e garantita non vuota per un esercizio formattato,
 * evitando stringhe 'undefined' (Regola 03) e integrando eventuali adattamenti clinici e vincoli ROM.
 *
 * @param exercise - Esercizio sorgente dal catalogo
 * @param adaptationNote - Nota di adattamento clinico specifica se l'esercizio e nel bucket adapted
 * @param romLimitDeg - Limite di escursione articolare del ginocchio in gradi, se applicabile
 * @returns Nota tecnica leggibile in italiano
 */
function buildSafeExerciseNote(
  exercise: Exercise,
  adaptationNote?: string,
  romLimitDeg?: number
): string {
  const cues = exercise.execution?.cues;
  const baseCue =
    Array.isArray(cues) && cues.length > 0 && typeof cues[0] === 'string' && cues[0].trim().length > 0
      ? cues[0].trim()
      : `Focus su traiettoria e stabilita (${exercise.primaryMuscle || 'distretto target'}).`;

  const parts: string[] = [baseCue];
  if (typeof romLimitDeg === 'number' && Number.isFinite(romLimitDeg) && romLimitDeg > 0) {
    parts.push(`Vincolo ROM ginocchio: max ${romLimitDeg} deg.`);
  }
  if (adaptationNote && adaptationNote.trim().length > 0) {
    parts.push(`Adattamento clinico: ${adaptationNote.trim()}`);
  }
  return parts.join(' | ');
}

/**
 * Filtra gli esercizi ausiliari (warmup/cooldown) contro le esclusioni assolute delle patologie attive,
 * assicurando che nessun movimento controindicato (es. squat per ernia discale) compaia nel riscaldamento.
 *
 * @param items - Protocollo warmup o cooldown iniziale
 * @param selectedConditions - Condizioni cliniche attive del paziente
 * @param fallbackItem - Esercizio sicuro di ripiego se tutti gli elementi vengono esclusi
 * @returns Lista filtrata e sicura di esercizi ausiliari
 */
function filterSafeAuxiliaryProtocol(
  items: FormattedExercise[],
  selectedConditions: readonly ClinicalCondition[],
  fallbackItem: FormattedExercise
): FormattedExercise[] {
  if (selectedConditions.length === 0) {
    return items;
  }

  const safeItems = items.filter((item) => {
    const text = `${item.name} ${item.notes ?? ''}`;
    for (const cond of selectedConditions) {
      if (cond.exclusions.some((pattern) => matchesClinicalText(text, pattern))) {
        return false;
      }
    }
    return true;
  });

  return safeItems.length > 0 ? safeItems : [fallbackItem];
}

/**
 * Determina se e attiva una condizione cardiovascolare/ipertensiva che richiede di evitare
 * tenute isometriche prolungate (risposta pressoria / manovra di Valsalva - ACSM Guidelines).
 *
 * @param conditions - Condizioni cliniche attive
 * @returns true se e presente ipertensione o cardiopatia nel profilo
 */
function isCardiovascularConditionActive(conditions: readonly ClinicalCondition[]): boolean {
  return conditions.some((cond) =>
    HYPERTENSION_CONDITION_REGEX.test(`${cond.id} ${cond.name} ${cond.nameEn ?? ''}`)
  );
}

/**
 * Ricava il tag di progressione riabilitativa del ginocchio coerente con fase e limite ROM.
 *
 * @param phaseIndex - Indice progressivo della fase (1..N)
 * @param kneeRomLimitDeg - Limite ROM del ginocchio in gradi, se specificato
 * @returns Tag di fase ('fase1', 'fase3', 'fase5' o 'fase6')
 */
function resolveKneePhaseTag(phaseIndex: number, kneeRomLimitDeg?: number): string {
  if (phaseIndex >= KNEE_TEST_PHASE_INDEX) {
    return 'fase6';
  }
  if (typeof kneeRomLimitDeg === 'number' && Number.isFinite(kneeRomLimitDeg)) {
    if (kneeRomLimitDeg <= KNEE_ROM_PHASE1_MAX_DEG) {
      return 'fase1';
    }
    if (kneeRomLimitDeg <= KNEE_ROM_PHASE3_MAX_DEG) {
      return 'fase3';
    }
    return 'fase5';
  }
  if (phaseIndex <= 2) {
    return 'fase1';
  }
  if (phaseIndex <= 4) {
    return 'fase3';
  }
  return 'fase5';
}

/**
 * Calcola un punteggio di idoneita clinica per esercizi non-ginocchio in base alle patologie attive,
 * privilegiando esercizi controllati, non balistici e coerenti col distretto/sistema coinvolto.
 *
 * Razionale clinico (ACSM Guidelines & Beck et al. 2017):
 * - Patologie di spalla/arto superiore: priorita a stabilizzazione scapolare, tirate controllate, core e lower body sicuro.
 * - Patologie del rachide: priorita a core anti-rotazionale/stabile, tirate con supporto e catene a basso carico assiale.
 * - Patologie sistemiche (es. ipertensione, osteoporosi): priorita a movimenti dinamici controllati contro gravita,
 *   penalizzando isometrie prolungate in ipertensione ed esercizi balistici/avanzati in osteoporosi.
 *
 * @param exercise - Esercizio candidato gia validato come non escluso
 * @param selectedConditions - Condizioni cliniche attive
 * @param dayIndex - Indice del giorno nella settimana per bilanciare i distretti
 * @returns Punteggio numerico di priorita (valori piu alti = maggiore adeguatezza clinica)
 */
function scoreClinicalExerciseCandidate(
  exercise: Exercise,
  selectedConditions: readonly ClinicalCondition[],
  dayIndex: number
): number {
  let score = 0;

  // Preferenza per livelli controllati e qualita terapeutiche
  if (exercise.level === 'Principiante') {
    score += CLINICAL_SCORE_BEGINNER_BONUS;
  } else if (exercise.level === 'Intermedio') {
    score += CLINICAL_SCORE_INTERMEDIATE_BONUS;
  } else {
    score -= CLINICAL_SCORE_ADVANCED_PENALTY;
  }

  if (exercise.quality === 'Stabilità' || exercise.quality === 'Resistenza') {
    score += CLINICAL_SCORE_STABILITY_BONUS;
  } else if (exercise.quality === 'Potenza') {
    score -= CLINICAL_SCORE_POWER_PENALTY;
  }

  const normalizedEq = normalizeEquipmentLabel(exercise.equipment);
  if (
    normalizedEq === 'macchine' ||
    normalizedEq === 'cavi' ||
    normalizedEq === 'manubri' ||
    normalizedEq === BODYWEIGHT_EQUIPMENT_CANONICAL
  ) {
    score += CLINICAL_SCORE_CONTROLLED_EQ_BONUS;
  }

  const muscleText = `${exercise.primaryMuscle} ${exercise.muscles.join(' ')}`.toLowerCase();
  const categories = new Set(selectedConditions.map((c) => c.category));
  const cardioActive = isCardiovascularConditionActive(selectedConditions);

  if (cardioActive && exercise.type === 'Isometrico') {
    score -= CLINICAL_SCORE_CARDIO_ISO_PENALTY;
  }

  if (categories.has('arti_superiori')) {
    if (
      muscleText.includes('dorsale') ||
      muscleText.includes('trapezio') ||
      muscleText.includes('romboidi') ||
      muscleText.includes('core') ||
      muscleText.includes('addome') ||
      muscleText.includes('glute') ||
      muscleText.includes('quadricipit')
    ) {
      score += CLINICAL_SCORE_REGION_MATCH_BONUS;
    }
  }

  if (categories.has('colonna')) {
    if (
      muscleText.includes('core') ||
      muscleText.includes('addome') ||
      muscleText.includes('obliqui') ||
      muscleText.includes('glute') ||
      muscleText.includes('dorsale')
    ) {
      score += CLINICAL_SCORE_REGION_MATCH_BONUS;
    }
    if (normalizedEq === 'bilanciere') {
      score -= CLINICAL_SCORE_SPINE_BARBELL_PENALTY;
    }
  }

  if (categories.has('sistemiche') || categories.has('reumatologiche') || categories.has('neurologiche')) {
    if (exercise.type === 'Multiarticolare' && exercise.level !== 'Avanzato') {
      score += CLINICAL_SCORE_SYSTEMIC_COMPOUND_BONUS;
    }
  }

  // Bilanciamento leggero tra giorni della settimana (alternanza upper / lower / core)
  const dayMod = (dayIndex - 1) % CLINICAL_DAY_SPLIT_CYCLE;
  const isLower =
    muscleText.includes('quadricipit') ||
    muscleText.includes('vasto') ||
    muscleText.includes('glute') ||
    muscleText.includes('femorale') ||
    muscleText.includes('ischiocrurali');
  const isCore =
    muscleText.includes('core') ||
    muscleText.includes('addome') ||
    muscleText.includes('obliqui');

  if (dayMod === 0 && !isLower && !isCore) {
    score += CLINICAL_SCORE_DAY_SPLIT_BONUS;
  } else if (dayMod === 1 && isLower) {
    score += CLINICAL_SCORE_DAY_SPLIT_BONUS;
  } else if (dayMod === 2 && isCore) {
    score += CLINICAL_SCORE_DAY_SPLIT_BONUS;
  }

  return score;
}

/**
 * Seleziona dinamicamente gli esercizi clinici/riabilitativi esclusivamente dal pool sicuro
 * `availableExercises`. Non forza mai ID cli_01..cli_10 per condizioni non relative al ginocchio.
 *
 * @param availableExercises - Pool sicuro di esercizi (gia filtrato dalle esclusioni cliniche)
 * @param params - Parametri di fase, giorno, attrezzatura, patologie e ROM
 * @returns Array di esercizi sicuri selezionati per la seduta clinica
 */
function pickClinicalExercises(
  availableExercises: Exercise[],
  params: {
    phaseIndex: number;
    dayIndex: number;
    userEquipment: string;
    selectedConditions: readonly ClinicalCondition[];
    kneeRomLimitDeg?: number;
    count: number;
  }
): Exercise[] {
  if (availableExercises.length === 0) {
    return [];
  }

  const {
    phaseIndex,
    dayIndex,
    userEquipment,
    selectedConditions,
    kneeRomLimitDeg,
    count,
  } = params;

  const equipmentFiltered = availableExercises.filter((ex) =>
    isEquipmentCompatible(ex, userEquipment)
  );
  const safeCatalog = equipmentFiltered.length > 0 ? equipmentFiltered : availableExercises;

  const kneeConditionActive = hasKneeCondition(selectedConditions);

  if (kneeConditionActive) {
    const phaseTag = resolveKneePhaseTag(phaseIndex, kneeRomLimitDeg);
    const kneePool = safeCatalog.filter(
      (ex) =>
        ex.id.startsWith(CLINICAL_KNEE_ID_PREFIX) ||
        (ex.tags ?? []).some((t) => t.toLowerCase() === 'ginocchio')
    );

    const phaseMatched = kneePool.filter((ex) =>
      (ex.tags ?? []).some((t) => t.toLowerCase() === phaseTag)
    );

    const prioritized = [...phaseMatched];
    for (const ex of kneePool) {
      if (!prioritized.some((item) => item.id === ex.id)) {
        prioritized.push(ex);
      }
    }
    for (const ex of safeCatalog) {
      if (!prioritized.some((item) => item.id === ex.id)) {
        prioritized.push(ex);
      }
    }

    const selected: Exercise[] = [];
    const targetCount = Math.min(count, prioritized.length);
    const startOffset =
      phaseMatched.length > 0
        ? ((dayIndex - 1) * count) % phaseMatched.length
        : ((dayIndex - 1) * count) % prioritized.length;

    const primarySliceLength = phaseMatched.length > 0 ? phaseMatched.length : prioritized.length;
    for (let i = 0; i < primarySliceLength && selected.length < targetCount; i++) {
      const candidate = prioritized[(startOffset + i) % primarySliceLength];
      if (!selected.some((s) => s.id === candidate.id)) {
        selected.push(candidate);
      }
    }

    for (let i = 0; i < prioritized.length && selected.length < targetCount; i++) {
      const candidate = prioritized[i];
      if (!selected.some((s) => s.id === candidate.id)) {
        selected.push(candidate);
      }
    }

    return selected;
  }

  // Condizione NON di ginocchio (es. spalla, colonna, sistemiche): esclude gli esercizi riabilitativi cli_* del ginocchio
  const nonKneePool = safeCatalog.filter((ex) => !ex.id.startsWith(CLINICAL_KNEE_ID_PREFIX));
  if (nonKneePool.length === 0) {
    return [];
  }

  const scored = nonKneePool
    .map((exercise, index) => ({
      exercise,
      score: scoreClinicalExerciseCandidate(exercise, selectedConditions, dayIndex),
      index,
    }))
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));

  // Ruota deterministicamente entro la fascia alta dei candidati sicuri per variare tra fasi e giorni
  const topWindowSize = Math.min(scored.length, Math.max(count * 4, count));
  const rotationStep = ((phaseIndex - 1) * 2 + (dayIndex - 1) * count) % topWindowSize;
  const selected: Exercise[] = [];
  const targetCount = Math.min(count, scored.length);

  for (let i = 0; i < topWindowSize && selected.length < targetCount; i++) {
    const candidate = scored[(rotationStep + i) % topWindowSize].exercise;
    if (!selected.some((s) => s.id === candidate.id)) {
      selected.push(candidate);
    }
  }

  for (let i = 0; i < scored.length && selected.length < targetCount; i++) {
    const candidate = scored[i].exercise;
    if (!selected.some((s) => s.id === candidate.id)) {
      selected.push(candidate);
    }
  }

  return selected;
}

/**
 * Seleziona esercizi compatibili dal catalogo sicuro in base al focus muscolare e all'attrezzatura.
 * Gestisce sia 'Corpo Libero' sia 'A corpo libero' e protegge da cataloghi vuoti (zero NaN).
 *
 * @param catalog - Pool di esercizi disponibili (gia depurato da eventuali esclusioni)
 * @param focus - Focus muscolare o metabolico della giornata
 * @param userEquipment - Attrezzatura disponibile dell'utente
 * @param count - Numero target di esercizi da selezionare
 * @param dayOffset - Indice di rotazione deterministica per giorno
 * @returns Array di esercizi bilanciati tra multiarticolari e isolamento
 */
function pickExercisesForFocus(
  catalog: Exercise[],
  focus: string,
  userEquipment: string = '',
  count: number = DEFAULT_EXERCISES_PER_SESSION,
  dayOffset: number = 0
): Exercise[] {
  if (catalog.length === 0) {
    return [];
  }

  const normalizedFocus = focus.toLowerCase();

  const equipmentCompatible = catalog.filter((ex) => isEquipmentCompatible(ex, userEquipment));
  const baseCatalog = equipmentCompatible.length > 0 ? equipmentCompatible : catalog;

  const matched = baseCatalog.filter((ex) => {
    const pm = ex.primaryMuscle.toLowerCase();

    if (normalizedFocus.includes('spinta') || normalizedFocus.includes('push') || normalizedFocus.includes('petto')) {
      return pm.includes('petto') || pm.includes('deltoide') || pm.includes('tricipite');
    }

    if (normalizedFocus.includes('tirata') || normalizedFocus.includes('pull') || normalizedFocus.includes('dorso')) {
      return pm.includes('dorsale') || pm.includes('trapezio') || pm.includes('bicipite');
    }

    if (normalizedFocus.includes('lower') || normalizedFocus.includes('gambe') || normalizedFocus.includes('squat')) {
      return (
        pm.includes('vasto') ||
        pm.includes('quadricipit') ||
        pm.includes('gluteo') ||
        pm.includes('femorale') ||
        pm.includes('ischiocrurali') ||
        pm.includes('gastrocnemio')
      );
    }

    if (normalizedFocus.includes('potenza')) {
      return ex.type === 'Multiarticolare' && (ex.quality === 'Potenza' || ex.quality === 'Forza');
    }

    return true;
  });

  const pool = matched.length >= count ? matched : baseCatalog;
  if (pool.length === 0) {
    return [];
  }

  const multi = pool.filter((ex) => ex.type === 'Multiarticolare');
  const iso = pool.filter((ex) => ex.type === 'Isolamento' || ex.type === 'Isometrico');

  const selected: Exercise[] = [];
  const multiStart = multi.length > 0 ? (dayOffset * MAIN_EXERCISE_SLOTS) % multi.length : 0;
  const isoStart = iso.length > 0 ? (dayOffset * MAIN_EXERCISE_SLOTS) % iso.length : 0;

  if (multi.length > 0) {
    selected.push(multi[multiStart]);
  }
  if (multi.length > 1) {
    selected.push(multi[(multiStart + 1) % multi.length]);
  }
  if (iso.length > 0 && !selected.some((s) => s.id === iso[isoStart].id)) {
    selected.push(iso[isoStart]);
  }
  if (iso.length > 1) {
    const secondIso = iso[(isoStart + 1) % iso.length];
    if (!selected.some((s) => s.id === secondIso.id)) {
      selected.push(secondIso);
    }
  }

  let fallbackIdx = (dayOffset * count) % pool.length;
  let attempts = 0;
  while (selected.length < count && selected.length < pool.length && attempts < pool.length) {
    const candidate = pool[fallbackIdx % pool.length];
    if (!selected.some((s) => s.id === candidate.id)) {
      selected.push(candidate);
    }
    fallbackIdx++;
    attempts++;
  }

  return selected;
}

/**
 * Costruisce una sessione di allenamento (WorkoutSession) completa, clinicamente sicura e validata.
 * Rispetta rigorosamente il pool di esercizi non esclusi, applica la riduzione del volume di scarico
 * (-40%, DELOAD_VOLUME_FACTOR = 0.6) e previene la forzatura di esercizi ginocchio su condizioni non-ginocchio.
 *
 * @param options - Configurazione della seduta (fase, giorno, stato clinico, scarico, pool sicuro)
 * @returns Oggetto WorkoutSession pronto per il rendering e l'export
 */
export function buildWorkoutSession(options: BuildSessionOptions): WorkoutSession {
  const {
    phaseIndex,
    dayIndex,
    focus,
    isClinical,
    isDeload,
    patientType,
    sport,
    equipment = '',
    intensityRange,
    rpeCap,
    availableExercises,
    selectedConditions = [],
    adaptationNotesByExerciseId,
    kneeRomLimitDeg,
  } = options;

  const safeDayIdx = Math.max(1, Number.isFinite(dayIndex) ? Math.floor(dayIndex) : 1);
  const dayName = DAY_NAMES[(safeDayIdx - 1) % DAY_NAMES.length];

  const effectiveIsDeload =
    typeof isDeload === 'boolean'
      ? isDeload
      : focus.toLowerCase().includes('scarico') || rpeCap <= DELOAD_RPE_FALLBACK_THRESHOLD;

  const kneeConditionActive = hasKneeCondition(selectedConditions);

  // 1. Riscaldamento filtrato contro le esclusioni cliniche
  const rawWarmup = buildWarmupProtocol({
    phaseIndex,
    isClinical,
    sport,
    focus,
    patientType,
  });
  const warmup = filterSafeAuxiliaryProtocol(
    rawWarmup,
    selectedConditions,
    SAFE_CLINICAL_WARMUP_FALLBACK
  );

  // 2. Defaticamento filtrato contro le esclusioni cliniche
  const rawCooldown = buildCooldownProtocol(focus);
  const cooldown = filterSafeAuxiliaryProtocol(
    rawCooldown,
    selectedConditions,
    SAFE_CLINICAL_COOLDOWN_FALLBACK
  );

  // 3. Composizione esercizi della seduta esclusivamente dal pool sicuro
  let exercises: FormattedExercise[] = [];

  if (availableExercises.length === 0) {
    exercises = [];
  } else if (isClinical) {
    const clinicalPicked = pickClinicalExercises(availableExercises, {
      phaseIndex,
      dayIndex: safeDayIdx,
      userEquipment: equipment,
      selectedConditions,
      kneeRomLimitDeg: kneeConditionActive ? kneeRomLimitDeg : undefined,
      count: CLINICAL_EXERCISES_PER_SESSION,
    });

    const lowInt = Number.isFinite(intensityRange[0]) ? intensityRange[0] : MIN_CLINICAL_LOAD_PCT;
    const highInt = Number.isFinite(intensityRange[1]) ? intensityRange[1] : lowInt;
    const midpointLoad = Math.round(lowInt + (highInt - lowInt) * DEFAULT_INTENSITY_MIDPOINT_WEIGHT);
    const prescribedLoad = effectiveIsDeload
      ? Math.max(MIN_CLINICAL_LOAD_PCT, Math.round(lowInt * DELOAD_INTENSITY_FACTOR))
      : Math.max(MIN_CLINICAL_LOAD_PCT, midpointLoad);

    const safeRpeCap = Number.isFinite(rpeCap) ? rpeCap : DELOAD_RPE_FALLBACK_THRESHOLD;
    const prescribedRpe = effectiveIsDeload
      ? Math.min(safeRpeCap, DELOAD_RPE_CAP)
      : safeRpeCap;

    exercises = clinicalPicked.map((ex) => {
      const sets = effectiveIsDeload ? computeDeloadSets(CLINICAL_BASE_SETS) : CLINICAL_BASE_SETS;
      const isIsometric = ex.type === 'Isometrico';
      const reps: string = isIsometric ? '30s' : effectiveIsDeload ? '8-10' : '10-12';
      const tempo: string = isIsometric ? 'Isometria' : effectiveIsDeload ? '2-0-2' : '3-0-1';
      const adaptationNote = adaptationNotesByExerciseId?.get(ex.id);

      return {
        id: ex.id,
        name: ex.name,
        category: 'Clinical',
        sets,
        reps,
        loadPct1RM: prescribedLoad,
        rpe: prescribedRpe,
        restSec: CLINICAL_REST_SEC,
        tempo,
        exerciseRef: ex,
        notes: buildSafeExerciseNote(
          ex,
          adaptationNote,
          kneeConditionActive ? kneeRomLimitDeg : undefined
        ),
      };
    });
  } else {
    const athleticCatalog =
      selectedConditions.length > 0 && !kneeConditionActive
        ? availableExercises.filter((ex) => !ex.id.startsWith(CLINICAL_KNEE_ID_PREFIX))
        : availableExercises;

    const rawExercises = pickExercisesForFocus(
      athleticCatalog,
      focus,
      equipment,
      DEFAULT_EXERCISES_PER_SESSION,
      safeDayIdx
    );

    const normalizedFocus = focus.toLowerCase();
    const isStrengthFocus = normalizedFocus.includes('forza');
    const isHypertrophyFocus = normalizedFocus.includes('ipertrofia');
    const isPowerFocus = normalizedFocus.includes('potenza');

    const lowInt = Number.isFinite(intensityRange[0]) ? intensityRange[0] : MIN_ATHLETIC_DELOAD_LOAD_PCT;
    const highInt = Number.isFinite(intensityRange[1]) ? intensityRange[1] : lowInt;
    const safeRpeCap = Number.isFinite(rpeCap) ? rpeCap : DELOAD_RPE_FALLBACK_THRESHOLD;

    exercises = rawExercises.map((ex, idx) => {
      const isMain = idx < MAIN_EXERCISE_SLOTS && ex.type === 'Multiarticolare';
      const baseSets = isMain ? MAIN_EXERCISE_SETS : DEFAULT_SETS;
      let sets = baseSets;
      let reps: string | number = isMain ? 6 : 10;
      let loadPct = Math.round(lowInt + (highInt - lowInt) * DEFAULT_INTENSITY_MIDPOINT_WEIGHT);
      let rpe = Math.min(safeRpeCap, isMain ? safeRpeCap : Math.max(MIN_ACCESSORY_RPE, safeRpeCap - 1));
      let restSec = isMain ? MAIN_REST_SEC : DEFAULT_REST_SEC;
      let tempo = isMain ? '2-0-1' : '2-1-2';

      if (effectiveIsDeload) {
        sets = computeDeloadSets(baseSets);
        reps = '8-10';
        loadPct = Math.max(MIN_ATHLETIC_DELOAD_LOAD_PCT, Math.round(lowInt * DELOAD_INTENSITY_FACTOR));
        rpe = Math.min(safeRpeCap, DELOAD_RPE_CAP);
        restSec = DELOAD_REST_SEC;
        tempo = '2-0-2';
      } else if (isStrengthFocus) {
        sets = isMain ? MAIN_EXERCISE_SETS : DEFAULT_SETS;
        reps = isMain ? '3-5' : '6-8';
        loadPct = isMain
          ? Math.max(highInt - STRENGTH_MAIN_TOP_OFFSET_PCT, STRENGTH_MAIN_MIN_LOAD_PCT)
          : Math.max(lowInt, STRENGTH_ACCESSORY_MIN_LOAD_PCT);
        restSec = isMain ? STRENGTH_MAIN_REST_SEC : DEFAULT_REST_SEC;
        tempo = isMain ? '2-0-1' : '2-1-1';
      } else if (isHypertrophyFocus) {
        sets = isMain ? MAIN_EXERCISE_SETS : DEFAULT_SETS;
        reps = isMain ? '8-10' : '10-12';
        loadPct = isMain ? HYPERTROPHY_MAIN_LOAD_PCT : HYPERTROPHY_ACCESSORY_LOAD_PCT;
        restSec = isMain ? DEFAULT_REST_SEC : HYPERTROPHY_ACCESSORY_REST_SEC;
        tempo = '3-1-2';
      } else if (isPowerFocus) {
        sets = isMain ? MAIN_EXERCISE_SETS : DEFAULT_SETS;
        reps = isMain ? '3-5' : '5-6';
        loadPct = isMain ? POWER_MAIN_LOAD_PCT : POWER_ACCESSORY_LOAD_PCT;
        restSec = isMain ? MAIN_REST_SEC : DEFAULT_REST_SEC;
        tempo = 'X-0-1';
      }

      const adaptationNote = adaptationNotesByExerciseId?.get(ex.id);

      return {
        id: ex.id,
        name: ex.name,
        category: (isMain ? 'Main' : 'Accessory') as FormattedExercise['category'],
        sets,
        reps,
        loadPct1RM: loadPct,
        rpe,
        restSec,
        tempo,
        exerciseRef: ex,
        notes: buildSafeExerciseNote(ex, adaptationNote),
      };
    });
  }

  const estimatedDurationMin = isClinical
    ? CLINICAL_SESSION_DURATION_MIN
    : DEFAULT_SESSION_DURATION_MIN;

  return {
    dayName,
    focus,
    warmup,
    exercises,
    cooldown,
    estimatedDurationMin,
  };
}
