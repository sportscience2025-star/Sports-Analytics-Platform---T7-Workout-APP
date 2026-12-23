/**
 * src/logic/periodization/methodSelector.ts
 * Scopo: Selezione deterministica del metodo di periodizzazione e denominazione
 *        degli split settimanali e di fase.
 * Usato da: src/logic/periodization/programGenerator.ts,
 *           src/logic/periodization.ts.
 * Dipende da: src/types/program,
 *             src/logic/periodization/constants,
 *             src/logic/periodization/phaseBlueprints.
 */

import type { PeriodizationMethod } from '../../types/program';
import {
  BLOCK_METHOD_MIN_WEEKS,
  INTERMEDIATE_LINEAR_MAX_WEEKS,
  type PeriodizationSelectionParams,
} from './constants';
import { resolveClampedProgramWeeks } from './phaseBlueprints';

/**
 * Seleziona deterministicamente il metodo di periodizzazione ottimale in base al profilo
 * clinico, livello atletico, obiettivo e durata del macrociclo.
 *
 * Razionale scientifico (Regola 04): Zatsiorsky & Kraemer (2006), Issurin (2008),
 * Rhea et al. (2002), Simmons (1999), Seiler (2010).
 *
 * @param params - Parametri di selezione dell'atleta/paziente
 * @returns Identificatore PeriodizationMethod selezionato
 */
export function selectPeriodizationMethod(params: PeriodizationSelectionParams): PeriodizationMethod {
  if (params.patientType === 'Clinico' || params.patientType === 'Clinico_Anziano') {
    return 'CLINICAL';
  }

  const sport = (params.sportPraticato || params.sport || '').toLowerCase();
  const level = (params.level || '').toLowerCase();
  const goal = (params.goal || '').toLowerCase();
  const weeksTotal = resolveClampedProgramWeeks(params.weeks);

  const isEndurance =
    sport.includes('endurance') || sport.includes('corsa') || goal.includes('endurance') || goal.includes('resistenza');
  const isBeginner =
    level.includes('beginner') || level.includes('junior') || level.includes('principiante');
  const isIntermediate =
    level.includes('intermediate') || level.includes('intermedio');
  const isAdvanced =
    level.includes('advanced') || level.includes('elite') || level.includes('avanzato');

  const isStrength = goal.includes('strength') || goal.includes('forza');
  const isHypertrophy =
    goal.includes('hypertrophy') ||
    goal.includes('ipertrofia') ||
    goal.includes('definition') ||
    goal.includes('definizione');
  const isPower = goal.includes('power') || goal.includes('potenza');

  if (isEndurance && !isStrength) {
    return 'POLARIZED';
  }
  if (isBeginner) {
    return 'LINEAR';
  }
  if (isIntermediate && (isHypertrophy || isEndurance)) {
    return 'DUP';
  }
  if (isIntermediate && isStrength && weeksTotal < INTERMEDIATE_LINEAR_MAX_WEEKS) {
    return 'LINEAR';
  }
  if (isAdvanced && (isStrength || isPower) && weeksTotal >= BLOCK_METHOD_MIN_WEEKS) {
    return 'BLOCK';
  }
  if (isAdvanced && (isStrength || isPower) && weeksTotal < BLOCK_METHOD_MIN_WEEKS) {
    return 'CONJUGATE';
  }
  if (isAdvanced && isHypertrophy) {
    return 'CONJUGATE';
  }
  // Nota: i casi avanzati con endurance pura sono gia intercettati sopra da `isEndurance && !isStrength`
  // mentre `isEndurance && isStrength` e gia coperto da `isAdvanced && (isStrength || isPower)`.

  return 'DUP';
}

/**
 * Restituisce la denominazione standard dello split settimanale in base ai giorni di allenamento.
 *
 * @param days - Numero di sedute settimanali
 * @returns Etichetta descrittiva dello split
 */
export function getSplitName(days: number): string {
  const map: Record<number, string> = {
    2: 'Full Body x2',
    3: 'Push - Pull - Legs',
    4: 'Upper / Lower (4 Day Split)',
    5: 'PHAT / Upper-Lower-PPL',
    6: 'Push - Pull - Legs x2',
  };
  return map[days] ?? `${days} Sedute / Settimana`;
}

/**
 * Restituisce la denominazione dello split specifico per la fase del macrociclo.
 *
 * @param phaseId - Indice progressivo della fase (1..N)
 * @param days - Frequenza settimanale delle sedute
 * @param isClinical - Stato clinico del programma
 * @param method - Metodo di periodizzazione selezionato
 * @returns Etichetta descrittiva dello split di fase
 */
export function getPhaseSplitName(
  phaseId: number,
  days: number,
  isClinical: boolean,
  method: PeriodizationMethod = 'LINEAR'
): string {
  if (isClinical) {
    if (phaseId % 2 === 0) return 'Scarico & Mobilita Funzionale';
    if (phaseId === 1) return days === 2 ? 'Full Body Isometrico' : 'Mobilita & Isometria Funzionale';
    if (phaseId === 3 || phaseId === 7) return days === 2 ? 'Upper/Lower Controllato' : 'Forza Eccentrica & Stabilita';
    if (phaseId === 5) return days === 2 ? 'Full Body Dinamico' : 'Forza Dinamica & Re-integrazione';
    return 'Valutazione Funzionale & Tapering';
  }

  if (method === 'DUP') {
    if (phaseId % 2 === 0) return 'Scarico DUP Ondulato';
    return days === 2 ? 'DUP Full Body Alternato' : days === 3 ? 'DUP Push-Pull-Legs' : 'DUP Upper/Lower';
  }

  if (method === 'CONJUGATE') {
    if (phaseId % 2 === 0) return 'Scarico Coniugato Tecnico';
    return days === 2 ? 'ME/DE Full Body Rotante' : 'Coniugato ME/DE Split';
  }

  if (method === 'POLARIZED') {
    if (phaseId % 2 === 0) return 'Scarico Polarizzato Rigenerativo';
    return 'Polarizzato 80/20';
  }

  if (method === 'BLOCK') {
    if (phaseId % 2 === 0) return 'Transizione & Scarico Attivo';
    if (phaseId === 1) return 'Accumulo / Capacita di Lavoro';
    if (phaseId === 3) return 'Intensificazione Neuromuscolare';
    return 'Realizzazione / Tapering';
  }

  if (phaseId % 2 === 0) return 'Scarico Rigenerativo';
  if (phaseId === 1) return days === 2 ? 'Full Body Adattamento Anatomico' : 'Full Body GPP';
  if (phaseId === 3) return days === 3 ? 'Push-Pull-Legs Ipertrofia' : 'Upper/Lower Forza-Ipertrofia';
  if (phaseId === 5) return 'Forza Massima & Picco Neurale';
  return 'Tapering & Test Massimali';
}
