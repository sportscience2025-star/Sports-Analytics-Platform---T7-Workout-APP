/**
 * src/features/programming/PersonalRecordDetector.ts
 * Motore deterministico client-side di tracciamento PR (Personal Record) live,
 * calcolo del tonnellaggio di sessione con gestione sicura di esercizi isotonici,
 * a corpo libero ed isometrici ('30s'), e persistenza offline su AthleteScopedStorage.
 *
 * Conforme a:
 * - ADR-01: Nessuna formula proprietaria avanzata (VBT/1RM/Z-Score); pura somma aritmetica e max storico locale.
 * - ADR-02: Isolamento multi-tenant via AthleteScopedStorage (athleteId + siloPartition).
 * - ADR-03 / Regola 03: Grandezze SI rigorose (kg, s, min), prevenzione assoluta NaN/undefined.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 */

import type { DataSiloPartition } from '../../types/tier';
import { SILO1_CONSUMER } from '../../types/tier';
import { clampToRange, sanitizeNumeric } from '../../utils/metrology-guard';
import { formatLoad, formatNumericValue, NARROW_NO_BREAK_SPACE } from '../../utils/number-format';
import { sanitizeDisplayText } from '../../components/common/ui-state-utils';
import {
  athleteScopedStorage,
  type AthleteScopedStorageService,
  type AthleteStorageScope,
} from '../../services/storage/athlete-scoped-storage';
import {
  CERTIFICATION_BADGE_LABEL,
  type CertifiedT7Card,
  type PrHighlightItem,
} from '../home/home-mock-data';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE, LIMITI FISIOLOGICI & CHIAVI ATHLETE-SCOPED
// ============================================================================

export const STORAGE_KEY_PR_RECORDS = 't7_workout_player_pr_map_v1';
export const STORAGE_KEY_WORKOUT_SESSIONS = 't7_workout_player_sessions_v1';
export const STORAGE_KEY_CERTIFIED_CARDS = 't7_certified_cards_history_v1';
export const STORAGE_KEY_ACTIVE_DRAFT = 't7_workout_player_active_draft_v1';

export const MAX_STORED_SESSIONS_PER_ATHLETE = 60;
export const MAX_STORED_CARDS_PER_ATHLETE = 60;
export const MAX_SET_LOAD_KG = 600;
export const MAX_SET_REPS = 250;
export const MAX_ISOMETRIC_SEC = 1800;
export const MIN_DURATION_SEC = 0;
export const MAX_DURATION_SEC = 21600;
export const SECONDS_PER_MINUTE = 60;
export const TONNAGE_ROUNDING_FACTOR = 10;
export const DEFAULT_PRESCRIBED_REPS = 10;
export const DEFAULT_PRESCRIBED_ISOMETRIC_SEC = 30;
export const DEFAULT_REST_SECONDS = 90;
export const CERTIFICATION_CODE_PREFIX = 'T7-CERT';
export const CERTIFIED_CARDS_UPDATED_EVENT = 't7-certified-cards-updated';

/** Payload evento CustomEvent emesso al salvataggio di una nuova Card Certificata T7. */
export interface CertifiedCardsUpdatedEventDetail {
  readonly athleteId: string;
  readonly siloPartition: DataSiloPartition;
  readonly cardId: string;
}

