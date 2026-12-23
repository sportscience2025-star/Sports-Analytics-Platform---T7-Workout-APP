/**
 * src/services/api/team-microcycle/builders.ts
 *
 * Scopo:
 * Costruttori puri e deterministici per microcicli settimanali MD-X (split Titolari/Riserve,
 * settimane standard o congestionate a 2/3 gare, scalatura deload) e pianificazione stagionale
 * virtualizzata fino a 52 settimane.
 *
 * Usato da:
 * - `src/services/api/team-microcycle-client.ts`
 *
 * Dipende da:
 * - `src/types/athlete.ts`
 * - `src/types/exercise.ts`
 * - `src/types/program.ts`
 * - `src/types/tier.ts`
 * - `src/data/exercises.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/team-microcycle/constants.ts`
 * - `src/services/api/team-microcycle/types.ts`
 */

import type { AthleticAvailabilityStatus } from '../../../types/athlete';
import type { Exercise } from '../../../types/exercise';
import type { FormattedExercise } from '../../../types/program';
import { SILO2_CLUB_BUNKER } from '../../../types/tier';
import { allExercises, getExerciseById } from '../../../data/exercises';
import { generateUuidV4 } from '../engine-adapter';
import {
  CONGESTED_THREE_MATCH_CADENCE,
  CONGESTED_THREE_MATCH_WEEK,
  CONGESTED_TWO_MATCH_WEEK,
  DEFAULT_CLUB_ID,
  DEFAULT_CONGESTED_WEEK_SET,
  DEFAULT_FALLBACK_VIDEO_ID,
  DEFAULT_INTL_BREAK_WEEK_SET,
  DEFAULT_SEASON_WEEKS,
  DEFAULT_TEAM_ID,
  DEFAULT_WEEK_NUMBER,
  DELOAD_CYCLE_INTERVAL,
  DELOAD_VOLUME_FACTOR,
  FULL_PERCENT_SCALE,
  ID_SLICE_LENGTH,
  LOAD_PCT_CONGESTED_THREE,
  LOAD_PCT_CONGESTED_TWO,
  LOAD_PCT_DELOAD,
  LOAD_PCT_INTL_BREAK,
  LOAD_PCT_PRE_SEASON,
  LOAD_PCT_STANDARD,
  LOAD_PCT_TAPERING,
  MAX_MATCH_MINUTES,
  MAX_SEASON_WEEKS,
  MINUTES_STARTER_THRESHOLD,
  MIN_DELOAD_SETS,
  MIN_MATCH_MINUTES,
  MIN_SCALED_VOLUME_PCT,
  MIN_SEASON_WEEKS,
  PCT_FULL,
  PCT_HIGH,
  PCT_LOW,
  PCT_LOW_MODERATE,
  PCT_MATCH_ONLY,
  PCT_MODERATE,
  PCT_MODERATE_HIGH,
  PCT_RECOVERY,
  PRE_SEASON_SHARE,
  REST_METABOLIC_SEC,
  REST_POWER_SEC,
  REST_RECOVERY_SEC,
  REST_STRENGTH_SEC,
  RPE_HIGH,
  RPE_LOW,
  RPE_MODERATE,
  RPE_MOD_HIGH,
  RPE_RECOVERY,
  STANDARD_MATCH_COUNT,
  TAPERING_FINAL_WEEKS_COUNT,
  TAPERING_MIN_SEASON_WEEKS,
  VOLUME_INJURED_ZERO,
  VOLUME_REHAB_MODIFIED,
  VOLUME_RESERVE_COMPENSATION,
  VOLUME_STARTER_STANDARD,
  ZERO_MATCH_COUNT,
} from './constants';
import type {
  BuildTeamMicrocyclePlanParams,
  CoachStyleProfile,
  MatchCongestionMode,
  MdxAthleteSplitEntry,
  MdxDayPrescription,
  PlayerLoadCohort,
  SeasonWeekPlan,
  TeamMicrocyclePlan,
} from './types';

// ============================================================================
// CATALOGO ESERCIZI REALE & COSTRUTTORI PURI
// ============================================================================

/**
 * Risolve un esercizio reale dal catalogo T7 usando `getExerciseById` con fallback deterministico.
 *
 * @param exerciseId - ID esercizio del catalogo (es. 'frc_sq01', 'pwr_l01', 'cli_01')
 * @returns Esercizio tipizzato dal catalogo
 */
function resolveCatalogExercise(exerciseId: string): Exercise {
  const found = getExerciseById(exerciseId);
  if (found) {
    return found;
  }
  return getExerciseById(DEFAULT_FALLBACK_VIDEO_ID) ?? allExercises[0];
}

/**
 * Costruisce una voce `FormattedExercise` agganciata all'esercizio reale del catalogo per Player & Video 4K.
 *
 * @param exerciseId - Identificativo reale del catalogo
 * @param category - Categoria nella seduta
 * @param sets - Numero di serie
 * @param reps - Ripetizioni o durata
 * @param rpe - RPE target
 * @param restSec - Recupero in secondi
 * @param tempo - Cadenza esecutiva
 * @param loadPct1RM - Percentuale opzionale di 1RM
 * @param notes - Nota metodologica
 * @returns Voce `FormattedExercise` pronta per player e visualizzazione
 */
