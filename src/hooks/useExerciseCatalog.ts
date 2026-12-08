/**
 * src/hooks/useExerciseCatalog.ts
 * Custom Hook per la consultazione e il filtraggio del Catalogo Esercizi Scientifico.
 * Isola tutta la logica di ricerca, multi-filtro e paginazione dai componenti visivi (Regola R3).
 * Zero any: interfacce rigorose tipizzate da src/types/exercise.ts.
 */

import { useState, useMemo, useCallback, useEffect } from 'react';
import { Exercise, ExerciseLevel, ExerciseQuality } from '../types/exercise';
import {
  getAllExercises,
  getMuscleGroups,
  getQualities,
  getLevels,
} from '../data/exercises/index';

export const SEARCH_DEBOUNCE_MS = 250;
export const DRACO_DECODER_PATH = '/draco/';
export const MODEL_ASSET_BASE_URL = '/models/exercises';
export const MAX_MODEL_LRU_CACHE_ENTRIES = 24;
export const EXPECTED_CERTIFIED_EXERCISE_COUNT = 328;

const EXERCISE_ID_SANITIZE_PATTERN = /[^a-z0-9_-]/g;

/**
 * Descrittore dell'asset 3D compresso Draco risolto a runtime (mai in precache SW).
 */
export interface ExerciseModelAssetDescriptor {
  readonly exerciseId: string;
  readonly glbUrl: string;
  readonly dracoDecoderPath: string;
  readonly fallbackSvgAvailable: true;
  readonly cachePolicy: 'runtime-lru-only';
  readonly cachedAtMs: number;
}

/**
 * Cache LRU in memoria a dimensione limitata per i descrittori 3D GLB/Draco.
 * Evita la crescita incontrollata della memoria durante la navigazione nel catalogo.
 */
export class ExerciseModelLruCache {
  private readonly entries = new Map<string, ExerciseModelAssetDescriptor>();
  private readonly maxEntries: number;

  /**
   * Crea una cache LRU per asset 3D con limite massimo di voci.
   * @param maxEntries - Numero massimo di descrittori mantenuti in memoria
   */
  constructor(maxEntries: number = MAX_MODEL_LRU_CACHE_ENTRIES) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  /**
   * Recupera un descrittore dalla cache aggiornandone la posizione come usato di recente.
   * @param exerciseId - Identificativo univoco dell'esercizio
   * @returns Descrittore trovato oppure undefined
   */
  get(exerciseId: string): ExerciseModelAssetDescriptor | undefined {
    const existing = this.entries.get(exerciseId);
    if (!existing) {
      return undefined;
    }
    // Reinserimento per aggiornare l'ordine LRU (piu recente in coda alla Map)
    this.entries.delete(exerciseId);
    this.entries.set(exerciseId, existing);
    return existing;
  }