const ISOMETRIC_MIN_REGEX = /^(\d+(?:[.,]\d+)?)\s*(?:min|m)$/i;
const ISOMETRIC_SEC_REGEX = /^(\d+(?:[.,]\d+)?)\s*(?:s|sec|secondi|")$/i;
const RANGE_REPS_REGEX = /^(\d+)\s*[-–]\s*(\d+)$/;
const INTEGER_REPS_REGEX = /^(\d+)/;

// ============================================================================
// TIPI PUBBLICI DEL WORKOUT PLAYER E RILEVAMENTO PR
// ============================================================================

/** Modalita di esecuzione della serie per il calcolo tonnellaggio e PR. */
export type ExerciseSetMode = 'weighted' | 'bodyweight' | 'isometric';

/** Tipologia di Personal Record rilevato durante la sessione. */
export type PersonalRecordKind = 'weight_pr' | 'volume_pr' | 'isometric_pr';

/** Singola serie tracciata nel Workout Player offline. */
export interface PlayerSetEntry {
  readonly setNumber: number;
  readonly targetRepsLabel: string;
  readonly actualReps: number;
  readonly isometricSec: number;
  readonly loadKg: number;
  readonly completed: boolean;
  readonly mode: ExerciseSetMode;
  readonly completedAt?: string;
}

/** Esercizio incluso nella sessione attiva del Workout Player. */
export interface PlayerExerciseEntry {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly equipment: string;
  readonly restSec: number;
  readonly mode: ExerciseSetMode;
  readonly sets: readonly PlayerSetEntry[];
}

/** Storico dei record personali registrati per un esercizio specifico. */
export interface ExercisePersonalRecord {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly maxLoadKg: number;
  readonly maxSetVolumeKg: number;
  readonly maxIsometricSec: number;
  readonly updatedAt: string;
}

/** Mappa indicizzata per `exerciseId` dei record personali dell'atleta. */
export type PersonalRecordMap = Readonly<Record<string, ExercisePersonalRecord>>;

/** Nuovo record personale battuto durante la sessione attiva. */
export interface DetectedPersonalRecord {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly kind: PersonalRecordKind;
  readonly previousValue: number;
  readonly newValue: number;
  readonly unit: 'kg' | 's';
  readonly metricText: string;
}

/** Riepilogo metrico calcolato dell'intera sessione di allenamento. */
export interface WorkoutSessionMetrics {
  readonly totalVolumeKg: number;
  readonly completedSetsCount: number;
  readonly totalSetsCount: number;
  readonly completedExercisesCount: number;
  readonly isometricSecondsTotal: number;
  readonly bodyweightRepsTotal: number;
  readonly durationMin: number;
}

/** Record completo di sessione conclusa salvata su AthleteScopedStorage. */
export interface CompletedWorkoutSession {
  readonly sessionId: string;
  readonly athleteId: string;
  readonly programId: string;
  readonly programTitle: string;
  readonly isFreeWorkout: boolean;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly durationSec: number;
  readonly metrics: WorkoutSessionMetrics;
  readonly exercises: readonly PlayerExerciseEntry[];
  readonly detectedPrs: readonly DetectedPersonalRecord[];
  readonly siloPartition: DataSiloPartition;
}

/** Bozza auto-salvata della sessione in corso per resilienza a ricaricamenti/offline. */
export interface ActiveWorkoutDraft {
  readonly programId: string;
  readonly programTitle: string;
  readonly isFreeWorkout: boolean;
  readonly startedAtEpochMs: number;
  readonly exercises: readonly PlayerExerciseEntry[];
}

/** Risultato normalizzato del parsing di ripetizioni o durata isometrica. */
export interface ParsedPrescribedTarget {
  readonly mode: ExerciseSetMode;
  readonly targetReps: number;
  readonly targetIsometricSec: number;
  readonly displayLabel: string;
}

/** Risultato della rilevazione PR su una sessione. */
export interface PersonalRecordDetectionResult {
  readonly detectedPrs: readonly DetectedPersonalRecord[];
  readonly updatedHistory: PersonalRecordMap;
  readonly prHighlights: readonly PrHighlightItem[];
}

// ============================================================================
// FUNZIONI PURE DI PARSING, CALCOLO TONNELLAGGIO E PR DETECTION
// ============================================================================

/**
 * Converte una prescrizione di ripetizioni o durata isometrica (es. `10`, `'8-10'`, `'30s'`, `'1 min'`)
 * in target numerici sicuri senza mai produrre `NaN`.
 *
 * @param raw Valore prescritto grezzo dalla scheda o preset
 * @param equipment Attrezzatura associata per rilevare default a corpo libero
 * @returns Oggetto strutturato con modalita, target numerici e label formattata
 */
export function parsePrescribedRepsOrDuration(
  raw: string | number,
  equipment: string = ''
): ParsedPrescribedTarget {
  const isBodyweightEquip = equipment.trim().toLowerCase() === 'corpo libero';

  if (typeof raw === 'number') {
    const safeReps = clampToRange(
      Math.round(sanitizeNumeric(raw, DEFAULT_PRESCRIBED_REPS)),
      1,
      MAX_SET_REPS
    );
    return {
      mode: isBodyweightEquip ? 'bodyweight' : 'weighted',
      targetReps: safeReps,
      targetIsometricSec: 0,
      displayLabel: String(safeReps),
    };
  }

  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return {
      mode: isBodyweightEquip ? 'bodyweight' : 'weighted',
      targetReps: DEFAULT_PRESCRIBED_REPS,
      targetIsometricSec: 0,
      displayLabel: String(DEFAULT_PRESCRIBED_REPS),
    };
  }

  const minMatch = ISOMETRIC_MIN_REGEX.exec(trimmed);
  if (minMatch) {
    const minutes = sanitizeNumeric(minMatch[1], 1);
    const seconds = clampToRange(
      Math.round(minutes * SECONDS_PER_MINUTE),
      1,
      MAX_ISOMETRIC_SEC
    );
    return {
      mode: 'isometric',
      targetReps: 0,
      targetIsometricSec: seconds,
      displayLabel: `${seconds} s`,
    };
  }

  const secMatch = ISOMETRIC_SEC_REGEX.exec(trimmed);
  if (secMatch) {
    const seconds = clampToRange(
      Math.round(sanitizeNumeric(secMatch[1], DEFAULT_PRESCRIBED_ISOMETRIC_SEC)),
      1,
      MAX_ISOMETRIC_SEC
    );
    return {
      mode: 'isometric',
      targetReps: 0,
      targetIsometricSec: seconds,
      displayLabel: `${seconds} s`,
    };
  }

  const rangeMatch = RANGE_REPS_REGEX.exec(trimmed);
  if (rangeMatch) {
    const lower = clampToRange(
      Math.round(sanitizeNumeric(rangeMatch[1], DEFAULT_PRESCRIBED_REPS)),
      1,
      MAX_SET_REPS
    );
    return {
      mode: isBodyweightEquip ? 'bodyweight' : 'weighted',
      targetReps: lower,
      targetIsometricSec: 0,
      displayLabel: trimmed,
    };
  }

  const intMatch = INTEGER_REPS_REGEX.exec(trimmed);
  if (intMatch) {
    const reps = clampToRange(
      Math.round(sanitizeNumeric(intMatch[1], DEFAULT_PRESCRIBED_REPS)),
      1,
      MAX_SET_REPS
    );
    return {
      mode: isBodyweightEquip ? 'bodyweight' : 'weighted',
      targetReps: reps,
      targetIsometricSec: 0,
      displayLabel: trimmed,
    };
  }

  return {
    mode: isBodyweightEquip ? 'bodyweight' : 'weighted',
    targetReps: DEFAULT_PRESCRIBED_REPS,
    targetIsometricSec: 0,
    displayLabel: trimmed,
  };
}

