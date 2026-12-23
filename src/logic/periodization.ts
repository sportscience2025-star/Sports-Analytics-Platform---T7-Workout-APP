/**
 * src/logic/periodization.ts
 * Motore Deterministico di Selezione della Periodizzazione e Architettura del Macrociclo.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee, TypeScript strict.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc su ogni funzione.
 * - Regola 03: Zero stringhe 'undefined' o valori NaN.
 * - Regola 04: Riferimenti scientifici peer-reviewed (Bompa & Haff 2009, Zatsiorsky & Kraemer 2006,
 *   Issurin 2008, Rhea et al. 2002, Schoenfeld 2016, Simmons 1999, Seiler 2010, Bosquet et al. 2007).
 */

import type {
  PeriodizationMethod,
  PhaseBlueprint,
  ScientificRationale,
  WorkoutProgram,
  WorkoutSession,
} from '../types/program';
import type { ClinicalCondition, RiskAnalysisProfile } from '../types/clinical';
import type { Exercise } from '../types/exercise';
import { allExercises } from '../data/exercises';
import { classifyExercises, hasKneeCondition } from './risk-analyzer';
import { buildWorkoutSession } from './session-builder';
import { selectMatchingScientificSources } from './scientific-sources-matcher';

// ============================================================================
// COSTANTI DI DURATA MACROCICLO E SOGLIE DI PERIODIZZAZIONE
// ============================================================================

export const MIN_PROGRAM_WEEKS = 4;
export const MAX_PROGRAM_WEEKS = 52;
export const DEFAULT_PROGRAM_WEEKS = 12;

export const MIN_DAYS_PER_WEEK = 2;
export const MAX_DAYS_PER_WEEK = 6;
export const DEFAULT_DAYS_PER_WEEK = 3;

const SHORT_MACROCYCLE_MAX_WEEKS = 5;
const MEDIUM_MACROCYCLE_MAX_WEEKS = 9;
const EXTENDED_DELOAD_THRESHOLD_WEEKS = 18;
const SINGLE_WEEK_DELOAD = 1;
const EXTENDED_WEEK_DELOAD = 2;

const INTERMEDIATE_LINEAR_MAX_WEEKS = 10;
const BLOCK_METHOD_MIN_WEEKS = 12;

const KNEE_PHASE1_ROM_DEG = 60;
const KNEE_PHASE3_ROM_DEG = 80;
const KNEE_PHASE5_ROM_DEG = 90;

const EMPTY_SAFE_POOL_WARNING_IT =
  'AVVERTENZA CLINICA: Nessun esercizio del catalogo risulta idoneo rispetto alle controindicazioni assolute delle patologie attive selezionate. Le sedute sono state generate senza esercizi prescritti per tutelare la sicurezza del paziente; e necessaria la supervisione diretta medico-fisioterapica.';

export interface PeriodizationSelectionParams {
  patientType?: 'Atleta' | 'Clinico' | 'Clinico_Anziano' | string;
  sport?: string;
  sportPraticato?: string;
  level?: 'Beginner' | 'Junior' | 'Intermediate' | 'Advanced' | 'Elite' | 'Principiante' | 'Intermedio' | 'Avanzato' | string;
  goal?: 'Hypertrophy' | 'Strength' | 'Power' | 'Definition' | 'Resistenza' | 'Forza' | 'Ipertrofia' | 'Potenza' | 'Definizione' | string;
  weeks?: number | string;
  days?: number | string;
  athleteName?: string;
}

export interface PeriodizationDetail {
  method: PeriodizationMethod;
  name: string;
  rationale: string;
  progressionPattern: string;
  keyResearchers: string;
}

interface PhaseConfig {
  title: string;
  weeks: number;
  volume: 'Alto' | 'Medio' | 'Basso';
  intensity: [number, number];
  rpeCap: number;
  isDeload: boolean;
  focus: string;
  kneeRom?: number;
}

// ============================================================================
// METODI E DETTAGLI ACCADEMICI
// ============================================================================

