/**
 * src/services/storage/athlete-scoped-storage.ts
 * Servizio di persistenza athlete-scoped e silo-scoped basato su IndexedDBService
 * (con fallback automatico in-memory) e migrazione non distruttiva one-time da localStorage legacy.
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Isolamento 3 Silos), Regola 01 (zero any, zero emoji)
 * e Regola 02 (costanti in MAIUSCOLO, JSDoc su ogni funzione/classe).
 */

import type { Exercise } from '../../types/exercise';
import { DataSiloPartition, SILO1_CONSUMER } from '../../types/tier';
import { readStorageSafe } from '../../utils/storage-safe';
import {
  INDEX_FAVORITES_USER_ID,
  INDEX_NOTES_SOURCE_ID,
  STORE_FAVORITES_CACHE,
  STORE_OFFLINE_QUEUE,
  STORE_STUDY_NOTES,
  STORE_WORKOUT_SESSIONS,
} from './constants';
import { indexedDBService } from './indexeddb';
import type { FavoritesCacheRecord, IStorageEngine, StudyNoteRecord } from './types';

// ============================================================================
// COSTANTI DI SCOPING, MIGRAZIONE E SINCRONIZZAZIONE (REGOLA 02)
// ============================================================================

export const DEFAULT_ATHLETE_ID = 'default';
export const DEFAULT_SILO_PARTITION: DataSiloPartition = SILO1_CONSUMER;
export const LEGACY_FAVORITES_STORAGE_KEY = 't7_favorites';
export const LEGACY_CUSTOM_EXERCISES_STORAGE_KEY = 't7_custom_exercises';
export const LEGACY_MIGRATION_SENTINEL_ID = '__migration__::legacy_localstorage_v1';
export const FAVORITES_UPDATED_EVENT = 't7-favorites-updated';

const SCOPE_KEY_SEPARATOR = '::';
const RECORD_KIND_FAVORITE = 'fav';
const RECORD_KIND_PROGRAM_FAVORITE = 'fav_program';
const RECORD_KIND_CUSTOM_EXERCISE = 'custom_ex';
const RECORD_KIND_SCOPED_KV = 'kv';
const FOLDER_CUSTOM_EXERCISES = 'custom_exercises';
const FOLDER_SCOPED_KV = 'scoped_kv';
const FOLDER_MIGRATION = 'system_migration';
const TYPEOF_WINDOW = 'undefined';

const SESSION_AND_LEGACY_LOCAL_KEYS: readonly string[] = Object.freeze([
  't7_active_context',
  't7_simulated_tier',
  't7_simulated_role',
  't7_simulated_clinical_license',
  't7_ble_simulator_active',
  LEGACY_FAVORITES_STORAGE_KEY,
  LEGACY_CUSTOM_EXERCISES_STORAGE_KEY,
]);

const SESSION_LOCAL_STORAGE_PREFIXES: readonly string[] = Object.freeze([
  't7_current_program:',
  't7_last_export:',
]);

const RAG_INDEXEDDB_NAME = 't7_rag_db';

/** Parametri di scoping multi-tenant per atleta e partizione Silo */
export interface AthleteStorageScope {
  readonly athleteId?: string | null;
  readonly siloPartition?: DataSiloPartition;
}

/** Scope normalizzato con chiavi non vuote garantite */
export interface NormalizedAthleteScope {
  readonly athleteId: string;
  readonly siloPartition: DataSiloPartition;
}

/** Esito della migrazione non distruttiva una tantum dal localStorage legacy */
export interface LegacyMigrationResult {
  readonly migrated: boolean;
  readonly favoritesMigratedCount: number;
  readonly customExercisesMigratedCount: number;
}

/** Payload evento CustomEvent emesso al cambio preferiti scoped */
export interface ScopedFavoritesEventDetail {
  readonly athleteId: string;
  readonly siloPartition: DataSiloPartition;
}

// ============================================================================
// FUNZIONI HELPER PURE DI SCOPING E VALIDAZIONE
// ============================================================================

/**
 * Normalizza lo scope atleta/silo applicando fallback sicuri su valori assenti o vuoti.
 *
 * @param scope - Scope opzionale passato dai chiamanti React o dai test
 * @returns Scope normalizzato `{ athleteId, siloPartition }`
 */
export function normalizeAthleteScope(scope?: AthleteStorageScope): NormalizedAthleteScope {
  const rawAthlete = typeof scope?.athleteId === 'string' ? scope.athleteId.trim() : '';
  const athleteId = rawAthlete.length > 0 ? rawAthlete : DEFAULT_ATHLETE_ID;
  const siloPartition = scope?.siloPartition ?? DEFAULT_SILO_PARTITION;
  return { athleteId, siloPartition };
}

/**
 * Costruisce la chiave composita deterministica per partizione Silo e Atleta.
 *
 * @param scope - Scope atleta/silo normalizzato o grezzo
 * @returns Chiave composita `siloPartition::athleteId`
 */