/**
 * Calcola il tonnellaggio in chilogrammi di una singola serie completata.
 * Le serie non completate o isometriche contribuiscono per `0 kg` (zero `NaN`).
 * Gli esercizi a corpo libero senza zavorra (`loadKg === 0`) restituiscono `0 kg`,
 * mentre eventuali zavorre (`loadKg > 0`) vengono moltiplicate per le ripetizioni effettive.
 *
 * @param set Dati della serie dal Workout Player
 * @returns Tonnellaggio arrotondato a 1 decimale in kg (>= 0, finito)
 */
export function computeSetTonnageKg(set: PlayerSetEntry): number {
  if (!set.completed || set.mode === 'isometric') {
    return 0;
  }

  const safeLoad = clampToRange(sanitizeNumeric(set.loadKg, 0), 0, MAX_SET_LOAD_KG);
  const safeReps = clampToRange(Math.floor(sanitizeNumeric(set.actualReps, 0)), 0, MAX_SET_REPS);

  if (safeLoad <= 0 || safeReps <= 0) {
    return 0;
  }

  const rawTonnage = safeLoad * safeReps;
  if (!Number.isFinite(rawTonnage) || rawTonnage <= 0) {
    return 0;
  }

  return Math.round(rawTonnage * TONNAGE_ROUNDING_FACTOR) / TONNAGE_ROUNDING_FACTOR;
}

/**
 * Calcola le metriche aggregate dell'intera sessione (tonnellaggio kg, serie completate,
 * esercizi completati, secondi isometrici totali, ripetizioni a corpo libero e durata in minuti).
 *
 * @param exercises Esercizi eseguiti nel Workout Player
 * @param durationSec Durata della sessione in secondi
 * @returns Riepilogo metrico finito e privo di NaN
 */