export const PERIODIZATION_DETAILS: Record<PeriodizationMethod, PeriodizationDetail> = {
  CLINICAL: {
    method: 'CLINICAL',
    name: 'Periodizzazione Clinica Riabilitativa',
    rationale:
      'Il programma segue una progressione clinica strutturata per fasi riabilitative specifiche, minimizzando il rischio di sovraccarico articolare e rispettando i tempi fisiologici di riparazione tessutale.',
    progressionPattern:
      "Passaggio graduale da contrazioni isometriche e controllo motorio a forza dinamica controllata, con rigido vincolo biomeccanico e cap sull'RPE.",
    keyResearchers: 'Bompa & Haff (2009), Kisner & Colby (2012), Escamilla et al. (2001)'
  },
  LINEAR: {
    method: 'LINEAR',
    name: 'Periodizzazione Lineare Tradizionale',
    rationale:
      "La periodizzazione lineare è il metodo più documentato e validato per atleti principianti. Zatsiorsky & Kraemer (2006) e Bompa & Haff (2009) dimostrano che la progressione graduale del carico è ottimale quando le riserve di adattamento sono ampie. La sequenza Adattamento Anatomico -> Ipertrofia -> Forza Massima -> Picco massimizza l'efficienza neuromuscolare.",
    progressionPattern:
      "Progressione con incremento graduale dell'intensità (% 1RM) e sistematica riduzione del volume da microciclo a microciclo.",
    keyResearchers: 'Zatsiorsky & Kraemer (2006), Bompa & Haff (2009)'
  },
  BLOCK: {
    method: 'BLOCK',
    name: 'Periodizzazione a Blocchi (Block Periodization)',
    rationale:
      "La periodizzazione a blocchi di Issurin (2008) concentra un singolo stimolo dominante per blocco, massimizzando l'adattamento specifico prima di passare al successivo. Per atleti avanzati, questo approccio supera la periodizzazione lineare poiché previene l'interferenza biologica tra qualità fisiche concorrenti.",
    progressionPattern:
      'Tre mesocicli sequenziali: Accumulazione (alto volume, intensità moderata) -> Intensificazione (volume moderato, intensità elevata) -> Realizzazione (basso volume, picco e tapering). Ciascun blocco si conclude con una fase di scarico (-40% volume).',
    keyResearchers: 'Issurin (2008), Verkhoshansky (2009)'
  },
  DUP: {
    method: 'DUP',
    name: 'Periodizzazione Ondulante Giornaliera (Daily Undulating Periodization)',
    rationale:
      'La DUP (Rhea et al. 2002, Schoenfeld 2016) varia sistematicamente volume e intensità ad ogni seduta settimanale, prevenendo la stagnazione neurale e massimizzando il segnale anabolico. Colquhoun et al. (2017) hanno dimostrato guadagni di forza e ipertrofia superiori alla periodizzazione lineare in atleti intermedi.',
    progressionPattern:
      'Rotazione infra-settimanale delle variabili (Giorno Forza, Giorno Ipertrofia, Giorno Potenza) con incremento progressivo dei carichi del 2.5-5% sui microcicli.',
    keyResearchers: 'Rhea et al. (2002), Schoenfeld (2016), Colquhoun et al. (2017)'
  },
  CONJUGATE: {
    method: 'CONJUGATE',
    name: 'Periodizzazione Coniugata',
    rationale:
      'Il metodo coniugato di Louie Simmons (1999) sviluppa simultaneamente forza massimale (giorni Max Effort - ME) e velocita di reclutamento (giorni Dynamic Effort - DE), prevenendo la decelerazione tipica dei sistemi sequenziali tradizionali.',
    progressionPattern:
      'Alternanza di sedute Max Effort (carichi 90-100% 1RM a 1-3 ripetizioni) e Dynamic Effort (carichi 50-65% 1RM con accelerazione compensatoria massimale), integrati da lavoro accessorio mirato.',
    keyResearchers: 'Simmons (1999), Thibaudeau (2006), Zatsiorsky & Kraemer (2006)'
  },
  POLARIZED: {
    method: 'POLARIZED',
    name: 'Periodizzazione Polarizzata',
    rationale:
      "La periodizzazione polarizzata di Seiler (2010) stabilisce che la massima risposta adattativa si ottiene ripartendo l'80% del volume a bassa intensita (Zone 1-2, RPE <= 6) e il 20% ad alta intensita (Zone 4-5, RPE >= 9), evitando la zona grigia di intensita moderata che induce fatica cronica sproporzionata.",
    progressionPattern:
      'Distribuzione bimodalmente polarizzata del carico settimanale: 80% volume a bassa intensita aerobica/tecnica e 20% a stimolo massimale/sovramassimale.',
    keyResearchers: 'Seiler (2010), Foster et al. (2015)'
  }
};

