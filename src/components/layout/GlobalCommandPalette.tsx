/**
 * src/components/layout/GlobalCommandPalette.tsx
 * Scopo: Palette di ricerca rapida globale (Cmd/Ctrl+K) con filtro case-insensitive
 *        su 3 categorie: Moduli (filtrati rigorosamente per permessi Tier),
 *        Atleti e contesto (AthleteContext) ed Esercizi (caricamento dinamico lazy
 *        del catalogo 328 esercizi per non appesantire il bundle iniziale).
 * Usato da: src/components/layout/GlobalNavigationShell.tsx e barrel index.ts.
 * Dipende da: src/hooks/useModalDialog.ts, src/hooks/useTier.ts,
 *             src/hooks/useAthleteContext.ts, src/components/layout/navigation-config.tsx,
 *             src/components/layout/context-selector/context-selector-utils.ts,
 *             dynamic import di src/data/exercises/index.ts.
 */

import React, { useState, useEffect, useMemo, useRef, useCallback, useId } from 'react';
import type { AppModuleId, Athlete, Team } from '../../types';
import type { Exercise } from '../../types/exercise';
import { useModalDialog } from '../../hooks/useModalDialog';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import {
  CANONICAL_MODULES,
  WORKSPACE_SECONDARY_MODULES,
  ModuleNavIcon,
  type CanonicalModuleItem
} from './navigation-config';
import {
  AVAILABILITY_COLORS,
  AVAILABILITY_LABELS,
  formatTacticalRoleLabel
} from './context-selector/context-selector-utils';

// ============================================================================
// COSTANTI DIMENSIONALI, CROMATICHE E COPY UI (Regola 02 / Regola 11)
// ============================================================================

export const COMMAND_PALETTE_Z_INDEX = 80;
export const COMMAND_PALETTE_MAX_WIDTH_PX = 600;
export const COMMAND_PALETTE_VIEWPORT_MARGIN_PX = 24;
export const COMMAND_PALETTE_MAX_LIST_HEIGHT_PX = 380;
export const COMMAND_PALETTE_MIN_TOUCH_HEIGHT_PX = 44;
export const COMMAND_PALETTE_INITIAL_EXERCISE_LIMIT = 6;
export const COMMAND_PALETTE_MAX_EXERCISE_RESULTS = 8;
export const COMMAND_PALETTE_ICON_SIZE_PX = 18;
export const COMMAND_PALETTE_BLUR_PX = 20;
export const COMMAND_PALETTE_TOP_OFFSET_VH = '10vh';

export const COMMAND_PALETTE_BACKDROP_BG = 'rgba(9, 11, 14, 0.74)';
export const COMMAND_PALETTE_SURFACE_BG = 'rgba(17, 20, 26, 0.96)';
export const COMMAND_PALETTE_HEADER_BG = 'rgba(23, 27, 35, 0.72)';
export const COMMAND_PALETTE_BORDER_COLOR = 'rgba(255, 255, 255, 0.14)';
export const COMMAND_PALETTE_DIVIDER_COLOR = 'rgba(255, 255, 255, 0.08)';
export const COMMAND_PALETTE_ACTIVE_BG = 'rgba(94, 106, 210, 0.22)';
export const COMMAND_PALETTE_ACTIVE_BORDER = 'rgba(94, 106, 210, 0.5)';
export const COMMAND_PALETTE_TEXT_PRIMARY = '#F3F5F7';
export const COMMAND_PALETTE_TEXT_SECONDARY = '#A3ADBD';
export const COMMAND_PALETTE_TEXT_MUTED = '#7A8599';
export const COMMAND_PALETTE_ACCENT_INFO = '#38BDF8';
export const COMMAND_PALETTE_KBD_BG = 'rgba(255, 255, 255, 0.06)';

