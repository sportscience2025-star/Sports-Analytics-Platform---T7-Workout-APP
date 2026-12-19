/**
 * src/logic/data-persistence.ts
 * Gestore della Persistenza, Backup e Ripristino dei Dati dell'Applicazione
 * con isolamento per `{ athleteId, siloPartition }` su IndexedDB (`athleteScopedStorage`)
 * e compatibilita sicura per SSR/browser sandbox.
 *
 * Rispetta ADR-02 (Silos Stagni), Regola 01 (Zero emoji, TypeScript strict)
 * e Regola 02 (Costanti in MAIUSCOLO, JSDoc completo).
 */

import type { Exercise } from '../types/exercise';
import type { DataSiloPartition } from '../types/tier';
import {
  athleteScopedStorage,
  normalizeAthleteScope,
  type AthleteStorageScope,
} from '../services/storage/athlete-scoped-storage';
import { readStorageSafe, removeStorageSafe, writeStorageSafe } from '../utils/storage-safe';

// ============================================================================
// COSTANTI STORAGE SCOPED E FORMATO BACKUP (REGOLA 02)
// ============================================================================

export const SNAPSHOT_VERSION = '2.0.0';
const SCOPE_KEY_SEPARATOR = ':';
const FILE_DATE_SLICE_LENGTH = 19;
const OBJECT_URL_REVOKE_DELAY_MS = 1000;

export const STORAGE_KEYS = {
  CURRENT_PROGRAM: 't7_current_program',
  PROG_PARAMS: 't7_prog_params',
  TEMP_PATHOLOGIES: 't7_temp_pathologies',
  FAVORITES: 't7_favorites',
  CUSTOM_EXERCISES: 't7_custom_exercises',
  LAST_EXPORT: 't7_last_export',
} as const;

export interface BackupScopeOptions extends AthleteStorageScope {
  /** Se false blocca esportazione/ripristino di esercizi custom (Tier 1). */
  readonly allowCustomExercises?: boolean;
}

export interface AppBackupSnapshot {
  version: string;
  exportedAt: string;
  scope?: {
    athleteId: string;
    siloPartition: DataSiloPartition;
  };
  data: {
    t7_current_program: unknown;
    t7_prog_params: unknown;
    t7_temp_pathologies: unknown;
    t7_favorites: unknown;
    t7_custom_exercises: unknown;
    t7_last_export: string | null;
  };
}

/**
 * Costruisce una chiave localStorage scoped per `{ athleteId, siloPartition }`.
 *
 * @param baseKey - Chiave canonica di base (`STORAGE_KEYS.*`)
 * @param scope - Scope atleta/silo opzionale
 * @returns Chiave isolata `baseKey:siloPartition:athleteId`
 */
export function buildScopedStorageKey(
  baseKey: string,
  scope?: AthleteStorageScope
): string {
  const normalized = normalizeAthleteScope(scope);
  return `${baseKey}${SCOPE_KEY_SEPARATOR}${normalized.siloPartition}${SCOPE_KEY_SEPARATOR}${normalized.athleteId}`;
}

/**
 * Legge e deserializza in sicurezza un valore JSON da una chiave localStorage scoped (con fallback legacy).
 *
 * @param baseKey - Chiave canonica di base
 * @param scope - Scope atleta/silo opzionale
 * @returns Payload deserializzato oppure null
 */