function makeCatalogFormattedExercise(
  exerciseId: string,
  category: FormattedExercise['category'],
  sets: number,
  reps: number | string,
  rpe: number,
  restSec: number,
  tempo: string,
  loadPct1RM?: number,
  notes?: string
): FormattedExercise {
  const exerciseRef = resolveCatalogExercise(exerciseId);
  return {
    id: exerciseRef.id,
    name: exerciseRef.name,
    category,
    sets,
    reps,
    loadPct1RM,
    rpe,
    restSec,
    tempo,
    notes,
    exerciseRef,
  };
}

/**
 * Normalizza il numero di match associati alla modalità di congestione settimanale.
 *
 * @param mode - Modalità di congestione settimanale
 * @returns Numero di gare ufficiali nella settimana (1, 2 o 3)
 */
export function resolveMatchCountForCongestion(mode: MatchCongestionMode): number {
  switch (mode) {
    case 'congested_2_matches':
      return CONGESTED_TWO_MATCH_WEEK;
    case 'congested_3_matches':
      return CONGESTED_THREE_MATCH_WEEK;
    case 'standard_1_match':
    default:
      return STANDARD_MATCH_COUNT;
  }
}

/**
 * Classifica la coorte di carico dell'atleta in base ai minuti disputati nell'ultima gara ufficiale.
 * Soglia canonica: `>= MINUTES_STARTER_THRESHOLD` (60 min) -> `'starter'`, altrimenti `'substitute_reserve'`.
 *
 * @param minutesPlayed - Minuti disputati nell'ultima gara
 * @returns Coorte `'starter'` oppure `'substitute_reserve'`
 */
export function classifyPlayerLoadCohort(minutesPlayed: number): PlayerLoadCohort {
  const safeMinutes = Number.isFinite(minutesPlayed)
    ? Math.max(MIN_MATCH_MINUTES, Math.min(MAX_MATCH_MINUTES, minutesPlayed))
    : MIN_MATCH_MINUTES;
  return safeMinutes >= MINUTES_STARTER_THRESHOLD ? 'starter' : 'substitute_reserve';
}

/**
 * Calcola il moltiplicatore di volume e il focus operativo individuale in base a coorte e stato clinico.
 *
 * @param cohort - Coorte titolare/riserva
 * @param availabilityStatus - Stato disponibilità atletica
 * @returns Moltiplicatore volume e focus operativo consigliato
 */
function resolveAthleteVolumeProfile(
  cohort: PlayerLoadCohort,
  availabilityStatus: AthleticAvailabilityStatus
): { readonly multiplier: number; readonly focus: string } {
  if (availabilityStatus === 'injured') {
    return {
      multiplier: VOLUME_INJURED_ZERO,
      focus: 'Protocollo RTP protetto - escluso da carico di gruppo.',
    };
  }
  if (availabilityStatus === 'rehab') {
    return {
      multiplier: VOLUME_REHAB_MODIFIED,
      focus: 'Lavoro differenziato RTP a basso impatto e controllo ROM.',
    };
  }
  if (cohort === 'starter') {
    return {
      multiplier: availabilityStatus === 'caution' ? VOLUME_REHAB_MODIFIED : VOLUME_STARTER_STANDARD,
      focus:
        availabilityStatus === 'caution'
          ? 'Titolare in gestione cautelativa: scarico neuromuscolare MD+1/+2.'
          : 'Titolare (>= 60 min): prioritaria rigenerazione MD+1 e priming MD-1.',
    };
  }
  return {
    multiplier: VOLUME_RESERVE_COMPENSATION,
    focus: 'Subentrato / Riserva (< 60 min): compensazione metabolica e forza MD+1.',
  };
}

/**
 * Costruisce il suffisso lessicale del Coach Style Cloning se disponibile sul microciclo.
 *
 * @param coachStyleProfile - Profilo stilistico opzionale sincronizzato da Silo 2
 * @returns Stringa descrittiva vuota o con tag metodologici
 */
function buildStyleLexiconNote(coachStyleProfile?: CoachStyleProfile): string {
  if (!coachStyleProfile) {
    return '';
  }
  const topTags = coachStyleProfile.lexiconTags.slice(0, 2).join(' / ');
  const topPrinciple = coachStyleProfile.methodologyPrinciples[0] ?? '';
  if (!topTags && !topPrinciple) {
    return '';
  }
  return ` [Stile ${coachStyleProfile.coachName}: ${[topTags, topPrinciple].filter(Boolean).join(' - ')}]`;
}

/**
 * Costruisce il set condiviso di blocchi di esercizi riutilizzati nelle diverse modalità MD-X.
 *
 * @returns Oggetto con i template di esercizi per recupero, compensazione, forza, potenza e gara
 */