export const PALETTE_KEY_ARROW_DOWN = 'ArrowDown';
export const PALETTE_KEY_ARROW_UP = 'ArrowUp';
export const PALETTE_KEY_ENTER = 'Enter';
export const PALETTE_CATALOG_MODULE_ID: AppModuleId = 'catalog';
export const PALETTE_CATALOG_EXERCISE_HASH_PREFIX = '#catalogo?exercise=';

export const PALETTE_TITLE = 'Cerca rapida';
export const PALETTE_DESCRIPTION =
  'Cerca rapidamente tra moduli consentiti, atleti del contesto attivo ed esercizi del catalogo.';
export const PALETTE_INPUT_PLACEHOLDER = 'Cerca moduli, atleti o esercizi...';
export const PALETTE_EMPTY_STATE = 'Nessun risultato trovato';
export const PALETTE_LOADING_EXERCISES = 'Caricamento catalogo esercizi...';
export const PALETTE_LOAD_ERROR = 'Impossibile caricare il catalogo esercizi in questo momento.';
export const PALETTE_CATEGORY_MODULES = 'Moduli';
export const PALETTE_CATEGORY_CONTEXT = 'Atleti e contesto';
export const PALETTE_CATEGORY_EXERCISES = 'Esercizi';

const SCORE_EXACT_PREFIX = 100;
const SCORE_NAME_MATCH = 60;
const SCORE_TOKEN_MATCH = 20;
const EMPTY_INDEX = -1;

// Cache di modulo in memoria per evitare ricaricamenti multipli dopo la prima apertura.
let cachedExercises: readonly Exercise[] | null = null;

// ============================================================================
// TIPI PUBBLICI E INTERNI
// ============================================================================

export interface GlobalCommandPaletteProps {
  /** Indica se la palette e attualmente aperta. */
  readonly isOpen: boolean;
  /** Callback invocata alla chiusura (Escape, click esterno, pulsante chiudi o selezione). */
  readonly onClose: () => void;
  /** Callback invocata per navigare a un modulo consentito. */
  readonly onSelectModule: (moduleId: AppModuleId) => void;
  /** Override opzionale esercizi per test unitari SSR o scenari controllati. */
  readonly exercisesOverride?: readonly Exercise[];
}

export type CommandPaletteItem =
  | {
      readonly kind: 'module';
      readonly key: string;
      readonly module: CanonicalModuleItem;
    }
  | {
      readonly kind: 'athlete';
      readonly key: string;
      readonly athlete: Athlete;
      readonly teamName?: string;
    }
  | {
      readonly kind: 'team';
      readonly key: string;
      readonly team: Team;
    }
  | {
      readonly kind: 'exercise';
      readonly key: string;
      readonly exercise: Exercise;
    };

// ============================================================================
// HELPER PURI DI RICERCA E NAVIGAZIONE (SSR-SAFE)
// ============================================================================

/**
 * Normalizza una stringa di ricerca in minuscolo rimuovendo spazi superflui.
 * @param rawText Stringa grezza inserita dall'utente
 * @returns Stringa normalizzata pronta al confronto
 */
function normalizeSearchText(rawText: string): string {
  return rawText.trim().toLowerCase();
}

/**
 * Verifica se tutti i token della query compaiono almeno come sottostringa o sequenza fuzzy leggera.
 * @param haystack Testo sorgente in cui cercare
 * @param tokens Token normalizzati della query
 * @returns true se tutti i token sono soddisfatti
 */
function matchesAllTokens(haystack: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) {
    return true;
  }
  return tokens.every((token) => haystack.includes(token));
}

/**
 * Calcola un punteggio di pertinenza semplice per ordinare gli esercizi corrispondenti.
 * @param exercise Esercizio candidato
 * @param normalizedQuery Query intera normalizzata
 * @param tokens Token della query
 * @returns Punteggio numerico (piu alto = piu pertinente)
 */