function readScopedKeySafe(baseKey: string, scope?: AthleteStorageScope): unknown {
  const scopedKey = buildScopedStorageKey(baseKey, scope);
  const raw = readStorageSafe(scopedKey) ?? (!scope ? readStorageSafe(baseKey) : null);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

/**
 * Scrive o rimuove in sicurezza un valore nello storage browser per chiave scoped.
 *
 * @param key - Chiave target
 * @param value - Valore da serializzare o null/undefined per rimozione
 */
function writeKeyValueSafe(key: string, value: unknown): void {
  if (value === null || value === undefined) {
    removeStorageSafe(key);
    return;
  }
  if (typeof value === 'string') {
    writeStorageSafe(key, value);
    return;
  }
  writeStorageSafe(key, JSON.stringify(value));
}

/**
 * Raccoglie i dati correnti scoped (preferendo la cache IndexedDB athlete-scoped)
 * e crea uno snapshot di backup strutturato e tipizzato.
 *
 * @param scope - Scope atleta/silo e permessi opzionali
 * @returns Snapshot applicativo tipizzato
 */
export function createBackupSnapshot(scope?: BackupScopeOptions): AppBackupSnapshot {
  const normalized = normalizeAthleteScope(scope);
  const allowCustom = scope?.allowCustomExercises !== false;

  const cachedFavorites = athleteScopedStorage.getCachedFavorites(normalized);
  const cachedCustom = allowCustom
    ? athleteScopedStorage.getCachedCustomExercises(normalized)
    : [];

  const fallbackFavorites = readScopedKeySafe(STORAGE_KEYS.FAVORITES, scope);
  const fallbackCustom = allowCustom
    ? readScopedKeySafe(STORAGE_KEYS.CUSTOM_EXERCISES, scope)
    : [];

  return {
    version: SNAPSHOT_VERSION,
    exportedAt: new Date().toISOString(),
    scope: {
      athleteId: normalized.athleteId,
      siloPartition: normalized.siloPartition,
    },
    data: {
      t7_current_program: readScopedKeySafe(STORAGE_KEYS.CURRENT_PROGRAM, scope),
      t7_prog_params: readScopedKeySafe(STORAGE_KEYS.PROG_PARAMS, scope),
      t7_temp_pathologies: readScopedKeySafe(STORAGE_KEYS.TEMP_PATHOLOGIES, scope),
      t7_favorites: cachedFavorites.length > 0 ? cachedFavorites : fallbackFavorites,
      t7_custom_exercises: allowCustom
        ? (cachedCustom.length > 0 ? cachedCustom : fallbackCustom)
        : [],
      t7_last_export: readStorageSafe(buildScopedStorageKey(STORAGE_KEYS.LAST_EXPORT, scope)),
    },
  };
}

/**
 * Raccoglie in modo asincrono tutti i dati athlete-scoped direttamente da IndexedDB
 * per generare uno snapshot completo e coerente cross-tab/offline.
 *
 * @param scope - Scope atleta/silo e permessi opzionali
 * @returns Promise risolta con `AppBackupSnapshot`
 */
export async function createScopedBackupSnapshot(
  scope?: BackupScopeOptions
): Promise<AppBackupSnapshot> {
  const normalized = normalizeAthleteScope(scope);
  const allowCustom = scope?.allowCustomExercises !== false;

  const [program, progParams, tempPathologies, favorites, customExercises] = await Promise.all([
    athleteScopedStorage.getScopedValue(normalized, STORAGE_KEYS.CURRENT_PROGRAM),
    athleteScopedStorage.getScopedValue(normalized, STORAGE_KEYS.PROG_PARAMS),
    athleteScopedStorage.getScopedValue(normalized, STORAGE_KEYS.TEMP_PATHOLOGIES),
    athleteScopedStorage.getFavorites(normalized),
    allowCustom ? athleteScopedStorage.getCustomExercises(normalized) : Promise.resolve([]),
  ]);

  return {
    version: SNAPSHOT_VERSION,
    exportedAt: new Date().toISOString(),
    scope: {
      athleteId: normalized.athleteId,
      siloPartition: normalized.siloPartition,
    },
    data: {
      t7_current_program: program ?? readScopedKeySafe(STORAGE_KEYS.CURRENT_PROGRAM, scope),
      t7_prog_params: progParams ?? readScopedKeySafe(STORAGE_KEYS.PROG_PARAMS, scope),
      t7_temp_pathologies: tempPathologies ?? readScopedKeySafe(STORAGE_KEYS.TEMP_PATHOLOGIES, scope),
      t7_favorites: favorites,
      t7_custom_exercises: customExercises,
      t7_last_export: readStorageSafe(buildScopedStorageKey(STORAGE_KEYS.LAST_EXPORT, scope)),
    },
  };
}

/**
 * Avvia il download del file JSON di backup scoped con marcatura oraria ISO.
 *
 * @param scope - Scope atleta/silo e permessi opzionali
 */
export function downloadBackupFile(scope?: BackupScopeOptions): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const normalized = normalizeAthleteScope(scope);
  const snapshot = createBackupSnapshot(scope);
  const jsonStr = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, FILE_DATE_SLICE_LENGTH);
  const fileName = `t7_backup_${normalized.athleteId}_${timestamp}.json`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, OBJECT_URL_REVOKE_DELAY_MS);

  writeStorageSafe(
    buildScopedStorageKey(STORAGE_KEYS.LAST_EXPORT, scope),
    new Date().toISOString()
  );
}