export function computeSessionMetrics(
  exercises: readonly PlayerExerciseEntry[],
  durationSec: number
): WorkoutSessionMetrics {
  let totalVolumeKg = 0;
  let completedSetsCount = 0;
  let totalSetsCount = 0;
  let completedExercisesCount = 0;
  let isometricSecondsTotal = 0;
  let bodyweightRepsTotal = 0;

  for (const exercise of exercises) {
    let exerciseHasCompletedSet = false;

    for (const set of exercise.sets) {
      totalSetsCount += 1;
      if (!set.completed) {
        continue;
      }

      completedSetsCount += 1;
      exerciseHasCompletedSet = true;

      if (set.mode === 'isometric') {
        const safeSec = clampToRange(
          Math.round(sanitizeNumeric(set.isometricSec, 0)),
          0,
          MAX_ISOMETRIC_SEC
        );
        isometricSecondsTotal += safeSec;
      } else {
        totalVolumeKg += computeSetTonnageKg(set);
        if (set.mode === 'bodyweight') {
          const safeReps = clampToRange(
            Math.floor(sanitizeNumeric(set.actualReps, 0)),
            0,
            MAX_SET_REPS
          );
          bodyweightRepsTotal += safeReps;
        }
      }
    }

    if (exerciseHasCompletedSet) {
      completedExercisesCount += 1;
    }
  }

  const clampedDurationSec = clampToRange(
    Math.round(sanitizeNumeric(durationSec, 0)),
    MIN_DURATION_SEC,
    MAX_DURATION_SEC
  );
  const durationMin = Math.max(
    completedSetsCount > 0 ? 1 : 0,
    Math.round(clampedDurationSec / SECONDS_PER_MINUTE)
  );

  return {
    totalVolumeKg: Math.round(totalVolumeKg * TONNAGE_ROUNDING_FACTOR) / TONNAGE_ROUNDING_FACTOR,
    completedSetsCount,
    totalSetsCount,
    completedExercisesCount,
    isometricSecondsTotal,
    bodyweightRepsTotal,
    durationMin,
  };
}

/**
 * Confronta le serie completate nella sessione con lo storico PR dell'atleta,
 * rilevando automaticamente nuovi record di carico (`weight_pr`), volume di serie (`volume_pr`)
 * e tenuta isometrica (`isometric_pr`) senza mutare la mappa di ingresso.
 *
 * @param exercises Elenco esercizi nella sessione corrente
 * @param history Storico PR precedente dell'atleta
 * @param nowIso Timestamp ISO opzionale per il tracciamento aggiornamento
 * @returns Nuovi PR rilevati, mappa storica aggiornata e highlight pronti per Card T7
 */
