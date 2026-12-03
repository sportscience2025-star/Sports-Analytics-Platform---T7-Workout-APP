/**
 * src/hooks/useFavorites.ts
 * Custom Hook per la gestione reattiva degli Esercizi Preferiti e degli Esercizi Custom
 * isolati per `{ athleteId, siloPartition }` su IndexedDB (`athleteScopedStorage`).
 * Blocca salvataggio e visualizzazione di esercizi custom nel piano Tier 1 (`isTier1`).
 *
 * Conforme ad ADR-01, ADR-02, Regola 01 (zero any, zero emoji) e Regola 02 (costanti in MAIUSCOLO).
 */

import { useState, useEffect, useCallback, useContext, useMemo, useRef } from 'react';
import { AthleteContext } from '../context/AthleteContext';
import { TierContext } from '../context/TierContext';
import {
  athleteScopedStorage,
  AthleteScopedStorageService,
  DEFAULT_ATHLETE_ID,
  DEFAULT_SILO_PARTITION,
  FAVORITES_UPDATED_EVENT,
  normalizeAthleteScope,
  type ScopedFavoritesEventDetail,
} from '../services/storage/athlete-scoped-storage';
import type { Exercise } from '../types/exercise';
import type { DataSiloPartition } from '../types/tier';

// ============================================================================
// COSTANTI E CONTRATTI DELL'HOOK (REGOLA 02)
// ============================================================================

const EMPTY_EXERCISES: Exercise[] = [];
const TYPEOF_WINDOW = 'undefined';

export interface UseFavoritesOptions {
  /** Override opzionale dell'identificativo atleta per collaudi standalone. */
  readonly athleteId?: string | null;
  /** Override opzionale della partizione Silo per collaudi standalone. */
  readonly siloPartition?: DataSiloPartition;
  /** Override opzionale della modalita Tier 1 per bloccare esercizi custom nei test. */
  readonly isTier1Override?: boolean;
  /** Istanza alternativa di `AthleteScopedStorageService` per test isolati. */
  readonly storageService?: AthleteScopedStorageService;
}

export interface UseFavoritesReturn {
  favoriteIds: string[];
  favoritesCount: number;
  customExercises: Exercise[];
  canAddCustomExercise: boolean;
  athleteId: string;
  siloPartition: DataSiloPartition;
  isHydrated: boolean;
  isFavorite: (id: string) => boolean;
  toggleFavorite: (id: string) => void;
  addFavorite: (id: string) => void;
  removeFavorite: (id: string) => void;
  addCustomExercise: (exercise: Exercise) => void;
  deleteCustomExercise: (id: string) => void;
  getFavoriteExercises: (allCatalogExercises: Exercise[]) => Exercise[];
}

/**
 * Confronta due array di stringhe in ordine per evitare setState ridondanti.
 *
 * @param prev - Primo array di ID
 * @param next - Secondo array di ID
 * @returns true se gli array hanno lunghezza e elementi identici
 */