function buildMdxExerciseTemplates(): {
  readonly recoveryStarterExercises: readonly FormattedExercise[];
  readonly compensationReserveExercises: readonly FormattedExercise[];
  readonly maxStrengthStarterExercises: readonly FormattedExercise[];
  readonly maxStrengthReserveExercises: readonly FormattedExercise[];
  readonly powerExplosiveExercises: readonly FormattedExercise[];
  readonly speedPrimingExercises: readonly FormattedExercise[];
  readonly matchActivationExercises: readonly FormattedExercise[];
} {
  return {
    recoveryStarterExercises: [
      makeCatalogFormattedExercise(
        'cli_02',
        'Cooldown',
        2,
        10,
        RPE_RECOVERY,
        REST_RECOVERY_SEC,
        '3-1-2',
        undefined,
        'Attivazione glutei e decompressione catena posteriore post-gara.'
      ),
      makeCatalogFormattedExercise(
        'cli_03',
        'Clinical',
        3,
        '30s',
        RPE_LOW,
        REST_RECOVERY_SEC,
        'ISO',
        undefined,
        'Stabilita isometrica core senza impatto articolare.'
      ),
    ],
    compensationReserveExercises: [
      makeCatalogFormattedExercise(
        'pwr_l01',
        'Main',
        4,
        6,
        RPE_MOD_HIGH,
        REST_POWER_SEC,
        'X-0-X',
        undefined,
        'Compensazione neuromuscolare esplosiva per minuti < 60.'
      ),
      makeCatalogFormattedExercise(
        'frc_sq02',
        'Main',
        3,
        5,
        RPE_HIGH,
        REST_STRENGTH_SEC,
        '3-0-X',
        78,
        'Stimolo forza arti inferiori per allineamento carico settimanale.'
      ),
    ],
    maxStrengthStarterExercises: [
      makeCatalogFormattedExercise(
        'frc_sq01',
        'Main',
        4,
        4,
        RPE_HIGH,
        REST_STRENGTH_SEC,
        '3-1-X',
        85,
        'Forza massimale controllata con monitoraggio VBT.'
      ),
      makeCatalogFormattedExercise(
        'cli_05',
        'Accessory',
        3,
        8,
        RPE_MODERATE,
        REST_METABOLIC_SEC,
        '3-0-1',
        65,
        'Prevenzione ischiocrurali in allungamento controllato.'
      ),
    ],
    maxStrengthReserveExercises: [
      makeCatalogFormattedExercise(
        'frc_sq01',
        'Main',
        4,
        5,
        RPE_HIGH,
        REST_STRENGTH_SEC,
        '3-0-X',
        85,
        'Forza massimale completa.'
      ),
      makeCatalogFormattedExercise(
        'hyp_lg01',
        'Accessory',
        3,
        8,
        RPE_MOD_HIGH,
        REST_METABOLIC_SEC,
        '2-0-1',
        75,
        'Volume meccanico complementare quadricipiti.'
      ),
    ],
    powerExplosiveExercises: [
      makeCatalogFormattedExercise(
        'pwr_l03',
        'Main',
        4,
        4,
        RPE_MOD_HIGH,
        REST_POWER_SEC,
        '2-0-X',
        70,
        'Potenza specifica su box con massima velocita concentrica.'
      ),
      makeCatalogFormattedExercise(
        'pwr_u02',
        'Accessory',
        3,
        6,
        RPE_MODERATE,
        REST_METABOLIC_SEC,
        'X-0-X',
        undefined,
        'Scarica balistica core e gran dorsale.'
      ),
    ],
    speedPrimingExercises: [
      makeCatalogFormattedExercise(
        'pwr_l02',
        'Main',
        3,
        8,
        RPE_MODERATE,
        REST_POWER_SEC,
        'REACTIVE',
        undefined,
        'Stiffness reattiva tibio-tarsica con tempo di contatto < 200 ms.'
      ),
      makeCatalogFormattedExercise(
        'cli_07',
        'Warmup',
        2,
        10,
        RPE_LOW,
        REST_RECOVERY_SEC,
        '2-1-2',
        undefined,
        'Controllo anti-rotazione del core pre-gara.'
      ),
    ],
    matchActivationExercises: [
      makeCatalogFormattedExercise(
        'cli_01',
        'Warmup',
        2,
        '25s',
        RPE_LOW,
        REST_RECOVERY_SEC,
        'ISO',
        undefined,
        'Attivazione isometrica protetta pre-gara.'
      ),
      makeCatalogFormattedExercise(
        'cli_07',
        'Warmup',
        2,
        8,
        RPE_LOW,
        REST_RECOVERY_SEC,
        '2-0-2',
        undefined,
        'Stabilita tronco pre-ingresso in campo.'
      ),
    ],
  };
}

/**
 * Costruisce la prescrizione giornaliera dei 7 giorni MD-X in funzione della congestione gare (1, 2 o 3).
 *
 * @param congestionMode - Modalità settimanale standard o congestionata
 * @param coachStyleProfile - Profilo opzionale di stile coach da Silo 2
 * @returns Elenco ordinato di `MdxDayPrescription` con esercizi reali per Titolari e Riserve
 */
