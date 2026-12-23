/**
 * src/logic/session/sessionBuilder.ts
 * Scopo: Composizione deterministica di una singola WorkoutSession integrando warmup,
 *        cooldown filtrati clinicamente, selezione esercizi e riduzione volume di scarico (-40%).
 * Usato da: src/logic/session-builder.ts.
 * Dipende da: src/types/program,
 *             src/types/exercise,
 *             src/types/clinical,
 *             src/logic/warmup-cooldown,
 *             src/logic/risk-analyzer,
 *             src/logic/session/constants,
 *             src/logic/session/clinicalPicker,
 *             src/logic/session/athleticPicker.
 */

import type { FormattedExercise, WorkoutSession } from '../../types/program';
import type { Exercise } from '../../types/exercise';
import type { ClinicalCondition } from '../../types/clinical';
import { buildWarmupProtocol, buildCooldownProtocol } from '../warmup-cooldown';
import { hasKneeCondition, matchesClinicalText } from '../risk-analyzer';
import {
  CLINICAL_BASE_SETS,
  CLINICAL_EXERCISES_PER_SESSION,
  CLINICAL_KNEE_ID_PREFIX,
  CLINICAL_REST_SEC,
  CLINICAL_SESSION_DURATION_MIN,
  DAY_NAMES,
  DEFAULT_EXERCISES_PER_SESSION,
  DEFAULT_INTENSITY_MIDPOINT_WEIGHT,
  DEFAULT_REST_SEC,
  DEFAULT_SESSION_DURATION_MIN,
  DEFAULT_SETS,
  DELOAD_INTENSITY_FACTOR,
  DELOAD_REST_SEC,
  DELOAD_RPE_CAP,
  DELOAD_RPE_FALLBACK_THRESHOLD,
  HYPERTROPHY_ACCESSORY_LOAD_PCT,
  HYPERTROPHY_ACCESSORY_REST_SEC,
  HYPERTROPHY_MAIN_LOAD_PCT,
  MAIN_EXERCISE_SETS,
  MAIN_EXERCISE_SLOTS,
  MAIN_REST_SEC,
  MIN_ACCESSORY_RPE,
  MIN_ATHLETIC_DELOAD_LOAD_PCT,
  MIN_CLINICAL_LOAD_PCT,
  POWER_ACCESSORY_LOAD_PCT,
  POWER_MAIN_LOAD_PCT,
  SAFE_CLINICAL_COOLDOWN_FALLBACK,
  SAFE_CLINICAL_WARMUP_FALLBACK,
  STRENGTH_ACCESSORY_MIN_LOAD_PCT,
  STRENGTH_MAIN_MIN_LOAD_PCT,
  STRENGTH_MAIN_REST_SEC,
  STRENGTH_MAIN_TOP_OFFSET_PCT,
  computeDeloadSets,
  type BuildSessionOptions,
} from './constants';
import { pickClinicalExercises } from './clinicalPicker';
import { pickExercisesForFocus } from './athleticPicker';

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