// ============================================================================
// FUNZIONI HELPER DI NORMALIZZAZIONE E SCALATURA DEL MACROCICLO
// ============================================================================

/**
 * Converte e limita la durata del macrociclo entro i confini fisiologici [4, 52] settimane.
 * Se il valore e assente o non valido, applica il default standard di 12 settimane.
 *
 * @param rawWeeks - Durata richiesta come numero o stringa
 * @returns Durata intera valida compresa tra MIN_PROGRAM_WEEKS (4) e MAX_PROGRAM_WEEKS (52)
 */
export function resolveClampedProgramWeeks(rawWeeks?: number | string): number {
  if (rawWeeks === undefined || rawWeeks === null || rawWeeks === '') {
    return DEFAULT_PROGRAM_WEEKS;
  }
  const parsed = typeof rawWeeks === 'number' ? rawWeeks : parseInt(String(rawWeeks), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_PROGRAM_WEEKS;
  }
  return Math.min(MAX_PROGRAM_WEEKS, Math.max(MIN_PROGRAM_WEEKS, Math.round(parsed)));
}

/**
 * Converte e limita la frequenza settimanale delle sedute entro [2, 6] giorni/settimana.
 *
 * @param rawDays - Numero di sedute settimanali richieste
 * @returns Frequenza intera compresa tra MIN_DAYS_PER_WEEK (2) e MAX_DAYS_PER_WEEK (6)
 */
function resolveDaysPerWeek(rawDays?: number | string): number {
  if (rawDays === undefined || rawDays === null || rawDays === '') {
    return DEFAULT_DAYS_PER_WEEK;
  }
  const parsed = typeof rawDays === 'number' ? rawDays : parseInt(String(rawDays), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_DAYS_PER_WEEK;
  }
  return Math.min(MAX_DAYS_PER_WEEK, Math.max(MIN_DAYS_PER_WEEK, Math.round(parsed)));
}

/**
 * Restituisce i 6 blocchi canonici (3 mesocicli di carico + 3 fasi di scarico/tapering)
 * per il profilo clinico o atletico, adattando i riferimenti ROM al solo distretto ginocchio.
 *
 * @param isClinical - Indica se il profilo e in regime clinico/riabilitativo
 * @param isKneeClinical - Indica se e attiva una patologia del ginocchio con vincolo ROM
 * @returns Sequenza canonica di 6 configurazioni di fase
 */
