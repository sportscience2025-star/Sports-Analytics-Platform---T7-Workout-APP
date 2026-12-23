/**
 * src/services/api/team-microcycle-client.ts
 * Client BFF Thin-Client per TASK-022 (Team Microcycle MD-X, Coach Style Cloning & 52-Week Season - FLOW-3C #15 Tier 3):
 * - Split automatico Titolari (>= 60 min) vs Panchinari/Riserve (< 60 min) su microciclo MD-X
 * - Supporto settimane standard (1 gara) e congestionate (2 o 3 gare settimanali)
 * - Pianificatore stagionale virtualizzato fino a 52 settimane (MAX_SEASON_WEEKS = 52)
 * - Sincronizzazione lessico/principi Coach Style Cloning verso Silo 2 KMS (`coach_methodology_embeddings`),
 *   con divieto assoluto di utilizzo di `vector-store.ts` locale (`localVectorStoreUsed: false`)
 * - Protocolli RTP clinici a 6 fasi con guardia sanitaria ex Art. 348 c.p. e verifica criteri completi.
 *
 * Conforme a ADR-01 (Thin-Client), ADR-02 (Silo 2 Bunker), GDPR Art. 9, Art. 348 c.p.,
 * Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import type { AthleticAvailabilityStatus, TacticalRole } from '../../types/athlete';
import type { Exercise } from '../../types/exercise';
import type { FormattedExercise } from '../../types/program';
import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  isOrthopedicRehabClinician,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { allExercises, getExerciseById } from '../../data/exercises';
import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';
import { readApiEnvironment } from './api-client';
import { getApiAuthCallbacks } from './auth-context-registry';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
} from './contracts';
import {
  computeElapsedLatencyMs,
  generateUuidV4,
  nowMs,
} from './engine-adapter';
import {
  AUTH_SCHEME_BEARER,
  DEFAULT_API_TIMEOUT_MS,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type FetchLike,
} from './http-engine-adapter';

// ============================================================================
// COSTANTI DOMINIO TEAM MICROCYCLE MD-X, STAGIONE 52 SETTIMANE & RTP 6 FASI
// ============================================================================

export const MINUTES_STARTER_THRESHOLD = 60;
export const MAX_SEASON_WEEKS = 52;
export const DEFAULT_SEASON_WEEKS = 42;
export const CONGESTED_TWO_MATCH_WEEK = 2;
export const CONGESTED_THREE_MATCH_WEEK = 3;
export const RTP_TOTAL_PHASES = 6;
export const COACH_EMBEDDINGS_COLLECTION = 'coach_methodology_embeddings' as const;

export const ENDPOINT_TEAM_MICROCYCLE_MDX = `${API_BASE_PATH}/club/microcycle/mdx`;
export const ENDPOINT_COACH_STYLE_EMBEDDINGS = `${API_BASE_PATH}/club/style-cloning/embeddings`;
export const ENDPOINT_RTP_ADVANCE_PHASE = `${API_BASE_PATH}/club/rtp/advance-phase`;

export const ERR_MDX_TIER3_ONLY = 'ERR_MDX_TIER3_ONLY';
export const ERR_MDX_SILO2_REQUIRED = 'ERR_MDX_SILO2_REQUIRED';
export const ERR_RTP_CLINICAL_ROLE_REQUIRED = 'ERR_RTP_CLINICAL_ROLE_REQUIRED';
export const ERR_RTP_CRITERIA_INCOMPLETE = 'ERR_RTP_CRITERIA_INCOMPLETE';

const MIN_SEASON_WEEKS = 1;
const STANDARD_MATCH_COUNT = 1;
const ZERO_MATCH_COUNT = 0;
const MIN_MATCH_MINUTES = 0;
const MAX_MATCH_MINUTES = 130;
const ID_SLICE_LENGTH = 8;
const DEFAULT_WEEK_NUMBER = 1;
const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
const DEFAULT_TEAM_ID = 'team_bunker_01';
const DEFAULT_USER_ID = 'staff_elite_01';

const VOLUME_STARTER_STANDARD = 1.0;
const VOLUME_RESERVE_COMPENSATION = 1.15;
const VOLUME_REHAB_MODIFIED = 0.55;
const VOLUME_INJURED_ZERO = 0.0;
const DELOAD_VOLUME_FACTOR = 0.6;
const MIN_DELOAD_SETS = 1;
const FULL_PERCENT_SCALE = 100;

const PRE_SEASON_SHARE = 0.14;
const TAPERING_MIN_SEASON_WEEKS = 12;
const TAPERING_FINAL_WEEKS_COUNT = 4;
const DELOAD_CYCLE_INTERVAL = 4;
const CONGESTED_THREE_MATCH_CADENCE = 3;

const LOAD_PCT_PRE_SEASON = 92;
const LOAD_PCT_STANDARD = 84;
const LOAD_PCT_CONGESTED_TWO = 72;
const LOAD_PCT_CONGESTED_THREE = 64;
const LOAD_PCT_INTL_BREAK = 68;
const LOAD_PCT_TAPERING = 60;
const LOAD_PCT_DELOAD = 58;

const DEFAULT_CONGESTED_WEEK_SET: ReadonlySet<number> = new Set([
  8, 9, 12, 13, 16, 20, 24, 25, 31, 32, 36, 40, 44,
]);
const DEFAULT_INTL_BREAK_WEEK_SET: ReadonlySet<number> = new Set([10, 21, 34]);

const PCT_FULL = 100;
const PCT_HIGH = 95;
const PCT_MODERATE_HIGH = 85;
const PCT_MODERATE = 75;
const PCT_LOW_MODERATE = 60;
const PCT_LOW = 45;
const PCT_RECOVERY = 35;
const PCT_MATCH_ONLY = 30;

const RPE_HIGH = 8;
const RPE_MOD_HIGH = 7.5;
const RPE_MODERATE = 7;
const RPE_LOW = 5;
const RPE_RECOVERY = 3.5;

const REST_POWER_SEC = 150;
const REST_STRENGTH_SEC = 180;
const REST_METABOLIC_SEC = 60;
const REST_RECOVERY_SEC = 45;

const DEFAULT_FALLBACK_VIDEO_ID = 'frc_sq01';

// ============================================================================
// TIPI STRICT DOMINIO MD-X, STAGIONE 52 SETTIMANE, COACH CLONING & RTP 6 FASI
// ============================================================================

export type MatchCongestionMode =
  | 'standard_1_match'
  | 'congested_2_matches'
  | 'congested_3_matches';

export type PlayerLoadCohort = 'starter' | 'substitute_reserve';

export type MdxDayCode = 'MD+1' | 'MD+2' | 'MD-4' | 'MD-3' | 'MD-2' | 'MD-1' | 'MD';

export type SeasonMacroPhase =
  | 'pre_season'
  | 'in_season_standard'
  | 'in_season_congested'
  | 'international_break'
  | 'tapering_finals';

export type RtpStageNumber = 1 | 2 | 3 | 4 | 5 | 6;

export interface MdxAthleteInput {
  readonly athleteId: string;
  readonly athleteName: string;
  readonly tacticalRole: TacticalRole;
  readonly minutesPlayedLastMatch: number;
  readonly availabilityStatus: AthleticAvailabilityStatus;
}

export interface MdxAthleteSplitEntry {
  readonly athleteId: string;
  readonly athleteName: string;
  readonly tacticalRole: TacticalRole;
  readonly minutesPlayedLastMatch: number;
  readonly cohort: PlayerLoadCohort;
  readonly availabilityStatus: AthleticAvailabilityStatus;
  readonly targetVolumeMultiplier: number;
  readonly recommendedFocus: string;
}

export interface MdxDayPrescription {
  readonly dayCode: MdxDayCode;
  readonly dayLabel: string;
  readonly starterFocus: string;
  readonly reserveFocus: string;
  readonly starterExercises: readonly FormattedExercise[];
  readonly reserveExercises: readonly FormattedExercise[];
  readonly starterVolumePct: number;
  readonly reserveVolumePct: number;
  readonly rpeTarget: number;
  readonly video4kExerciseId: string;
}

export interface TeamMicrocyclePlan {
  readonly planId: string;
  readonly teamId: string;
  readonly clubId: string;
  readonly seasonWeekNumber: number;
  readonly congestionMode: MatchCongestionMode;
  readonly matchCount: number;
  readonly isDeloadWeek?: boolean;
  readonly targetWeeklyLoadPct?: number;
  readonly siloPartition: 'silo2_club_bunker';
  readonly athleteSplits: readonly MdxAthleteSplitEntry[];
  readonly days: readonly MdxDayPrescription[];
  readonly generatedAtIso: string;
}

export interface SeasonWeekPlan {
  readonly weekNumber: number;
  readonly phase: SeasonMacroPhase;
  readonly congestionMode: MatchCongestionMode;
  readonly matchCount: number;
  readonly targetWeeklyLoadPct: number;
  readonly isDeloadWeek: boolean;
  readonly notes: string;
}

export interface CoachStyleProfile {
  readonly profileId: string;
  readonly clubId: string;
  readonly coachName: string;
  readonly lexiconTags: readonly string[];
  readonly methodologyPrinciples: readonly string[];
  readonly preferredFormations: readonly string[];
  readonly embeddingTarget: typeof COACH_EMBEDDINGS_COLLECTION;
  readonly siloPartition: 'silo2_club_bunker';
  readonly localVectorStoreUsed: false;
  readonly syncedAtIso: string;
}

export interface RtpStageCriterion {
  readonly id: string;
  readonly label: string;
  readonly met: boolean;
}

export interface RtpPhaseRecord {
  readonly stage: RtpStageNumber;
  readonly title: string;
  readonly objective: string;
  readonly criteria: readonly RtpStageCriterion[];
  readonly approvedByRole?: UserRole;
  readonly approvedByName?: string;
  readonly approvedAtIso?: string;
}

export interface RtpRehabProtocol {
  readonly protocolId: string;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly currentStage: RtpStageNumber;
  readonly siloPartition: 'silo2_club_bunker';
  readonly phases: readonly RtpPhaseRecord[];
  readonly updatedAtIso: string;
}

export interface BuildTeamMicrocyclePlanParams {
  readonly teamId: string;
  readonly clubId: string;
  readonly seasonWeekNumber?: number;
  readonly congestionMode: MatchCongestionMode;
  readonly isDeloadWeek?: boolean;
  readonly targetWeeklyLoadPct?: number;
  readonly athletes: readonly MdxAthleteInput[];
  readonly coachStyleProfile?: CoachStyleProfile;
}

export interface GenerateTeamMicrocycleRequest extends BuildTeamMicrocyclePlanParams {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
}

export interface BuildSeasonRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly totalWeeks?: number;
  readonly congestedWeekNumbers?: readonly number[];
}

export interface SyncCoachStyleCloningInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly coachName: string;
  readonly lexiconTags: readonly string[];
  readonly methodologyPrinciples: readonly string[];
  readonly preferredFormations: readonly string[];
  readonly userId?: string;
  readonly simulateOffline?: boolean;
}

export interface AdvanceRtpPhaseInput {
  readonly protocol: RtpRehabProtocol;
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly approverName?: string;
  readonly tier?: TierLevel;
  readonly siloPartition?: DataSiloPartition;
}

export interface AdvanceRtpPhaseClientInput extends AdvanceRtpPhaseInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly userId?: string;
  readonly simulateOffline?: boolean;
}

export interface TeamMicrocycleClientOptions {
  readonly baseUrl?: string;
  readonly cloudEnabled?: boolean;
  readonly timeoutMs?: number;
  readonly getAuthToken?: AuthTokenProvider;
  readonly fetchImpl?: FetchLike;
  readonly syncQueue?: SyncQueueService;
}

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
 * Normalizza il numero di match associati alla modalita di congestione settimanale.
 *
 * @param mode - Modalita di congestione settimanale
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
 * @param availabilityStatus - Stato disponibilita atletica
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
 * Costruisce la prescrizione giornaliera dei 7 giorni MD-X in funzione della congestione gare (1, 2 o 3).
 *
 * @param congestionMode - Modalita settimanale standard o congestionata
 * @param coachStyleProfile - Profilo opzionale di stile coach da Silo 2
 * @returns Elenco ordinato di `MdxDayPrescription` con esercizi reali per Titolari e Riserve
 */
