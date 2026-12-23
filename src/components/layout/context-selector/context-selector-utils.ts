/**
 * src/components/layout/context-selector/context-selector-utils.ts
 * Scopo: Costanti dimensionali/cromatiche, tipi pubblici e funzioni pure di
 *        localizzazione, formattazione e filtro per il selettore globale di contesto.
 * Usato da: src/components/layout/ContextSelectorDropdown.tsx e sottocomponenti in context-selector/.
 * Dipende da: src/types/index.ts, src/utils/number-format.ts.
 */

import { AthleticAvailabilityStatus, TacticalRole, Athlete, Team } from '../../../types';
import { formatLoad } from '../../../utils/number-format';

export const Z_INDEX_DROPDOWN = 60;
export const DROPDOWN_WIDTH_PX = 320;
export const POPOVER_VIEWPORT_MARGIN_PX = 24;
export const POPOVER_OFFSET_PX = 6;
export const POPOVER_BLUR_PX = 20;
export const TRIGGER_BLUR_PX = 12;
export const TRIGGER_MIN_HEIGHT_PX = 44;
export const CONTROL_MIN_HEIGHT_PX = 44;
export const LIST_MAX_HEIGHT_PX = 240;
export const TRANSITION_DURATION_MS = 150;
export const ITEM_TRANSITION_MS = 100;
export const STATUS_DOT_SIZE_PX = 8;
export const OPTION_DOT_SIZE_PX = 5;
export const CHEVRON_ICON_SIZE_PX = 16;
export const SEARCH_ICON_SIZE_PX = 14;
export const SEARCH_ICON_LEFT_PX = 8;
export const BORDER_RADIUS_TRIGGER_PX = 10;
export const BORDER_RADIUS_POPOVER_PX = 12;
export const BORDER_RADIUS_ITEM_PX = 6;
export const BORDER_RADIUS_PILL_PX = 999;
export const SELECTED_BORDER_WIDTH_PX = 3;

export const POPOVER_GLASS_BG = 'rgba(15, 23, 42, 0.98)';
export const SINGLE_ATHLETE_LOCK_TOOLTIP =
  'Gestione multi-atleta e squadre disponibile dal Piano Professionista';
export const TRIGGER_BG_CLOSED = 'rgba(15, 23, 42, 0.75)';
export const TRIGGER_BG_OPEN = 'rgba(30, 41, 59, 0.9)';
export const SEARCH_INPUT_BG = 'rgba(30, 41, 59, 0.6)';
export const TAB_ACTIVE_BG = 'rgba(56, 189, 248, 0.15)';
export const ITEM_SELECTED_BG = 'rgba(56, 189, 248, 0.12)';
export const ITEM_ACTIVE_BG = 'rgba(56, 189, 248, 0.08)';
export const CROSS_TEAM_BADGE_BG = 'rgba(148, 163, 184, 0.16)';
export const FOCUS_RING_OUTLINE = '2px solid #38bdf8';
export const FOCUS_RING_SHADOW = '0 0 0 3px rgba(56, 189, 248, 0.35)';
export const UNSET_INDEX = -1;
export const ARROW_DOWN_KEY = 'ArrowDown';
export const ARROW_UP_KEY = 'ArrowUp';
export const ENTER_KEY = 'Enter';
export const ROLE_TAB = 'tab';

export const AVAILABILITY_COLORS: Readonly<Record<AthleticAvailabilityStatus, string>> = Object.freeze({
  fit: '#10b981',
  caution: '#f59e0b',
  rehab: '#a855f7',
  injured: '#f43f5e',
});

export const AVAILABILITY_LABELS: Readonly<Record<AthleticAvailabilityStatus, string>> = Object.freeze({
  fit: 'Disponibile',
  caution: 'Carico Ridotto',
  rehab: 'Return-to-Play',
  injured: 'Blocco Clinico',
});

export const TACTICAL_ROLE_LABELS: Readonly<Record<TacticalRole, string>> = Object.freeze({
  goalkeeper: 'Portiere',
  center_back: 'Difensore Centrale',
  full_back: 'Terzino',
  defensive_midfielder: 'Mediano',
  central_midfielder: 'Centrocampista',
  attacking_midfielder: 'Trequartista',
  winger: 'Ala',
  striker: 'Attaccante',
  generic_athlete: 'Atleta Generico',
});

export type ContextSelectorTab = 'athletes' | 'teams';