function buildCanonicalPhaseBlueprints(
  isClinical: boolean,
  isKneeClinical: boolean
): PhaseConfig[] {
  if (isClinical && isKneeClinical) {
    return [
      {
        title: 'Mobilita & Isometria Protetta (ROM 60 deg)',
        weeks: 3,
        volume: 'Basso',
        intensity: [40, 50],
        rpeCap: 6,
        isDeload: false,
        focus: 'Controllo del ROM articolare (60 deg) e attivazione stabilizzatori senza sovraccarico.',
        kneeRom: KNEE_PHASE1_ROM_DEG,
      },
      {
        title: 'Scarico Funzionale & Allungamento',
        weeks: 1,
        volume: 'Basso',
        intensity: [35, 45],
        rpeCap: 5,
        isDeload: true,
        focus: 'Scarico rigenerativo attivo (-40% volume), decompressione e allungamento fasciale.',
        kneeRom: KNEE_PHASE1_ROM_DEG,
      },
      {
        title: 'Forza Eccentrica Controllata (ROM 80 deg)',
        weeks: 3,
        volume: 'Medio',
        intensity: [50, 60],
        rpeCap: 7,
        isDeload: false,
        focus: 'Condizionamento eccentrico tissutale e propriocezione con ROM esteso a 80 deg.',
        kneeRom: KNEE_PHASE3_ROM_DEG,
      },
      {
        title: 'Scarico Clinico & Propriocezione',
        weeks: 1,
        volume: 'Basso',
        intensity: [45, 55],
        rpeCap: 5.5,
        isDeload: true,
        focus: 'Scarico clinico profondo post-eccentrico (-40% volume) e stabilita articolare fine.',
        kneeRom: KNEE_PHASE3_ROM_DEG,
      },
      {
        title: 'Potenziamento Dinamico Funzionale (ROM 90 deg)',
        weeks: 3,
        volume: 'Medio',
        intensity: [60, 70],
        rpeCap: 7.5,
        isDeload: false,
        focus: 'Ripristino della forza dinamica bilaterale e monolaterale fino al parallelo (90 deg).',
        kneeRom: KNEE_PHASE5_ROM_DEG,
      },
      {
        title: 'Test di Dimissione & Ritorno all Attivita',
        weeks: 1,
        volume: 'Basso',
        intensity: [50, 65],
        rpeCap: 6,
        isDeload: true,
        focus: 'Tapering finale (-40% volume) e test submassimali di simmetria per il ritorno in sicurezza.',
        kneeRom: KNEE_PHASE5_ROM_DEG,
      },
    ];
  }

  if (isClinical) {
    return [
      {
        title: 'Controllo Motorio & Stabilizzazione Protetta',
        weeks: 3,
        volume: 'Basso',
        intensity: [40, 50],
        rpeCap: 6,
        isDeload: false,
        focus: 'Attivazione neuromuscolare protetta, stabilita distrettuale e controllo del dolore.',
      },
      {
        title: 'Scarico Funzionale & Decompressione',
        weeks: 1,
        volume: 'Basso',
        intensity: [35, 45],
        rpeCap: 5,
        isDeload: true,
        focus: 'Scarico rigenerativo attivo (-40% volume), mobilita dolce e recupero tessutale.',
      },
      {
        title: 'Rinforzo Controllato & Tolleranza al Carico',
        weeks: 3,
        volume: 'Medio',
        intensity: [50, 60],
        rpeCap: 7,
        isDeload: false,
        focus: 'Incremento progressivo della tolleranza meccanica con cadenza controllata e zero cedimento.',
      },
      {
        title: 'Scarico Clinico & Ricalibrazione Motoria',
        weeks: 1,
        volume: 'Basso',
        intensity: [45, 55],
        rpeCap: 5.5,
        isDeload: true,
        focus: 'Scarico clinico (-40% volume) per consolidare gli adattamenti connettivali.',
      },
      {
        title: 'Potenziamento Funzionale & Re-integrazione',
        weeks: 3,
        volume: 'Medio',
        intensity: [60, 70],
        rpeCap: 7.5,
        isDeload: false,
        focus: 'Consolidamento della capacita funzionale su pattern multiarticolari sicuri.',
      },
      {
        title: 'Tapering Clinico & Verifica Funzionale',
        weeks: 1,
        volume: 'Basso',
        intensity: [50, 65],
        rpeCap: 6,
        isDeload: true,
        focus: 'Tapering finale (-40% volume) e valutazione funzionale submassimale in sicurezza.',
      },
    ];
  }

  return [
    {
      title: 'Adattamento Anatomico & Accumulo',
      weeks: 3,
      volume: 'Alto',
      intensity: [60, 70],
      rpeCap: 7.5,
      isDeload: false,
      focus: 'Costruzione di volume di lavoro, ipertrofia funzionale e condizionamento connettivale.',
    },
    {
      title: 'Scarico Attivo & Rigenerazione Neurale',
      weeks: 1,
      volume: 'Basso',
      intensity: [50, 60],
      rpeCap: 6,
      isDeload: true,
      focus: 'Dissipazione della fatica accumulata (-40% volume), ripristino del SNC e mobilita articolare.',
    },
    {
      title: 'Intensificazione della Forza Base',
      weeks: 3,
      volume: 'Medio',
      intensity: [70, 80],
      rpeCap: 8,
      isDeload: false,
      focus: 'Incremento progressivo del carico medio ed efficienza nel reclutamento neuromuscolare.',
    },
    {
      title: 'Scarico Rigenerativo & Ricalibrazione',
      weeks: 1,
      volume: 'Basso',
      intensity: [50, 60],
      rpeCap: 6,
      isDeload: true,
      focus: 'Scarico rigenerativo (-40% volume) per articolazioni e colonna prima del blocco di picco.',
    },
    {
      title: 'Realizzazione & Picco Massimale',
      weeks: 3,
      volume: 'Basso',
      intensity: [80, 90],
      rpeCap: 8.5,
      isDeload: false,
      focus: 'Espressione della massima forza neurale, carichi elevati e conversione in potenza.',
    },
    {
      title: 'Test 1RM & Tapering Finale',
      weeks: 1,
      volume: 'Basso',
      intensity: [85, 95],
      rpeCap: 6,
      isDeload: true,
      focus: 'Tapering del volume (-40% serie), supercompensazione e verifica dei massimali sulle alzate target.',
    },
  ];
}