export function detectPersonalRecords(
  exercises: readonly PlayerExerciseEntry[],
  history: PersonalRecordMap,
  nowIso: string = new Date().toISOString()
): PersonalRecordDetectionResult {
  const nextHistory: Record<string, ExercisePersonalRecord> = { ...history };
  const detectedByExerciseAndKind = new Map<string, DetectedPersonalRecord>();

  for (const exercise of exercises) {
    const safeExId = sanitizeDisplayText(exercise.exerciseId, '');
    if (!safeExId) {
      continue;
    }
    const safeExName = sanitizeDisplayText(exercise.exerciseName, 'Esercizio');
    const baseline = nextHistory[safeExId] ?? {
      exerciseId: safeExId,
      exerciseName: safeExName,
      maxLoadKg: 0,
      maxSetVolumeKg: 0,
      maxIsometricSec: 0,
      updatedAt: nowIso,
    };

    let bestLoadKg = sanitizeNumeric(baseline.maxLoadKg, 0);
    let bestSetVolumeKg = sanitizeNumeric(baseline.maxSetVolumeKg, 0);
    let bestIsometricSec = sanitizeNumeric(baseline.maxIsometricSec, 0);
    const originalLoadKg = bestLoadKg;
    const originalSetVolumeKg = bestSetVolumeKg;
    const originalIsometricSec = bestIsometricSec;

    for (const set of exercise.sets) {
      if (!set.completed) {
        continue;
      }

      if (set.mode === 'isometric') {
        const sec = clampToRange(
          Math.round(sanitizeNumeric(set.isometricSec, 0)),
          0,
          MAX_ISOMETRIC_SEC
        );
        if (sec > bestIsometricSec) {
          bestIsometricSec = sec;
          detectedByExerciseAndKind.set(`${safeExId}::isometric_pr`, {
            exerciseId: safeExId,
            exerciseName: safeExName,
            kind: 'isometric_pr',
            previousValue: originalIsometricSec,
            newValue: sec,
            unit: 's',
            metricText: `${formatNumericValue(sec, 0)}${NARROW_NO_BREAK_SPACE}s tenuta`,
          });
        }
        continue;
      }

      const loadKg = clampToRange(sanitizeNumeric(set.loadKg, 0), 0, MAX_SET_LOAD_KG);
      const reps = clampToRange(Math.floor(sanitizeNumeric(set.actualReps, 0)), 0, MAX_SET_REPS);
      const setVolumeKg = computeSetTonnageKg(set);

      if (loadKg > 0 && reps > 0 && loadKg > bestLoadKg) {
        bestLoadKg = loadKg;
        detectedByExerciseAndKind.set(`${safeExId}::weight_pr`, {
          exerciseId: safeExId,
          exerciseName: safeExName,
          kind: 'weight_pr',
          previousValue: originalLoadKg,
          newValue: loadKg,
          unit: 'kg',
          metricText: `${formatLoad(loadKg)} x ${reps}`,
        });
      }

      if (setVolumeKg > 0 && setVolumeKg > bestSetVolumeKg) {
        bestSetVolumeKg = setVolumeKg;
        if (!detectedByExerciseAndKind.has(`${safeExId}::weight_pr`)) {
          detectedByExerciseAndKind.set(`${safeExId}::volume_pr`, {
            exerciseId: safeExId,
            exerciseName: safeExName,
            kind: 'volume_pr',
            previousValue: originalSetVolumeKg,
            newValue: setVolumeKg,
            unit: 'kg',
            metricText: `${formatLoad(setVolumeKg)} serie`,
          });
        }
      }
    }

    if (
      bestLoadKg > baseline.maxLoadKg ||
      bestSetVolumeKg > baseline.maxSetVolumeKg ||
      bestIsometricSec > baseline.maxIsometricSec
    ) {
      nextHistory[safeExId] = {
        exerciseId: safeExId,
        exerciseName: safeExName,
        maxLoadKg: bestLoadKg,
        maxSetVolumeKg: bestSetVolumeKg,
        maxIsometricSec: bestIsometricSec,
        updatedAt: nowIso,
      };
    }
  }

  const detectedPrs = Array.from(detectedByExerciseAndKind.values());
  const prHighlights: PrHighlightItem[] = detectedPrs.map((pr) => ({
    exerciseName: pr.exerciseName,
    metricText: pr.metricText,
  }));

  return {
    detectedPrs,
    updatedHistory: Object.freeze(nextHistory),
    prHighlights,
  };
}

/**
 * Genera un codice univoco e deterministico per la Card Certificata T7 a partire da sessionId e timestamp.
 *
 * @param sessionId Identificativo sessione completata
 * @returns Codice certificazione nel formato `T7-CERT-XXXXXX`
 */
export function buildCertificationCode(sessionId: string): string {
  const clean = sessionId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = clean.slice(-6).padStart(6, '0');
  return `${CERTIFICATION_CODE_PREFIX}-${suffix}`;
}

/**
 * Formatta una data ISO in etichetta leggibile italiana (es. `09/12/2026, 18:30`).
 *
 * @param isoTimestamp Timestamp ISO di completamento
 * @returns Etichetta leggibile sicura
 */
function formatCompletedDateLabel(isoTimestamp: string): string {
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) {
    return CERTIFICATION_BADGE_LABEL;
  }
  try {
    return new Intl.DateTimeFormat('it-IT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(parsed));
  } catch {
    return isoTimestamp.slice(0, 16).replace('T', ' ');
  }
}