function buildDaysForCongestionMode(
  congestionMode: MatchCongestionMode,
  coachStyleProfile?: CoachStyleProfile
): readonly MdxDayPrescription[] {
  const styleNote = buildStyleLexiconNote(coachStyleProfile);

  const recoveryStarterExercises: readonly FormattedExercise[] = [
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
  ];

  const compensationReserveExercises: readonly FormattedExercise[] = [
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
  ];

  const maxStrengthStarterExercises: readonly FormattedExercise[] = [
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
  ];

  const maxStrengthReserveExercises: readonly FormattedExercise[] = [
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
  ];

  const powerExplosiveExercises: readonly FormattedExercise[] = [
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
  ];

  const speedPrimingExercises: readonly FormattedExercise[] = [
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
  ];

  const matchActivationExercises: readonly FormattedExercise[] = [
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
  ];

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
        starterFocus: 'Scarico linfatico, crioterapia e mobilita passiva.',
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
        reserveFocus: 'Attivazione reattiva e mobilita dinamica.',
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
      dayLabel: 'Mercoledi — MD-4 (Forza Massimale & Tensione)',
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
      dayLabel: 'Venerdi — MD-2 (Velocita & Scarico Progressivo)',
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
    starterVolumePct: Math.max(10, Math.round(day.starterVolumePct * volumeScale)),
    reserveVolumePct: Math.max(10, Math.round(day.reserveVolumePct * volumeScale)),
  }));
}