function buildDaysForCongestionMode(
  congestionMode: MatchCongestionMode,
  coachStyleProfile?: CoachStyleProfile
): readonly MdxDayPrescription[] {
  const styleNote = buildStyleLexiconNote(coachStyleProfile);
  const {
    recoveryStarterExercises,
    compensationReserveExercises,
    maxStrengthStarterExercises,
    maxStrengthReserveExercises,
    powerExplosiveExercises,
    speedPrimingExercises,
    matchActivationExercises,
  } = buildMdxExerciseTemplates();

  if (congestionMode === 'congested_3_matches') {
    return [
      {
        dayCode: 'MD',
        dayLabel: 'Giorno 1 — Gara 1 (Ciclo 3 Match)',
        starterFocus: `Gestione carico gara 1 e idratazione post-fischio.${styleNote}`,
        reserveFocus: `Attivazione panchina e readiness ingresso.${styleNote}`,
        starterExercises: matchActivationExercises,
        reserveExercises: matchActivationExercises,
        starterVolumePct: PCT_MATCH_ONLY,
        reserveVolumePct: PCT_LOW,
        rpeTarget: RPE_HIGH,
        video4kExerciseId: 'cli_01',
      },
      {
        dayCode: 'MD+1',
        dayLabel: 'Giorno 2 — Post-Gara 1 / Compensazione',
        starterFocus: 'Scarico linfatico, crioterapia e mobilità passiva.',
        reserveFocus: 'Top-up compensatorio ad alta intensita in campo ridotto.',
        starterExercises: recoveryStarterExercises,
        reserveExercises: compensationReserveExercises,
        starterVolumePct: PCT_RECOVERY,
        reserveVolumePct: PCT_HIGH,
        rpeTarget: RPE_RECOVERY,
        video4kExerciseId: 'cli_02',
      },
      {
        dayCode: 'MD-1',
        dayLabel: 'Giorno 3 — Rifinitura Gara 2',
        starterFocus: 'Attivazione tattica a basso impatto e palle inattive.',
        reserveFocus: 'Priming reattivo breve per tenuta neuromuscolare.',
        starterExercises: speedPrimingExercises,
        reserveExercises: speedPrimingExercises,
        starterVolumePct: PCT_LOW,
        reserveVolumePct: PCT_LOW_MODERATE,
        rpeTarget: RPE_LOW,
        video4kExerciseId: 'pwr_l02',
      },
      {
        dayCode: 'MD',
        dayLabel: 'Giorno 4 — Gara 2 (Infrasettimanale)',
        starterFocus: `Rotazione minutaggio controllata (< 70 min target ove possibile).${styleNote}`,
        reserveFocus: `Prontezza subentro ad alto impatto fisico.${styleNote}`,
        starterExercises: matchActivationExercises,
        reserveExercises: matchActivationExercises,
        starterVolumePct: PCT_MATCH_ONLY,
        reserveVolumePct: PCT_LOW,
        rpeTarget: RPE_HIGH,
        video4kExerciseId: 'cli_07',
      },
      {
        dayCode: 'MD+1',
        dayLabel: 'Giorno 5 — Post-Gara 2 / Reset Metabolico',
        starterFocus: 'Recupero neuromuscolare prioritario, zero carichi assiali.',
        reserveFocus: 'Micro-dose forza eccentrica ischiocrurali e potenza.',
        starterExercises: recoveryStarterExercises,
        reserveExercises: compensationReserveExercises,
        starterVolumePct: PCT_RECOVERY,
        reserveVolumePct: PCT_MODERATE_HIGH,
        rpeTarget: RPE_RECOVERY,
        video4kExerciseId: 'cli_05',
      },
      {
        dayCode: 'MD-1',
        dayLabel: 'Giorno 6 — Rifinitura Gara 3',
        starterFocus: 'Priming neuromuscolare breve e ripasso principi tattici.',
        reserveFocus: 'Attivazione reattiva ed elasticita caviglia.',
        starterExercises: speedPrimingExercises,
        reserveExercises: speedPrimingExercises,
        starterVolumePct: PCT_LOW,
        reserveVolumePct: PCT_LOW_MODERATE,
        rpeTarget: RPE_LOW,
        video4kExerciseId: 'pwr_l02',
      },
      {
        dayCode: 'MD',
        dayLabel: 'Giorno 7 — Gara 3 (Chiusura Settimana Congestionata)',
        starterFocus: `Performance finale microciclo 3 gare con monitoraggio RPE.${styleNote}`,
        reserveFocus: `Disponibilita totale e compenso post-gara programmato.${styleNote}`,
        starterExercises: matchActivationExercises,
        reserveExercises: matchActivationExercises,
        starterVolumePct: PCT_MATCH_ONLY,
        reserveVolumePct: PCT_LOW,
        rpeTarget: RPE_HIGH,
        video4kExerciseId: 'cli_01',
      },
    ];
  }

  if (congestionMode === 'congested_2_matches') {
    return [
      {
        dayCode: 'MD+1',
        dayLabel: 'Giorno 1 — Post-Gara 1 (Split Titolari / Riserve)',
        starterFocus: `Rigenerazione attiva e decompressione articolare.${styleNote}`,
        reserveFocus: `Seduta compensatoria completa alta intensita.${styleNote}`,
        starterExercises: recoveryStarterExercises,
        reserveExercises: compensationReserveExercises,
        starterVolumePct: PCT_RECOVERY,
        reserveVolumePct: PCT_HIGH,
        rpeTarget: RPE_MODERATE,
        video4kExerciseId: 'pwr_l01',
      },
      {
        dayCode: 'MD-2',
        dayLabel: 'Giorno 2 — Modulazione Carico & Velocita',
        starterFocus: 'Ripresa neuromuscolare leggera e rapidita breve.',
        reserveFocus: 'Potenza esplosiva e cambi di direzione controllati.',
        starterExercises: speedPrimingExercises,
        reserveExercises: powerExplosiveExercises,
        starterVolumePct: PCT_LOW_MODERATE,
        reserveVolumePct: PCT_MODERATE_HIGH,
        rpeTarget: RPE_MODERATE,
        video4kExerciseId: 'pwr_l03',
      },
      {
        dayCode: 'MD-1',
        dayLabel: 'Giorno 3 — Priming Pre-Gara Infrasettimanale',
        starterFocus: 'Attivazione neurale rapida e palle inattive.',
        reserveFocus: 'Attivazione reattiva e mobilità dinamica.',
        starterExercises: speedPrimingExercises,
        reserveExercises: speedPrimingExercises,
        starterVolumePct: PCT_LOW,
        reserveVolumePct: PCT_LOW_MODERATE,
        rpeTarget: RPE_LOW,
        video4kExerciseId: 'pwr_l02',
      },
      {
        dayCode: 'MD',
        dayLabel: 'Giorno 4 — Gara 1 Infrasettimanale',
        starterFocus: `Gara ufficiale 1 del blocco congestionato.${styleNote}`,
        reserveFocus: `Protocollo pre-gara e impatto da subentrato.${styleNote}`,
        starterExercises: matchActivationExercises,
        reserveExercises: matchActivationExercises,
        starterVolumePct: PCT_MATCH_ONLY,
        reserveVolumePct: PCT_LOW,
        rpeTarget: RPE_HIGH,
        video4kExerciseId: 'cli_01',
      },
      {
        dayCode: 'MD+1',
        dayLabel: 'Giorno 5 — Post-Gara Infrasettimanale',
        starterFocus: 'Recupero passivo/attivo mirato e sonno/nutrizione.',
        reserveFocus: 'Compensazione metabolica e forza eccentrica controllata.',
        starterExercises: recoveryStarterExercises,
        reserveExercises: compensationReserveExercises,
        starterVolumePct: PCT_RECOVERY,
        reserveVolumePct: PCT_HIGH,
        rpeTarget: RPE_RECOVERY,
        video4kExerciseId: 'cli_02',
      },
      {
        dayCode: 'MD-1',
        dayLabel: 'Giorno 6 — Rifinitura Gara Weekend',
        starterFocus: 'Brillantezza neuromuscolare e rifinitura tattica.',
        reserveFocus: 'Potenza reattiva breve senza affaticamento.',
        starterExercises: speedPrimingExercises,
        reserveExercises: speedPrimingExercises,
        starterVolumePct: PCT_LOW,
        reserveVolumePct: PCT_LOW_MODERATE,
        rpeTarget: RPE_LOW,
        video4kExerciseId: 'pwr_l02',
      },
      {
        dayCode: 'MD',
        dayLabel: 'Giorno 7 — Gara 2 Weekend',
        starterFocus: `Gara ufficiale 2 con verifica readiness pre-partita.${styleNote}`,
        reserveFocus: `Prontezza subentro e copertura ruoli.${styleNote}`,
        starterExercises: matchActivationExercises,
        reserveExercises: matchActivationExercises,
        starterVolumePct: PCT_MATCH_ONLY,
        reserveVolumePct: PCT_LOW,
        rpeTarget: RPE_HIGH,
        video4kExerciseId: 'cli_07',
      },
    ];
  }

  return [
    {
      dayCode: 'MD+1',
      dayLabel: 'Lunedì — MD+1 (Recupero Titolari / Compenso Riserve)',
      starterFocus: `Rigenerazione post-gara, mobilità anca e decompressione.${styleNote}`,
      reserveFocus: `Compenso pieno: forza esplosiva e alta velocità.${styleNote}`,
      starterExercises: recoveryStarterExercises,
      reserveExercises: compensationReserveExercises,
      starterVolumePct: PCT_RECOVERY,
      reserveVolumePct: PCT_HIGH,
      rpeTarget: RPE_MODERATE,
      video4kExerciseId: 'pwr_l01',
    },
    {
      dayCode: 'MD+2',
      dayLabel: 'Martedì — MD+2 (Recupero / Forza Controllata)',
      starterFocus: 'Ripresa aerobica blanda e mobilità articolare.',
      reserveFocus: 'Lavoro complementare di forza distrettuale.',
      starterExercises: recoveryStarterExercises,
      reserveExercises: maxStrengthReserveExercises,
      starterVolumePct: PCT_LOW,
      reserveVolumePct: PCT_MODERATE,
      rpeTarget: RPE_LOW,
      video4kExerciseId: 'cli_02',
    },
    {
      dayCode: 'MD-4',
      dayLabel: 'Mercoledì — MD-4 (Forza Massimale & Tensione)',
      starterFocus: `Blocco principale forza massima + prevenzione ischiocrurali.${styleNote}`,
      reserveFocus: `Forza massima + volume ipertrofico di supporto.${styleNote}`,
      starterExercises: maxStrengthStarterExercises,
      reserveExercises: maxStrengthReserveExercises,
      starterVolumePct: PCT_MODERATE_HIGH,
      reserveVolumePct: PCT_FULL,
      rpeTarget: RPE_HIGH,
      video4kExerciseId: 'frc_sq01',
    },
    {
      dayCode: 'MD-3',
      dayLabel: 'Giovedi — MD-3 (Potenza Specifica & Resistenza Tattica)',
      starterFocus: 'Picco carico specifico su spazi ampi e potenza balistica.',
      reserveFocus: 'Sovraccarico potenza esplosiva e ripetute sprint.',
      starterExercises: powerExplosiveExercises,
      reserveExercises: powerExplosiveExercises,
      starterVolumePct: PCT_FULL,
      reserveVolumePct: PCT_FULL,
      rpeTarget: RPE_HIGH,
      video4kExerciseId: 'pwr_l03',
    },
    {
      dayCode: 'MD-2',
      dayLabel: 'Venerdì — MD-2 (Velocità & Scarico Progressivo)',
      starterFocus: 'Sprint brevi, reattivita e progressivo tapering neurale.',
      reserveFocus: 'Velocita e potenza reattiva su volumi medi.',
      starterExercises: speedPrimingExercises,
      reserveExercises: powerExplosiveExercises,
      starterVolumePct: PCT_MODERATE,
      reserveVolumePct: PCT_MODERATE_HIGH,
      rpeTarget: RPE_MOD_HIGH,
      video4kExerciseId: 'pwr_l02',
    },
    {
      dayCode: 'MD-1',
      dayLabel: 'Sabato — MD-1 (Attivazione Pre-Gara / Priming)',
      starterFocus: 'Priming neuromuscolare rapido e palle inattive.',
      reserveFocus: 'Attivazione neuromuscolare e reattivita breve.',
      starterExercises: speedPrimingExercises,
      reserveExercises: speedPrimingExercises,
      starterVolumePct: PCT_LOW,
      reserveVolumePct: PCT_LOW_MODERATE,
      rpeTarget: RPE_LOW,
      video4kExerciseId: 'cli_07',
    },
    {
      dayCode: 'MD',
      dayLabel: 'Domenica — MD (Match Day Ufficiale)',
      starterFocus: `Gara ufficiale: attivazione mirata e gestione minutaggio.${styleNote}`,
      reserveFocus: `Prontezza subentro a gara in corso.${styleNote}`,
      starterExercises: matchActivationExercises,
      reserveExercises: matchActivationExercises,
      starterVolumePct: PCT_MATCH_ONLY,
      reserveVolumePct: PCT_LOW,
      rpeTarget: RPE_HIGH,
      video4kExerciseId: 'cli_01',
    },
  ];
}

