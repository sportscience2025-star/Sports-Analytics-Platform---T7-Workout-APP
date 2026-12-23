/**
 * src/logic/periodization/programGenerator.ts
 * Scopo: Orchestrazione della generazione completa di WorkoutProgram con filtraggio clinico
 *        obbligatorio, scalatura dinamica delle fasi e mappatura degli split 2-6 giorni.
 * Usato da: src/logic/periodization.ts.
 * Dipende da: src/types/program,
 *             src/types/clinical,
 *             src/types/exercise,
 *             src/data/exercises,
 *             src/logic/risk-analyzer,
 *             src/logic/session-builder,
 *             src/logic/periodization/constants,
 *             src/logic/periodization/phaseBlueprints,
 *             src/logic/periodization/methodSelector,
 *             src/logic/periodization/rationaleBuilder.
 */

import type { PhaseBlueprint, WorkoutProgram, WorkoutSession } from '../../types/program';
import type { ClinicalCondition, RiskAnalysisProfile } from '../../types/clinical';
import type { Exercise } from '../../types/exercise';
import { allExercises } from '../../data/exercises';
import { classifyExercises, hasKneeCondition } from '../risk-analyzer';
import { buildWorkoutSession } from '../session-builder';
import type { PeriodizationSelectionParams, PhaseConfig } from './constants';
import {
  buildCanonicalPhaseBlueprints,
  resolveClampedProgramWeeks,
  resolveDaysPerWeek,
  scaleMacrocyclePhases,
} from './phaseBlueprints';
import { selectPeriodizationMethod } from './methodSelector';
import { generateScientificRationale } from './rationaleBuilder';

const DAYS_THREE_SPLIT = 3;
const DAYS_FOUR_SPLIT = 4;
const DAYS_FIVE_SPLIT = 5;
const DAYS_SIX_SPLIT = 6;

const PHAT_DAY_FOCUSES: readonly string[] = Object.freeze([
  'Upper Body Forza (Spinta / Tirata)',
  'Lower Body Forza (Squat / Catena Posteriore)',
  'Ipertrofia Spinta (Petto / Spalle / Tricipiti)',
  'Ipertrofia Tirata (Dorso / Bicipiti)',
  'Lower Body Ipertrofia & Potenza (Gambe)',
]);

const PPL_X2_DAY_FOCUSES: readonly string[] = Object.freeze([
  'Push Forza (Spinta)',
  'Pull Forza (Tirata)',
  'Legs Forza (Gambe / Squat)',
  'Push Ipertrofia (Spinta)',
  'Pull Ipertrofia (Tirata)',
  'Legs Ipertrofia & Potenza (Gambe)',
]);

/**
 * Risolve il focus della singola seduta giornaliera in coerenza con lo stato clinico,
 * lo scarico programmato e lo split settimanale (2, 3, 4, 5 PHAT o 6 PPL x2 giorni).
 *
 * @param day - Indice giornaliero 1-based nella settimana
 * @param daysPerWeek - Frequenza settimanale delle sedute (2..6)
 * @param cfg - Configurazione della fase corrente
 * @param isClinical - Flag regime clinico/riabilitativo
 * @param isKneeClinical - Flag patologia ginocchio con vincolo ROM
 * @returns Descrizione testuale del focus giornaliero
 */
function resolveDayFocus(
  day: number,
  daysPerWeek: number,
  cfg: PhaseConfig,
  isClinical: boolean,
  isKneeClinical: boolean
): string {
  if (isClinical) {
    if (cfg.isDeload) {
      return isKneeClinical && cfg.kneeRom
        ? `Scarico Clinico & Mobilita (ROM ${cfg.kneeRom} deg)`
        : 'Scarico Clinico & Recupero Funzionale';
    }
    if (isKneeClinical && cfg.kneeRom) {
      return `Controllo Neuromuscolare Ginocchio (ROM ${cfg.kneeRom} deg)`;
    }
    if (day % 3 === 1) return 'Stabilizzazione & Controllo Motorio Upper/Core';
    if (day % 3 === 2) return 'Rinforzo Funzionale Lower & Equilibrio';
    return 'Controllo Neuromuscolare & Core Protetto';
  }

  if (cfg.isDeload) {
    if (day === 1) return 'Scarico Tecnico Spinta & Gambe';
    if (day === 2) return 'Scarico Mobilità Tirata & Dorso';
    return 'Scarico Attivo & Core Rigenerativo';
  }

  if (daysPerWeek === DAYS_THREE_SPLIT) {
    if (day === 1) return 'Forza & Multiarticolari (Spinta / Gambe)';
    if (day === 2) return 'Ipertrofia & Volume (Tirata / Braccia)';
    return 'Potenza & Velocità (Full Body Dynamic)';
  }

  if (daysPerWeek === DAYS_FOUR_SPLIT) {
    if (day === 1) return 'Upper Body Forza (Spinta / Tirata)';
    if (day === 2) return 'Lower Body Forza (Squat / Catena Posteriore)';
    if (day === 3) return 'Upper Body Ipertrofia & Accessori';
    return 'Lower Body Potenza & Core';
  }

  if (daysPerWeek === DAYS_FIVE_SPLIT) {
    return PHAT_DAY_FOCUSES[(day - 1) % PHAT_DAY_FOCUSES.length];
  }

  if (daysPerWeek === DAYS_SIX_SPLIT) {
    return PPL_X2_DAY_FOCUSES[(day - 1) % PPL_X2_DAY_FOCUSES.length];
  }

  return day % 2 === 1
    ? 'Full Body Forza & Spinta'
    : 'Full Body Ipertrofia & Tirata';
}

