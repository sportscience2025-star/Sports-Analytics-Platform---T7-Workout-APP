/**
 * src/features/catalog/filter-bar/filter-bar-config.ts
 * Scopo: Costanti canoniche (distretti muscolari annidati, attrezzature, livelli, qualita),
 *        token di stile del pannello filtro e funzioni pure di ricerca/costruzione opzioni.
 * Usato da: src/features/catalog/MultiParamFilterBar.tsx e CatalogFilterDropdown.tsx.
 * Dipende da: src/types/exercise.ts.
 */

import type { ExerciseLevel, ExerciseQuality } from '../../../types/exercise';

export const DEFAULT_ALL_MUSCLES = 'Tutti';
export const DEFAULT_ALL_LEVELS = 'Tutti';
export const DEFAULT_ALL_EQUIPMENT = 'Tutta';
export const DEFAULT_ALL_QUALITIES = 'Tutte';

export const FLAT_DROPDOWN_Z_INDEX = 60;
export const GROUPED_DROPDOWN_Z_INDEX = 100;
export const GROUPED_DROPDOWN_WIDTH_PX = 280;
export const GROUPED_DROPDOWN_MAX_HEIGHT_PX = 340;
export const EQUIPMENT_DROPDOWN_MAX_HEIGHT_PX = 260;

export const SELECTED_OPTION_BG = 'rgba(94, 106, 210, 0.18)';
export const SELECTED_OPTION_TEXT = '#A5B4FC';
export const SELECTED_TRIGGER_TEXT = '#9BA5F5';
export const FLAT_DROPDOWN_SHADOW =
  '0 10px 25px -5px rgba(0, 0, 0, 0.7), 0 8px 10px -6px rgba(0, 0, 0, 0.7)';
export const GROUPED_DROPDOWN_SHADOW =
  '0 10px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.4)';

export interface MuscleGroupCategory {
  readonly group: string;
  readonly items: readonly string[];
}

export interface CatalogFilterOption {
  readonly value: string;
  readonly label: string;
}

export const MUSCLE_GROUPS_NESTED: readonly MuscleGroupCategory[] = [
  {
    group: 'Pettorali',
    items: ['Pettorali', 'Pettorale Clavicolare', 'Pettorale Sternocostale', 'Pettorale Minore'],
  },
  {
    group: 'Dorsali & Schiena',
    items: ['Dorsali', 'Gran Dorsale', 'Erettori Spinali', 'Grande Rotondo', 'Romboidi', 'Trapezio', 'Sottospinato'],
  },
  {
    group: 'Spalle & Cingolo Scapolare',
    items: ['Deltoidi', 'Deltoide Anteriore', 'Deltoide Laterale', 'Deltoide Posteriore', 'Cuffia dei Rotatori'],
  },
  {
    group: 'Arti Inferiori',
    items: ['Quadricipiti', 'Ischiocrurali', 'Femorali', 'Glutei', 'Grande Gluteo', 'Medio Gluteo', 'Polpacci', 'Gastrocnemio', 'Soleo', 'Adduttori', 'Abduttori'],
  },
  {
    group: 'Braccia',
    items: ['Bicipiti', 'Bicipite Brachiale', 'Brachiale', 'Tricipiti', 'Capo Lungo Tricipite', 'Avambracci', 'Flessori Polso', 'Estensori Polso'],
  },
  {
    group: 'Core & Tronco',
    items: ['Core', 'Retto Addominale', 'Obliqui', 'Trasverso', 'Lombari'],
  },
];

export const CANONICAL_EQUIPMENTS: readonly string[] = [
  'Tutta',
  'Bilanciere',
  'Manubri',
  'Corpo Libero',
  'Macchine',
  'Cavi',
  'Kettlebell',
  'Elastici',
  'Altri Attrezzi',
];

export const CANONICAL_LEVELS: readonly ('Tutti' | ExerciseLevel)[] = [
  'Tutti',
  'Principiante',
  'Intermedio',
  'Avanzato',
  'Elite/Pro',
];

export const CANONICAL_QUALITIES: readonly ('Tutte' | ExerciseQuality)[] = [
  'Tutte',
  'Forza',
  'Ipertrofia',
  'Potenza',
  'Stabilità',
  'Resistenza',
];

export const LEVEL_FILTER_OPTIONS: readonly CatalogFilterOption[] = CANONICAL_LEVELS.map((lvl) => ({
  value: lvl,
  label: lvl === DEFAULT_ALL_LEVELS ? 'Tutti i Livelli' : lvl,
}));

export const EQUIPMENT_FILTER_OPTIONS: readonly CatalogFilterOption[] = CANONICAL_EQUIPMENTS.map((eq) => ({
  value: eq,
  label: eq === DEFAULT_ALL_EQUIPMENT ? 'Tutta Attrezzatura' : eq,
}));

export const QUALITY_FILTER_OPTIONS: readonly CatalogFilterOption[] = CANONICAL_QUALITIES.map((q) => ({
  value: q,
  label: q === DEFAULT_ALL_QUALITIES ? 'Tutte le Qualità' : q,
}));

/**
 * Filtra i gruppi muscolari annidati confrontando la query con il nome del gruppo
 * o dei singoli capi anatomici contenuti.
 *
 * @param query - Testo digitato dall'utente nel campo di ricerca interno
 * @returns Gruppi muscolari che contengono almeno una voce corrispondente
 */
export function filterMuscleGroupsByQuery(query: string): readonly MuscleGroupCategory[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return MUSCLE_GROUPS_NESTED;
  }
  return MUSCLE_GROUPS_NESTED.map((group) => {
    const groupMatches = group.group.toLowerCase().includes(normalized);
    const items = groupMatches
      ? group.items
      : group.items.filter((item) => item.toLowerCase().includes(normalized));
    return { group: group.group, items };
  }).filter((group) => group.items.length > 0);
}