export interface ContextSelectorDropdownProps {
  /** Permette di aprire il popover gia al primo render (utile per test SSR/statici). */
  defaultOpen?: boolean;
  /** Override esplicito del blocco singolo atleta (default derivato da `useTier().isTier1`). */
  enforceSingleAthlete?: boolean;
}

/**
 * Converte un identificativo di ruolo tattico `snake_case` nella relativa etichetta italiana leggibile.
 *
 * @param role Codice ruolo tattico dell'atleta
 * @returns Etichetta leggibile in italiano (fallback sicuro sul valore grezzo se non mappato)
 */
export function formatTacticalRoleLabel(role: TacticalRole): string {
  return TACTICAL_ROLE_LABELS[role] ?? role;
}

/**
 * Costruisce il sottotitolo anagrafico dell'atleta evitando stringhe `undefined kg` quando il peso e assente.
 *
 * @param athlete Record atleta da formattare
 * @returns Ruolo tattico leggibile ed eventuale massa corporea formattata in kg (ISO 80000-1)
 */
export function formatAthleteSubtitle(athlete: Athlete): string {
  const roleLabel = formatTacticalRoleLabel(athlete.tacticalRole);
  if (athlete.currentWeightKg !== undefined && Number.isFinite(athlete.currentWeightKg)) {
    return `${roleLabel} • ${formatLoad(athlete.currentWeightKg)}`;
  }
  return roleLabel;
}

/**
 * Filtra l'elenco globale degli atleti per nome completo, ruolo tattico localizzato o codice squadra.
 *
 * @param athletes Lista completa degli atleti accessibili
 * @param query Testo di ricerca inserito dall'utente
 * @param teamById Mappa opzionale ID squadra -> Team per filtrare anche per nome/codice club
 * @returns Sottoinsieme filtrato di atleti
 */
export function filterAthletesByQuery(
  athletes: readonly Athlete[],
  query: string,
  teamById?: ReadonlyMap<string, Team>
): readonly Athlete[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) {
    return athletes;
  }

  return athletes.filter((ath) => {
    const fullName = `${ath.name} ${ath.surname}`.toLowerCase();
    const rawRole = ath.tacticalRole.toLowerCase();
    const localizedRole = formatTacticalRoleLabel(ath.tacticalRole).toLowerCase();
    const team = ath.teamId && teamById ? teamById.get(ath.teamId) : undefined;
    const teamMatch = team
      ? team.name.toLowerCase().includes(normalizedQuery) ||
        team.clubCode.toLowerCase().includes(normalizedQuery)
      : false;

    return (
      fullName.includes(normalizedQuery) ||
      rawRole.includes(normalizedQuery) ||
      localizedRole.includes(normalizedQuery) ||
      teamMatch
    );
  });
}

/**
 * Filtra l'elenco delle squadre per nome o codice club.
 *
 * @param teams Lista delle squadre disponibili
 * @param query Testo di ricerca inserito dall'utente
 * @returns Sottoinsieme filtrato di squadre
 */
export function filterTeamsByQuery(
  teams: readonly Team[],
  query: string
): readonly Team[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) {
    return teams;
  }

  return teams.filter((team) => {
    return (
      team.name.toLowerCase().includes(normalizedQuery) ||
      team.clubCode.toLowerCase().includes(normalizedQuery)
    );
  });
}

/**
 * Ordina gli atleti privilegiando quelli appartenenti alla squadra attiva
 * mantenendo accessibili in <= 2 click anche gli atleti cross-team.
 *
 * @param athletes Lista completa degli atleti
 * @param selectedTeam Squadra correntemente selezionata (oppure `null`)
 * @returns Elenco ordinato con prima i membri del roster attivo
 */
export function orderAthletesByActiveTeam(
  athletes: readonly Athlete[],
  selectedTeam: Team | null
): readonly Athlete[] {
  if (!selectedTeam) {
    return athletes;
  }
  const activeRosterSet = new Set(selectedTeam.rosterAthleteIds);
  const inActiveTeam: Athlete[] = [];
  const crossTeam: Athlete[] = [];
  for (const ath of athletes) {
    if (activeRosterSet.has(ath.id) || ath.teamId === selectedTeam.id) {
      inActiveTeam.push(ath);
    } else {
      crossTeam.push(ath);
    }
  }
  return [...inActiveTeam, ...crossTeam];
}