/**
 * Genera in modo puro e deterministico il piano microciclo settimanale MD-X per una squadra.
 *
 * @param params - Parametri squadra, club, settimana, modalita congestione e rosa atleti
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
 * Crea un protocollo RTP clinico iniziale a 6 fasi (`RTP_TOTAL_PHASES = 6`) su Silo 2 Bunker.
 *
 * @param athleteId - Identificativo univoco dell'atleta
 * @param athleteName - Nominativo dell'atleta
 * @param initialStage - Fase RTP iniziale opzionale (default `1`)
 * @returns Oggetto `RtpRehabProtocol` con criteri oggettivi per tutte le 6 fasi
 */
export function createInitialRtpProtocol(
  athleteId: string,
  athleteName: string,
  initialStage: RtpStageNumber = 1
): RtpRehabProtocol {
  const safeId = athleteId.trim() || 'ath_01';
  const safeName = athleteName.trim() || 'Atleta';
  const clampedInitialStage = Math.max(1, Math.min(RTP_TOTAL_PHASES, initialStage)) as RtpStageNumber;

  const basePhases: readonly RtpPhaseRecord[] = [
    {
      stage: 1,
      title: 'Fase 1 — Protezione Acuta & Controllo Dolore',
      objective: 'Riduzione edema, controllo infiammazione e recupero estensione passiva completa.',
      criteria: [
        { id: 'rtp1_pain', label: 'Dolore a riposo e durante isometria <= 2/10 VAS', met: false },
        { id: 'rtp1_effusion', label: 'Versamento articolare assente o minimo (test ballottamento negativo)', met: false },
        { id: 'rtp1_ext', label: 'Estensione completa simmetrica (0 gradi) raggiunta', met: false },
      ],
    },
    {
      stage: 2,
      title: 'Fase 2 — Ricondizionamento Subacuto & ROM Funzionale',
      objective: 'Ripristino ROM articolare completo e attivazione neuromuscolare a catena chiusa.',
      criteria: [
        { id: 'rtp2_rom', label: 'Escursione articolare (ROM) >= 90% rispetto al controlaterale', met: false },
        { id: 'rtp2_gait', label: 'Deambulazione fluida senza zoppia o compensi pelvici', met: false },
        { id: 'rtp2_iso', label: 'Tenuta isometrica monolaterale controllata senza valgo dinamico', met: false },
      ],
    },
    {
      stage: 3,
      title: 'Fase 3 — Forza Base & Controllo Eccentrico',
      objective: 'Costruzione forza simmetrica e tolleranza al carico meccanico progressivo.',
      criteria: [
        { id: 'rtp3_lsi', label: 'Limb Symmetry Index (LSI) forza quadricipiti/ischiocrurali >= 80%', met: false },
        { id: 'rtp3_ecc', label: 'Controllo eccentrico mono-podalico verificato senza dolore', met: false },
        { id: 'rtp3_clinical', label: 'Zero riacutizzazioni post-seduta nelle 24 ore successive', met: false },
      ],
    },
    {
      stage: 4,
      title: 'Fase 4 — Return to Run & Cambi di Direzione Lineari',
      objective: 'Reintroduzione progressione corsa lineare, decelerazioni controllate e stiffness.',
      criteria: [
        { id: 'rtp4_lsi', label: 'LSI forza >= 85% e hop test monopodalico >= 85%', met: false },
        { id: 'rtp4_run', label: 'Completamento protocollo corsa progressiva fino a 85% Vmax senza compensi', met: false },
      ],
    },
    {
      stage: 5,
      title: 'Fase 5 — Return to Training (Gruppo Adattato)',
      objective: 'Inserimento progressivo nelle esercitazioni tecniche con gruppo e contrasti controllati.',
      criteria: [
        { id: 'rtp5_lsi', label: 'LSI forza e test balistici >= 90% rispetto al controlaterale', met: false },
        { id: 'rtp5_cod', label: 'Superamento test reattivi e cambi di direzione multi-planari (T-Test / 505)', met: false },
        { id: 'rtp5_load', label: 'Carico acuto/cronico stabile in allenamento tecnico non-contact', met: false },
      ],
    },
    {
      stage: 6,
      title: 'Fase 6 — Return to Competition (Idoneita Gara Ufficiale)',
      objective: 'Validazione definitiva al rientro in partita ufficiale senza restrizioni.',
      criteria: [
        { id: 'rtp6_full', label: 'Almeno 2 settimane complete di allenamento pieno con il gruppo senza limiti', met: false },
        { id: 'rtp6_lsi95', label: 'LSI >= 95% su test forza, VBT e salto reattivo', met: false },
        { id: 'rtp6_sign', label: 'Nulla osta definitivo medico sociale e staff fisioterapico', met: false },
      ],
    },
  ];

  const phases: readonly RtpPhaseRecord[] = basePhases.map((phase) =>
    phase.stage < clampedInitialStage
      ? {
          ...phase,
          criteria: phase.criteria.map((c) => ({ ...c, met: true })),
        }
      : phase
  );

  return {
    protocolId: `rtp_${safeId}_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
    athleteId: safeId,
    athleteName: safeName,
    currentStage: clampedInitialStage,
    siloPartition: SILO2_CLUB_BUNKER as 'silo2_club_bunker',
    phases,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Verifica che i vincoli Tier 3 + Silo 2 Club Bunker siano rispettati, lanciando `ApiGatewayError` 403 altrimenti.
 *
 * @param tier - Piano di abbonamento attivo
 * @param siloPartition - Partizione Silo dichiarata
 * @param endpoint - Endpoint target per diagnostica
 * @param requestId - Identificativo richiesta opzionale
 */
function assertTier3Silo2Access(
  tier: TierLevel,
  siloPartition: DataSiloPartition,
  endpoint: string,
  requestId?: string
): void {
  if (tier !== TIER_LEVEL_ELITE) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Funzionalita Team Microcycle MD-X, Coach Style Cloning e RTP 6 Fasi riservate a Tier 3 Elite Bunker (HTTP 403).',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_MDX_TIER3_ONLY },
    });
  }

  if (siloPartition !== SILO2_CLUB_BUNKER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Partizione obbligatoria silo2_club_bunker richiesta per i dati tattici e clinici del club (HTTP 403).',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_MDX_SILO2_REQUIRED },
    });
  }
}

/**
 * Avanza il protocollo RTP alla fase successiva (fino a `RTP_TOTAL_PHASES = 6`)
 * esclusivamente se l'utente appartiene allo staff clinico ortopedico/riabilitativo abilitato
 * (`isOrthopedicRehabClinician(role) && hasClinicalLicense`, Art. 348 c.p.)
 * e tutti i criteri della fase corrente risultano soddisfatti (`met === true`).
 *
 * @param input - Protocollo corrente, ruolo RBAC, flag licenza clinica e firma opzionale
 * @returns Nuovo `RtpRehabProtocol` aggiornato alla fase successiva
 */
export function advanceRtpPhaseWithClinicalSignoff(
  input: AdvanceRtpPhaseInput
): RtpRehabProtocol {
  if (input.tier !== undefined && input.siloPartition !== undefined) {
    assertTier3Silo2Access(
      input.tier,
      input.siloPartition,
      ENDPOINT_RTP_ADVANCE_PHASE
    );
  }

  if (!isOrthopedicRehabClinician(input.role) || input.hasClinicalLicense !== true) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Art. 348 c.p.: solo Medico Sociale, Medico dello Sport o Fisioterapista con licenza clinica attiva puo approvare l avanzamento di fase RTP.',
      retryable: false,
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      details: { errorCode: ERR_RTP_CLINICAL_ROLE_REQUIRED },
    });
  }

  const currentPhase = input.protocol.phases.find(
    (phase) => phase.stage === input.protocol.currentStage
  );

  if (!currentPhase) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Fase RTP corrente non trovata nel protocollo.',
      retryable: false,
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      details: { errorCode: ERR_RTP_CRITERIA_INCOMPLETE },
    });
  }

  const allCriteriaMet =
    currentPhase.criteria.length > 0 &&
    currentPhase.criteria.every((criterion) => criterion.met === true);

  if (!allCriteriaMet) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message:
        'Impossibile avanzare la fase RTP: tutti i criteri clinici della fase attiva devono essere soddisfatti.',
      retryable: false,
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      details: { errorCode: ERR_RTP_CRITERIA_INCOMPLETE },
    });
  }

  const nowIso = new Date().toISOString();
  const approverName = input.approverName?.trim() || 'Staff Clinico Abilitato';
  const nextStageValue = Math.min(
    RTP_TOTAL_PHASES,
    input.protocol.currentStage + 1
  ) as RtpStageNumber;

  const updatedPhases: readonly RtpPhaseRecord[] = input.protocol.phases.map((phase) =>
    phase.stage === input.protocol.currentStage
      ? {
          ...phase,
          approvedByRole: input.role,
          approvedByName: approverName,
          approvedAtIso: nowIso,
        }
      : phase
  );

  return {
    ...input.protocol,
    currentStage: nextStageValue,
    phases: updatedPhases,
    updatedAtIso: nowIso,
  };
}

/**
 * Normalizza una lista di stringhe eliminando elementi vuoti o duplicati.
 *
 * @param items - Voci testuali grezze
 * @returns Array normalizzato non vuoto di voci uniche
 */
function normalizeStringTags(items: readonly string[]): readonly string[] {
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

/**
 * Verifica se un errore e di rete o timeout per attivare il fallback su coda offline.
 *
 * @param error - Eccezione catturata
 * @returns true se l'errore e idoneo all'accodamento offline
 */
function isNetworkOrTimeoutError(error: unknown): boolean {
  return (
    error instanceof ApiGatewayError &&
    (error.code === API_ERROR_CODE_NETWORK || error.code === API_ERROR_CODE_TIMEOUT)
  );
}

// ============================================================================
// CLIENT BFF TEAM MICROCYCLE MD-X, COACH STYLE CLONING & RTP 6 FASI
// ============================================================================

/**
 * Client BFF Thin-Client per orchestrazione MD-X, stagione 52 settimane,
 * Coach Style Cloning su Silo 2 KMS (`coach_methodology_embeddings`) e RTP clinico.
 */
export class TeamMicrocycleClient {
  private readonly baseUrl: string;
  private readonly cloudEnabled: boolean;
  private readonly timeoutMs: number;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly fetchImpl?: FetchLike;
  private readonly syncQueue: SyncQueueService;

  /**
   * Inizializza il client BFF Team Microcycle Tier 3.
   *
   * @param options - Opzioni opzionali di baseUrl, cloudEnabled, timeout, fetch e syncQueue
   */
  constructor(options: TeamMicrocycleClientOptions = {}) {
    const env = readApiEnvironment();
    this.baseUrl = (options.baseUrl ?? env.apiBaseUrl).replace(/\/+$/, '');
    this.cloudEnabled = options.cloudEnabled ?? env.useCloudBackend;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.fetchImpl =
      options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.syncQueue = options.syncQueue ?? syncQueueService;
  }

  /**
   * Determina se l'ambiente corrente e offline.
   *
   * @param simulateOffline - Override esplicito per test/offline
   * @returns true se offline
   */
  private isRuntimeOffline(simulateOffline?: boolean): boolean {
    if (simulateOffline === true) {
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return true;
    }
    return false;
  }

  /**
   * Esegue una POST JSON verso il gateway Cloud Run con header tenant Silo 2 e idempotenza.
   *
   * @param endpoint - Path endpoint gateway
   * @param payload - Corpo JSON
   * @param clubId - Tenant club Silo 2
   * @returns Envelope `EngineApiResponse<TResponse>`
   */
  private async postJson<TRequest, TResponse>(
    endpoint: string,
    payload: TRequest,
    clubId?: string
  ): Promise<EngineApiResponse<TResponse>> {
    if (!this.fetchImpl) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Fetch API non disponibile per TeamMicrocycleClient.',
        retryable: true,
        endpoint,
      });
    }

    const requestId = generateUuidV4();
    const startMs = nowMs();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller !== null ? setTimeout(() => controller.abort(), this.timeoutMs) : null;

    try {
      const headers: Record<string, string> = {
        [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
        [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
        [HEADER_REQUEST_ID]: requestId,
        [HEADER_IDEMPOTENCY_KEY]: requestId,
        [HEADER_SILO_PARTITION]: SILO2_CLUB_BUNKER,
      };
      if (clubId && clubId.trim()) {
        headers[HEADER_CLUB_TENANT_ID] = clubId.trim();
      }
      const token = this.getAuthToken ? await this.getAuthToken() : null;
      if (token) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token}`;
      }

      const response = await this.fetchImpl(`${this.baseUrl}${endpoint}`, {
        method: HTTP_METHOD_POST,
        headers,
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: mapped.defaultMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint,
        });
      }

      const data = (await response.json()) as TResponse;
      return {
        data,
        executionSource: EXECUTION_SOURCE_CLOUD,
        latencyMs: computeElapsedLatencyMs(startMs),
        requestId,
      };
    } catch (error) {
      if (error instanceof ApiGatewayError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_TIMEOUT,
          status: null,
          message: `Timeout gateway dopo ${this.timeoutMs} ms`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: error instanceof Error ? error.message : 'Errore di rete TeamMicrocycleClient',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  /**
   * Genera il piano microciclo MD-X con enforcement Tier 3 + Silo 2 Club Bunker.
   *
   * @param request - Richiesta microciclo completa di tier, siloPartition e rosa atleti
   * @returns Envelope con `TeamMicrocyclePlan`
   */
  public async generateTeamMicrocyclePlan(
    request: GenerateTeamMicrocycleRequest
  ): Promise<EngineApiResponse<TeamMicrocyclePlan>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier3Silo2Access(
      request.tier,
      request.siloPartition,
      ENDPOINT_TEAM_MICROCYCLE_MDX,
      requestId
    );

    if (this.cloudEnabled && !this.isRuntimeOffline()) {
      try {
        return await this.postJson<GenerateTeamMicrocycleRequest, TeamMicrocyclePlan>(
          ENDPOINT_TEAM_MICROCYCLE_MDX,
          request,
          request.clubId
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    const plan = buildTeamMicrocyclePlan(request);
    return {
      data: plan,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Restituisce la pianificazione stagionale virtualizzata (1..52 settimane) su Silo 2 Tier 3.
   *
   * @param request - Richiesta stagione con tier, siloPartition, clubId e totale settimane
   * @returns Envelope con `readonly SeasonWeekPlan[]`
   */
  public async buildSeason52Weeks(
    request: BuildSeasonRequest
  ): Promise<EngineApiResponse<readonly SeasonWeekPlan[]>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier3Silo2Access(
      request.tier,
      request.siloPartition,
      ENDPOINT_TEAM_MICROCYCLE_MDX,
      requestId
    );

    const weeks = buildVirtual52WeekSeason(request.totalWeeks, request.congestedWeekNumbers);
    return {
      data: weeks,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }

  /**
   * Sincronizza il profilo Coach Style Cloning verso Silo 2 KMS (`coach_methodology_embeddings`)
   * senza mai toccare `vector-store.ts` locale (`localVectorStoreUsed: false`), accodando su
   * `syncQueueService` quando offline o non in modalita cloud.
   *
   * @param input - Dati metodologici del coach, tier e partizione Silo 2
   * @returns `CoachStyleProfile` sincronizzato o accodato
   */
  public async syncCoachStyleCloningToBunker(
    input: SyncCoachStyleCloningInput
  ): Promise<CoachStyleProfile> {
    const requestId = generateUuidV4();
    assertTier3Silo2Access(
      input.tier,
      input.siloPartition,
      ENDPOINT_COACH_STYLE_EMBEDDINGS,
      requestId
    );

    const safeCoachName = input.coachName.trim();
    if (safeCoachName.length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Il nominativo del coach e obbligatorio per sincronizzare il profilo stile.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_COACH_STYLE_EMBEDDINGS,
      });
    }

    const safeClubId = input.clubId.trim() || DEFAULT_CLUB_ID;
    const profile: CoachStyleProfile = {
      profileId: `style_${safeClubId.toLowerCase()}_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
      clubId: safeClubId,
      coachName: safeCoachName,
      lexiconTags: normalizeStringTags(input.lexiconTags),
      methodologyPrinciples: normalizeStringTags(input.methodologyPrinciples),
      preferredFormations: normalizeStringTags(input.preferredFormations),
      embeddingTarget: COACH_EMBEDDINGS_COLLECTION,
      siloPartition: SILO2_CLUB_BUNKER as 'silo2_club_bunker',
      localVectorStoreUsed: false,
      syncedAtIso: new Date().toISOString(),
    };

    const offline = this.isRuntimeOffline(input.simulateOffline);
    const userId = input.userId?.trim() || DEFAULT_USER_ID;

    if (this.cloudEnabled && !offline) {
      try {
        const response = await this.postJson<
          { readonly profile: CoachStyleProfile },
          CoachStyleProfile
        >(
          ENDPOINT_COACH_STYLE_EMBEDDINGS,
          { profile },
          safeClubId
        );
        return {
          ...response.data,
          embeddingTarget: COACH_EMBEDDINGS_COLLECTION,
          siloPartition: SILO2_CLUB_BUNKER as 'silo2_club_bunker',
          localVectorStoreUsed: false,
        };
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    await this.syncQueue.enqueue({
      idempotencyKey: requestId,
      endpoint: ENDPOINT_COACH_STYLE_EMBEDDINGS,
      method: HTTP_METHOD_POST,
      payload: profile,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: safeClubId,
      userId,
    });

    return profile;
  }

  /**
   * Avanza la fase RTP tramite gateway BFF con enforcement Tier 3, Silo 2 Bunker,
   * guardia legale Art. 348 c.p. e accodamento offline resiliente.
   *
   * @param input - Dati avanzamento fase RTP, ruolo sanitario, licenza e contesto club
   * @returns Envelope con `RtpRehabProtocol` aggiornato
   */
  public async advanceRtpPhase(
    input: AdvanceRtpPhaseClientInput
  ): Promise<EngineApiResponse<RtpRehabProtocol>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier3Silo2Access(
      input.tier,
      input.siloPartition,
      ENDPOINT_RTP_ADVANCE_PHASE,
      requestId
    );

    const updatedProtocol = advanceRtpPhaseWithClinicalSignoff(input);
    const safeClubId = input.clubId.trim() || DEFAULT_CLUB_ID;
    const offline = this.isRuntimeOffline(input.simulateOffline);
    const userId = input.userId?.trim() || DEFAULT_USER_ID;

    if (this.cloudEnabled && !offline) {
      try {
        return await this.postJson<
          { readonly protocol: RtpRehabProtocol; readonly role: UserRole },
          RtpRehabProtocol
        >(
          ENDPOINT_RTP_ADVANCE_PHASE,
          { protocol: updatedProtocol, role: input.role },
          safeClubId
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    await this.syncQueue.enqueue({
      idempotencyKey: requestId,
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      method: HTTP_METHOD_POST,
      payload: updatedProtocol,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: safeClubId,
      userId,
    });

    return {
      data: updatedProtocol,
      executionSource: EXECUTION_SOURCE_LOCAL,
      latencyMs: computeElapsedLatencyMs(startMs),
      requestId,
    };
  }
}

/**
 * Factory helper per istanziare `TeamMicrocycleClient` con opzioni personalizzate o mock di test.
 *
 * @param options - Opzioni opzionali di endpoint, cloud, timeout e coda offline
 * @returns Nuova istanza di `TeamMicrocycleClient`
 */
export function createTeamMicrocycleClient(
  options: TeamMicrocycleClientOptions = {}
): TeamMicrocycleClient {
  return new TeamMicrocycleClient(options);
}

export const teamMicrocycleClient = new TeamMicrocycleClient();

/**
 * Funzione di utilita esportata per sincronizzare il Coach Style Cloning verso Silo 2 KMS
 * delegando al client singleton `teamMicrocycleClient`.
 *
 * @param input - Configurazione stile coach, tier e partizione Silo 2
 * @returns Promise risolta con `CoachStyleProfile` (`localVectorStoreUsed: false`)
 */
export async function syncCoachStyleCloningToBunker(
  input: SyncCoachStyleCloningInput
): Promise<CoachStyleProfile> {
  return teamMicrocycleClient.syncCoachStyleCloningToBunker(input);
}