function scoreExerciseMatch(
  exercise: Exercise,
  normalizedQuery: string,
  tokens: readonly string[]
): number {
  const nameLower = exercise.name.toLowerCase();
  const nameEnLower = (exercise.nameEn ?? '').toLowerCase();
  let score = 0;

  if (nameLower.startsWith(normalizedQuery) || nameEnLower.startsWith(normalizedQuery)) {
    score += SCORE_EXACT_PREFIX;
  } else if (nameLower.includes(normalizedQuery) || nameEnLower.includes(normalizedQuery)) {
    score += SCORE_NAME_MATCH;
  }

  for (const token of tokens) {
    if (nameLower.includes(token)) {
      score += SCORE_TOKEN_MATCH;
    }
  }
  return score;
}

/**
 * Filtra gli esercizi caricati in modo case-insensitive multi-token e limita il numero di risultati.
 * @param exercises Catalogo completo caricato dinamicamente
 * @param query Query testuale inserita dall'utente
 * @returns Sottoinsieme ordinato e limitato di esercizi
 */
export function filterPaletteExercises(
  exercises: readonly Exercise[],
  query: string
): readonly Exercise[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return exercises.slice(0, COMMAND_PALETTE_INITIAL_EXERCISE_LIMIT);
  }

  const tokens = normalizedQuery.split(/\s+/).filter((token) => token.length > 0);
  const matched: Array<{ exercise: Exercise; score: number }> = [];

  for (const exercise of exercises) {
    const searchable = [
      exercise.name,
      exercise.nameEn ?? '',
      exercise.primaryMuscle,
      ...(exercise.secondaryMuscles ?? []),
      ...exercise.muscles,
      exercise.equipment,
      exercise.quality,
      exercise.level,
      ...(exercise.tags ?? [])
    ]
      .join(' ')
      .toLowerCase();

    if (matchesAllTokens(searchable, tokens)) {
      matched.push({
        exercise,
        score: scoreExerciseMatch(exercise, normalizedQuery, tokens)
      });
    }
  }

  matched.sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name, 'it'));
  return matched.slice(0, COMMAND_PALETTE_MAX_EXERCISE_RESULTS).map((entry) => entry.exercise);
}

/**
 * Calcola il nuovo indice attivo alla pressione di ArrowDown / ArrowUp con wrap circolare.
 * @param currentIndex Indice attuale selezionato
 * @param totalCount Numero totale di elementi nella lista piatta
 * @param direction Direzione dello spostamento (`1` giu, `-1` su)
 * @returns Prossimo indice valido oppure `-1` se lista vuota
 */
export function computeNextPaletteIndex(
  currentIndex: number,
  totalCount: number,
  direction: 1 | -1
): number {
  if (totalCount <= 0) {
    return EMPTY_INDEX;
  }
  if (currentIndex < 0 || currentIndex >= totalCount) {
    return direction === 1 ? 0 : totalCount - 1;
  }
  return (currentIndex + direction + totalCount) % totalCount;
}

// ============================================================================
// COMPONENTE PRINCIPALE
// ============================================================================

/**
 * Modale di ricerca rapida accessibile via Cmd/Ctrl+K con focus trap WAI-ARIA,
 * navigazione a tastiera (ArrowUp/ArrowDown/Enter/Escape) e filtro Tier-safe.
 * @param props Stato apertura, callback di chiusura/navigazione e override opzionale esercizi
 * @returns Finestra modale dark glassmorphic oppure null quando chiusa
 */