/**
 * Applica la scalatura volumetrica coerente con settimana di scarico (-40%, DELOAD_VOLUME_FACTOR = 0.6)
 * e eventuale target di carico settimanale stagionale alle sedute giornaliere MD-X.
 *
 * @param days - Prescrizioni giornaliere base
 * @param isDeloadWeek - Flag settimana di scarico
 * @param targetWeeklyLoadPct - Target percentuale di carico settimanale opzionale
 * @returns Prescrizioni giornaliere scalate senza mutare i dati originali
 */
function applyWeeklyLoadScalingToDays(
  days: readonly MdxDayPrescription[],
  isDeloadWeek?: boolean,
  targetWeeklyLoadPct?: number
): readonly MdxDayPrescription[] {
  if (!isDeloadWeek && targetWeeklyLoadPct === undefined) {
    return days;
  }

  const volumeScale = isDeloadWeek
    ? DELOAD_VOLUME_FACTOR
    : typeof targetWeeklyLoadPct === 'number' && Number.isFinite(targetWeeklyLoadPct) && targetWeeklyLoadPct > 0
      ? Math.min(1, targetWeeklyLoadPct / FULL_PERCENT_SCALE)
      : 1;

  const scaleExercises = (items: readonly FormattedExercise[]): readonly FormattedExercise[] =>
    isDeloadWeek
      ? items.map((ex) => ({
          ...ex,
          sets: Math.max(MIN_DELOAD_SETS, Math.round(ex.sets * DELOAD_VOLUME_FACTOR)),
        }))
      : items;

  const deloadSuffix = isDeloadWeek ? ' [SCARICO -40% VOLUME]' : '';

  return days.map((day) => ({
    ...day,
    starterFocus: `${day.starterFocus}${deloadSuffix}`,
    reserveFocus: `${day.reserveFocus}${deloadSuffix}`,
    starterExercises: scaleExercises(day.starterExercises),
    reserveExercises: scaleExercises(day.reserveExercises),
    starterVolumePct: Math.max(MIN_SCALED_VOLUME_PCT, Math.round(day.starterVolumePct * volumeScale)),
    reserveVolumePct: Math.max(MIN_SCALED_VOLUME_PCT, Math.round(day.reserveVolumePct * volumeScale)),
  }));
}