function areStringArraysEqual(prev: readonly string[], next: readonly string[]): boolean {
  if (prev.length !== next.length) {
    return false;
  }
  for (let i = 0; i < prev.length; i++) {
    if (prev[i] !== next[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Hook reattivo per interagire con i preferiti e gli esercizi custom dell'atleta attivo.
 * Isola rigorosamente i dati per `{ athleteId, siloPartition }` su IndexedDB e sincronizza
 * istantaneamente il badge `favoritesCount` della GlobalNavigationShell al cambio atleta.
 *
 * @param options - Override opzionali per test standalone o iniezione storage
 * @returns Stato preferiti, flag permessi custom e azioni CRUD athlete-scoped
 */
export function useFavorites(options: UseFavoritesOptions = {}): UseFavoritesReturn {
  const athleteContext = useContext(AthleteContext);
  const tierContext = useContext(TierContext);

  const storage = options.storageService ?? athleteScopedStorage;
  const isTier1 = options.isTier1Override ?? (tierContext ? tierContext.isTier1 : false);
  const canAddCustomExercise = !isTier1;

  const resolvedAthleteId =
    options.athleteId !== undefined
      ? options.athleteId
      : (athleteContext?.selectedAthlete?.id ?? DEFAULT_ATHLETE_ID);

  const resolvedSiloPartition: DataSiloPartition =
    options.siloPartition ?? (tierContext?.dataSilo ?? DEFAULT_SILO_PARTITION);

  const scope = useMemo(
    () =>
      normalizeAthleteScope({
        athleteId: resolvedAthleteId,
        siloPartition: resolvedSiloPartition,
      }),
    [resolvedAthleteId, resolvedSiloPartition]
  );

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    storage.getCachedFavorites(scope)
  );
  const [customExercises, setCustomExercises] = useState<Exercise[]>(() =>
    canAddCustomExercise ? storage.getCachedCustomExercises(scope) : EMPTY_EXERCISES
  );
  const [isHydrated, setIsHydrated] = useState<boolean>(false);

  const favoriteIdsRef = useRef<string[]>(favoriteIds);
  favoriteIdsRef.current = favoriteIds;

  const customExercisesRef = useRef<Exercise[]>(customExercises);
  customExercisesRef.current = customExercises;

  // Al cambio di atleta o Silo, carica subito la cache sincrona e idrata da IndexedDB
  useEffect(() => {
    let cancelled = false;

    const cachedFavorites = storage.getCachedFavorites(scope);
    favoriteIdsRef.current = cachedFavorites;
    setFavoriteIds(cachedFavorites);

    if (canAddCustomExercise) {
      const cachedCustom = storage.getCachedCustomExercises(scope);
      customExercisesRef.current = cachedCustom;
      setCustomExercises(cachedCustom);
    } else {
      customExercisesRef.current = EMPTY_EXERCISES;
      setCustomExercises(EMPTY_EXERCISES);
    }

    setIsHydrated(false);

    const hydrate = async (): Promise<void> => {
      try {
        await storage.migrateLegacyLocalStorage(scope);
        const [storedFavorites, storedCustom] = await Promise.all([
          storage.getFavorites(scope),
          canAddCustomExercise ? storage.getCustomExercises(scope) : Promise.resolve(EMPTY_EXERCISES),
        ]);

        if (cancelled) {
          return;
        }

        favoriteIdsRef.current = storedFavorites;
        setFavoriteIds((prev) =>
          areStringArraysEqual(prev, storedFavorites) ? prev : storedFavorites
        );

        const nextCustom = canAddCustomExercise ? storedCustom : EMPTY_EXERCISES;
        customExercisesRef.current = nextCustom;
        setCustomExercises(nextCustom);
      } finally {
        if (!cancelled) {
          setIsHydrated(true);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [storage, scope, canAddCustomExercise]);

  // Sincronizza in tempo reale i consumer nello stesso tab quando cambia lo scope attivo
  useEffect(() => {
    if (typeof window === TYPEOF_WINDOW) {
      return;
    }

    const handleScopedUpdate = (event: Event): void => {
      const customEvent = event as CustomEvent<ScopedFavoritesEventDetail | undefined>;
      const detail = customEvent.detail;
      if (
        detail &&
        (detail.athleteId !== scope.athleteId || detail.siloPartition !== scope.siloPartition)
      ) {
        return;
      }

      const latestFavs = storage.getCachedFavorites(scope);
      favoriteIdsRef.current = latestFavs;
      setFavoriteIds((prev) => (areStringArraysEqual(prev, latestFavs) ? prev : latestFavs));

      if (canAddCustomExercise) {
        const latestCustom = storage.getCachedCustomExercises(scope);
        customExercisesRef.current = latestCustom;
        setCustomExercises(latestCustom);
      } else {
        customExercisesRef.current = EMPTY_EXERCISES;
        setCustomExercises(EMPTY_EXERCISES);
      }
    };

    window.addEventListener(FAVORITES_UPDATED_EVENT, handleScopedUpdate);
    return () => {
      window.removeEventListener(FAVORITES_UPDATED_EVENT, handleScopedUpdate);
    };
  }, [storage, scope, canAddCustomExercise]);

  /**
   * Verifica se un determinato ID esercizio appartiene ai preferiti dell'atleta attivo.
   *
   * @param id - Identificativo dell'esercizio
   * @returns true se presente nella lista preferiti corrente
   */
  const isFavorite = useCallback(
    (id: string): boolean => {
      if (!id) {
        return false;
      }
      return favoriteIds.includes(id);
    },
    [favoriteIds]
  );

  /**
   * Alterna lo stato di preferito per l'esercizio indicato nello scope attivo.
   *
   * @param id - Identificativo dell'esercizio da aggiungere o rimuovere
   */
  const toggleFavorite = useCallback(
    (id: string): void => {
      const cleanId = id ? id.trim() : '';
      if (!cleanId) {
        return;
      }
      const prev = favoriteIdsRef.current;
      const next = prev.includes(cleanId)
        ? prev.filter((item) => item !== cleanId)
        : [...prev, cleanId];

      favoriteIdsRef.current = next;
      setFavoriteIds(next);
      void storage.setFavorites(scope, next);
    },
    [storage, scope]
  );

  /**
   * Aggiunge un esercizio ai preferiti dello scope attivo se non gia presente.
   *
   * @param id - Identificativo dell'esercizio
   */
  const addFavorite = useCallback(
    (id: string): void => {
      const cleanId = id ? id.trim() : '';
      if (!cleanId) {
        return;
      }
      const prev = favoriteIdsRef.current;
      if (prev.includes(cleanId)) {
        return;
      }
      const next = [...prev, cleanId];
      favoriteIdsRef.current = next;
      setFavoriteIds(next);
      void storage.setFavorites(scope, next);
    },
    [storage, scope]
  );

  /**
   * Rimuove un esercizio dai preferiti dello scope attivo.
   *
   * @param id - Identificativo dell'esercizio
   */
  const removeFavorite = useCallback(
    (id: string): void => {
      const cleanId = id ? id.trim() : '';
      if (!cleanId) {
        return;
      }
      const prev = favoriteIdsRef.current;
      if (!prev.includes(cleanId)) {
        return;
      }
      const next = prev.filter((item) => item !== cleanId);
      favoriteIdsRef.current = next;
      setFavoriteIds(next);
      void storage.setFavorites(scope, next);
    },
    [storage, scope]
  );

  /**
   * Aggiunge un esercizio personalizzato nello scope attivo (bloccato in Tier 1).
   *
   * @param exercise - Oggetto Exercise personalizzato
   */
  const addCustomExercise = useCallback(
    (exercise: Exercise): void => {
      if (!canAddCustomExercise || !exercise || !exercise.id) {
        return;
      }
      const prev = customExercisesRef.current;
      const filtered = prev.filter((ex) => ex.id !== exercise.id);
      const next = [...filtered, exercise];
      customExercisesRef.current = next;
      setCustomExercises(next);
      void storage.saveCustomExercise(scope, exercise);
    },
    [canAddCustomExercise, storage, scope]
  );

  /**
   * Elimina un esercizio personalizzato per ID nello scope attivo (bloccato in Tier 1).
   *
   * @param id - Identificativo dell'esercizio custom da rimuovere
   */
  const deleteCustomExercise = useCallback(
    (id: string): void => {
      const cleanId = id ? id.trim() : '';
      if (!canAddCustomExercise || !cleanId) {
        return;
      }
      const prev = customExercisesRef.current;
      const next = prev.filter((ex) => ex.id !== cleanId);
      customExercisesRef.current = next;
      setCustomExercises(next);
      void storage.deleteCustomExercise(scope, cleanId);
    },
    [canAddCustomExercise, storage, scope]
  );

  /**
   * Restituisce l'elenco completo degli oggetti Exercise preferiti,
   * combinando il catalogo di sistema e gli esercizi custom autorizzati dal Tier.
   *
   * @param allCatalogExercises - Elenco esercizi del catalogo di sistema
   * @returns Elenco deduplicato degli esercizi preferiti dello scope attivo
   */
  const getFavoriteExercises = useCallback(
    (allCatalogExercises: Exercise[]): Exercise[] => {
      const effectiveCustom = canAddCustomExercise ? customExercises : EMPTY_EXERCISES;
      const merged = [...allCatalogExercises, ...effectiveCustom];
      const favMap = new Map<string, Exercise>();
      for (const ex of merged) {
        if (favoriteIds.includes(ex.id)) {
          favMap.set(ex.id, ex);
        }
      }
      return Array.from(favMap.values());
    },
    [favoriteIds, customExercises, canAddCustomExercise]
  );

  return {
    favoriteIds,
    favoritesCount: favoriteIds.length,
    customExercises: canAddCustomExercise ? customExercises : EMPTY_EXERCISES,
    canAddCustomExercise,
    athleteId: scope.athleteId,
    siloPartition: scope.siloPartition,
    isHydrated,
    isFavorite,
    toggleFavorite,
    addFavorite,
    removeFavorite,
    addCustomExercise,
    deleteCustomExercise,
    getFavoriteExercises,
  };
}