export const GlobalCommandPalette: React.FC<GlobalCommandPaletteProps> = ({
  isOpen,
  onClose,
  onSelectModule,
  exercisesOverride
}) => {
  const { isModuleAllowed, isTier1 } = useTier();
  const {
    allAthletes,
    teams,
    selectedAthlete,
    selectedTeam,
    selectAthleteAndMode,
    selectTeamAndMode
  } = useAthleteContext();

  const [query, setQuery] = useState<string>('');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [exercises, setExercises] = useState<readonly Exercise[]>(
    () => exercisesOverride ?? cachedExercises ?? []
  );
  const [isLoadingExercises, setIsLoadingExercises] = useState<boolean>(false);
  const [exerciseLoadError, setExerciseLoadError] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
    initialFocusRef: inputRef
  });

  // Reset stato locale ad ogni apertura della palette.
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [isOpen]);

  // Caricamento dinamico lazy degli esercizi alla prima apertura per preservare code splitting.
  useEffect(() => {
    if (!isOpen || exercisesOverride !== undefined || cachedExercises !== null) {
      if (exercisesOverride !== undefined) {
        setExercises(exercisesOverride);
      }
      return;
    }

    let cancelled = false;
    setIsLoadingExercises(true);
    setExerciseLoadError(false);

    import('../../data/exercises')
      .then((catalogModule) => {
        if (cancelled) {
          return;
        }
        const loaded = catalogModule.getAllExercises();
        cachedExercises = loaded;
        setExercises(loaded);
        setIsLoadingExercises(false);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setExerciseLoadError(true);
        setIsLoadingExercises(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, exercisesOverride]);

  const teamNameById = useMemo<ReadonlyMap<string, string>>(() => {
    const map = new Map<string, string>();
    for (const team of teams) {
      map.set(team.id, team.name);
    }
    return map;
  }, [teams]);

  const normalizedQuery = normalizeSearchText(query);
  const queryTokens = useMemo<readonly string[]>(
    () => (normalizedQuery ? normalizedQuery.split(/\s+/).filter((t) => t.length > 0) : []),
    [normalizedQuery]
  );

  // Categoria 1: Moduli strettamente filtrati secondo i permessi reali del Tier attivo.
  const moduleItems = useMemo<readonly CommandPaletteItem[]>(() => {
    const allModules = [...CANONICAL_MODULES, ...WORKSPACE_SECONDARY_MODULES];
    const allowedModules = allModules.filter((mod) => isModuleAllowed(mod.id));

    return allowedModules
      .filter((mod) => {
        if (queryTokens.length === 0) {
          return true;
        }
        const haystack = `${mod.label} ${mod.shortLabel} ${mod.description} ${mod.hash}`.toLowerCase();
        return matchesAllTokens(haystack, queryTokens);
      })
      .map((mod) => ({
        kind: 'module' as const,
        key: `mod:${mod.id}`,
        module: mod
      }));
  }, [isModuleAllowed, queryTokens]);

  // Categoria 2: Atleti e squadre dal contesto attivo (senza esporre ID tecnici).
  const contextItems = useMemo<readonly CommandPaletteItem[]>(() => {
    const items: CommandPaletteItem[] = [];

    for (const ath of allAthletes) {
      const fullName = `${ath.name} ${ath.surname}`;
      const roleLabel = formatTacticalRoleLabel(ath.tacticalRole);
      const teamName = ath.teamId ? teamNameById.get(ath.teamId) : undefined;
      const haystack = `${fullName} ${roleLabel} ${teamName ?? ''}`.toLowerCase();

      if (matchesAllTokens(haystack, queryTokens)) {
        items.push({
          kind: 'athlete',
          key: `ath:${ath.id}`,
          athlete: ath,
          teamName
        });
      }
    }

    if (!isTier1) {
      for (const team of teams) {
        const haystack = `${team.name} ${team.clubCode}`.toLowerCase();
        if (matchesAllTokens(haystack, queryTokens)) {
          items.push({
            kind: 'team',
            key: `team:${team.id}`,
            team
          });
        }
      }
    }

    return items;
  }, [allAthletes, teams, teamNameById, isTier1, queryTokens]);

  // Categoria 3: Esercizi dal catalogo caricato dinamicamente (limitati per prestazioni).
  const exerciseItems = useMemo<readonly CommandPaletteItem[]>(() => {
    const matchedExercises = filterPaletteExercises(exercises, query);
    return matchedExercises.map((exercise) => ({
      kind: 'exercise' as const,
      key: `ex:${exercise.id}`,
      exercise
    }));
  }, [exercises, query]);

  const flatItems = useMemo<readonly CommandPaletteItem[]>(
    () => [...moduleItems, ...contextItems, ...exerciseItems],
    [moduleItems, contextItems, exerciseItems]
  );

  // Riallinea activeIndex quando cambia la lunghezza dei risultati.
  useEffect(() => {
    if (flatItems.length === 0) {
      setActiveIndex(EMPTY_INDEX);
      return;
    }
    setActiveIndex((prev) => (prev < 0 || prev >= flatItems.length ? 0 : prev));
  }, [flatItems.length]);

  // Mantiene visibile nello scroll l'opzione attiva durante la navigazione da tastiera.
  useEffect(() => {
    if (!isOpen || activeIndex < 0) {
      return;
    }
    const activeButton = optionRefs.current[activeIndex];
    if (activeButton && typeof activeButton.scrollIntoView === 'function') {
      activeButton.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex]);

  /**
   * Esegue l'azione corrispondente alla voce selezionata e chiude la palette.
   * @param item Elemento selezionato dall'utente (modulo, atleta, squadra o esercizio)
   */
  const executeItem = useCallback(
    (item: CommandPaletteItem): void => {
      onClose();

      if (item.kind === 'module') {
        onSelectModule(item.module.id);
        return;
      }

      if (item.kind === 'athlete') {
        selectAthleteAndMode(item.athlete.id);
        return;
      }

      if (item.kind === 'team') {
        selectTeamAndMode(item.team.id);
        return;
      }

      // Esercizio: naviga verso il catalogo preservando il parametro deep-link.
      if (isModuleAllowed(PALETTE_CATALOG_MODULE_ID)) {
        onSelectModule(PALETTE_CATALOG_MODULE_ID);
      }
      if (typeof window !== 'undefined') {
        window.location.hash = `${PALETTE_CATALOG_EXERCISE_HASH_PREFIX}${encodeURIComponent(item.exercise.id)}`;
      }
    },
    [onClose, onSelectModule, selectAthleteAndMode, selectTeamAndMode, isModuleAllowed]
  );

  /**
   * Gestisce la navigazione da tastiera ArrowUp / ArrowDown / Enter all'interno della palette.
   * @param event Evento tastiera sull'input di ricerca
   */
  const handleInputKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>): void => {
      if (event.key === PALETTE_KEY_ARROW_DOWN) {
        event.preventDefault();
        setActiveIndex((prev) => computeNextPaletteIndex(prev, flatItems.length, 1));
        return;
      }

      if (event.key === PALETTE_KEY_ARROW_UP) {
        event.preventDefault();
        setActiveIndex((prev) => computeNextPaletteIndex(prev, flatItems.length, -1));
        return;
      }

      if (event.key === PALETTE_KEY_ENTER) {
        const selectedItem =
          activeIndex >= 0 && activeIndex < flatItems.length ? flatItems[activeIndex] : undefined;
        if (selectedItem) {
          event.preventDefault();
          executeItem(selectedItem);
        }
      }
    },
    [flatItems, activeIndex, executeItem]
  );

  /**
   * Chiude la palette quando l'utente clicca sullo sfondo esterno al dialog.
   * @param event Evento click sull'overlay backdrop
   */
  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>): void => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    },
    [onClose]
  );

  if (!isOpen) {
    return null;
  }

  optionRefs.current = [];
  const activeOptionId =
    activeIndex >= 0 && activeIndex < flatItems.length
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  let runningFlatIndex = 0;

  /**
   * Renderizza una singola riga selezionabile nella lista dei risultati.
   * @param item Voce da renderizzare
   * @returns Elemento `<button role="option">` accessibile >= 44px
   */
  const renderOption = (item: CommandPaletteItem): React.ReactElement => {
    const currentIndex = runningFlatIndex;
    runningFlatIndex += 1;
    const isActive = currentIndex === activeIndex;
    const optionId = `${listboxId}-opt-${currentIndex}`;

    let primaryText = '';
    let secondaryText = '';
    let badgeText: string | null = null;
    let iconNode: React.ReactNode = null;

    if (item.kind === 'module') {
      primaryText = item.module.label;
      secondaryText = item.module.description;
      iconNode = <ModuleNavIcon moduleId={item.module.id} sizePx={COMMAND_PALETTE_ICON_SIZE_PX} />;
    } else if (item.kind === 'athlete') {
      primaryText = `${item.athlete.name} ${item.athlete.surname}`;
      const roleLabel = formatTacticalRoleLabel(item.athlete.tacticalRole);
      const statusLabel = AVAILABILITY_LABELS[item.athlete.availabilityStatus];
      secondaryText = item.teamName ? `${roleLabel} • ${item.teamName}` : roleLabel;
      badgeText = selectedAthlete?.id === item.athlete.id ? 'Attivo' : statusLabel;
      const dotColor = AVAILABILITY_COLORS[item.athlete.availabilityStatus];
      iconNode = (
        <span
          aria-hidden="true"
          style={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            backgroundColor: dotColor,
            flexShrink: 0
          }}
        />
      );
    } else if (item.kind === 'team') {
      primaryText = item.team.name;
      secondaryText = `Squadra • ${item.team.rosterAthleteIds.length} atleti`;
      badgeText = selectedTeam?.id === item.team.id ? 'Attiva' : null;
      iconNode = (
        <svg
          width={COMMAND_PALETTE_ICON_SIZE_PX}
          height={COMMAND_PALETTE_ICON_SIZE_PX}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    } else {
      primaryText = item.exercise.name;
      secondaryText = `${item.exercise.primaryMuscle} • ${item.exercise.equipment}`;
      badgeText = item.exercise.quality;
      iconNode = (
        <svg
          width={COMMAND_PALETTE_ICON_SIZE_PX}
          height={COMMAND_PALETTE_ICON_SIZE_PX}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6.5 6.5h11" />
          <path d="M6.5 17.5h11" />
          <path d="M3 10v4" />
          <path d="M21 10v4" />
          <rect x="6" y="4" width="3" height="16" rx="1" />
          <rect x="15" y="4" width="3" height="16" rx="1" />
        </svg>
      );
    }

    return (
      <button
        key={item.key}
        ref={(el) => {
          optionRefs.current[currentIndex] = el;
        }}
        id={optionId}
        type="button"
        role="option"
        aria-selected={isActive}
        onMouseEnter={() => setActiveIndex(currentIndex)}
        onClick={() => executeItem(item)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          width: '100%',
          minHeight: `${COMMAND_PALETTE_MIN_TOUCH_HEIGHT_PX}px`,
          padding: '0.6rem 0.85rem',
          borderRadius: '10px',
          border: isActive
            ? `1px solid ${COMMAND_PALETTE_ACTIVE_BORDER}`
            : '1px solid transparent',
          backgroundColor: isActive ? COMMAND_PALETTE_ACTIVE_BG : 'transparent',
          color: COMMAND_PALETTE_TEXT_PRIMARY,
          cursor: 'pointer',
          textAlign: 'left',
          boxSizing: 'border-box',
          minWidth: 0
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0, flex: 1 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              backgroundColor: isActive ? 'rgba(94, 106, 210, 0.25)' : 'rgba(255, 255, 255, 0.05)',
              color: isActive ? COMMAND_PALETTE_TEXT_PRIMARY : COMMAND_PALETTE_TEXT_SECONDARY,
              flexShrink: 0
            }}
          >
            {iconNode}
          </span>

          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
            <span
              style={{
                fontSize: '0.88rem',
                fontWeight: 600,
                color: COMMAND_PALETTE_TEXT_PRIMARY,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {primaryText}
            </span>
            <span
              style={{
                fontSize: '0.74rem',
                color: COMMAND_PALETTE_TEXT_SECONDARY,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {secondaryText}
            </span>
          </span>
        </span>

        {badgeText && (
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 600,
              color: COMMAND_PALETTE_TEXT_SECONDARY,
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              border: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`,
              borderRadius: '999px',
              padding: '0.18rem 0.55rem',
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            {badgeText}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      onClick={handleBackdropClick}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: COMMAND_PALETTE_Z_INDEX,
        backgroundColor: COMMAND_PALETTE_BACKDROP_BG,
        backdropFilter: `blur(${COMMAND_PALETTE_BLUR_PX}px)`,
        WebkitBackdropFilter: `blur(${COMMAND_PALETTE_BLUR_PX}px)`,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: `max(12px, ${COMMAND_PALETTE_TOP_OFFSET_VH})`,
        paddingLeft: '12px',
        paddingRight: '12px',
        paddingBottom: '12px',
        boxSizing: 'border-box',
        overflow: 'hidden'
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{
          width: `min(${COMMAND_PALETTE_MAX_WIDTH_PX}px, calc(100vw - ${COMMAND_PALETTE_VIEWPORT_MARGIN_PX}px))`,
          maxWidth: '100%',
          maxHeight: 'calc(100dvh - 24px)',
          backgroundColor: COMMAND_PALETTE_SURFACE_BG,
          border: `1px solid ${COMMAND_PALETTE_BORDER_COLOR}`,
          borderRadius: '16px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxSizing: 'border-box'
        }}
      >
        {/* Intestazione visibile compatta + descrizione accessibile */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            padding: '0.65rem 0.85rem 0.5rem',
            backgroundColor: COMMAND_PALETTE_HEADER_BG,
            borderBottom: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h2
              id={titleId}
              style={{
                margin: 0,
                fontSize: '0.92rem',
                fontWeight: 700,
                color: COMMAND_PALETTE_TEXT_PRIMARY
              }}
            >
              {PALETTE_TITLE}
            </h2>
            <p
              id={descriptionId}
              style={{
                margin: '0.15rem 0 0',
                fontSize: '0.72rem',
                color: COMMAND_PALETTE_TEXT_MUTED,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {PALETTE_DESCRIPTION}
            </p>
          </div>

          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Chiudi cerca rapida"
            title="Chiudi cerca rapida"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: `${COMMAND_PALETTE_MIN_TOUCH_HEIGHT_PX}px`,
              minHeight: `${COMMAND_PALETTE_MIN_TOUCH_HEIGHT_PX}px`,
              borderRadius: '10px',
              border: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`,
              backgroundColor: 'transparent',
              color: COMMAND_PALETTE_TEXT_SECONDARY,
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            <svg
              width={COMMAND_PALETTE_ICON_SIZE_PX}
              height={COMMAND_PALETTE_ICON_SIZE_PX}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Barra di ricerca principale */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.65rem 0.9rem',
            borderBottom: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`,
            boxSizing: 'border-box'
          }}
        >
          <svg
            width={COMMAND_PALETTE_ICON_SIZE_PX}
            height={COMMAND_PALETTE_ICON_SIZE_PX}
            viewBox="0 0 24 24"
            fill="none"
            stroke={COMMAND_PALETTE_TEXT_SECONDARY}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{ flexShrink: 0 }}
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>

          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label={PALETTE_INPUT_PLACEHOLDER}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={PALETTE_INPUT_PLACEHOLDER}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: `${COMMAND_PALETTE_MIN_TOUCH_HEIGHT_PX}px`,
              backgroundColor: 'transparent',
              border: 'none',
              color: COMMAND_PALETTE_TEXT_PRIMARY,
              fontSize: '0.95rem',
              fontFamily: 'inherit',
              padding: '0.25rem 0'
            }}
          />
        </div>

        {/* Lista risultati raggruppati */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Risultati ricerca rapida"
          style={{
            flex: 1,
            maxHeight: `${COMMAND_PALETTE_MAX_LIST_HEIGHT_PX}px`,
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: '0.6rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
            boxSizing: 'border-box'
          }}
        >
          {moduleItems.length > 0 && (
            <div role="group" aria-label={PALETTE_CATEGORY_MODULES} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: COMMAND_PALETTE_TEXT_MUTED,
                  padding: '0.15rem 0.7rem'
                }}
              >
                {PALETTE_CATEGORY_MODULES}
              </div>
              {moduleItems.map(renderOption)}
            </div>
          )}

          {contextItems.length > 0 && (
            <div role="group" aria-label={PALETTE_CATEGORY_CONTEXT} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: COMMAND_PALETTE_TEXT_MUTED,
                  padding: '0.15rem 0.7rem'
                }}
              >
                {PALETTE_CATEGORY_CONTEXT}
              </div>
              {contextItems.map(renderOption)}
            </div>
          )}

          {(exerciseItems.length > 0 || isLoadingExercises || exerciseLoadError) && (
            <div role="group" aria-label={PALETTE_CATEGORY_EXERCISES} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: COMMAND_PALETTE_TEXT_MUTED,
                  padding: '0.15rem 0.7rem'
                }}
              >
                {PALETTE_CATEGORY_EXERCISES}
              </div>
              {isLoadingExercises && (
                <div
                  role="status"
                  style={{
                    fontSize: '0.8rem',
                    color: COMMAND_PALETTE_TEXT_SECONDARY,
                    padding: '0.6rem 0.85rem'
                  }}
                >
                  {PALETTE_LOADING_EXERCISES}
                </div>
              )}
              {exerciseLoadError && (
                <div
                  role="status"
                  style={{
                    fontSize: '0.8rem',
                    color: COMMAND_PALETTE_ACCENT_INFO,
                    padding: '0.6rem 0.85rem'
                  }}
                >
                  {PALETTE_LOAD_ERROR}
                </div>
              )}
              {!isLoadingExercises && exerciseItems.map(renderOption)}
            </div>
          )}

          {flatItems.length === 0 && !isLoadingExercises && (
            <div
              role="status"
              style={{
                textAlign: 'center',
                padding: '2rem 1rem',
                fontSize: '0.88rem',
                color: COMMAND_PALETTE_TEXT_SECONDARY
              }}
            >
              {PALETTE_EMPTY_STATE}
            </div>
          )}
        </div>

        {/* Footer scorciatoie tastiera */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            padding: '0.55rem 0.9rem',
            borderTop: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`,
            backgroundColor: COMMAND_PALETTE_HEADER_BG,
            fontSize: '0.72rem',
            color: COMMAND_PALETTE_TEXT_MUTED
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <kbd
              style={{
                padding: '0.12rem 0.4rem',
                borderRadius: '5px',
                backgroundColor: COMMAND_PALETTE_KBD_BG,
                border: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`,
                color: COMMAND_PALETTE_TEXT_SECONDARY,
                fontFamily: 'inherit'
              }}
            >
              Frecce
            </kbd>
            <span>sposta</span>
            <kbd
              style={{
                padding: '0.12rem 0.4rem',
                borderRadius: '5px',
                backgroundColor: COMMAND_PALETTE_KBD_BG,
                border: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`,
                color: COMMAND_PALETTE_TEXT_SECONDARY,
                fontFamily: 'inherit'
              }}
            >
              Invio
            </kbd>
            <span>apri</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <kbd
              style={{
                padding: '0.12rem 0.4rem',
                borderRadius: '5px',
                backgroundColor: COMMAND_PALETTE_KBD_BG,
                border: `1px solid ${COMMAND_PALETTE_DIVIDER_COLOR}`,
                color: COMMAND_PALETTE_TEXT_SECONDARY,
                fontFamily: 'inherit'
              }}
            >
              Esc
            </kbd>
            <span>chiudi</span>
          </span>
        </div>
      </div>
    </div>
  );
};

export default GlobalCommandPalette;