/**
 * Genera in modo puro e deterministico il piano microciclo settimanale MD-X per una squadra.
 *
 * @param params - Parametri squadra, club, settimana, modalità congestione e rosa atleti
 * @returns Oggetto `TeamMicrocyclePlan` completo di split atleti e prescrizioni giornaliere
 */
export function buildTeamMicrocyclePlan(
  params: BuildTeamMicrocyclePlanParams
): TeamMicrocyclePlan {
  const safeWeek =
    typeof params.seasonWeekNumber === 'number' && Number.isFinite(params.seasonWeekNumber)
      ? Math.max(MIN_SEASON_WEEKS, Math.min(MAX_SEASON_WEEKS, Math.floor(params.seasonWeekNumber)))
      : DEFAULT_WEEK_NUMBER;
  const matchCount = resolveMatchCountForCongestion(params.congestionMode);

  const athleteSplits: MdxAthleteSplitEntry[] = params.athletes.map((athlete) => {
    const safeMinutes = Number.isFinite(athlete.minutesPlayedLastMatch)
      ? Math.max(MIN_MATCH_MINUTES, Math.min(MAX_MATCH_MINUTES, Math.round(athlete.minutesPlayedLastMatch)))
      : MIN_MATCH_MINUTES;
    const cohort = classifyPlayerLoadCohort(safeMinutes);
    const volumeProfile = resolveAthleteVolumeProfile(cohort, athlete.availabilityStatus);

    return {
      athleteId: athlete.athleteId,
      athleteName: athlete.athleteName,
      tacticalRole: athlete.tacticalRole,
      minutesPlayedLastMatch: safeMinutes,
      cohort,
      availabilityStatus: athlete.availabilityStatus,
      targetVolumeMultiplier: volumeProfile.multiplier,
      recommendedFocus: volumeProfile.focus,
    };
  });

  const baseDays = buildDaysForCongestionMode(params.congestionMode, params.coachStyleProfile);
  const days = applyWeeklyLoadScalingToDays(
    baseDays,
    params.isDeloadWeek,
    params.targetWeeklyLoadPct
  );

  return {
    planId: `mdx_w${safeWeek}_${params.congestionMode}_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
    teamId: params.teamId.trim() || DEFAULT_TEAM_ID,
    clubId: params.clubId.trim() || DEFAULT_CLUB_ID,
    seasonWeekNumber: safeWeek,
    congestionMode: params.congestionMode,
    matchCount,
    ...(params.isDeloadWeek !== undefined ? { isDeloadWeek: params.isDeloadWeek } : {}),
    ...(params.targetWeeklyLoadPct !== undefined
      ? { targetWeeklyLoadPct: params.targetWeeklyLoadPct }
      : {}),
    siloPartition: SILO2_CLUB_BUNKER as 'silo2_club_bunker',
    athleteSplits,
    days,
    generatedAtIso: new Date().toISOString(),
  };
}

/**
 * Genera in modo puro una stagione virtualizzata fino a 52 settimane (`MAX_SEASON_WEEKS = 52`)
 * con macro-fasi, settimane congestionate (2 o 3 gare) e settimane di scarico programmato.
 *
 * @param totalWeeks - Numero settimane richieste (clamp [1..52], default `DEFAULT_SEASON_WEEKS = 42`)
 * @param congestedWeekNumbers - Elenco opzionale dei numeri settimana congestionati
 * @returns Array ordinato di `SeasonWeekPlan`
 */
export function buildVirtual52WeekSeason(
  totalWeeks: number = DEFAULT_SEASON_WEEKS,
  congestedWeekNumbers?: readonly number[]
): readonly SeasonWeekPlan[] {
  const safeTotalWeeks = Number.isFinite(totalWeeks)
    ? Math.max(MIN_SEASON_WEEKS, Math.min(MAX_SEASON_WEEKS, Math.floor(totalWeeks)))
    : DEFAULT_SEASON_WEEKS;

  const congestedSet: ReadonlySet<number> =
    Array.isArray(congestedWeekNumbers) && congestedWeekNumbers.length > 0
      ? new Set(
          congestedWeekNumbers
            .filter((n) => Number.isFinite(n))
            .map((n) => Math.floor(n))
        )
      : DEFAULT_CONGESTED_WEEK_SET;

  const preSeasonEnd = Math.max(1, Math.round(safeTotalWeeks * PRE_SEASON_SHARE));
  const taperingStart =
    safeTotalWeeks >= TAPERING_MIN_SEASON_WEEKS
      ? safeTotalWeeks - TAPERING_FINAL_WEEKS_COUNT + 1
      : safeTotalWeeks + 1;

  const weeks: SeasonWeekPlan[] = [];
  let congestedIndex = 0;

  for (let weekNumber = 1; weekNumber <= safeTotalWeeks; weekNumber += 1) {
    if (weekNumber <= preSeasonEnd) {
      const isDeloadWeek = weekNumber === preSeasonEnd && preSeasonEnd > 2;
      weeks.push({
        weekNumber,
        phase: 'pre_season',
        congestionMode: 'standard_1_match',
        matchCount: weekNumber === 1 ? ZERO_MATCH_COUNT : STANDARD_MATCH_COUNT,
        targetWeeklyLoadPct: isDeloadWeek ? LOAD_PCT_DELOAD : LOAD_PCT_PRE_SEASON,
        isDeloadWeek,
        notes: isDeloadWeek
          ? 'Scarico di transizione fine pre-stagione prima della prima gara ufficiale.'
          : 'Pre-Season: accumulo forza di base, capacita aerobica e test baseline.',
      });
      continue;
    }

    if (weekNumber >= taperingStart) {
      const isDeloadWeek = weekNumber === safeTotalWeeks;
      weeks.push({
        weekNumber,
        phase: 'tapering_finals',
        congestionMode: congestedSet.has(weekNumber) ? 'congested_2_matches' : 'standard_1_match',
        matchCount: congestedSet.has(weekNumber) ? CONGESTED_TWO_MATCH_WEEK : STANDARD_MATCH_COUNT,
        targetWeeklyLoadPct: LOAD_PCT_TAPERING,
        isDeloadWeek,
        notes: 'Fase finale / Playoff: tapering del volume con mantenimento intensita neuromuscolare.',
      });
      continue;
    }

    if (congestedSet.has(weekNumber)) {
      congestedIndex += 1;
      const isThreeMatches = congestedIndex % CONGESTED_THREE_MATCH_CADENCE === 0;
      const congestionMode: MatchCongestionMode = isThreeMatches
        ? 'congested_3_matches'
        : 'congested_2_matches';
      const matchCount = isThreeMatches
        ? CONGESTED_THREE_MATCH_WEEK
        : CONGESTED_TWO_MATCH_WEEK;

      weeks.push({
        weekNumber,
        phase: 'in_season_congested',
        congestionMode,
        matchCount,
        targetWeeklyLoadPct: isThreeMatches ? LOAD_PCT_CONGESTED_THREE : LOAD_PCT_CONGESTED_TWO,
        isDeloadWeek: false,
        notes: isThreeMatches
          ? 'Settimana ultra-congestionata (3 gare): priorita assoluta recupero Titolari e micro-dose Riserve.'
          : 'Settimana congestionata (2 gare): rotazione carico con turno infrasettimanale.',
      });
      continue;
    }

    if (DEFAULT_INTL_BREAK_WEEK_SET.has(weekNumber)) {
      weeks.push({
        weekNumber,
        phase: 'international_break',
        congestionMode: 'standard_1_match',
        matchCount: ZERO_MATCH_COUNT,
        targetWeeklyLoadPct: LOAD_PCT_INTL_BREAK,
        isDeloadWeek: true,
        notes: 'Sosta Nazionali: rigenerazione per i convocati e blocco forza/potenza per i presenti.',
      });
      continue;
    }

    const isDeloadWeek = weekNumber % DELOAD_CYCLE_INTERVAL === 0;
    weeks.push({
      weekNumber,
      phase: 'in_season_standard',
      congestionMode: 'standard_1_match',
      matchCount: STANDARD_MATCH_COUNT,
      targetWeeklyLoadPct: isDeloadWeek ? LOAD_PCT_DELOAD : LOAD_PCT_STANDARD,
      isDeloadWeek,
      notes: isDeloadWeek
        ? 'Settimana di scarico programmato (-40% volume (DELOAD_VOLUME_FACTOR = 0.6)) con mantenimento forza esplosiva.'
        : 'Microciclo standard a 1 gara settimanale con split completo MD-4 / MD-3.',
    });
  }

  return weeks;
}

/**
 * Normalizza una lista di stringhe eliminando elementi vuoti o duplicati.
 *
 * @param items - Voci testuali grezze
 * @returns Array normalizzato non vuoto di voci uniche
 */
export function normalizeStringTags(items: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      clean.push(trimmed);
    }
  }
  return clean;
}