/**
 * Genera il piano di allenamento completo (WorkoutProgram) con fasi scalate dinamicamente
 * sulla durata richiesta [4..52] settimane, filtraggio clinico rigoroso sugli esercizi esclusi
 * e propagazione dello scarico (-40% volume) nelle sessioni di deload.
 *
 * Razionale scientifico (Regola 04):
 * - Classificazione clinica obbligatoria pre-prescrizione (ACSM Risk Stratification): nessun esercizio
 *   classificato come excluded puo essere prescritto; in caso di pool sicuro vuoto con patologie attive
 *   vengono restituite sedute sicure vuote con avvertenza clinica esplicita anziche fallback non sicuro.
 * - Scalatura del macrociclo con somma delle fasi esattamente uguale a durationWeeks e scarico -40%
 *   (Bompa & Haff 2009; Bosquet et al. 2007; Pritchard et al. 2015).
 *
 * @param params - Parametri di selezione e configurazione del programma
 * @param riskProfile - Profilo di rischio clinico calcolato da analyzeRiskProfile
 * @param selectedConditions - Patologie cliniche attive (default [] per retrocompatibilita)
 * @returns Oggetto WorkoutProgram completo, validato e privo di esercizi controindicati
 */
export function generateWorkoutProgram(
  params: PeriodizationSelectionParams,
  riskProfile: RiskAnalysisProfile,
  selectedConditions: ClinicalCondition[] = []
): WorkoutProgram {
  const hasActiveConditions = selectedConditions.length > 0;
  const isClinical =
    hasActiveConditions ||
    params.patientType === 'Clinico' ||
    params.patientType === 'Clinico_Anziano';

  const durationWeeks = resolveClampedProgramWeeks(params.weeks);
  const daysPerWeek = resolveDaysPerWeek(params.days);

  const method = selectPeriodizationMethod({
    ...params,
    patientType: isClinical ? 'Clinico' : params.patientType,
    weeks: durationWeeks,
  });

  const athleteName =
    params.athleteName && params.athleteName.trim().length > 0 ? params.athleteName.trim() : 'Atleta T7';
  const sport = params.sportPraticato || params.sport || 'Preparazione Atletica Generale';
  const goal = params.goal || (isClinical ? 'Rieducazione Funzionale' : 'Forza & Ipertrofia');

  // Classifica l'intero catalogo rispetto alle condizioni cliniche selezionate
  const classified = classifyExercises(allExercises, selectedConditions);
  const safePool: Exercise[] = hasActiveConditions
    ? [...classified.available, ...classified.adapted]
    : allExercises;
  const adaptationById = new Map<string, string>(
    classified.adapted.map((ex) => [ex.id, ex.modification])
  );
  const isSafePoolExhausted = hasActiveConditions && safePool.length === 0;
  const isKneeClinical = isClinical && hasKneeCondition(selectedConditions);

  const canonicalPhases = buildCanonicalPhaseBlueprints(isClinical, isKneeClinical);
  const phaseConfigs = scaleMacrocyclePhases(canonicalPhases, durationWeeks);

  const phases: PhaseBlueprint[] = [];

  for (let pIdx = 1; pIdx <= phaseConfigs.length; pIdx++) {
    const cfg = phaseConfigs[pIdx - 1];
    const sessions: WorkoutSession[] = [];

    for (let day = 1; day <= daysPerWeek; day++) {
      const dayFocus = resolveDayFocus(day, daysPerWeek, cfg, isClinical, isKneeClinical);

      const session = buildWorkoutSession({
        phaseIndex: pIdx,
        dayIndex: day,
        totalDays: daysPerWeek,
        focus: dayFocus,
        isClinical,
        isDeload: cfg.isDeload,
        patientType: isClinical ? 'Clinico' : params.patientType,
        sport,
        intensityRange: cfg.intensity,
        rpeCap: cfg.rpeCap,
        availableExercises: safePool,
        selectedConditions,
        adaptationNotesByExerciseId: adaptationById,
        kneeRomLimitDeg: cfg.kneeRom,
      });

      sessions.push(session);
    }

    phases.push({
      phaseIndex: pIdx,
      name: `Fase ${pIdx}: ${cfg.title}`,
      durationWeeks: cfg.weeks,
      volumeTier: cfg.volume,
      intensityPctRange: cfg.intensity,
      rpeCap: cfg.rpeCap,
      kneeRomLimitDeg: cfg.kneeRom,
      sessions,
      weeklyFocus: cfg.focus,
    });
  }

  const rationale = generateScientificRationale(params, method, riskProfile, {
    isSafePoolExhausted,
    selectedConditions,
  });

  return {
    id: `prog_${Date.now()}`,
    athleteName,
    sport,
    goal,
    durationWeeks,
    totalWeeks: durationWeeks,
    daysPerWeek,
    periodizationMethod: method,
    riskProfile,
    phases,
    rationale,
    createdAt: new Date().toISOString(),
    generatedAt: new Date().toISOString(),
  };
}