/**
 * Ripristina i dati da uno snapshot di backup isolandoli per `{ athleteId, siloPartition }`
 * su IndexedDB (`athleteScopedStorage`) e sulle chiavi browser scoped.
 *
 * @param snapshot - Oggetto di backup caricato
 * @param scope - Scope atleta/silo e flag permessi opzionali
 * @returns Esito booleano dell'operazione di validazione e avvio ripristino
 */
export function restoreFromSnapshot(
  snapshot: AppBackupSnapshot,
  scope?: BackupScopeOptions
): boolean {
  if (!snapshot || !snapshot.data) {
    return false;
  }

  const normalized = normalizeAthleteScope(scope ?? snapshot.scope);
  const allowCustom = scope?.allowCustomExercises !== false;
  const { data } = snapshot;

  if ('t7_current_program' in data) {
    const progKey = buildScopedStorageKey(STORAGE_KEYS.CURRENT_PROGRAM, normalized);
    writeKeyValueSafe(progKey, data.t7_current_program);
    if (data.t7_current_program !== null && data.t7_current_program !== undefined) {
      void athleteScopedStorage.setScopedValue(
        normalized,
        STORAGE_KEYS.CURRENT_PROGRAM,
        data.t7_current_program
      );
    } else {
      void athleteScopedStorage.removeScopedValue(normalized, STORAGE_KEYS.CURRENT_PROGRAM);
    }
  }

  if ('t7_prog_params' in data) {
    const paramsKey = buildScopedStorageKey(STORAGE_KEYS.PROG_PARAMS, normalized);
    writeKeyValueSafe(paramsKey, data.t7_prog_params);
    if (data.t7_prog_params !== null && data.t7_prog_params !== undefined) {
      void athleteScopedStorage.setScopedValue(
        normalized,
        STORAGE_KEYS.PROG_PARAMS,
        data.t7_prog_params
      );
    }
  }

  if ('t7_temp_pathologies' in data) {
    const pathKey = buildScopedStorageKey(STORAGE_KEYS.TEMP_PATHOLOGIES, normalized);
    writeKeyValueSafe(pathKey, data.t7_temp_pathologies);
    if (data.t7_temp_pathologies !== null && data.t7_temp_pathologies !== undefined) {
      void athleteScopedStorage.setScopedValue(
        normalized,
        STORAGE_KEYS.TEMP_PATHOLOGIES,
        data.t7_temp_pathologies
      );
    }
  }

  if ('t7_favorites' in data && Array.isArray(data.t7_favorites)) {
    const validIds = data.t7_favorites.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0
    );
    writeKeyValueSafe(buildScopedStorageKey(STORAGE_KEYS.FAVORITES, normalized), validIds);
    void athleteScopedStorage.setFavorites(normalized, validIds);
  }

  if (allowCustom && 't7_custom_exercises' in data && Array.isArray(data.t7_custom_exercises)) {
    const validExercises = data.t7_custom_exercises.filter(
      (ex): ex is Exercise =>
        Boolean(ex) &&
        typeof ex === 'object' &&
        typeof (ex as Partial<Exercise>).id === 'string' &&
        typeof (ex as Partial<Exercise>).name === 'string'
    );
    writeKeyValueSafe(
      buildScopedStorageKey(STORAGE_KEYS.CUSTOM_EXERCISES, normalized),
      validExercises
    );
    for (const ex of validExercises) {
      void athleteScopedStorage.saveCustomExercise(normalized, ex);
    }
  }

  writeStorageSafe(
    buildScopedStorageKey(STORAGE_KEYS.LAST_EXPORT, normalized),
    new Date().toISOString()
  );
  return true;
}

/**
 * Legge un file JSON caricato dall'utente e ne applica il ripristino athlete-scoped.
 *
 * @param file - File JSON di backup selezionato
 * @param scope - Scope atleta/silo e flag permessi opzionali
 * @returns Promessa che risolve con true se il ripristino ha avuto successo
 */
export function restoreFromFile(
  file: File,
  scope?: BackupScopeOptions
): Promise<boolean> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = String(e.target?.result ?? '');
        const parsed = JSON.parse(text) as AppBackupSnapshot;
        const ok = restoreFromSnapshot(parsed, scope);
        resolve(ok);
      } catch {
        resolve(false);
      }
    };
    reader.onerror = () => resolve(false);
    reader.readAsText(file);
  });
}
