/**
 * src/logic/session/clinicalPicker.ts
 * Scopo: Selezione clinica dinamica degli esercizi dal pool sicuro classificato,
 *        rispettando distretto, categoria, rischio cardiovascolare e ROM del ginocchio.
 * Usato da: src/logic/session/sessionBuilder.ts.
 * Dipende da: src/types/exercise,
 *             src/types/clinical,
 *             src/logic/risk-analyzer,
 *             src/logic/session/constants.
 */

import type { Exercise } from '../../types/exercise';
import type { ClinicalCondition } from '../../types/clinical';
import { hasKneeCondition } from '../risk-analyzer';
import {
  BODYWEIGHT_EQUIPMENT_CANONICAL,
  CLINICAL_DAY_SPLIT_CYCLE,
  CLINICAL_KNEE_ID_PREFIX,
  CLINICAL_SCORE_ADVANCED_PENALTY,
  CLINICAL_SCORE_BEGINNER_BONUS,
  CLINICAL_SCORE_CARDIO_ISO_PENALTY,
  CLINICAL_SCORE_CONTROLLED_EQ_BONUS,
  CLINICAL_SCORE_DAY_SPLIT_BONUS,
  CLINICAL_SCORE_INTERMEDIATE_BONUS,
  CLINICAL_SCORE_POWER_PENALTY,
  CLINICAL_SCORE_REGION_MATCH_BONUS,
  CLINICAL_SCORE_SPINE_BARBELL_PENALTY,
  CLINICAL_SCORE_STABILITY_BONUS,
  CLINICAL_SCORE_SYSTEMIC_COMPOUND_BONUS,
  HYPERTENSION_CONDITION_REGEX,
  KNEE_ROM_PHASE1_MAX_DEG,
  KNEE_ROM_PHASE3_MAX_DEG,
  KNEE_TEST_PHASE_INDEX,
  isEquipmentCompatible,
  normalizeEquipmentLabel,
} from './constants';

export interface PickClinicalExercisesParams {
  phaseIndex: number;
  dayIndex: number;
  userEquipment: string;
  selectedConditions: readonly ClinicalCondition[];
  kneeRomLimitDeg?: number;
  count: number;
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
export function pickClinicalExercises(
  availableExercises: Exercise[],
  params: PickClinicalExercisesParams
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
