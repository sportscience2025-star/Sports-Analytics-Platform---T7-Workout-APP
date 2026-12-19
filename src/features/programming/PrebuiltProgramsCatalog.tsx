/**
 * src/features/programming/PrebuiltProgramsCatalog.tsx
 * Catalogo offline-first delle schede pre-confezionate standardizzate per Tier 1 Consumer (FLOW-3A #03),
 * con testi razionali didattici statici pre-redatti nel preset JSON (Zero AI / Zero RAG),
 * ricerca testuale con debounce 250ms, filtri per categoria/sport, modalita Workout Libero
 * ed esportazione PDF statica Read-Only.
 *
 * Conforme a:
 * - ADR-01 / FLOW-3A: Zero AI, Zero RAG, Zero connessione Data Analisi in Tier 1.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 03: Grandezze SI rigorose (kg, s, min), zero "undefined"/NaN.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { EmptyState } from '../../components/common/EmptyState';
import { exportPrebuiltProgramReadOnlyPdf } from './ReadOnlyPdfExport';
import { formatNumericValue, NARROW_NO_BREAK_SPACE } from '../../utils/number-format';
import type { DataSiloPartition, TierLevel } from '../../types/tier';
import { SILO1_CONSUMER } from '../../types/tier';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE E CATEGORIE CANONICHE (REGOLA 02)
// ============================================================================

export const SEARCH_DEBOUNCE_MS = 250;
export const ALL_FILTER_OPTION = 'Tutte';

export const PREBUILT_CATEGORIES: readonly (PrebuiltProgramCategory | 'Tutte')[] = Object.freeze([
  'Tutte',
  'Ipertrofia',
  'Forza Base',
  'Tonificazione',
  'Sport',
  'Riabilitazione Generica',
]);

export const TIER1_GATING_NOTICE =
  'Modalità Piano Base: parametri standardizzati offline, razionali didattici statici e nessuna connessione a Data Analysis.';

// ============================================================================
// TIPI PUBBLICI DEL CATALOGO PRE-CONFEZIONATO (FLOW-3A)
// ============================================================================

/** Categorie ufficiali del catalogo schede standardizzate Tier 1. */
export type PrebuiltProgramCategory =
  | 'Ipertrofia'
  | 'Forza Base'
  | 'Tonificazione'
  | 'Sport'
  | 'Riabilitazione Generica';

/** Singolo esercizio prescritto all'interno di una scheda pre-confezionata offline. */
export interface PrebuiltExercisePreset {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly equipment: string;
  readonly sets: number;
  readonly repsOrDuration: string;
  readonly indicativeLoadLabel: string;
  readonly defaultLoadKg: number;
  readonly restSec: number;
  readonly technicalNote: string;
}

/** Scheda pre-confezionata completa con razionale didattico statico pre-redatto. */
export interface PrebuiltProgramPreset {
  readonly id: string;
  readonly title: string;
  readonly category: PrebuiltProgramCategory;
  readonly sport: string;
  readonly levelLabel: 'Principiante' | 'Intermedio';
  readonly frequencyPerWeek: number;
  readonly estimatedDurationMin: number;
  readonly summary: string;
  readonly staticRationale: string;
  readonly exercises: readonly PrebuiltExercisePreset[];
}

/** Filtri di ricerca del catalogo pre-confezionato. */
export interface PrebuiltCatalogFilters {
  readonly query: string;
  readonly category: PrebuiltProgramCategory | 'Tutte';
  readonly sport: string;
}

export interface PrebuiltProgramsCatalogProps {
  /** Callback invocata al click su "Avvia Sessione" di una scheda pre-confezionata. */
  readonly onStartProgram: (program: PrebuiltProgramPreset) => void;
  /** Callback invocata al click su "Avvia Workout Libero". */
  readonly onStartFreeWorkout: () => void;
  /** Tier attivo per enforcement export PDF Read-Only. */
  readonly tier?: TierLevel;
  /** Partizione Silo attiva. */
  readonly siloPartition?: DataSiloPartition;
  /** Elenco opzionale di preset per test o override. */
  readonly programs?: readonly PrebuiltProgramPreset[];
}

// ============================================================================
// ARCHIVIO STATICO OFFLINE SCHEDE PRE-CONFEZIONATE (ZERO AI / ZERO RAG)
// ============================================================================