/**
 * Converte una sessione completata nel contratto `CertifiedT7Card` compatibile con
 * `CertifiedT7CardsHistory` e `buildShareableT7Summary`.
 *
 * @param params Sessione completata, nome atleta, ID squadra opzionale e highlight PR
 * @returns Oggetto `CertifiedT7Card` pronto per salvataggio privato o export social
 */
export function buildCertifiedT7CardFromSession(params: {
  readonly session: CompletedWorkoutSession;
  readonly athleteName: string;
  readonly teamId?: string;
  readonly prHighlights: readonly PrHighlightItem[];
}): CertifiedT7Card {
  const { session, athleteName, teamId = 'team_personal', prHighlights } = params;
  const safeSessionTitle = sanitizeDisplayText(session.programTitle, 'Allenamento T7');
  const safeAthleteName = sanitizeDisplayText(athleteName, 'Atleta T7');

  return Object.freeze({
    id: `card_${session.sessionId}`,
    athleteId: session.athleteId,
    athleteName: safeAthleteName,
    teamId,
    completedDateLabel: formatCompletedDateLabel(session.completedAt),
    sessionTitle: safeSessionTitle,
    totalVolumeKg: session.metrics.totalVolumeKg,
    durationMin: session.metrics.durationMin,
    prCount: session.detectedPrs.length,
    prHighlights: Object.freeze([...prHighlights]),
    certificationCode: buildCertificationCode(session.sessionId),
  });
}

// ============================================================================
// PERSISTENZA OFFLINE SU ATHLETESCOPEDSTORAGE (ZERO BACKEND RICHIESTO)
// ============================================================================

/**
 * Normalizza lo scope storage assicurando sempre una partizione Silo coerente.
 *
 * @param scope Scope opzionale `{ athleteId, siloPartition }`
 * @returns Scope normalizzato pronto per `AthleteScopedStorageService`
 */
function resolveStorageScope(scope?: AthleteStorageScope): AthleteStorageScope {
  return {
    athleteId: scope?.athleteId,
    siloPartition: scope?.siloPartition ?? SILO1_CONSUMER,
  };
}

/**
 * Carica la mappa dei Personal Record dell'atleta da `AthleteScopedStorage`.
 *
 * @param scope Scope atleta e partizione Silo
 * @param storage Istanza storage iniettabile per i test
 * @returns Mappa `PersonalRecordMap` (vuota se non ancora presente)
 */
export async function loadAthletePrMap(
  scope?: AthleteStorageScope,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<PersonalRecordMap> {
  const saved = await storage.getScopedValue<PersonalRecordMap>(
    resolveStorageScope(scope),
    STORAGE_KEY_PR_RECORDS
  );
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return {};
  }
  return saved;
}

/**
 * Salva la mappa aggiornata dei Personal Record dell'atleta su `AthleteScopedStorage`.
 *
 * @param scope Scope atleta e partizione Silo
 * @param prMap Mappa aggiornata dei PR per esercizio
 * @param storage Istanza storage iniettabile per i test
 */
