/**
 * src/logic/periodization/phaseBlueprints.ts
 * Scopo: Normalizzazione e clamping di durata/frequenza del macrociclo, costruzione
 *        dei 6 blocchi canonici di fase e scalatura dinamica su [4, 52] settimane.
 * Usato da: src/logic/periodization/methodSelector.ts,
 *           src/logic/periodization/programGenerator.ts,
 *           src/logic/periodization.ts.
 * Dipende da: src/logic/periodization/constants.
 */

import {
  DEFAULT_DAYS_PER_WEEK,
  DEFAULT_PROGRAM_WEEKS,
  EXTENDED_DELOAD_THRESHOLD_WEEKS,
  EXTENDED_WEEK_DELOAD,
  KNEE_PHASE1_ROM_DEG,
  KNEE_PHASE3_ROM_DEG,
  KNEE_PHASE5_ROM_DEG,
  MAX_DAYS_PER_WEEK,
  MAX_PROGRAM_WEEKS,
  MEDIUM_MACROCYCLE_MAX_WEEKS,
  MIN_DAYS_PER_WEEK,
  MIN_PROGRAM_WEEKS,
  SHORT_MACROCYCLE_MAX_WEEKS,
  SINGLE_WEEK_DELOAD,
  type PhaseConfig,
} from './constants';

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
export function resolveDaysPerWeek(rawDays?: number | string): number {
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
export function buildCanonicalPhaseBlueprints(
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
export function scaleMacrocyclePhases(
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