/**
 * Scala dinamicamente la distribuzione settimanale delle fasi del macrociclo per coprire
 * esattamente `targetWeeks` (compreso tra 4 e 52 settimane), garantendo sempre almeno una fase
 * di scarico e somma esatta `sum(phase.weeks) === targetWeeks`.
 *
 * Razionale scientifico (Regola 04):
 * - Macrocicli brevi (4-5 sett.): 1 mesociclo carico:scarico (3:1 o 4:1, Bompa & Haff 2009).
 * - Macrocicli medio-brevi (6-9 sett.): 2 mesocicli completi (Accumulo -> Scarico -> Intensificazione -> Taper).
 * - Macrocicli standard/annuali (10-52 sett.): 3 mesocicli (Accumulo, Intensificazione, Realizzazione)
 *   intervallati da 3 fasi di scarico/tapering limitate a 1-2 settimane ciascuna per evitare detraining
 *   (Bosquet et al. 2007, MSSE; Mujika & Padilla 2000; Issurin 2008).
 *
 * @param canonicalPhases - Le 6 fasi canoniche del modello (indici 0..5)
 * @param targetWeeks - Durata totale del macrociclo gia validata in [4, 52]
 * @returns Array di PhaseConfig con somma delle settimane esattamente pari a targetWeeks
 */