export async function saveAthletePrMap(
  scope: AthleteStorageScope | undefined,
  prMap: PersonalRecordMap,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<void> {
  await storage.setScopedValue(resolveStorageScope(scope), STORAGE_KEY_PR_RECORDS, prMap);
}

/**
 * Carica lo storico delle sessioni concluse dal Workout Player su `AthleteScopedStorage`.
 *
 * @param scope Scope atleta e partizione Silo
 * @param storage Istanza storage iniettabile per i test
 * @returns Array ordinato dalla piu recente alla meno recente
 */
export async function loadCompletedWorkoutSessions(
  scope?: AthleteStorageScope,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<readonly CompletedWorkoutSession[]> {
  const saved = await storage.getScopedValue<CompletedWorkoutSession[]>(
    resolveStorageScope(scope),
    STORAGE_KEY_WORKOUT_SESSIONS
  );
  return Array.isArray(saved) ? saved : [];
}

/**
 * Salva una sessione completata nello storico offline dell'atleta (FIFO capped a 60).
 *
 * @param scope Scope atleta e partizione Silo
 * @param session Sessione completata da archiviare
 * @param storage Istanza storage iniettabile per i test
 * @returns Elenco aggiornato delle sessioni salvate
 */
export async function saveCompletedWorkoutSession(
  scope: AthleteStorageScope | undefined,
  session: CompletedWorkoutSession,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<readonly CompletedWorkoutSession[]> {
  const existing = await loadCompletedWorkoutSessions(scope, storage);
  const filtered = existing.filter((item) => item.sessionId !== session.sessionId);
  const updated = [session, ...filtered].slice(0, MAX_STORED_SESSIONS_PER_ATHLETE);
  await storage.setScopedValue(resolveStorageScope(scope), STORAGE_KEY_WORKOUT_SESSIONS, updated);
  return updated;
}

/**
 * Carica lo storico privato delle Card Certificate T7 salvate su `AthleteScopedStorage`.
 *
 * @param scope Scope atleta e partizione Silo
 * @param storage Istanza storage iniettabile per i test
 * @returns Array ordinato delle Card Certificate T7
 */
export async function loadCertifiedT7Cards(
  scope?: AthleteStorageScope,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<readonly CertifiedT7Card[]> {
  const saved = await storage.getScopedValue<CertifiedT7Card[]>(
    resolveStorageScope(scope),
    STORAGE_KEY_CERTIFIED_CARDS
  );
  return Array.isArray(saved) ? saved : [];
}

/**
 * Archivia una Card Certificata T7 nello storico privato dell'atleta su `AthleteScopedStorage`.
 *
 * @param scope Scope atleta e partizione Silo
 * @param card Card Certificata T7 generata a fine sessione
 * @param storage Istanza storage iniettabile per i test
 * @returns Elenco aggiornato delle card salvate
 */
export async function saveCertifiedT7Card(
  scope: AthleteStorageScope | undefined,
  card: CertifiedT7Card,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<readonly CertifiedT7Card[]> {
  const normalizedScope = resolveStorageScope(scope);
  const existing = await loadCertifiedT7Cards(normalizedScope, storage);
  const filtered = existing.filter((item) => item.id !== card.id);
  const updated = [card, ...filtered].slice(0, MAX_STORED_CARDS_PER_ATHLETE);
  await storage.setScopedValue(normalizedScope, STORAGE_KEY_CERTIFIED_CARDS, updated);

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(
        new CustomEvent<CertifiedCardsUpdatedEventDetail>(CERTIFIED_CARDS_UPDATED_EVENT, {
          detail: {
            athleteId: normalizedScope.athleteId ?? 'default',
            siloPartition: normalizedScope.siloPartition ?? SILO1_CONSUMER,
            cardId: card.id,
          },
        })
      );
    } catch {
      // Ignora in ambienti privi di CustomEvent DOM completo
    }
  }

  return updated;
}

/**
 * Carica l'eventuale bozza di allenamento attivo interrotto offline.
 *
 * @param scope Scope atleta e partizione Silo
 * @param storage Istanza storage iniettabile per i test
 * @returns Bozza salvata oppure `null` se assente
 */
export async function loadActiveWorkoutDraft(
  scope?: AthleteStorageScope,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<ActiveWorkoutDraft | null> {
  const saved = await storage.getScopedValue<ActiveWorkoutDraft>(
    resolveStorageScope(scope),
    STORAGE_KEY_ACTIVE_DRAFT
  );
  if (!saved || !Array.isArray(saved.exercises)) {
    return null;
  }
  return saved;
}

/**
 * Salva in background lo stato corrente della sessione attiva su `AthleteScopedStorage`.
 *
 * @param scope Scope atleta e partizione Silo
 * @param draft Stato corrente degli esercizi e timer inizio
 * @param storage Istanza storage iniettabile per i test
 */
export async function saveActiveWorkoutDraft(
  scope: AthleteStorageScope | undefined,
  draft: ActiveWorkoutDraft,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<void> {
  await storage.setScopedValue(resolveStorageScope(scope), STORAGE_KEY_ACTIVE_DRAFT, draft);
}

/**
 * Rimuove la bozza della sessione attiva dopo il salvataggio finale o l'abbandono esplicito.
 *
 * @param scope Scope atleta e partizione Silo
 * @param storage Istanza storage iniettabile per i test
 */
export async function clearActiveWorkoutDraft(
  scope?: AthleteStorageScope,
  storage: AthleteScopedStorageService = athleteScopedStorage
): Promise<void> {
  await storage.removeScopedValue(resolveStorageScope(scope), STORAGE_KEY_ACTIVE_DRAFT);
}
