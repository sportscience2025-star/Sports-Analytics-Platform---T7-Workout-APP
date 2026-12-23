/**
 * src/features/programming/microcycle-mdx/mdxConstants.ts
 * Scopo: Costanti, tipi pubblici e funzioni pure di supporto per il modulo microciclo MD-X di squadra.
 * Usato da: TeamMicrocycleMDXView.tsx e sotto-componenti in microcycle-mdx/.
 * Dipende da: ../../types/athlete, ../../types/program, ../../services/api/team-microcycle-client.
 */

import type { Athlete, TacticalRole } from '../../../types/athlete';
import type { FormattedExercise } from '../../../types/program';
import {
  CONGESTED_THREE_MATCH_WEEK,
  CONGESTED_TWO_MATCH_WEEK,
  MAX_SEASON_WEEKS,
  RTP_TOTAL_PHASES,
  type MatchCongestionMode,
} from '../../../services/api/team-microcycle-client';

export type TeamMicrocycleSubTab = 'mdx' | 'season_52' | 'coach_style' | 'rtp_6_phases';

export const VIEW_RADIUS_PX = 16;
export const DEFAULT_MINUTES_STARTER = 86;
export const DEFAULT_MINUTES_SUB = 32;
export const DEFAULT_MINUTES_RESERVE = 0;
export const MIN_SIM_MINUTES = 0;
export const MAX_SIM_MINUTES = 120;
export const MINUTES_STEP_DELTA = 15;
export const PERCENT_DIVISOR = 100;

export const HASH_ANALYSIS = '#analisi';
export const HASH_ROSTER = '#roster';
export const HASH_CATALOG_4K = '#catalog-elite-4k';

export const SUCCESS_TEXT_SAFE = '#34D399';
export const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
export const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';
export const INFO_SURFACE_BG = 'rgba(56, 189, 248, 0.14)';
export const INFO_BORDER_COLOR = 'rgba(56, 189, 248, 0.42)';

export const TACTICAL_ROLE_LABELS: Readonly<Record<TacticalRole, string>> = Object.freeze({
  goalkeeper: 'Portiere',
  center_back: 'Difensore Centrale',
  full_back: 'Terzino / Esterno',
  defensive_midfielder: 'Mediano',
  central_midfielder: 'Centrocampista',
  attacking_midfielder: 'Trequartista',
  winger: 'Ala',
  striker: 'Attaccante',
  generic_athlete: 'Atleta Polivalente',
});

export const SUB_TABS: ReadonlyArray<{
  readonly id: TeamMicrocycleSubTab;
  readonly label: string;
}> = Object.freeze([
  { id: 'mdx', label: 'Microciclo MD-X' },
  { id: 'season_52', label: `Stagione ${MAX_SEASON_WEEKS} Settimane` },
  { id: 'coach_style', label: 'Stile & Metodologia' },
  { id: 'rtp_6_phases', label: `Protocolli RTP (${RTP_TOTAL_PHASES} Fasi)` },
]);

export const CONGESTION_OPTIONS: ReadonlyArray<{
  readonly mode: MatchCongestionMode;
  readonly label: string;
  readonly detail: string;
}> = Object.freeze([
  {
    mode: 'standard_1_match',
    label: 'Settimana Standard (1 Gara)',
    detail: 'Ciclo completo MD+1 / MD-4 / MD-3 / MD-2 / MD-1 / MD',
  },
  {
    mode: 'congested_2_matches',
    label: `Congestionata (${CONGESTED_TWO_MATCH_WEEK} Gare)`,
    detail: 'Doppio impegno settimanale con rotazione Titolari/Riserve',
  },
  {
    mode: 'congested_3_matches',
    label: `Ultra-Congestionata (${CONGESTED_THREE_MATCH_WEEK} Gare)`,
    detail: '3 gare in 7 giorni: rigenerazione prioritaria e micro-dosi',
  },
]);

export interface TeamMicrocycleMDXViewProps {
  /** Tab interna iniziale opzionale (default `'mdx'`). */
  readonly initialTab?: TeamMicrocycleSubTab;
  /** Callback verso `ProgrammingView` / `WorkoutPlayerView` per avviare una seduta MD-X live. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[]
  ) => void;
}

/**
 * Determina il minutaggio simulato iniziale per un atleta del roster in base a stato e indice.
 *
 * @param athlete - Profilo atleta del roster
 * @param index - Posizione nella lista roster
 * @returns Minuti simulati iniziali compresi in [0..120]
 */
export function resolveDefaultMinutesForAthlete(athlete: Athlete, index: number): number {
  if (athlete.availabilityStatus === 'injured' || athlete.availabilityStatus === 'rehab') {
    return DEFAULT_MINUTES_RESERVE;
  }
  return index % 2 === 0 ? DEFAULT_MINUTES_STARTER : DEFAULT_MINUTES_SUB;
}

/**
 * Formatta un valore numerico antropometrico evitando `NaN` o `undefined`.
 *
 * @param value - Valore numerico opzionale
 * @param unit - Unità SI da appendere
 * @returns Stringa sicura per UI
 */
export function formatSafeMetric(value: number | undefined, unit: string): string {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return `${value} ${unit}`;
  }
  return 'N/D';
}
