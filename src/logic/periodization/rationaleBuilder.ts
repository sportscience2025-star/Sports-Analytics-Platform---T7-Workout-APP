/**
 * src/logic/periodization/rationaleBuilder.ts
 * Scopo: Generazione del rationale scientifico quadripartito (profilo, periodizzazione,
 *        biomeccanica, VBT) con collegamento dinamico alle evidenze peer-reviewed.
 * Usato da: src/logic/periodization/programGenerator.ts,
 *           src/logic/periodization.ts.
 * Dipende da: src/types/program,
 *             src/types/clinical,
 *             src/logic/risk-analyzer,
 *             src/logic/scientific-sources-matcher,
 *             src/logic/periodization/constants.
 */

import type { PeriodizationMethod, ScientificRationale } from '../../types/program';
import type { ClinicalCondition, RiskAnalysisProfile } from '../../types/clinical';
import { hasKneeCondition } from '../risk-analyzer';
import { selectMatchingScientificSources } from '../scientific-sources-matcher';
import {
  EMPTY_SAFE_POOL_WARNING_IT,
  PERIODIZATION_DETAILS,
  type PeriodizationSelectionParams,
} from './constants';

/**
 * Genera il rationale scientifico quadripartito (profilo, periodizzazione, biomeccanica, VBT)
 * e collega le evidenze scientifiche dalla banca dati peer-reviewed.
 *
 * @param params - Parametri dell'atleta/paziente
 * @param method - Metodo di periodizzazione selezionato
 * @param riskProfile - Profilo di rischio clinico calcolato
 * @param options - Opzioni aggiuntive di sicurezza (es. avvertenza per pool sicuro esaurito)
 * @returns Oggetto ScientificRationale completo
 */
export function generateScientificRationale(
  params: PeriodizationSelectionParams,
  method: PeriodizationMethod,
  riskProfile: RiskAnalysisProfile,
  options?: { isSafePoolExhausted?: boolean; selectedConditions?: readonly ClinicalCondition[] }
): ScientificRationale {
  const activeConditions = options?.selectedConditions ?? [];
  const isClinical =
    activeConditions.length > 0 ||
    params.patientType === 'Clinico' ||
    params.patientType === 'Clinico_Anziano';
  const athleteName =
    params.athleteName && params.athleteName.trim().length > 0 ? params.athleteName.trim() : 'Atleta T7';
  const sport = params.sportPraticato || params.sport || 'Preparazione Atletica Generale';
  const goal = params.goal || 'Forza';
  const level = params.level || 'Intermedio';

  // Pilastro 1: Profilo e contesto con nome atleta dinamico
  let athleteProfile = '';
  if (isClinical) {
    const conditionSummary =
      activeConditions.length > 0
        ? ` Condizioni attive: ${activeConditions.map((c) => c.name).join(', ')}.`
        : '';
    athleteProfile = `Paziente "${athleteName}" in regime di tutela clinica (score rischio: ${riskProfile.score}, livello: ${riskProfile.level.toUpperCase()}).${conditionSummary} Programmazione calibrata per stimolare la rigenerazione tessutale e il controllo delle forze articolari.`;
  } else {
    athleteProfile = `Atleta "${athleteName}" praticante ${sport} con obiettivo primario "${goal}" e livello prestativo "${level}". Architettura deterministica formulata per stimolare adattamenti neuromuscolari mirati evitando sovrallenamento sistemico.`;
  }

  // Pilastro 2: Architettura di periodizzazione
  const details = PERIODIZATION_DETAILS[method];
  const periodizationArchitecture = `${details.name}: ${details.rationale} Schema progressivo: ${details.progressionPattern}`;

  // Pilastro 3: Prescrizioni biomeccaniche
  let biomechanicalPrescriptions = '';
  if (isClinical) {
    biomechanicalPrescriptions = hasKneeCondition(activeConditions)
      ? 'Prescrizione biomeccanica con limitazione rigorosa del ROM articolare del ginocchio nei gradi critici (Escamilla et al. 2001), enfasi sulle contrazioni isometriche ed eccentriche e divieto di cedimento muscolare concentrico.'
      : 'Prescrizione biomeccanica calibrata sulle controindicazioni delle patologie attive, con esclusione rigorosa dei pattern a rischio, controllo della cadenza esecutiva e divieto di cedimento muscolare concentrico (ACSM Guidelines).';
  } else if (goal.toLowerCase().includes('potenza') || sport.toLowerCase().includes('squadra') || sport.toLowerCase().includes('atletica')) {
    biomechanicalPrescriptions =
      'Focus sul Rate of Force Development (RFD) con accoppiamento di esercizi balistici e multiarticolari pesanti per massimizzare il reclutamento delle unita motorie a soglia elevata.';
  } else if (goal.toLowerCase().includes('ipertrofia')) {
    biomechanicalPrescriptions =
      'Distribuzione del volume per gruppi muscolari target con enfasi sulla tensione meccanica attraverso l arco di movimento completo e varieta negli angoli di lavoro anatomici (Schoenfeld 2016).';
  } else {
    biomechanicalPrescriptions =
      'Selezione degli esercizi secondo i piani di movimento e catene cinetiche principali. Distribuzione bilanciata del volume per i pattern di spinta, tirata, accosciata e cerniera d anca per minimizzare gli squilibri articolari.';
  }

  if (options?.isSafePoolExhausted) {
    athleteProfile = `${athleteProfile} ${EMPTY_SAFE_POOL_WARNING_IT}`;
    biomechanicalPrescriptions = `${EMPTY_SAFE_POOL_WARNING_IT} ${biomechanicalPrescriptions}`;
  }

  // Pilastro 4: Strategia VBT
  let vbtStrategy = '';
  if (isClinical) {
    vbtStrategy =
      'Controllo del tempo sotto tensione (TUT) con cadenza rallentata (3-0-1 o 4-0-1) per stimolare la meccanotrasduzione tenocitaria riducendo la velocita di picco.';
  } else if (goal.toLowerCase().includes('potenza')) {
    vbtStrategy =
      'Monitoraggio della Mean Propulsive Velocity (MPV) con arresto serie a una perdita di velocita <= 10% per garantire stimoli puramente neuromuscolari ed evitare ogni accumulo di metaboliti.';
  } else {
    vbtStrategy =
      'Autoregolazione mediante Velocity-Based Training (Gonzalez-Badillo & Sanchez-Medina 2010): arresto delle serie al raggiungimento della soglia del 10-20% di velocity loss per massimizzare la potenza senza affaticamento neurale residuo.';
  }

  // Matching dinamico delle evidenze scientifiche dalla banca dati delle fonti
  const matchedEvidence = selectMatchingScientificSources({
    isClinical,
    sport,
    goal,
    level,
    injuries: activeConditions.map((c) => c.id),
  });

  // Citazioni accademiche
  const citations = [
    details.keyResearchers,
    'Gonzalez-Badillo, J. J., & Sanchez-Medina, L. (2010). Movement velocity as a measure of loading intensity. IJSM.',
    'Schoenfeld, B. J. (2016). Science and Development of Muscle Hypertrophy. Human Kinetics.',
    'Bosquet, L., et al. (2007). Effects of tapering on performance: a meta-analysis. MSSE.',
    'Samozino, P., et al. (2012). Optimal force-velocity profile in ballistic movements. MSSE.',
  ];

  return {
    athleteProfile,
    periodizationArchitecture,
    biomechanicalPrescriptions,
    vbtStrategy,
    citations,
    matchedEvidence,
  };
}