export const PREBUILT_PROGRAMS: readonly PrebuiltProgramPreset[] = Object.freeze([
  {
    id: 'preset_hyp_upper_lower_01',
    title: 'Ipertrofia Strutturale — Upper & Core',
    category: 'Ipertrofia',
    sport: 'Fitness Generale',
    levelLabel: 'Intermedio',
    frequencyPerWeek: 3,
    estimatedDurationMin: 55,
    summary:
      'Stimolo ipertrofico bilanciato su spinta orizzontale, tirata dorsale, flessori del gomito e tenuta isometrica del core.',
    staticRationale:
      'Razionale didattico statico: combinare un multiarticolare di spinta (Panca Piana) e una tirata verticale guidata (Lat Machine) genera tensione meccanica elevata sui distretti superiori; i recuperi da 90 s preservano la qualità delle ripetizioni mentre la tenuta isometrica finale stabilizza il rachide.',
    exercises: Object.freeze([
      {
        exerciseId: 'ch_b01',
        exerciseName: 'Panca Piana Bilanciere',
        primaryMuscle: 'Pettorale Maggiore (Capo Sternocostale)',
        equipment: 'Bilanciere',
        sets: 4,
        repsOrDuration: '8-10',
        indicativeLoadLabel: 'RPE 7-8 (carico gestibile)',
        defaultLoadKg: 50,
        restSec: 90,
        technicalNote: 'Scapole addotte e depresse; contatto controllato sullo sterno.',
      },
      {
        exerciseId: 'bk_b01',
        exerciseName: 'Lat Machine al Petto',
        primaryMuscle: 'Gran Dorsale',
        equipment: 'Macchine',
        sets: 4,
        repsOrDuration: '10-12',
        indicativeLoadLabel: 'RPE 7-8',
        defaultLoadKg: 45,
        restSec: 90,
        technicalNote: 'Avvia la tirata deprimendo le scapole verso le tasche.',
      },
      {
        exerciseId: 'hyp_ar01',
        exerciseName: 'Dumbbell Curl',
        primaryMuscle: 'Bicipite Brachiale (Capo Lungo)',
        equipment: 'Manubri',
        sets: 3,
        repsOrDuration: '12',
        indicativeLoadLabel: 'Manubri leggeri-medi',
        defaultLoadKg: 12,
        restSec: 60,
        technicalNote: 'Gomiti stabili lungo i fianchi; controllo eccentrico 3 s.',
      },
      {
        exerciseId: 'cli_03',
        exerciseName: 'Standard Plank sui gomiti',
        primaryMuscle: 'Core e Addome',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '30s',
        indicativeLoadLabel: 'Corpo libero isometrico',
        defaultLoadKg: 0,
        restSec: 45,
        technicalNote: 'Bacino in leggera retroversione, glutei e addome attivi.',
      },
    ]),
  },
  {
    id: 'preset_forza_base_02',
    title: 'Forza Base — Fondamentali Multiarticolari',
    category: 'Forza Base',
    sport: 'Palestra & Forza',
    levelLabel: 'Principiante',
    frequencyPerWeek: 3,
    estimatedDurationMin: 60,
    summary:
      'Progressione lineare standardizzata su spinte con bilanciere, controllo del ginocchio su box e stabilità scapolare.',
    staticRationale:
      'Razionale didattico statico: l\'apprendimento motorio dei fondamentali richiede serie a ripetizioni medio-basse (5-6) con recuperi ampi (120 s) per rigenerare fosfocreatina ed eseguire ogni serie con tecnica pulita, evitando il cedimento precoce.',
    exercises: Object.freeze([
      {
        exerciseId: 'cli_04',
        exerciseName: 'Goblet Squat su Box Alto (Angolo ginocchio max 60°)',
        primaryMuscle: 'Quadricipiti e Glutei',
        equipment: 'Manubri',
        sets: 4,
        repsOrDuration: '6',
        indicativeLoadLabel: 'Manubrio frontale RPE 7',
        defaultLoadKg: 20,
        restSec: 120,
        technicalNote: 'Tocca il box con controllo senza perdere la compattezza lombare.',
      },
      {
        exerciseId: 'ch_b01',
        exerciseName: 'Panca Piana Bilanciere',
        primaryMuscle: 'Pettorale Maggiore (Capo Sternocostale)',
        equipment: 'Bilanciere',
        sets: 4,
        repsOrDuration: '6',
        indicativeLoadLabel: 'RPE 7-8',
        defaultLoadKg: 60,
        restSec: 120,
        technicalNote: 'Leg drive stabile e polsi in asse con gli avambracci.',
      },
      {
        exerciseId: 'frc_ps02',
        exerciseName: 'Military Press',
        primaryMuscle: 'Deltoide Anteriore',
        equipment: 'Bilanciere',
        sets: 3,
        repsOrDuration: '6',
        indicativeLoadLabel: 'Carico moderato',
        defaultLoadKg: 35,
        restSec: 120,
        technicalNote: 'Glutei contratti per evitare iperestensione lombare.',
      },
      {
        exerciseId: 'cli_01',
        exerciseName: 'Isometric Wall Sit (Angolo limitato a 60° flessione)',
        primaryMuscle: 'Quadricipiti',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '45s',
        indicativeLoadLabel: 'Corpo libero isometrico',
        defaultLoadKg: 0,
        restSec: 60,
        technicalNote: 'Schiena aderente alla parete e pressione uniforme sui talloni.',
      },
    ]),
  },
  {
    id: 'preset_tonificazione_03',
    title: 'Tonificazione Full-Body — Metabolica Controllata',
    category: 'Tonificazione',
    sport: 'Fitness Generale',
    levelLabel: 'Principiante',
    frequencyPerWeek: 3,
    estimatedDurationMin: 45,
    summary:
      'Circuito a stazioni con densità moderata, attenzione a postura, glutei, catena cinetica posteriore e braccia.',
    staticRationale:
      'Razionale didattico statico: alternare esercizi per arti inferiori, tronco e parte superiore con pause brevi (60 s) mantiene elevato il dispendio energetico della seduta riducendo la fatica locale su un singolo gruppo muscolare.',
    exercises: Object.freeze([
      {
        exerciseId: 'cli_02',
        exerciseName: 'Ponte Glutei Monolaterale (a terra)',
        primaryMuscle: 'Grande Gluteo',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '12',
        indicativeLoadLabel: 'Corpo libero (o disco sul bacino)',
        defaultLoadKg: 0,
        restSec: 60,
        technicalNote: 'Estendi l\'anca contraendo il gluteo senza compensare coi lombari.',
      },
      {
        exerciseId: 'bk_b01',
        exerciseName: 'Lat Machine al Petto',
        primaryMuscle: 'Gran Dorsale',
        equipment: 'Macchine',
        sets: 3,
        repsOrDuration: '12',
        indicativeLoadLabel: 'RPE 7',
        defaultLoadKg: 35,
        restSec: 60,
        technicalNote: 'Torace aperto e discesa fluida davanti al viso.',
      },
      {
        exerciseId: 'frc_ps08',
        exerciseName: 'Close Grip Bench',
        primaryMuscle: 'Tricipite Brachiale (Capo Laterale)',
        equipment: 'Bilanciere',
        sets: 3,
        repsOrDuration: '10',
        indicativeLoadLabel: 'Carico leggero-medio',
        defaultLoadKg: 30,
        restSec: 60,
        technicalNote: 'Gomiti aderenti al busto a circa 35 gradi.',
      },
      {
        exerciseId: 'cli_03',
        exerciseName: 'Standard Plank sui gomiti',
        primaryMuscle: 'Core e Addome',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '30s',
        indicativeLoadLabel: 'Corpo libero isometrico',
        defaultLoadKg: 0,
        restSec: 45,
        technicalNote: 'Respirazione diaframmatica continua mantenendo il tronco allineato.',
      },
    ]),
  },
  {
    id: 'preset_sport_calcio_04',
    title: 'Sport Calcio & Corsa — Potenza e Stiffness',
    category: 'Sport',
    sport: 'Calcio / Running',
    levelLabel: 'Intermedio',
    frequencyPerWeek: 2,
    estimatedDurationMin: 50,
    summary:
      'Modulo standardizzato di reattività elastica, sprint jump e stabilizzazione del core per sport situazionali.',
    staticRationale:
      'Razionale didattico statico: Jump Squat e Pogo Jump stimolano il ciclo stiramento-accorciamento migliorando la reattività al suolo, mentre i lanci di palla medica integrano il trasferimento di forza dal core agli arti superiori.',
    exercises: Object.freeze([
      {
        exerciseId: 'pwr_l01',
        exerciseName: 'Jump Squat',
        primaryMuscle: 'Vasto Laterale',
        equipment: 'Corpo Libero',
        sets: 4,
        repsOrDuration: '6',
        indicativeLoadLabel: 'Massima esplosività a corpo libero',
        defaultLoadKg: 0,
        restSec: 90,
        technicalNote: 'Atterraggio silenzioso sugli avampiedi evitando il valgo del ginocchio.',
      },
      {
        exerciseId: 'pwr_l02',
        exerciseName: 'Pogo Jump',
        primaryMuscle: 'Gastrocnemio',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '10',
        indicativeLoadLabel: 'Contatto rapido a terra',
        defaultLoadKg: 0,
        restSec: 90,
        technicalNote: 'Rimbalza tramite caviglie rigide senza flettere le ginocchia.',
      },
      {
        exerciseId: 'pwr_u02',
        exerciseName: 'Medicine Ball Slam',
        primaryMuscle: 'Retto dell\'Addome',
        equipment: 'Attrezzi',
        sets: 3,
        repsOrDuration: '8',
        indicativeLoadLabel: 'Palla medica 6 kg',
        defaultLoadKg: 6,
        restSec: 75,
        technicalNote: 'Estensione completa verso l\'alto prima di accelerare al suolo.',
      },
      {
        exerciseId: 'cli_01',
        exerciseName: 'Isometric Wall Sit (Angolo limitato a 60° flessione)',
        primaryMuscle: 'Quadricipiti',
        equipment: 'Corpo Libero',
        sets: 2,
        repsOrDuration: '45s',
        indicativeLoadLabel: 'Corpo libero isometrico',
        defaultLoadKg: 0,
        restSec: 60,
        technicalNote: 'Tenuta protettiva tendinea post-pliometria.',
      },
    ]),
  },
  {
    id: 'preset_rehab_posturale_05',
    title: 'Riabilitazione Generica — Postura, Ginocchio & Core',
    category: 'Riabilitazione Generica',
    sport: 'Benessere & Postura',
    levelLabel: 'Principiante',
    frequencyPerWeek: 3,
    estimatedDurationMin: 40,
    summary:
      'Protocollo educativo dolce a basso impatto articolare per scarico vertebrale, controllo gluteo e isometria sicura.',
    staticRationale:
      'Razionale didattico statico: le tenute isometriche a range controllato (60 gradi al ginocchio) riducono gli stress di taglio articolari offrendo un effetto analgesico e di attivazione neuromuscolare sicuro per utenti amatoriali.',
    exercises: Object.freeze([
      {
        exerciseId: 'cli_01',
        exerciseName: 'Isometric Wall Sit (Angolo limitato a 60° flessione)',
        primaryMuscle: 'Quadricipiti',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '30s',
        indicativeLoadLabel: 'Corpo libero isometrico',
        defaultLoadKg: 0,
        restSec: 60,
        technicalNote: 'Mantieni angolo dolce di 60 gradi senza dolore anteriore al ginocchio.',
      },
      {
        exerciseId: 'cli_02',
        exerciseName: 'Ponte Glutei Monolaterale (a terra)',
        primaryMuscle: 'Grande Gluteo',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '10',
        indicativeLoadLabel: 'Corpo libero lento',
        defaultLoadKg: 0,
        restSec: 60,
        technicalNote: 'Bacino orizzontale, salita in 2 s e pausa isometrica 1 s in alto.',
      },
      {
        exerciseId: 'cli_03',
        exerciseName: 'Standard Plank sui gomiti',
        primaryMuscle: 'Core e Addome',
        equipment: 'Corpo Libero',
        sets: 3,
        repsOrDuration: '30s',
        indicativeLoadLabel: 'Corpo libero isometrico',
        defaultLoadKg: 0,
        restSec: 60,
        technicalNote: 'Collo neutro e scapole stabili senza iperlordosi lombare.',
      },
      {
        exerciseId: 'bk_b01',
        exerciseName: 'Lat Machine al Petto',
        primaryMuscle: 'Gran Dorsale',
        equipment: 'Macchine',
        sets: 3,
        repsOrDuration: '12',
        indicativeLoadLabel: 'Carico leggero RPE 6',
        defaultLoadKg: 25,
        restSec: 60,
        technicalNote: 'Decompressione toracica controllata con ritorno graduale.',
      },
    ]),
  },
]);