export function buildScopeUserKey(scope?: AthleteStorageScope): string {
  const normalized = normalizeAthleteScope(scope);
  return `${normalized.siloPartition}${SCOPE_KEY_SEPARATOR}${normalized.athleteId}`;
}

/**
 * Costruisce l'identificativo univoco bookmarkId per un record in `favorites_cache`.
 *
 * @param scope - Scope normalizzato `{ athleteId, siloPartition }`
 * @param kind - Tipologia record interno (`fav`, `custom_ex`, `kv`)
 * @param itemId - Identificativo logico dell'item o chiave
 * @returns Chiave primaria univoca scoped
 */
function buildScopedBookmarkId(
  scope: NormalizedAthleteScope,
  kind: string,
  itemId: string
): string {
  return `${scope.siloPartition}${SCOPE_KEY_SEPARATOR}${scope.athleteId}${SCOPE_KEY_SEPARATOR}${kind}${SCOPE_KEY_SEPARATOR}${itemId}`;
}

/**
 * Deserializza in sicurezza un array JSON dal localStorage legacy senza mai sollevare eccezioni.
 *
 * @param key - Chiave localStorage legacy da leggere
 * @returns Array tipizzato letto oppure array vuoto se assente/invalido
 */
function readLegacyLocalArray<T>(key: string): T[] {
  const raw = readStorageSafe(key);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/**
 * Verifica che un oggetto deserializzato rispetti i requisiti minimi di `Exercise`.
 *
 * @param candidate - Valore sconosciuto da validare
 * @returns true se l'oggetto e un Exercise valido con `id` e `name`
 */
function isValidExerciseRecord(candidate: unknown): candidate is Exercise {
  if (!candidate || typeof candidate !== 'object') {
    return false;
  }
  const obj = candidate as Partial<Exercise>;
  return (
    typeof obj.id === 'string' &&
    obj.id.trim().length > 0 &&
    typeof obj.name === 'string' &&
    obj.name.trim().length > 0
  );
}

/**
 * Notifica i consumer browser della variazione dello storage preferiti scoped.
 *
 * @param scope - Scope normalizzato su cui e avvenuta la modifica
 */
function dispatchScopedFavoritesEvent(scope: NormalizedAthleteScope): void {
  if (typeof window === TYPEOF_WINDOW || typeof window.dispatchEvent !== 'function') {
    return;
  }
  try {
    window.dispatchEvent(
      new CustomEvent<ScopedFavoritesEventDetail>(FAVORITES_UPDATED_EVENT, {
        detail: {
          athleteId: scope.athleteId,
          siloPartition: scope.siloPartition,
        },
      })
    );
  } catch {
    // Ignora in ambienti privi di CustomEvent DOM completo
  }
}

/**
 * Notifica i consumer browser del purge completo della sessione (logout / cambio utente)
 * emettendo FAVORITES_UPDATED_EVENT privo di `detail` per forzare il reset di tutti gli hook useFavorites (F-02).
 */
function dispatchSessionPurgedFavoritesEvent(): void {
  if (typeof window === TYPEOF_WINDOW || typeof window.dispatchEvent !== 'function') {
    return;
  }
  try {
    window.dispatchEvent(new CustomEvent(FAVORITES_UPDATED_EVENT));
  } catch {
    // Ignora in ambienti privi di CustomEvent DOM completo
  }
}

// ============================================================================
// CLASSE SERVIZIO ATHLETE-SCOPED STORAGE
// ============================================================================

/**
 * Wrapper ad alto livello su IndexedDBService (con fallback in-memory automatico)
 * che isola preferiti, esercizi personalizzati e stato sessione per `{ athleteId, siloPartition }`.
 */
export class AthleteScopedStorageService {
  private readonly engine: IStorageEngine;
  private readonly favoritesCache = new Map<string, string[]>();
  private readonly favoriteProgramsCache = new Map<string, string[]>();
  private readonly customExercisesCache = new Map<string, Exercise[]>();
  private readonly kvCache = new Map<string, unknown>();
  private readonly favoritesWriteQueues = new Map<string, Promise<void>>();
  private readonly favoriteProgramsWriteQueues = new Map<string, Promise<void>>();

  /**
   * Inizializza il servizio associandolo al motore di persistenza IndexedDB/in-memory.
   *
   * @param engine - Motore conforme a `IStorageEngine` (default: singleton `indexedDBService`)
   */
  constructor(engine: IStorageEngine = indexedDBService) {
    this.engine = engine;
  }

  /**
   * Restituisce in modo sincrono l'ultimo snapshot in-memory dei preferiti per lo scope indicato.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @returns Array di ID esercizio preferiti memorizzati nella cache sincrona
   */
  public getCachedFavorites(scope?: AthleteStorageScope): string[] {
    const key = buildScopeUserKey(scope);
    return [...(this.favoritesCache.get(key) ?? [])];
  }

  /**
   * Restituisce in modo sincrono l'ultimo snapshot in-memory degli ID scheda preferiti per lo scope indicato.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @returns Array di ID scheda pre-confezionata memorizzati nella cache sincrona
   */
  public getCachedFavoritePrograms(scope?: AthleteStorageScope): string[] {
    const key = buildScopeUserKey(scope);
    return [...(this.favoriteProgramsCache.get(key) ?? [])];
  }

  /**
   * Restituisce in modo sincrono l'ultimo snapshot in-memory degli esercizi custom per lo scope indicato.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @returns Array di esercizi personalizzati memorizzati nella cache sincrona
   */
  public getCachedCustomExercises(scope?: AthleteStorageScope): Exercise[] {
    const key = buildScopeUserKey(scope);
    return [...(this.customExercisesCache.get(key) ?? [])];
  }

  /**
   * Svuota le cache sincrone in-memory (utile per reset deterministici nei test).
   */
  public clearInMemoryCache(): void {
    this.favoritesCache.clear();
    this.favoriteProgramsCache.clear();
    this.customExercisesCache.clear();
    this.kvCache.clear();
  }

  /**
   * Legge tutti gli ID scheda pre-confezionata preferiti isolati per `{ athleteId, siloPartition }`.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @returns Array ordinato di ID scheda appartenenti esclusivamente allo scope richiesto
   */
  public async getFavoritePrograms(scope?: AthleteStorageScope): Promise<string[]> {
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);

    const records = await this.engine.getByIndex(
      STORE_FAVORITES_CACHE,
      INDEX_FAVORITES_USER_ID,
      scopeUserKey
    );

    const programRecords = records
      .filter(
        (rec) =>
          rec.siloPartition === normalized.siloPartition &&
          rec.userId === scopeUserKey &&
          rec.itemType === 'program' &&
          rec.folderId !== FOLDER_MIGRATION
      )
      .sort((a, b) => a.orderIndex - b.orderIndex);

    const ids: string[] = [];
    const seen = new Set<string>();
    for (const rec of programRecords) {
      if (rec.itemId && !seen.has(rec.itemId)) {
        seen.add(rec.itemId);
        ids.push(rec.itemId);
      }
    }

    this.favoriteProgramsCache.set(scopeUserKey, ids);
    return ids;
  }

  /**
   * Sostituisce atomicamente la lista delle schede pre-confezionate preferite per `{ athleteId, siloPartition }`,
   * serializzando le scritture concorrenti sullo stesso scope tramite coda Promise dedicata.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param programIds - Elenco completo degli ID scheda preferiti da salvare
   */
  public setFavoritePrograms(
    scope: AthleteStorageScope | undefined,
    programIds: readonly string[]
  ): Promise<void> {
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);

    const deduplicated: string[] = [];
    const nextSet = new Set<string>();
    for (const rawId of programIds) {
      const id = typeof rawId === 'string' ? rawId.trim() : '';
      if (id.length > 0 && !nextSet.has(id)) {
        nextSet.add(id);
        deduplicated.push(id);
      }
    }

    this.favoriteProgramsCache.set(scopeUserKey, deduplicated);

    const previousWrite =
      this.favoriteProgramsWriteQueues.get(scopeUserKey) ?? Promise.resolve();
    const queuedWrite = previousWrite
      .catch(() => undefined)
      .then(() =>
        this.persistFavoriteProgramsAtomic(normalized, scopeUserKey, deduplicated, nextSet)
      );

    const trackedWrite = queuedWrite
      .then(
        () => undefined,
        () => undefined
      )
      .finally(() => {
        if (this.favoriteProgramsWriteQueues.get(scopeUserKey) === trackedWrite) {
          this.favoriteProgramsWriteQueues.delete(scopeUserKey);
        }
      });

    this.favoriteProgramsWriteQueues.set(scopeUserKey, trackedWrite);
    return queuedWrite;
  }

  /**
   * Esegue la sostituzione fisica dei puntatori di schede preferite in `STORE_FAVORITES_CACHE` per uno scope.
   */
  private async persistFavoriteProgramsAtomic(
    normalized: NormalizedAthleteScope,
    scopeUserKey: string,
    deduplicated: readonly string[],
    nextSet: ReadonlySet<string>
  ): Promise<void> {
    const existingRecords = await this.engine.getByIndex(
      STORE_FAVORITES_CACHE,
      INDEX_FAVORITES_USER_ID,
      scopeUserKey
    );

    const existingProgramRecords = existingRecords.filter(
      (rec) =>
        rec.siloPartition === normalized.siloPartition &&
        rec.userId === scopeUserKey &&
        rec.itemType === 'program' &&
        rec.folderId !== FOLDER_MIGRATION
    );

    for (const oldRec of existingProgramRecords) {
      if (!nextSet.has(oldRec.itemId)) {
        await this.engine.delete(STORE_FAVORITES_CACHE, oldRec.bookmarkId);
      }
    }

    const nowIso = new Date().toISOString();
    for (let index = 0; index < deduplicated.length; index++) {
      const itemId = deduplicated[index];
      const record: FavoritesCacheRecord = {
        bookmarkId: buildScopedBookmarkId(normalized, RECORD_KIND_PROGRAM_FAVORITE, itemId),
        userId: scopeUserKey,
        itemType: 'program',
        itemId,
        title: itemId,
        tags: [],
        orderIndex: index,
        siloPartition: normalized.siloPartition,
        cachedAt: nowIso,
      };
      await this.engine.set(STORE_FAVORITES_CACHE, record);
    }

    dispatchScopedFavoritesEvent(normalized);
  }

  /**
   * Aggiunge un ID scheda ai preferiti dello scope indicato se non già presente.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param programId - ID scheda da aggiungere
   * @returns Elenco aggiornato degli ID scheda preferiti nello scope
   */
  public async addFavoriteProgram(
    scope: AthleteStorageScope | undefined,
    programId: string
  ): Promise<string[]> {
    const cleanId = programId.trim();
    if (!cleanId) {
      return this.getFavoritePrograms(scope);
    }
    const current = await this.getFavoritePrograms(scope);
    if (current.includes(cleanId)) {
      return current;
    }
    const next = [...current, cleanId];
    await this.setFavoritePrograms(scope, next);
    return next;
  }

  /**
   * Rimuove un ID scheda dai preferiti dello scope indicato.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param programId - ID scheda da rimuovere
   * @returns Elenco aggiornato degli ID scheda preferiti nello scope
   */
  public async removeFavoriteProgram(
    scope: AthleteStorageScope | undefined,
    programId: string
  ): Promise<string[]> {
    const cleanId = programId.trim();
    if (!cleanId) {
      return this.getFavoritePrograms(scope);
    }
    const current = await this.getFavoritePrograms(scope);
    if (!current.includes(cleanId)) {
      return current;
    }
    const next = current.filter((id) => id !== cleanId);
    await this.setFavoritePrograms(scope, next);
    return next;
  }

  /**
   * Legge tutti gli ID esercizio preferiti isolati per `{ athleteId, siloPartition }`.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @returns Array ordinato di ID preferiti appartenenti esclusivamente allo scope richiesto
   */
  public async getFavorites(scope?: AthleteStorageScope): Promise<string[]> {
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);

    const records = await this.engine.getByIndex(
      STORE_FAVORITES_CACHE,
      INDEX_FAVORITES_USER_ID,
      scopeUserKey
    );

    const favoriteRecords = records
      .filter(
        (rec) =>
          rec.siloPartition === normalized.siloPartition &&
          rec.userId === scopeUserKey &&
          rec.itemType === 'exercise' &&
          rec.folderId !== FOLDER_MIGRATION
      )
      .sort((a, b) => a.orderIndex - b.orderIndex);

    const ids: string[] = [];
    const seen = new Set<string>();
    for (const rec of favoriteRecords) {
      if (rec.itemId && !seen.has(rec.itemId)) {
        seen.add(rec.itemId);
        ids.push(rec.itemId);
      }
    }

    this.favoritesCache.set(scopeUserKey, ids);
    return ids;
  }

  /**
   * Sostituisce atomicamente la lista preferiti per `{ athleteId, siloPartition }` su IndexedDB,
   * serializzando eventuali scritture concorrenti sullo stesso scope tramite coda Promise dedicata.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param favoriteIds - Elenco completo degli ID esercizio preferiti da salvare
   */
  public setFavorites(
    scope: AthleteStorageScope | undefined,
    favoriteIds: readonly string[]
  ): Promise<void> {
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);

    const deduplicated: string[] = [];
    const nextSet = new Set<string>();
    for (const rawId of favoriteIds) {
      const id = typeof rawId === 'string' ? rawId.trim() : '';
      if (id.length > 0 && !nextSet.has(id)) {
        nextSet.add(id);
        deduplicated.push(id);
      }
    }

    // Aggiorna immediatamente la cache sincrona prima delle scritture asincrone
    this.favoritesCache.set(scopeUserKey, deduplicated);

    const previousWrite = this.favoritesWriteQueues.get(scopeUserKey) ?? Promise.resolve();
    const queuedWrite = previousWrite
      .catch(() => undefined)
      .then(() =>
        this.persistFavoritesAtomic(normalized, scopeUserKey, deduplicated, nextSet)
      );

    const trackedWrite = queuedWrite
      .then(
        () => undefined,
        () => undefined
      )
      .finally(() => {
        if (this.favoritesWriteQueues.get(scopeUserKey) === trackedWrite) {
          this.favoritesWriteQueues.delete(scopeUserKey);
        }
      });

    this.favoritesWriteQueues.set(scopeUserKey, trackedWrite);
    return queuedWrite;
  }

  /**
   * Esegue la sostituzione fisica dei record preferiti nello store IndexedDB per uno scope.
   */
  private async persistFavoritesAtomic(
    normalized: NormalizedAthleteScope,
    scopeUserKey: string,
    deduplicated: readonly string[],
    nextSet: ReadonlySet<string>
  ): Promise<void> {
    const existingRecords = await this.engine.getByIndex(
      STORE_FAVORITES_CACHE,
      INDEX_FAVORITES_USER_ID,
      scopeUserKey
    );

    const existingFavRecords = existingRecords.filter(
      (rec) =>
        rec.siloPartition === normalized.siloPartition &&
        rec.userId === scopeUserKey &&
        rec.itemType === 'exercise' &&
        rec.folderId !== FOLDER_MIGRATION
    );

    for (const oldRec of existingFavRecords) {
      if (!nextSet.has(oldRec.itemId)) {
        await this.engine.delete(STORE_FAVORITES_CACHE, oldRec.bookmarkId);
      }
    }

    const nowIso = new Date().toISOString();
    for (let index = 0; index < deduplicated.length; index++) {
      const itemId = deduplicated[index];
      const record: FavoritesCacheRecord = {
        bookmarkId: buildScopedBookmarkId(normalized, RECORD_KIND_FAVORITE, itemId),
        userId: scopeUserKey,
        itemType: 'exercise',
        itemId,
        title: itemId,
        tags: [],
        orderIndex: index,
        siloPartition: normalized.siloPartition,
        cachedAt: nowIso,
      };
      await this.engine.set(STORE_FAVORITES_CACHE, record);
    }

    dispatchScopedFavoritesEvent(normalized);
  }

  /**
   * Aggiunge un ID esercizio ai preferiti dello scope indicato se assente.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param exerciseId - ID esercizio da aggiungere
   * @returns Elenco aggiornato dei preferiti nello scope
   */
  public async addFavorite(
    scope: AthleteStorageScope | undefined,
    exerciseId: string
  ): Promise<string[]> {
    const cleanId = exerciseId.trim();
    if (!cleanId) {
      return this.getFavorites(scope);
    }
    const current = await this.getFavorites(scope);
    if (current.includes(cleanId)) {
      return current;
    }
    const next = [...current, cleanId];
    await this.setFavorites(scope, next);
    return next;
  }

  /**
   * Rimuove un ID esercizio dai preferiti dello scope indicato.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param exerciseId - ID esercizio da rimuovere
   * @returns Elenco aggiornato dei preferiti nello scope
   */
  public async removeFavorite(
    scope: AthleteStorageScope | undefined,
    exerciseId: string
  ): Promise<string[]> {
    const cleanId = exerciseId.trim();
    const current = await this.getFavorites(scope);
    if (!cleanId || !current.includes(cleanId)) {
      return current;
    }
    const next = current.filter((id) => id !== cleanId);
    await this.setFavorites(scope, next);
    return next;
  }

  /**
   * Legge tutti gli esercizi personalizzati isolati per `{ athleteId, siloPartition }`.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @returns Array degli esercizi personalizzati salvati per questo scope
   */
  public async getCustomExercises(scope?: AthleteStorageScope): Promise<Exercise[]> {
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);

    const records = await this.engine.getByIndex(
      STORE_FAVORITES_CACHE,
      INDEX_FAVORITES_USER_ID,
      scopeUserKey
    );

    const customRecords = records
      .filter(
        (rec) =>
          rec.siloPartition === normalized.siloPartition &&
          rec.userId === scopeUserKey &&
          rec.folderId === FOLDER_CUSTOM_EXERCISES &&
          typeof rec.subtitle === 'string'
      )
      .sort((a, b) => a.orderIndex - b.orderIndex);

    const exercises: Exercise[] = [];
    const seen = new Set<string>();
    for (const rec of customRecords) {
      if (!rec.subtitle) {
        continue;
      }
      try {
        const parsed: unknown = JSON.parse(rec.subtitle);
        if (isValidExerciseRecord(parsed) && !seen.has(parsed.id)) {
          seen.add(parsed.id);
          exercises.push(parsed);
        }
      } catch {
        // Ignora eventuali record serializzati corrotti
      }
    }

    this.customExercisesCache.set(scopeUserKey, exercises);
    return exercises;
  }

  /**
   * Salva o aggiorna un esercizio personalizzato nello scope `{ athleteId, siloPartition }`.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param exercise - Oggetto Exercise validato da salvare
   * @returns Elenco aggiornato degli esercizi custom nello scope
   */
  public async saveCustomExercise(
    scope: AthleteStorageScope | undefined,
    exercise: Exercise
  ): Promise<Exercise[]> {
    if (!isValidExerciseRecord(exercise)) {
      return this.getCustomExercises(scope);
    }

    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);
    const current = await this.getCustomExercises(normalized);
    const filtered = current.filter((ex) => ex.id !== exercise.id);
    const next = [...filtered, exercise];

    this.customExercisesCache.set(scopeUserKey, next);

    const record: FavoritesCacheRecord = {
      bookmarkId: buildScopedBookmarkId(normalized, RECORD_KIND_CUSTOM_EXERCISE, exercise.id),
      userId: scopeUserKey,
      itemType: 'custom_video',
      itemId: exercise.id,
      title: exercise.name,
      subtitle: JSON.stringify(exercise),
      folderId: FOLDER_CUSTOM_EXERCISES,
      tags: exercise.tags ?? [],
      orderIndex: filtered.length,
      siloPartition: normalized.siloPartition,
      cachedAt: new Date().toISOString(),
    };

    await this.engine.set(STORE_FAVORITES_CACHE, record);
    dispatchScopedFavoritesEvent(normalized);
    return next;
  }

  /**
   * Elimina un esercizio personalizzato per ID all'interno dello scope `{ athleteId, siloPartition }`.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param exerciseId - ID dell'esercizio custom da eliminare
   * @returns Elenco aggiornato degli esercizi custom nello scope
   */
  public async deleteCustomExercise(
    scope: AthleteStorageScope | undefined,
    exerciseId: string
  ): Promise<Exercise[]> {
    const cleanId = exerciseId.trim();
    if (!cleanId) {
      return this.getCustomExercises(scope);
    }

    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);
    const current = await this.getCustomExercises(normalized);
    const next = current.filter((ex) => ex.id !== cleanId);

    this.customExercisesCache.set(scopeUserKey, next);

    await this.engine.delete(
      STORE_FAVORITES_CACHE,
      buildScopedBookmarkId(normalized, RECORD_KIND_CUSTOM_EXERCISE, cleanId)
    );
    dispatchScopedFavoritesEvent(normalized);
    return next;
  }

  /**
   * Legge un payload di stato/sessione generico scoped per `{ athleteId, siloPartition }`.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param key - Chiave logica dell'impostazione o stato (es. `t7_current_program`)
   * @returns Valore deserializzato oppure null se assente
   */
  public async getScopedValue<T>(
    scope: AthleteStorageScope | undefined,
    key: string
  ): Promise<T | null> {
    const cleanKey = key.trim();
    if (!cleanKey) {
      return null;
    }

    const normalized = normalizeAthleteScope(scope);
    const bookmarkId = buildScopedBookmarkId(normalized, RECORD_KIND_SCOPED_KV, cleanKey);
    const record = await this.engine.get(STORE_FAVORITES_CACHE, bookmarkId);

    if (!record || record.siloPartition !== normalized.siloPartition || typeof record.subtitle !== 'string') {
      return null;
    }

    try {
      const parsed = JSON.parse(record.subtitle) as T;
      this.kvCache.set(bookmarkId, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Salva un payload di stato/sessione generico scoped per `{ athleteId, siloPartition }`.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param key - Chiave logica dello stato
   * @param value - Valore serializzabile in JSON
   */
  public async setScopedValue<T>(
    scope: AthleteStorageScope | undefined,
    key: string,
    value: T
  ): Promise<void> {
    const cleanKey = key.trim();
    if (!cleanKey) {
      return;
    }

    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);
    const bookmarkId = buildScopedBookmarkId(normalized, RECORD_KIND_SCOPED_KV, cleanKey);

    this.kvCache.set(bookmarkId, value);

    const record: FavoritesCacheRecord = {
      bookmarkId,
      userId: scopeUserKey,
      itemType: 'program',
      itemId: cleanKey,
      title: cleanKey,
      subtitle: JSON.stringify(value),
      folderId: FOLDER_SCOPED_KV,
      tags: [],
      orderIndex: 0,
      siloPartition: normalized.siloPartition,
      cachedAt: new Date().toISOString(),
    };

    await this.engine.set(STORE_FAVORITES_CACHE, record);
  }

  /**
   * Rimuove una chiave di stato/sessione scoped da IndexedDB.
   *
   * @param scope - Scope `{ athleteId, siloPartition }`
   * @param key - Chiave logica da rimuovere
   */
  public async removeScopedValue(
    scope: AthleteStorageScope | undefined,
    key: string
  ): Promise<void> {
    const cleanKey = key.trim();
    if (!cleanKey) {
      return;
    }
    const normalized = normalizeAthleteScope(scope);
    const bookmarkId = buildScopedBookmarkId(normalized, RECORD_KIND_SCOPED_KV, cleanKey);
    this.kvCache.delete(bookmarkId);
    await this.engine.delete(STORE_FAVORITES_CACHE, bookmarkId);
  }

  /**
   * Esegue una migrazione una tantum e non distruttiva delle chiavi legacy localStorage
   * (`t7_favorites` e `t7_custom_exercises`) nello scope atleta/silo indicato su IndexedDB.
   * Non cancella ne modifica i dati originali in `window.localStorage` e usa un marker sentinella
   * persistente per evitare duplicazioni o sovrascritture successive tra atleti diversi.
   *
   * @param scope - Scope di destinazione `{ athleteId, siloPartition }` per la migrazione iniziale
   * @returns Riepilogo `LegacyMigrationResult` con contatori degli elementi migrati
   */
  public async migrateLegacyLocalStorage(
    scope?: AthleteStorageScope
  ): Promise<LegacyMigrationResult> {
    const sentinel = await this.engine.get(
      STORE_FAVORITES_CACHE,
      LEGACY_MIGRATION_SENTINEL_ID
    );
    if (sentinel !== null) {
      return {
        migrated: false,
        favoritesMigratedCount: 0,
        customExercisesMigratedCount: 0,
      };
    }

    const normalized = normalizeAthleteScope(scope);
    const legacyFavoriteCandidates = readLegacyLocalArray<unknown>(LEGACY_FAVORITES_STORAGE_KEY);
    const legacyFavorites = legacyFavoriteCandidates
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());

    const legacyCustomCandidates = readLegacyLocalArray<unknown>(LEGACY_CUSTOM_EXERCISES_STORAGE_KEY);
    const legacyCustomExercises = legacyCustomCandidates.filter(isValidExerciseRecord);

    let favoritesMigratedCount = 0;
    if (legacyFavorites.length > 0) {
      const existingFavorites = await this.getFavorites(normalized);
      const merged = [...existingFavorites];
      for (const favId of legacyFavorites) {
        if (!merged.includes(favId)) {
          merged.push(favId);
          favoritesMigratedCount += 1;
        }
      }
      if (favoritesMigratedCount > 0) {
        await this.setFavorites(normalized, merged);
      }
    }

    let customExercisesMigratedCount = 0;
    if (legacyCustomExercises.length > 0) {
      const existingCustom = await this.getCustomExercises(normalized);
      const existingIds = new Set(existingCustom.map((ex) => ex.id));
      for (const customEx of legacyCustomExercises) {
        if (!existingIds.has(customEx.id)) {
          await this.saveCustomExercise(normalized, customEx);
          existingIds.add(customEx.id);
          customExercisesMigratedCount += 1;
        }
      }
    }

    // Registra il completamento una tantum senza rimuovere le chiavi legacy da localStorage
    const sentinelRecord: FavoritesCacheRecord = {
      bookmarkId: LEGACY_MIGRATION_SENTINEL_ID,
      userId: buildScopeUserKey(normalized),
      itemType: 'source',
      itemId: LEGACY_MIGRATION_SENTINEL_ID,
      title: 'Legacy LocalStorage Migration Sentinel',
      subtitle: JSON.stringify({
        migratedAt: new Date().toISOString(),
        targetAthleteId: normalized.athleteId,
        targetSiloPartition: normalized.siloPartition,
        favoritesMigratedCount,
        customExercisesMigratedCount,
      }),
      folderId: FOLDER_MIGRATION,
      tags: [],
      orderIndex: 0,
      siloPartition: normalized.siloPartition,
      cachedAt: new Date().toISOString(),
    };
    await this.engine.set(STORE_FAVORITES_CACHE, sentinelRecord);

    return {
      migrated: true,
      favoritesMigratedCount,
      customExercisesMigratedCount,
    };
  }

  /**
   * Recupera gli appunti scientifici e le mappe concettuali dell'Area Studio per lo scope attivo
   * dallo store canonico `STORE_STUDY_NOTES` (singolo database IndexedDB `t7_workout_offline_db`).
   *
   * @param scope - Scope `{ athleteId, siloPartition }` del professionista/atleta attivo
   * @param sourceId - Identificativo opzionale dello studio per filtrare solo le note correlate
   * @returns Elenco di `StudyNoteRecord` ordinati per data di aggiornamento decrescente
   */
  public async getStudyNotes(
    scope?: AthleteStorageScope,
    sourceId?: string
  ): Promise<StudyNoteRecord[]> {
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);
    const normalizedSourceId = typeof sourceId === 'string' ? sourceId.trim() : '';

    const rawRecords =
      normalizedSourceId.length > 0
        ? await this.engine.getByIndex(STORE_STUDY_NOTES, INDEX_NOTES_SOURCE_ID, normalizedSourceId)
        : await this.engine.getAll(STORE_STUDY_NOTES);

    return rawRecords
      .filter(
        (rec) =>
          rec.userId === scopeUserKey &&
          rec.siloPartition === normalized.siloPartition
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /**
   * Salva o aggiorna un appunto dell'Area Studio nello store canonico `STORE_STUDY_NOTES`,
   * imponendo lo scope utente/partizione corrente per isolamento multi-tenant (ADR-02).
   *
   * @param scope - Scope `{ athleteId, siloPartition }` del professionista attivo
   * @param note - Record `StudyNoteRecord` da persistere offline
   * @returns Record salvato con campi di scope normalizzati
   */
  public async saveStudyNote(
    scope: AthleteStorageScope | undefined,
    note: StudyNoteRecord
  ): Promise<StudyNoteRecord> {
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);
    const nowIso = new Date().toISOString();
    const scopedNote: StudyNoteRecord = {
      ...note,
      userId: scopeUserKey,
      siloPartition: normalized.siloPartition,
      athleteId: note.athleteId ?? normalized.athleteId,
      createdAt: note.createdAt || nowIso,
      updatedAt: nowIso,
    };
    await this.engine.set(STORE_STUDY_NOTES, scopedNote);
    return scopedNote;
  }

  /**
   * Elimina un appunto dell'Area Studio verificando che appartenga allo scope attivo.
   *
   * @param scope - Scope `{ athleteId, siloPartition }` del professionista attivo
   * @param noteId - Identificativo univoco dell'appunto da rimuovere
   * @returns `true` se il record apparteneva allo scope ed è stato rimosso, `false` altrimenti
   */
  public async deleteStudyNote(
    scope: AthleteStorageScope | undefined,
    noteId: string
  ): Promise<boolean> {
    const normalizedId = noteId.trim();
    if (!normalizedId) {
      return false;
    }
    const normalized = normalizeAthleteScope(scope);
    const scopeUserKey = buildScopeUserKey(normalized);
    const existing = await this.engine.get(STORE_STUDY_NOTES, normalizedId);
    if (
      existing === null ||
      existing.userId !== scopeUserKey ||
      existing.siloPartition !== normalized.siloPartition
    ) {
      return false;
    }
    await this.engine.delete(STORE_STUDY_NOTES, normalizedId);
    return true;
  }

  /**
   * Pulisce integralmente cache in-memory, tutti i 4 store IndexedDB canonici, il database RAG ausiliario
   * (`t7_rag_db`) e le chiavi di sessione/prefisso in `localStorage` al logout o cambio utente,
   * emettendo FAVORITES_UPDATED_EVENT per azzerare i badge UI montati (F-02 / GDPR Art. 9).
   *
   * @returns Promise risolta al termine della pulizia
   */
  public async purgeSessionStorage(): Promise<void> {
    this.favoritesCache.clear();
    this.favoriteProgramsCache.clear();
    this.customExercisesCache.clear();
    this.kvCache.clear();
    await Promise.all([
      this.engine.clear(STORE_FAVORITES_CACHE),
      this.engine.clear(STORE_WORKOUT_SESSIONS),
      this.engine.clear(STORE_STUDY_NOTES),
      this.engine.clear(STORE_OFFLINE_QUEUE),
      deleteIndexedDbDatabaseSafe(RAG_INDEXEDDB_NAME),
    ]);
    if (typeof window !== TYPEOF_WINDOW && window.localStorage) {
      for (const key of SESSION_AND_LEGACY_LOCAL_KEYS) {
        try {
          window.localStorage.removeItem(key);
        } catch {
          // Ignora eventuali restrizioni di accesso a localStorage in contesti sandbox/privati
        }
      }
      try {
        const prefixedKeysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (
            key !== null &&
            SESSION_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
          ) {
            prefixedKeysToRemove.push(key);
          }
        }
        for (const key of prefixedKeysToRemove) {
          try {
            window.localStorage.removeItem(key);
          } catch {
            // Ignora eventuali restrizioni di accesso a localStorage su singola chiave
          }
        }
      } catch {
        // Ignora eventuali restrizioni di enumerazione localStorage in contesti sandbox/privati
      }
    }
    dispatchSessionPurgedFavoritesEvent();
  }
}

/**
 * Elimina in sicurezza un database IndexedDB ausiliario (es. `t7_rag_db`) senza bloccare il logout.
 * Protetta contro ambienti Node/SSR privi di `indexedDB` o rifiuti/blocchi del browser.
 *
 * @param dbName - Nome del database IndexedDB da eliminare
 * @returns Promise risolta al completamento o in caso di indisponibilità di IndexedDB
 */
function deleteIndexedDbDatabaseSafe(dbName: string): Promise<void> {
  if (typeof indexedDB === TYPEOF_WINDOW || typeof indexedDB.deleteDatabase !== 'function') {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(dbName);
      request.onsuccess = (): void => resolve();
      request.onerror = (): void => resolve();
      request.onblocked = (): void => resolve();
    } catch {
      resolve();
    }
  });
}

/** Istanza singleton del servizio di persistenza athlete-scoped */
export const athleteScopedStorage = new AthleteScopedStorageService();