function scaleMacrocyclePhases(
  canonicalPhases: readonly PhaseConfig[],
  targetWeeks: number
): PhaseConfig[] {
  if (targetWeeks <= SHORT_MACROCYCLE_MAX_WEEKS) {
    // 4-5 settimane: 1 blocco di carico + 1 settimana finale di scarico/verifica
    const loadingWeeks = targetWeeks - SINGLE_WEEK_DELOAD;
    return [
      { ...canonicalPhases[0], weeks: loadingWeeks },
      { ...canonicalPhases[5], weeks: SINGLE_WEEK_DELOAD },
    ];
  }

  if (targetWeeks <= MEDIUM_MACROCYCLE_MAX_WEEKS) {
    // 6-9 settimane: 2 mesocicli (carico + scarico + carico + tapering)
    const totalDeloadWeeks = SINGLE_WEEK_DELOAD * 2;
    const loadingTotal = targetWeeks - totalDeloadWeeks;
    const firstBlockWeeks = Math.ceil(loadingTotal / 2);
    const secondBlockWeeks = Math.floor(loadingTotal / 2);

    return [
      { ...canonicalPhases[0], weeks: firstBlockWeeks },
      { ...canonicalPhases[1], weeks: SINGLE_WEEK_DELOAD },
      { ...canonicalPhases[2], weeks: secondBlockWeeks },
      { ...canonicalPhases[5], weeks: SINGLE_WEEK_DELOAD },
    ];
  }

  // 10-52 settimane: 6 fasi (3 blocchi di carico + 3 fasi di scarico/tapering)
  const deloadWeeksEach =
    targetWeeks > EXTENDED_DELOAD_THRESHOLD_WEEKS ? EXTENDED_WEEK_DELOAD : SINGLE_WEEK_DELOAD;
  const deloadPhaseCount = canonicalPhases.filter((p) => p.isDeload).length;
  const loadingPhaseCount = canonicalPhases.length - deloadPhaseCount;
  const remainingLoadingWeeks = targetWeeks - deloadPhaseCount * deloadWeeksEach;

  const baseLoadingWeeks = Math.floor(remainingLoadingWeeks / loadingPhaseCount);
  const extraLoadingWeeks = remainingLoadingWeeks % loadingPhaseCount;

  let loadingCursor = 0;
  return canonicalPhases.map((phase) => {
    if (phase.isDeload) {
      return { ...phase, weeks: deloadWeeksEach };
    }
    const allocatedWeeks = baseLoadingWeeks + (loadingCursor < extraLoadingWeeks ? 1 : 0);
    loadingCursor++;
    return { ...phase, weeks: allocatedWeeks };
  });
}

// ============================================================================
// FUNZIONI PUBBLICHE DI SELEZIONE E GENERAZIONE PROGRAMMA
// ============================================================================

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
  if (isAdvanced && isEndurance) {
    return 'POLARIZED';
  }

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
    6: 'Push - Pull - Legs x2'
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
    'Samozino, P., et al. (2012). Optimal force-velocity profile in ballistic movements. MSSE.'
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
      let dayFocus = '';
      if (isClinical) {
        if (cfg.isDeload) {
          dayFocus = isKneeClinical && cfg.kneeRom
            ? `Scarico Clinico & Mobilita (ROM ${cfg.kneeRom} deg)`
            : 'Scarico Clinico & Recupero Funzionale';
        } else if (isKneeClinical && cfg.kneeRom) {
          dayFocus = `Controllo Neuromuscolare Ginocchio (ROM ${cfg.kneeRom} deg)`;
        } else {
          dayFocus =
            day % 3 === 1
              ? 'Stabilizzazione & Controllo Motorio Upper/Core'
              : day % 3 === 2
              ? 'Rinforzo Funzionale Lower & Equilibrio'
              : 'Controllo Neuromuscolare & Core Protetto';
        }
      } else if (cfg.isDeload) {
        dayFocus =
          day === 1
            ? 'Scarico Tecnico Spinta & Gambe'
            : day === 2
            ? 'Scarico Mobilità Tirata & Dorso'
            : 'Scarico Attivo & Core Rigenerativo';
      } else if (daysPerWeek === 3) {
        dayFocus =
          day === 1
            ? 'Forza & Multiarticolari (Spinta / Gambe)'
            : day === 2
            ? 'Ipertrofia & Volume (Tirata / Braccia)'
            : 'Potenza & Velocità (Full Body Dynamic)';
      } else if (daysPerWeek === 4) {
        dayFocus =
          day === 1
            ? 'Upper Body Forza (Spinta / Tirata)'
            : day === 2
            ? 'Lower Body Forza (Squat / Catena Posteriore)'
            : day === 3
            ? 'Upper Body Ipertrofia & Accessori'
            : 'Lower Body Potenza & Core';
      } else {
        dayFocus =
          day % 2 === 1
            ? 'Full Body Forza & Spinta'
            : 'Full Body Ipertrofia & Tirata';
      }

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
