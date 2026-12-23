/**
 * src/logic/periodization/constants.ts
 * Scopo: Costanti di durata macrociclo, soglie di periodizzazione, dizionario accademico
 *        PERIODIZATION_DETAILS e tipi/interfacce condivisi del motore di periodizzazione.
 * Usato da: src/logic/periodization/phaseBlueprints.ts,
 *           src/logic/periodization/methodSelector.ts,
 *           src/logic/periodization/rationaleBuilder.ts,
 *           src/logic/periodization/programGenerator.ts,
 *           src/logic/periodization.ts.
 * Dipende da: src/types/program.
 */

import type { PeriodizationMethod } from '../../types/program';

// ============================================================================
// COSTANTI DI DURATA MACROCICLO E SOGLIE DI PERIODIZZAZIONE
// ============================================================================

export const MIN_PROGRAM_WEEKS = 4;
export const MAX_PROGRAM_WEEKS = 52;
export const DEFAULT_PROGRAM_WEEKS = 12;

export const MIN_DAYS_PER_WEEK = 2;
export const MAX_DAYS_PER_WEEK = 6;
export const DEFAULT_DAYS_PER_WEEK = 3;

export const SHORT_MACROCYCLE_MAX_WEEKS = 5;
export const MEDIUM_MACROCYCLE_MAX_WEEKS = 9;
export const EXTENDED_DELOAD_THRESHOLD_WEEKS = 18;
export const SINGLE_WEEK_DELOAD = 1;
export const EXTENDED_WEEK_DELOAD = 2;

export const INTERMEDIATE_LINEAR_MAX_WEEKS = 10;
export const BLOCK_METHOD_MIN_WEEKS = 12;

export const KNEE_PHASE1_ROM_DEG = 60;
export const KNEE_PHASE3_ROM_DEG = 80;
export const KNEE_PHASE5_ROM_DEG = 90;

export const EMPTY_SAFE_POOL_WARNING_IT =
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

export interface PhaseConfig {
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
    keyResearchers: 'Bompa & Haff (2009), Kisner & Colby (2012), Escamilla et al. (2001)',
  },
  LINEAR: {
    method: 'LINEAR',
    name: 'Periodizzazione Lineare Tradizionale',
    rationale:
      "La periodizzazione lineare è il metodo più documentato e validato per atleti principianti. Zatsiorsky & Kraemer (2006) e Bompa & Haff (2009) dimostrano che la progressione graduale del carico è ottimale quando le riserve di adattamento sono ampie. La sequenza Adattamento Anatomico -> Ipertrofia -> Forza Massima -> Picco massimizza l'efficienza neuromuscolare.",
    progressionPattern:
      "Progressione con incremento graduale dell'intensità (% 1RM) e sistematica riduzione del volume da microciclo a microciclo.",
    keyResearchers: 'Zatsiorsky & Kraemer (2006), Bompa & Haff (2009)',
  },
  BLOCK: {
    method: 'BLOCK',
    name: 'Periodizzazione a Blocchi (Block Periodization)',
    rationale:
      "La periodizzazione a blocchi di Issurin (2008) concentra un singolo stimolo dominante per blocco, massimizzando l'adattamento specifico prima di passare al successivo. Per atleti avanzati, questo approccio supera la periodizzazione lineare poiché previene l'interferenza biologica tra qualità fisiche concorrenti.",
    progressionPattern:
      'Tre mesocicli sequenziali: Accumulazione (alto volume, intensità moderata) -> Intensificazione (volume moderato, intensità elevata) -> Realizzazione (basso volume, picco e tapering). Ciascun blocco si conclude con una fase di scarico (-40% volume).',
    keyResearchers: 'Issurin (2008), Verkhoshansky (2009)',
  },
  DUP: {
    method: 'DUP',
    name: 'Periodizzazione Ondulante Giornaliera (Daily Undulating Periodization)',
    rationale:
      'La DUP (Rhea et al. 2002, Schoenfeld 2016) varia sistematicamente volume e intensità ad ogni seduta settimanale, prevenendo la stagnazione neurale e massimizzando il segnale anabolico. Colquhoun et al. (2017) hanno dimostrato guadagni di forza e ipertrofia superiori alla periodizzazione lineare in atleti intermedi.',
    progressionPattern:
      'Rotazione infra-settimanale delle variabili (Giorno Forza, Giorno Ipertrofia, Giorno Potenza) con incremento progressivo dei carichi del 2.5-5% sui microcicli.',
    keyResearchers: 'Rhea et al. (2002), Schoenfeld (2016), Colquhoun et al. (2017)',
  },
  CONJUGATE: {
    method: 'CONJUGATE',
    name: 'Periodizzazione Coniugata',
    rationale:
      'Il metodo coniugato di Louie Simmons (1999) sviluppa simultaneamente forza massimale (giorni Max Effort - ME) e velocita di reclutamento (giorni Dynamic Effort - DE), prevenendo la decelerazione tipica dei sistemi sequenziali tradizionali.',
    progressionPattern:
      'Alternanza di sedute Max Effort (carichi 90-100% 1RM a 1-3 ripetizioni) e Dynamic Effort (carichi 50-65% 1RM con accelerazione compensatoria massimale), integrati da lavoro accessorio mirato.',
    keyResearchers: 'Simmons (1999), Thibaudeau (2006), Zatsiorsky & Kraemer (2006)',
  },
  POLARIZED: {
    method: 'POLARIZED',
    name: 'Periodizzazione Polarizzata',
    rationale:
      "La periodizzazione polarizzata di Seiler (2010) stabilisce che la massima risposta adattativa si ottiene ripartendo l'80% del volume a bassa intensita (Zone 1-2, RPE <= 6) e il 20% ad alta intensita (Zone 4-5, RPE >= 9), evitando la zona grigia di intensita moderata che induce fatica cronica sproporzionata.",
    progressionPattern:
      'Distribuzione bimodalmente polarizzata del carico settimanale: 80% volume a bassa intensita aerobica/tecnica e 20% a stimolo massimale/sovramassimale.',
    keyResearchers: 'Seiler (2010), Foster et al. (2015)',
  },
};