// ============================================================================
// FUNZIONE PURA DI FILTRO CATALOGO PRE-CONFEZIONATO
// ============================================================================

/**
 * Filtra in modo puro l'archivio delle schede pre-confezionate per testo, categoria e sport.
 *
 * @param programs Elenco schede pre-confezionate disponibili
 * @param filters Filtri attivi (`query`, `category`, `sport`)
 * @returns Sottoinsieme filtrato delle schede corrispondenti
 */
export function filterPrebuiltPrograms(
  programs: readonly PrebuiltProgramPreset[],
  filters: PrebuiltCatalogFilters
): readonly PrebuiltProgramPreset[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const normalizedSport = filters.sport.trim().toLowerCase();

  return programs.filter((program) => {
    if (filters.category !== ALL_FILTER_OPTION && program.category !== filters.category) {
      return false;
    }

    if (
      normalizedSport.length > 0 &&
      normalizedSport !== ALL_FILTER_OPTION.toLowerCase() &&
      program.sport.toLowerCase() !== normalizedSport
    ) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      program.title,
      program.category,
      program.sport,
      program.summary,
      program.staticRationale,
      ...program.exercises.map((ex) => `${ex.exerciseName} ${ex.primaryMuscle} ${ex.equipment}`),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

/** Mappatura deterministica tra ID sessione giornaliera Control Room e preset offline. */
const DAILY_WORKOUT_PRESET_MAP: Readonly<
  Record<string, { readonly presetId: string; readonly titleOverride: string }>
> = Object.freeze({
  wkt_today_01: {
    presetId: 'preset_forza_base_02',
    titleOverride: 'Forza Esplosiva & VBT Lower Body',
  },
  wkt_today_02: {
    presetId: 'preset_sport_calcio_04',
    titleOverride: 'Conditioning Adattato & Mobilità Anca',
  },
  wkt_today_03: {
    presetId: 'preset_rehab_posturale_05',
    titleOverride: 'Ricondizionamento Neuromuscolare Controllato',
  },
});

/**
 * Risolve in modo puro il preset pre-confezionato e il titolo operativo corrispondente
 * a una sessione giornaliera avviata dalla Control Room (es. `wkt_today_01`).
 *
 * @param workoutId Identificativo della scheda giornaliera o preset
 * @returns Oggetto con preset risolto (`null` per Workout Libero) e titolo opzionale
 */
export function resolvePresetForDailyWorkout(
  workoutId: string | null | undefined
): { readonly preset: PrebuiltProgramPreset | null; readonly titleOverride?: string } {
  const cleanId = typeof workoutId === 'string' ? workoutId.trim() : '';
  if (!cleanId) {
    return { preset: null };
  }

  const mapped = DAILY_WORKOUT_PRESET_MAP[cleanId];
  if (mapped) {
    const preset = PREBUILT_PROGRAMS.find((p) => p.id === mapped.presetId) ?? null;
    return {
      preset,
      titleOverride: mapped.titleOverride,
    };
  }

  const directPreset = PREBUILT_PROGRAMS.find((p) => p.id === cleanId) ?? null;
  if (directPreset) {
    return { preset: directPreset };
  }

  return { preset: null };
}

// ============================================================================
// COMPONENTE PRINCIPALE PREBUILT PROGRAMS CATALOG
// ============================================================================

/**
 * Catalogo offline-first delle schede standardizzate Tier 1 con razionali didattici statici,
 * ricerca con debounce 250ms, pulsante "Avvia Sessione", "Avvia Workout Libero" ed export PDF statico.
 *
 * @param props Callback di avvio sessione, tier e partizione Silo attiva
 * @returns Vista catalogo schede pre-confezionate Dark Cockpit
 */
export const PrebuiltProgramsCatalog: React.FC<PrebuiltProgramsCatalogProps> = ({
  onStartProgram,
  onStartFreeWorkout,
  tier = 'tier1',
  siloPartition = SILO1_CONSUMER,
  programs = PREBUILT_PROGRAMS,
}) => {
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<PrebuiltProgramCategory | 'Tutte'>(
    ALL_FILTER_OPTION
  );
  const [selectedSport, setSelectedSport] = useState<string>(ALL_FILTER_OPTION);
  const [exportStatusMessage, setExportStatusMessage] = useState<string | null>(null);
  const [exportingProgramId, setExportingProgramId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [searchInput]);

  const availableSports = useMemo<readonly string[]>(() => {
    const set = new Set<string>();
    programs.forEach((p) => set.add(p.sport));
    return [ALL_FILTER_OPTION, ...Array.from(set).sort((a, b) => a.localeCompare(b, 'it'))];
  }, [programs]);

  const filteredPrograms = useMemo(
    () =>
      filterPrebuiltPrograms(programs, {
        query: debouncedQuery,
        category: selectedCategory,
        sport: selectedSport,
      }),
    [programs, debouncedQuery, selectedCategory, selectedSport]
  );

  const handleResetFilters = useCallback((): void => {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedCategory(ALL_FILTER_OPTION);
    setSelectedSport(ALL_FILTER_OPTION);
  }, []);

  const handleExportPdf = useCallback(
    async (program: PrebuiltProgramPreset): Promise<void> => {
      setExportingProgramId(program.id);
      setExportStatusMessage(null);
      try {
        const result = await exportPrebuiltProgramReadOnlyPdf(program, {
          tier,
          siloPartition,
          autoDownload: true,
        });
        setExportStatusMessage(
          result.ok
            ? `PDF Read-Only "${result.filename}" generato in locale.`
            : result.message
        );
      } catch (err: unknown) {
        setExportStatusMessage(
          err instanceof Error
            ? err.message
            : 'Impossibile generare il PDF Read-Only. Consulta la scheda in-app.'
        );
      } finally {
        setExportingProgramId(null);
      }
    },
    [tier, siloPartition]
  );

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setFocusedId(id);
    }
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  return (
    <section
      aria-label="Catalogo Schede Pre-Confezionate Piano Base"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        padding: '1.25rem',
        maxWidth: '1280px',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione Modulo e Avvio Workout Libero */}
      <header
        style={{
          padding: '1.25rem',
          borderRadius: '16px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxWidth: '680px' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: ACCENT_CYAN,
            }}
          >
            Catalogo Offline-First • Schede Standardizzate
          </span>
          <h2
            style={{
              margin: 0,
              fontSize: '1.35rem',
              fontWeight: 800,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            Programmazione Base &amp; Workout Player
          </h2>
          <p style={{ margin: 0, fontSize: '0.86rem', color: TEXT_SECONDARY_CONTRAST }}>
            Scegli una scheda pre-confezionata con razionale didattico statico oppure avvia un
            allenamento libero in palestra con timer di recupero e tracciamento PR live.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartFreeWorkout}
          onFocus={(e) => handleFocus('free-workout-cta', e)}
          onBlur={handleBlur}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.65rem 1.2rem',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            backgroundColor: ACCENT_INDIGO,
            color: '#FFFFFF',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            ...getCommonFocusStyle(focusedId === 'free-workout-cta'),
          }}
        >
          Avvia Workout Libero
        </button>
      </header>

      {/* Banner Informativo Piano Base visibile solo quando tier === 'tier1' */}
      {tier === 'tier1' && (
        <div
          role="note"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: WARNING_SURFACE_BG,
            border: `1px solid ${WARNING_BORDER_COLOR}`,
            color: WARNING_TEXT_SAFE,
            fontSize: '0.82rem',
            fontWeight: 600,
          }}
        >
          {TIER1_GATING_NOTICE}
        </div>
      )}

      {/* Barra Ricerca & Filtri */}
      <div
        style={{
          padding: '1rem',
          borderRadius: '14px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label
              htmlFor="t7-prebuilt-search"
              style={{ fontSize: '0.76rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}
            >
              Cerca scheda o esercizio
            </label>
            <input
              id="t7-prebuilt-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Es. ipertrofia, panca, plank, forza..."
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.88rem',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label
              htmlFor="t7-prebuilt-sport"
              style={{ fontSize: '0.76rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}
            >
              Disciplina / Sport
            </label>
            <select
              id="t7-prebuilt-sport"
              value={selectedSport}
              onChange={(e) => setSelectedSport(e.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.88rem',
                boxSizing: 'border-box',
              }}
            >
              {availableSports.map((sportOption) => (
                <option key={sportOption} value={sportOption}>
                  {sportOption}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Pillole Categoria */}
        <div
          role="group"
          aria-label="Filtra per categoria scheda"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}
        >
          {PREBUILT_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedCategory(category)}
                onFocus={(e) => handleFocus(`cat-${category}`, e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.4rem 0.85rem',
                  borderRadius: '999px',
                  border: isActive
                    ? '1px solid rgba(56, 189, 248, 0.7)'
                    : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: isActive ? 'rgba(56, 189, 248, 0.16)' : SURFACE_SUBTLE_BG,
                  color: isActive ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === `cat-${category}`),
                }}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      {exportStatusMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            color: '#6ee7b7',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          {exportStatusMessage}
        </div>
      )}

      {/* Griglia Schede Pre-Confezionate o Empty State */}
      {filteredPrograms.length === 0 ? (
        <EmptyState
          title="Nessuna scheda trovata"
          description="Nessun programma standardizzato corrisponde ai filtri attuali. Ripristina i filtri o avvia un Workout Libero."
          actionLabel="Ripristina filtri"
          onAction={handleResetFilters}
        />
      ) : (
        <div className="t7-prebuilt-grid">
          {filteredPrograms.map((program) => {
            const safeTitle = sanitizeDisplayText(program.title, 'Scheda Standard T7');
            const isExporting = exportingProgramId === program.id;

            return (
              <article
                key={program.id}
                style={{
                  padding: '1.15rem',
                  borderRadius: '12px',
                  backgroundColor: SURFACE_CARD_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.85rem',
                  boxSizing: 'border-box',
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: ACCENT_CYAN,
                      }}
                    >
                      {program.category} • {program.levelLabel}
                    </span>
                    <span
                      style={{
                        fontSize: '0.74rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {program.frequencyPerWeek}x/sett •{' '}
                      {formatNumericValue(program.estimatedDurationMin, 0)}
                      {NARROW_NO_BREAK_SPACE}min
                    </span>
                  </div>

                  <h3
                    style={{
                      margin: 0,
                      fontSize: '1.05rem',
                      fontWeight: 800,
                      color: TEXT_PRIMARY_CONTRAST,
                    }}
                  >
                    {safeTitle}
                  </h3>

                  <p style={{ margin: 0, fontSize: '0.83rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {program.summary}
                  </p>

                  {/* Box Razionale Didattico Statico Offline (Zero AI) */}
                  <div
                    style={{
                      padding: '0.65rem 0.8rem',
                      borderRadius: '10px',
                      backgroundColor: SURFACE_SUBTLE_BG,
                      border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      fontSize: '0.78rem',
                      color: TEXT_PRIMARY_CONTRAST,
                      lineHeight: 1.45,
                    }}
                  >
                    <strong style={{ color: ACCENT_CYAN, display: 'block', marginBottom: '0.2rem' }}>
                      Spiegazione Didattica Statica (Offline)
                    </strong>
                    {program.staticRationale}
                  </div>

                  {/* Anteprima Esercizi Standardizzati */}
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: '1.1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.25rem',
                      fontSize: '0.8rem',
                      color: TEXT_SECONDARY_CONTRAST,
                    }}
                  >
                    {program.exercises.map((ex) => (
                      <li key={`${program.id}-${ex.exerciseId}`}>
                        <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{ex.exerciseName}</strong> —{' '}
                        {ex.sets} x {ex.repsOrDuration} (rec. {ex.restSec}
                        {NARROW_NO_BREAK_SPACE}s)
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Azioni Scheda */}
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => onStartProgram(program)}
                    onFocus={(e) => handleFocus(`start-${program.id}`, e)}
                    onBlur={handleBlur}
                    style={{
                      flex: 1,
                      minWidth: '140px',
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.55rem 0.9rem',
                      borderRadius: '10px',
                      border: '1px solid rgba(94, 106, 210, 0.7)',
                      backgroundColor: ACCENT_INDIGO,
                      color: '#FFFFFF',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      ...getCommonFocusStyle(focusedId === `start-${program.id}`),
                    }}
                  >
                    Avvia Sessione
                  </button>

                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      void handleExportPdf(program);
                    }}
                    onFocus={(e) => handleFocus(`pdf-${program.id}`, e)}
                    onBlur={handleBlur}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.55rem 0.9rem',
                      borderRadius: '10px',
                      border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      backgroundColor: SURFACE_SUBTLE_BG,
                      color: TEXT_PRIMARY_CONTRAST,
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: isExporting ? 'wait' : 'pointer',
                      ...getCommonFocusStyle(focusedId === `pdf-${program.id}`),
                    }}
                  >
                    {isExporting ? 'Generazione...' : 'PDF Read-Only'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default PrebuiltProgramsCatalog;