  /**
   * Inserisce o aggiorna un descrittore nella cache rimuovendo la voce piu vecchia se piena.
   * @param descriptor - Descrittore dell'asset 3D da memorizzare
   */
  set(descriptor: ExerciseModelAssetDescriptor): void {
    if (this.entries.has(descriptor.exerciseId)) {
      this.entries.delete(descriptor.exerciseId);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(descriptor.exerciseId, descriptor);
  }

  /**
   * Verifica se un esercizio e presente nella cache runtime LRU.
   * @param exerciseId - Identificativo dell'esercizio
   * @returns true se presente in cache
   */
  has(exerciseId: string): boolean {
    return this.entries.has(exerciseId);
  }

  /**
   * Restituisce il numero corrente di descrittori memorizzati in cache.
   * @returns Dimensione attuale della cache LRU
   */
  size(): number {
    return this.entries.size;
  }

  /**
   * Svuota completamente la cache LRU dei modelli 3D.
   */
  clear(): void {
    this.entries.clear();
  }
}

export const exerciseModelLruCache = new ExerciseModelLruCache(MAX_MODEL_LRU_CACHE_ENTRIES);

/**
 * Risolve il descrittore del modello GLB/Draco self-hosted per un esercizio
 * utilizzando la cache LRU runtime ed escludendo il precache del Service Worker.
 *
 * @param exerciseId - ID dell'esercizio dal catalogo certificato
 * @param cache - Istanza LRU opzionale (default: singleton di modulo)
 * @returns Descrittore completo del modello con decoder /draco/ e fallback SVG 2D
 */
export function resolveExerciseModelAsset(
  exerciseId: string,
  cache: ExerciseModelLruCache = exerciseModelLruCache
): ExerciseModelAssetDescriptor {
  const safeId = exerciseId.trim().toLowerCase().replace(EXERCISE_ID_SANITIZE_PATTERN, '_');
  const cached = cache.get(safeId);
  if (cached) {
    return cached;
  }

  const descriptor: ExerciseModelAssetDescriptor = {
    exerciseId: safeId,
    glbUrl: `${MODEL_ASSET_BASE_URL}/${safeId}.glb`,
    dracoDecoderPath: DRACO_DECODER_PATH,
    fallbackSvgAvailable: true,
    cachePolicy: 'runtime-lru-only',
    cachedAtMs: Date.now(),
  };
  cache.set(descriptor);
  return descriptor;
}

export interface UseExerciseCatalogOptions {
  initialPageSize?: number;
  initialMuscle?: string;
  initialQuality?: string;
  initialLevel?: string;
  initialEquipment?: string;
}

export interface UseExerciseCatalogReturn {
  searchQuery: string;
  debouncedSearchQuery: string;
  setSearchQuery: (query: string) => void;
  selectedMuscle: string;
  setSelectedMuscle: (muscle: string) => void;
  selectedQuality: string;
  setSelectedQuality: (quality: string) => void;
  selectedLevel: string;
  setSelectedLevel: (level: string) => void;
  selectedEquipment: string;
  setSelectedEquipment: (equipment: string) => void;
  page: number;
  setPage: (page: number) => void;
  pageSize: number;
  setPageSize: (size: number) => void;
  filteredExercises: Exercise[];
  paginatedExercises: Exercise[];
  totalCount: number;
  totalPages: number;
  muscles: string[];
  qualities: ExerciseQuality[];
  levels: ExerciseLevel[];
  equipments: string[];
  resetFilters: () => void;
  resolveModelAsset: (exerciseId: string) => ExerciseModelAssetDescriptor;
}

const CANONICAL_EQUIPMENTS = [
  'Tutta',
  'Bilanciere',
  'Manubri',
  'Corpo Libero',
  'Macchine',
  'Cavi',
];

/**
 * Verifica se un esercizio soddisfa il filtro muscolare selezionato.
 * Supporta gruppi canonici (es. 'Pettorali', 'Quadricipiti', 'Glutei', 'Dorsali')
 * e singoli capi/distretti specifici (es. 'Capo Sternocostale', 'Gran Dorsale').
 *
 * @param exercise - Esercizio da valutare
 * @param selectedMuscle - Filtro muscolare selezionato
 * @returns true se l'esercizio corrisponde al filtro
 */
export function matchExerciseMuscle(exercise: Exercise, selectedMuscle: string): boolean {
  if (!selectedMuscle || selectedMuscle === 'Tutti') {
    return true;
  }

  const target = selectedMuscle.trim().toLowerCase();
  const primary = (exercise.primaryMuscle || '').toLowerCase();
  const allMuscles = [primary, ...(exercise.muscles || []).map((m) => m.toLowerCase())];

  // 1. Gruppo Pettorali
  if (target === 'pettorali' || target === 'petto') {
    return allMuscles.some((m) => m.includes('petto') || m.includes('pettoral'));
  }
  if (target.includes('clavicolar')) {
    return allMuscles.some((m) => m.includes('clavicolar'));
  }
  if (target.includes('sternocostal')) {
    return allMuscles.some((m) => m.includes('sternocostal'));
  }
  if (target.includes('pettorale minore')) {
    return allMuscles.some((m) => m.includes('minore') && m.includes('pettor'));
  }

  // 2. Gruppo Dorsali & Schiena
  if (target === 'dorsali' || target === 'dorsali & schiena' || target === 'schiena') {
    return allMuscles.some((m) =>
      ['dorsal', 'schiena', 'erettor', 'trapezio', 'romboid', 'sottospinat', 'rotondo'].some((k) =>
        m.includes(k)
      )
    );
  }
  if (target.includes('gran dorsale')) {
    return allMuscles.some((m) => m.includes('gran dorsale'));
  }
  if (target.includes('erettor')) {
    return allMuscles.some((m) => m.includes('erettor'));
  }
  if (target.includes('grande rotondo')) {
    return allMuscles.some((m) => m.includes('grande rotondo'));
  }
  if (target.includes('romboid')) {
    return allMuscles.some((m) => m.includes('romboid'));
  }
  if (target.includes('trapezio')) {
    return allMuscles.some((m) => m.includes('trapezio'));
  }
  if (target.includes('sottospinat')) {
    return allMuscles.some((m) => m.includes('sottospinat'));
  }

  // 3. Gruppo Spalle & Cingolo Scapolare
  if (target === 'spalle & cingolo scapolare' || target === 'deltoidi' || target === 'spalle') {
    return allMuscles.some((m) => m.includes('deltoid') || m.includes('spall') || m.includes('cuffia'));
  }
  if (target.includes('anteriore') && (target.includes('deltoid') || target.includes('spall'))) {
    return allMuscles.some((m) => m.includes('deltoide anteriore'));
  }
  if (target.includes('laterale') && (target.includes('deltoid') || target.includes('spall'))) {
    return allMuscles.some((m) => m.includes('deltoide laterale'));
  }
  if (target.includes('posteriore') && (target.includes('deltoid') || target.includes('spall'))) {
    return allMuscles.some((m) => m.includes('deltoide posteriore'));
  }
  if (target.includes('cuffia') || target.includes('rotator')) {
    return allMuscles.some((m) => m.includes('cuffia') || m.includes('rotator'));
  }

  // 4. Gruppo Arti Inferiori
  if (target === 'arti inferiori' || target === 'gambe') {
    return allMuscles.some((m) =>
      [
        'quadricipit',
        'vasto',
        'retto femorale',
        'ischiocrur',
        'femorale',
        'glute',
        'polpacc',
        'gastrocnemi',
        'soleo',
        'adduttor',
        'abduttor',
      ].some((k) => m.includes(k))
    );
  }
  if (target === 'quadricipiti' || target === 'quadricipite') {
    return allMuscles.some((m) =>
      m.includes('quadricipit') || m.includes('vasto') || m.includes('retto femorale')
    );
  }
  if (target === 'ischiocrurali' || target === 'femorali') {
    return allMuscles.some((m) => m.includes('ischiocrur') || m.includes('femorale'));
  }
  if (target === 'glutei' || target === 'gluteo') {
    return allMuscles.some((m) => m.includes('glute'));
  }
  if (target.includes('grande gluteo')) {
    return allMuscles.some((m) => m.includes('grande gluteo'));
  }
  if (target.includes('medio gluteo')) {
    return allMuscles.some((m) => m.includes('medio gluteo') || m.includes('gluteo medio'));
  }
  if (target === 'polpacci' || target === 'polpaccio') {
    return allMuscles.some((m) =>
      m.includes('polpacc') || m.includes('gastrocnemi') || m.includes('soleo') || m.includes('tibiale')
    );
  }
  if (target.includes('gastrocnemi')) {
    return allMuscles.some((m) => m.includes('gastrocnemi'));
  }
  if (target.includes('soleo')) {
    return allMuscles.some((m) => m.includes('soleo'));
  }
  if (target.includes('adduttor')) {
    return allMuscles.some((m) => m.includes('adduttor'));
  }
  if (target.includes('abduttor')) {
    return allMuscles.some((m) => m.includes('abduttor'));
  }

  // 5. Gruppo Braccia
  if (target === 'braccia') {
    return allMuscles.some((m) =>
      ['bicipit', 'tricipit', 'brachial', 'brachioradial', 'avambracc'].some((k) => m.includes(k))
    );
  }
  if (target === 'bicipiti' || target === 'bicipite' || target.includes('bicipite')) {
    if (target.includes('capo lungo')) {
      return allMuscles.some((m) => m.includes('bicipit') && m.includes('lungo'));
    }
    if (target.includes('capo breve')) {
      return allMuscles.some((m) => m.includes('bicipit') && m.includes('breve'));
    }
    return allMuscles.some((m) => m.includes('bicipit'));
  }
  if (target === 'tricipiti' || target === 'tricipite' || target.includes('tricipite')) {
    if (target.includes('capo lungo')) {
      return allMuscles.some((m) => m.includes('tricipit') && m.includes('lungo'));
    }
    if (target.includes('capo laterale')) {
      return allMuscles.some((m) => m.includes('tricipit') && m.includes('laterale'));
    }
    return allMuscles.some((m) => m.includes('tricipit'));
  }
  if (target.includes('brachial') || target.includes('brachioradial')) {
    return allMuscles.some((m) => m.includes('brachial') || m.includes('brachioradial'));
  }
  if (target.includes('avambracc') || target.includes('polso')) {
    return allMuscles.some((m) => m.includes('avambracc') || m.includes('polso') || m.includes('brachioradial'));
  }

  // 6. Gruppo Core & Tronco
  if (target === 'core & tronco' || target === 'core' || target === 'tronco') {
    return allMuscles.some((m) =>
      ['core', 'addom', 'obliqu', 'trasvers', 'lombar'].some((k) => m.includes(k))
    );
  }
  if (target.includes('retto addominale') || target.includes('retto dell')) {
    return allMuscles.some((m) => m.includes('retto dell') || m.includes('retto addominale'));
  }
  if (target.includes('obliqu')) {
    return allMuscles.some((m) => m.includes('obliqu'));
  }
  if (target.includes('trasvers')) {
    return allMuscles.some((m) => m.includes('trasvers') || m.includes('traverso'));
  }
  if (target.includes('lombar')) {
    return allMuscles.some((m) => m.includes('lombar') || m.includes('erettor'));
  }

  // Fallback: confronto per sottostringa
  return allMuscles.some((m) => m.includes(target) || target.includes(m));
}

export function useExerciseCatalog(
  options: UseExerciseCatalogOptions = {}
): UseExerciseCatalogReturn {
  const [searchQuery, setSearchQueryState] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');
  const [selectedMuscle, setSelectedMuscleState] = useState<string>(
    options.initialMuscle ?? 'Tutti'
  );
  const [selectedQuality, setSelectedQualityState] = useState<string>(
    options.initialQuality ?? 'Tutte'
  );
  const [selectedLevel, setSelectedLevelState] = useState<string>(
    options.initialLevel ?? 'Tutti'
  );
  const [selectedEquipment, setSelectedEquipmentState] = useState<string>(
    options.initialEquipment ?? 'Tutta'
  );
  const [page, setPageState] = useState<number>(1);
  const [pageSize, setPageSizeState] = useState<number>(options.initialPageSize ?? 12);

  const allExercises = useMemo<Exercise[]>(() => getAllExercises(), []);
  const muscles = useMemo<string[]>(() => ['Tutti', ...getMuscleGroups()], []);
  const qualities = useMemo<ExerciseQuality[]>(() => getQualities(), []);
  const levels = useMemo<ExerciseLevel[]>(() => getLevels(), []);
  const equipments = useMemo<string[]>(() => CANONICAL_EQUIPMENTS, []);

  useEffect(() => {
    if (searchQuery === '') {
      setDebouncedSearchQuery('');
      return;
    }
    const timerId = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timerId);
    };
  }, [searchQuery]);

  const setSearchQuery = useCallback((query: string) => {
    setSearchQueryState(query);
    if (query === '') {
      setDebouncedSearchQuery('');
    }
    setPageState(1);
  }, []);

  const setSelectedMuscle = useCallback((muscle: string) => {
    setSelectedMuscleState(muscle);
    setPageState(1);
  }, []);

  const setSelectedQuality = useCallback((quality: string) => {
    setSelectedQualityState(quality);
    setPageState(1);
  }, []);

  const setSelectedLevel = useCallback((level: string) => {
    setSelectedLevelState(level);
    setPageState(1);
  }, []);

  const setSelectedEquipment = useCallback((equipment: string) => {
    setSelectedEquipmentState(equipment);
    setPageState(1);
  }, []);

  const setPage = useCallback((newPage: number) => {
    setPageState(newPage);
  }, []);

  const setPageSize = useCallback((size: number) => {
    setPageSizeState(size);
    setPageState(1);
  }, []);

  const resetFilters = useCallback(() => {
    setSearchQueryState('');
    setDebouncedSearchQuery('');
    setSelectedMuscleState('Tutti');
    setSelectedQualityState('Tutte');
    setSelectedLevelState('Tutti');
    setSelectedEquipmentState('Tutta');
    setPageState(1);
  }, []);

  const resolveModelAsset = useCallback(
    (exerciseId: string): ExerciseModelAssetDescriptor => resolveExerciseModelAsset(exerciseId),
    []
  );

  const filteredExercises = useMemo<Exercise[]>(() => {
    const queryNorm = debouncedSearchQuery.trim().toLowerCase();

    return allExercises.filter((exercise) => {
      // Filtro testuale (nome, nome inglese, muscoli, tags, descrizione)
      if (queryNorm) {
        const matchName = exercise.name.toLowerCase().includes(queryNorm);
        const matchNameEn = exercise.nameEn ? exercise.nameEn.toLowerCase().includes(queryNorm) : false;
        const matchMuscle = exercise.muscles.some((m) => m.toLowerCase().includes(queryNorm));
        const matchTags = exercise.tags ? exercise.tags.some((t) => t.toLowerCase().includes(queryNorm)) : false;
        const matchDesc = exercise.description.toLowerCase().includes(queryNorm);

        if (!matchName && !matchNameEn && !matchMuscle && !matchTags && !matchDesc) {
          return false;
        }
      }

      // Filtro muscolare
      if (selectedMuscle !== 'Tutti') {
        if (!matchExerciseMuscle(exercise, selectedMuscle)) {
          return false;
        }
      }

      // Filtro qualità atletica
      if (selectedQuality !== 'Tutte' && exercise.quality !== selectedQuality) {
        return false;
      }

      // Filtro livello atletico
      if (selectedLevel !== 'Tutti' && exercise.level !== selectedLevel) {
        return false;
      }

      // Filtro attrezzatura
      if (selectedEquipment !== 'Tutta') {
        const eqNorm = exercise.equipment.toLowerCase();
        const targetNorm = selectedEquipment.toLowerCase();
        let matches = eqNorm.includes(targetNorm);
        if (!matches) {
          if (targetNorm === 'corpo libero' && (eqNorm.includes('corpo') || eqNorm.includes('libero'))) {
            matches = true;
          } else if (targetNorm === 'macchine' && eqNorm.includes('macchin')) {
            matches = true;
          }
        }
        if (!matches) {
          return false;
        }
      }

      return true;
    });
  }, [allExercises, debouncedSearchQuery, selectedMuscle, selectedQuality, selectedLevel, selectedEquipment]);

  const totalCount = filteredExercises.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const paginatedExercises = useMemo<Exercise[]>(() => {
    const startIndex = (page - 1) * pageSize;
    return filteredExercises.slice(startIndex, startIndex + pageSize);
  }, [filteredExercises, page, pageSize]);

  return {
    searchQuery,
    debouncedSearchQuery,
    setSearchQuery,
    selectedMuscle,
    setSelectedMuscle,
    selectedQuality,
    setSelectedQuality,
    selectedLevel,
    setSelectedLevel,
    selectedEquipment,
    setSelectedEquipment,
    page,
    setPage,
    pageSize,
    setPageSize,
    filteredExercises,
    paginatedExercises,
    totalCount,
    totalPages,
    muscles,
    qualities,
    levels,
    equipments,
    resetFilters,
    resolveModelAsset,
  };
}
