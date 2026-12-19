/**
 * src/features/programming/TeamMicrocycleMDXView.tsx
 * Workspace Tier 3 Elite Club Bunker per TASK-022 (FLOW-3C #15):
 * - Protetto da `FeatureGate` `requiredTier="tier3"` (zero `TierGatedAdBanner`)
 * - Selettore settimana standard (1 gara) vs congestionata (2 o 3 gare settimanali)
 * - Split automatico Titolari (>= 60 min) vs Panchinari/Riserve (< 60 min) sul roster reale con simulazione minutaggio
 * - Sezione antropometria e telemetria integrata con link diretti a `#analisi` e `#roster`
 * - Condivisione scheda atleta con link diretto a `#catalog-elite-4k` e lancio in `WorkoutPlayerView`
 * - Navigazione interna tra `Microciclo MD-X`, `Stagione 52 Settimane`, `Coach Style Cloning` e `Protocolli RTP (6 Fasi)`.
 *
 * Conforme ad ADR-01 (Thin-Client), ADR-02 (Silo 2 Bunker), Regola 01 (strict TS, zero any, zero emoji)
 * e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import type { Athlete, TacticalRole } from '../../types/athlete';
import type { FormattedExercise } from '../../types/program';
import { TIER_LEVEL_ELITE } from '../../types/tier';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { RtpStatusTrafficLight } from '../roster/RtpStatusTrafficLight';
import {
  CONGESTED_THREE_MATCH_WEEK,
  CONGESTED_TWO_MATCH_WEEK,
  DEFAULT_SEASON_WEEKS,
  MAX_SEASON_WEEKS,
  MINUTES_STARTER_THRESHOLD,
  RTP_TOTAL_PHASES,
  buildTeamMicrocyclePlan,
  buildVirtual52WeekSeason,
  type CoachStyleProfile,
  type MatchCongestionMode,
  type MdxAthleteInput,
  type MdxDayPrescription,
  type SeasonWeekPlan,
} from '../../services/api/team-microcycle-client';
import { AnnualSeasonPlanner } from './AnnualSeasonPlanner';
import { CoachStyleCloningCard } from './CoachStyleCloningCard';
import { RtpRehabProtocolPlanner } from './RtpRehabProtocolPlanner';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE VIEW & NAVIGAZIONE INTERNA (REGOLA 02)
// ============================================================================

export type TeamMicrocycleSubTab = 'mdx' | 'season_52' | 'coach_style' | 'rtp_6_phases';

const VIEW_RADIUS_PX = 16;
const DEFAULT_MINUTES_STARTER = 86;
const DEFAULT_MINUTES_SUB = 32;
const DEFAULT_MINUTES_RESERVE = 0;
const MIN_SIM_MINUTES = 0;
const MAX_SIM_MINUTES = 120;
const MINUTES_STEP_DELTA = 15;
const PERCENT_DIVISOR = 100;

const HASH_ANALYSIS = '#analisi';
const HASH_ROSTER = '#roster';
const HASH_CATALOG_4K = '#catalog-elite-4k';

const SUCCESS_TEXT_SAFE = '#34D399';
const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';
const INFO_SURFACE_BG = 'rgba(56, 189, 248, 0.14)';
const INFO_BORDER_COLOR = 'rgba(56, 189, 248, 0.42)';

const TACTICAL_ROLE_LABELS: Readonly<Record<TacticalRole, string>> = Object.freeze({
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

const SUB_TABS: ReadonlyArray<{
  readonly id: TeamMicrocycleSubTab;
  readonly label: string;
}> = Object.freeze([
  { id: 'mdx', label: 'Microciclo MD-X' },
  { id: 'season_52', label: `Stagione ${MAX_SEASON_WEEKS} Settimane` },
  { id: 'coach_style', label: 'Coach Style Cloning' },
  { id: 'rtp_6_phases', label: `Protocolli RTP (${RTP_TOTAL_PHASES} Fasi)` },
]);

const CONGESTION_OPTIONS: ReadonlyArray<{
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
function resolveDefaultMinutesForAthlete(athlete: Athlete, index: number): number {
  if (athlete.availabilityStatus === 'injured' || athlete.availabilityStatus === 'rehab') {
    return DEFAULT_MINUTES_RESERVE;
  }
  return index % 2 === 0 ? DEFAULT_MINUTES_STARTER : DEFAULT_MINUTES_SUB;
}

/**
 * Formatta un valore numerico antropometrico evitando `NaN` o `undefined`.
 *
 * @param value - Valore numerico opzionale
 * @param unit - Unita SI da appendere
 * @returns Stringa sicura per UI
 */
function formatSafeMetric(value: number | undefined, unit: string): string {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return `${value} ${unit}`;
  }
  return 'N/D';
}

/**
 * Contenuto operativo interno della vista Team Microcycle MD-X (renderizzato solo dentro FeatureGate Tier 3).
 *
 * @param props - Tab iniziale e callback di avvio nel Workout Player
 * @returns Interfaccia Dark Cockpit completa per microciclo MD-X, stagione 52 sett., Coach Style e RTP
 */
const TeamMicrocycleMDXWorkspace: React.FC<TeamMicrocycleMDXViewProps> = ({
  initialTab = 'mdx',
  onLaunchSessionInPlayer,
}) => {
  const { tier, role, hasClinicalLicense, dataSilo } = useTier();
  const {
    roster,
    allAthletes,
    selectedTeam,
    selectedAthlete,
    teamName,
    athleteFullName,
  } = useAthleteContext();

  const effectiveAthletes = useMemo<readonly Athlete[]>(
    () => (roster.length > 0 ? roster : allAthletes),
    [roster, allAthletes]
  );

  const [activeTab, setActiveTab] = useState<TeamMicrocycleSubTab>(initialTab);
  const [seasonTotalWeeks, setSeasonTotalWeeks] = useState<number>(MAX_SEASON_WEEKS);
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(1);
  const [congestionMode, setCongestionMode] =
    useState<MatchCongestionMode>('standard_1_match');
  const [selectedWeekIsDeload, setSelectedWeekIsDeload] = useState<boolean>(false);
  const [selectedWeekTargetLoadPct, setSelectedWeekTargetLoadPct] = useState<number | undefined>(
    undefined
  );
  const [minutesByAthleteId, setMinutesByAthleteId] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    effectiveAthletes.forEach((ath, index) => {
      initial[ath.id] = resolveDefaultMinutesForAthlete(ath, index);
    });
    return initial;
  });
  const [syncedStyleProfile, setSyncedStyleProfile] = useState<CoachStyleProfile | null>(null);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(0);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const lastTeamIdRef = useRef<string | undefined>(selectedTeam?.id);
  const lastAthleteIdRef = useRef<string | undefined>(selectedAthlete?.id);

  // Reset feedback condivisione e pulizia mappa minuti al cambio atleta o squadra
  useEffect(() => {
    const currentTeamId = selectedTeam?.id;
    const currentAthleteId = selectedAthlete?.id;
    const teamChanged = currentTeamId !== lastTeamIdRef.current;
    const athleteChanged = currentAthleteId !== lastAthleteIdRef.current;

    if (teamChanged || athleteChanged) {
      lastTeamIdRef.current = currentTeamId;
      lastAthleteIdRef.current = currentAthleteId;
      setShareFeedback(null);
    }

    setMinutesByAthleteId((prev) => {
      const next: Record<string, number> = {};
      effectiveAthletes.forEach((ath, index) => {
        if (!teamChanged && typeof prev[ath.id] === 'number' && Number.isFinite(prev[ath.id])) {
          next[ath.id] = prev[ath.id];
        } else {
          next[ath.id] = resolveDefaultMinutesForAthlete(ath, index);
        }
      });
      return next;
    });
  }, [selectedTeam?.id, selectedAthlete?.id, effectiveAthletes]);

  const seasonWeeks = useMemo<readonly SeasonWeekPlan[]>(
    () => buildVirtual52WeekSeason(seasonTotalWeeks),
    [seasonTotalWeeks]
  );

  const mdxAthleteInputs = useMemo<readonly MdxAthleteInput[]>(
    () =>
      effectiveAthletes.map((ath, index) => {
        const storedMinutes = minutesByAthleteId[ath.id];
        const minutesPlayed =
          typeof storedMinutes === 'number' && Number.isFinite(storedMinutes)
            ? storedMinutes
            : resolveDefaultMinutesForAthlete(ath, index);
        return {
          athleteId: ath.id,
          athleteName: `${ath.name} ${ath.surname}`.trim() || 'Atleta',
          tacticalRole: ath.tacticalRole,
          minutesPlayedLastMatch: minutesPlayed,
          availabilityStatus: ath.availabilityStatus,
        };
      }),
    [effectiveAthletes, minutesByAthleteId]
  );

  const activeClubId = sanitizeDisplayText(selectedTeam?.clubCode, 'T7-CLUB');
  const activeTeamId = sanitizeDisplayText(selectedTeam?.id, 'team_pro_01');
  const activeTeamLabel = sanitizeDisplayText(teamName, 'T7 Elite Squad');

  const microcyclePlan = useMemo(
    () =>
      buildTeamMicrocyclePlan({
        teamId: activeTeamId,
        clubId: activeClubId,
        seasonWeekNumber: selectedWeekNumber,
        congestionMode,
        isDeloadWeek: selectedWeekIsDeload,
        targetWeeklyLoadPct: selectedWeekTargetLoadPct,
        athletes: mdxAthleteInputs,
        coachStyleProfile: syncedStyleProfile ?? undefined,
      }),
    [
      activeTeamId,
      activeClubId,
      selectedWeekNumber,
      congestionMode,
      selectedWeekIsDeload,
      selectedWeekTargetLoadPct,
      mdxAthleteInputs,
      syncedStyleProfile,
    ]
  );

  const activeDay: MdxDayPrescription = useMemo(
    () => microcyclePlan.days[selectedDayIndex] ?? microcyclePlan.days[0],
    [microcyclePlan.days, selectedDayIndex]
  );

  const cohortCounts = useMemo(() => {
    let starters = 0;
    let reserves = 0;
    for (const split of microcyclePlan.athleteSplits) {
      if (split.cohort === 'starter') {
        starters += 1;
      } else {
        reserves += 1;
      }
    }
    return { starters, reserves };
  }, [microcyclePlan.athleteSplits]);

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  const updateAthleteMinutes = useCallback((athleteId: string, rawMinutes: number): void => {
    const safeMinutes = Number.isFinite(rawMinutes)
      ? Math.max(MIN_SIM_MINUTES, Math.min(MAX_SIM_MINUTES, Math.round(rawMinutes)))
      : MIN_SIM_MINUTES;
    setMinutesByAthleteId((prev) => ({
      ...prev,
      [athleteId]: safeMinutes,
    }));
  }, []);

  const handleSelectSeasonWeek = useCallback((week: SeasonWeekPlan): void => {
    setSelectedWeekNumber(week.weekNumber);
    setCongestionMode(week.congestionMode);
    setSelectedWeekIsDeload(week.isDeloadWeek);
    setSelectedWeekTargetLoadPct(week.targetWeeklyLoadPct);
    setSelectedDayIndex(0);
    setActiveTab('mdx');
  }, []);

  const handleChangeSeasonWeeks = useCallback((nextTotalWeeks: number): void => {
    const safeTotal =
      nextTotalWeeks === DEFAULT_SEASON_WEEKS ? DEFAULT_SEASON_WEEKS : MAX_SEASON_WEEKS;
    setSeasonTotalWeeks(safeTotal);
    setSelectedWeekNumber((prev) => Math.min(prev, safeTotal));
  }, []);

  const handleShareAthleteCard = useCallback((): void => {
    const targetName = sanitizeDisplayText(athleteFullName, 'Atleta Selezionato');
    setShareFeedback(
      `Scheda ${activeDay.dayCode} (${activeDay.dayLabel}) preparata per ${targetName} con collegamento video 4K #catalog-elite-4k (ID esercizio: ${activeDay.video4kExerciseId}).`
    );
  }, [athleteFullName, activeDay]);

  const activeAthleteSafeName = sanitizeDisplayText(
    athleteFullName,
    effectiveAthletes[0]
      ? `${effectiveAthletes[0].name} ${effectiveAthletes[0].surname}`
      : 'Atleta Club'
  );
  const activeAthleteSafeId =
    selectedAthlete?.id ?? effectiveAthletes[0]?.id ?? 'ath_01';
  const activeAthleteStatus =
    selectedAthlete?.availabilityStatus ??
    effectiveAthletes[0]?.availabilityStatus ??
    'fit';
  const isSelectedAthleteRestrictedFromStandardSession =
    activeAthleteStatus === 'injured' || activeAthleteStatus === 'rehab';

  const handleLaunchPlayer = useCallback(
    (cohortType: 'starter' | 'reserve'): void => {
      if (isSelectedAthleteRestrictedFromStandardSession) {
        return;
      }
      if (typeof onLaunchSessionInPlayer !== 'function') {
        return;
      }
      const exercises =
        cohortType === 'starter'
          ? activeDay.starterExercises
          : activeDay.reserveExercises;
      const cohortLabel = cohortType === 'starter' ? 'Titolari (>=60m)' : 'Riserve (<60m)';
      onLaunchSessionInPlayer(
        `${activeDay.dayCode} • ${cohortLabel} • Sett. ${selectedWeekNumber}`,
        exercises
      );
    },
    [
      isSelectedAthleteRestrictedFromStandardSession,
      onLaunchSessionInPlayer,
      activeDay,
      selectedWeekNumber,
    ]
  );

  const dualRoleText = selectedAthlete?.dualRole
    ? selectedAthlete.dualRole.secondaryRole
      ? `${TACTICAL_ROLE_LABELS[selectedAthlete.dualRole.primaryRole]} (${Math.round(
          selectedAthlete.dualRole.primaryWeight * PERCENT_DIVISOR
        )}%) / ${TACTICAL_ROLE_LABELS[selectedAthlete.dualRole.secondaryRole]} (${Math.round(
          (selectedAthlete.dualRole.secondaryWeight ?? 0) * PERCENT_DIVISOR
        )}%)`
      : `${TACTICAL_ROLE_LABELS[selectedAthlete.dualRole.primaryRole]} (${Math.round(
          selectedAthlete.dualRole.primaryWeight * PERCENT_DIVISOR
        )}%)`
    : selectedAthlete
    ? TACTICAL_ROLE_LABELS[selectedAthlete.tacticalRole]
    : 'N/D';

  return (
    <div
      data-team-microcycle-view="tier3"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        padding: '0.85rem',
        borderRadius: `${VIEW_RADIUS_PX}px`,
        backgroundColor: SURFACE_DARK_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        color: TEXT_PRIMARY_CONTRAST,
        boxSizing: 'border-box',
        minWidth: 0,
      }}
    >
      {/* Intestazione Club Bunker & Selezione Tab */}
      <header
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          padding: '0.85rem',
          borderRadius: '14px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
            <h2
              style={{
                margin: 0,
                fontSize: '1.15rem',
                fontWeight: 800,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              Piano squadra e stagione (52 Settimane)
            </h2>
            <span style={{ fontSize: '0.82rem', color: TEXT_SECONDARY_CONTRAST }}>
              Squadra: {activeTeamLabel} | Settimana {selectedWeekNumber}/{seasonTotalWeeks}
              {selectedWeekIsDeload ? ' [SCARICO -40%]' : ''}
              {typeof selectedWeekTargetLoadPct === 'number'
                ? ` | Target Carico ${selectedWeekTargetLoadPct}%`
                : ''}
            </span>
          </div>

          <span
            style={{
              padding: '0.3rem 0.75rem',
              borderRadius: '999px',
              backgroundColor: INFO_SURFACE_BG,
              border: `1px solid ${INFO_BORDER_COLOR}`,
              color: ACCENT_CYAN,
              fontSize: '0.74rem',
              fontWeight: 700,
            }}
          >
            Soglia Titolari {MINUTES_STARTER_THRESHOLD} min
          </span>
        </div>

        {/* Navigazione interna tra le 4 sotto-viste */}
        <nav
          role="tablist"
          aria-label="Sezioni programmazione squadra e stagione"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          {SUB_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`mdx-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`mdx-tabpanel-${tab.id}`}
                data-mdx-tab={tab.id}
                onClick={() => setActiveTab(tab.id)}
                onFocus={(e) => handleFocus(`tab-${tab.id}`, e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.5rem 0.95rem',
                  borderRadius: '10px',
                  border: `1px solid ${isActive ? ACCENT_INDIGO : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: isActive
                    ? 'rgba(94, 106, 210, 0.24)'
                    : SURFACE_SUBTLE_BG,
                  color: isActive ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === `tab-${tab.id}`),
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* TAB 1: MICROCICLO MD-X + SPLIT ROSTER + ANTROPOMETRIA + PLAYER */}
      {activeTab === 'mdx' && (
        <div
          role="tabpanel"
          id="mdx-tabpanel-mdx"
          aria-labelledby="mdx-tab-mdx"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', minWidth: 0 }}
        >
          {/* Selettore Congestione Settimanale (1, 2, 3 gare) */}
          <section
            aria-label="Configurazione Congestione Settimanale MD-X"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              padding: '0.85rem',
              borderRadius: '14px',
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: '0.98rem',
                  fontWeight: 700,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                Modalità Settimana &amp; Congestione Gare (Settimana {selectedWeekNumber})
              </h3>
              <span style={{ fontSize: '0.76rem', color: ACCENT_CYAN, fontWeight: 700 }}>
                {microcyclePlan.matchCount} {microcyclePlan.matchCount === 1 ? 'Gara' : 'Gare'} in programma
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: '0.65rem',
              }}
            >
              {CONGESTION_OPTIONS.map((option) => {
                const isSelected = congestionMode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    aria-pressed={isSelected}
                    data-congestion-option={option.mode}
                    onClick={() => {
                      setCongestionMode(option.mode);
                      setSelectedDayIndex(0);
                    }}
                    onFocus={(e) => handleFocus(`congestion-${option.mode}`, e)}
                    onBlur={handleBlur}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.75rem 0.9rem',
                      borderRadius: '12px',
                      textAlign: 'left',
                      border: `1px solid ${
                        isSelected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE
                      }`,
                      backgroundColor: isSelected
                        ? INFO_SURFACE_BG
                        : SURFACE_DARK_BG,
                      color: TEXT_PRIMARY_CONTRAST,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.25rem',
                      ...getCommonFocusStyle(focusedId === `congestion-${option.mode}`),
                    }}
                  >
                    <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                      {option.label}
                    </span>
                    <span style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                      {option.detail}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Split Automatico Titolari (>= 60 min) vs Riserve (< 60 min) */}
          <section
            aria-label="Split Automatico Carico Titolari e Riserve"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              padding: '0.85rem',
              borderRadius: '14px',
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.6rem',
              }}
            >
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: '0.98rem',
                    fontWeight: 700,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                >
                  Split Automatico Rosa (Soglia {MINUTES_STARTER_THRESHOLD} minuti)
                </h3>
                <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
                  Titolari (&gt;= {MINUTES_STARTER_THRESHOLD} min): {cohortCounts.starters} | Panchinari/Riserve (&lt; {MINUTES_STARTER_THRESHOLD} min): {cohortCounts.reserves}
                </span>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 275px), 1fr))',
                gap: '0.75rem',
              }}
            >
              {microcyclePlan.athleteSplits.map((entry) => {
                const isStarter = entry.cohort === 'starter';
                return (
                  <div
                    key={entry.athleteId}
                    data-athlete-split-id={entry.athleteId}
                    data-cohort={entry.cohort}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                      padding: '0.85rem',
                      borderRadius: '12px',
                      backgroundColor: SURFACE_DARK_BG,
                      border: `1px solid ${
                        isStarter ? SUCCESS_BORDER_COLOR : WARNING_BORDER_COLOR
                      }`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>
                        {entry.athleteName}
                      </span>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.55rem',
                          borderRadius: '999px',
                          backgroundColor: isStarter
                            ? SUCCESS_SURFACE_BG
                            : WARNING_SURFACE_BG,
                          border: `1px solid ${
                            isStarter ? SUCCESS_BORDER_COLOR : WARNING_BORDER_COLOR
                          }`,
                          color: isStarter ? SUCCESS_TEXT_SAFE : WARNING_TEXT_SAFE,
                        }}
                      >
                        {isStarter ? 'TITOLARE' : 'RISERVA / COMPENSO'}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>
                        {TACTICAL_ROLE_LABELS[entry.tacticalRole]} | Vol. x{entry.targetVolumeMultiplier.toFixed(2)}
                      </span>
                      <RtpStatusTrafficLight status={entry.availabilityStatus} compact />
                    </div>

                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.74rem',
                        color: TEXT_MUTED_SAFE,
                        lineHeight: 1.4,
                      }}
                    >
                      {entry.recommendedFocus}
                    </p>

                    {/* Controllo simulazione minutaggio partita >= 44px */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: '0.74rem', fontWeight: 700, color: ACCENT_CYAN }}>
                        Minuti gara: {entry.minutesPlayedLastMatch} min
                      </span>
                      <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                        <button
                          type="button"
                          aria-label={`Riduci minuti ${entry.athleteName}`}
                          onClick={() =>
                            updateAthleteMinutes(
                              entry.athleteId,
                              entry.minutesPlayedLastMatch - MINUTES_STEP_DELTA
                            )
                          }
                          style={{
                            minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            borderRadius: '8px',
                            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                            backgroundColor: SURFACE_SUBTLE_BG,
                            color: TEXT_PRIMARY_CONTRAST,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          -{MINUTES_STEP_DELTA}m
                        </button>
                        <button
                          type="button"
                          aria-label={`Aumenta minuti ${entry.athleteName}`}
                          onClick={() =>
                            updateAthleteMinutes(
                              entry.athleteId,
                              entry.minutesPlayedLastMatch + MINUTES_STEP_DELTA
                            )
                          }
                          style={{
                            minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                            borderRadius: '8px',
                            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                            backgroundColor: SURFACE_SUBTLE_BG,
                            color: TEXT_PRIMARY_CONTRAST,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          +{MINUTES_STEP_DELTA}m
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Antropometria & Telemetria Integrata con link diretti a #analisi e #roster */}
          <section
            aria-label="Antropometria e Telemetria Atleta"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              padding: '0.85rem',
              borderRadius: '14px',
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <h3
                  style={{
                    margin: 0,
                    fontSize: '0.98rem',
                    fontWeight: 700,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                >
                  Antropometria & Telemetria — {activeAthleteSafeName}
                </h3>
                <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
                  Ruolo: {dualRoleText} | Altezza: {formatSafeMetric(selectedAthlete?.heightCm, 'cm')} | Massa: {formatSafeMetric(selectedAthlete?.currentWeightKg, 'kg')}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <a
                  href={HASH_ANALYSIS}
                  onFocus={(e) => handleFocus('link-analisi', e)}
                  onBlur={handleBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.9rem',
                    borderRadius: '10px',
                    border: `1px solid ${INFO_BORDER_COLOR}`,
                    backgroundColor: INFO_SURFACE_BG,
                    color: ACCENT_CYAN,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    boxSizing: 'border-box',
                    ...getCommonFocusStyle(focusedId === 'link-analisi'),
                  }}
                >
                  Data Analysis
                </a>

                <a
                  href={HASH_ROSTER}
                  onFocus={(e) => handleFocus('link-roster', e)}
                  onBlur={handleBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.9rem',
                    borderRadius: '10px',
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: SURFACE_SUBTLE_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    boxSizing: 'border-box',
                    ...getCommonFocusStyle(focusedId === 'link-roster'),
                  }}
                >
                  Roster & EMR (#roster)
                </a>

                <a
                  href="#readiness"
                  onFocus={(e) => handleFocus('link-readiness', e)}
                  onBlur={handleBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.9rem',
                    borderRadius: '10px',
                    border: `1px solid ${INFO_BORDER_COLOR}`,
                    backgroundColor: INFO_SURFACE_BG,
                    color: ACCENT_CYAN,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    boxSizing: 'border-box',
                    ...getCommonFocusStyle(focusedId === 'link-readiness'),
                  }}
                >
                  Readiness &amp; Rischio Infortuni
                </a>
              </div>
            </div>
          </section>

          {/* Griglia Giorni MD-X + Condivisione 4K + Avvio Workout Player */}
          <section
            aria-label="Prescrizioni Giornaliere Microciclo MD-X"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.9rem',
              padding: '0.85rem',
              borderRadius: '14px',
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              {microcyclePlan.days.map((day, idx) => {
                const isSelected = idx === selectedDayIndex;
                return (
                  <button
                    key={`${day.dayCode}-${idx}`}
                    type="button"
                    aria-pressed={isSelected}
                    data-mdx-day={day.dayCode}
                    onClick={() => setSelectedDayIndex(idx)}
                    onFocus={(e) => handleFocus(`mdx-day-${idx}`, e)}
                    onBlur={handleBlur}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.45rem 0.85rem',
                      borderRadius: '10px',
                      border: `1px solid ${
                        isSelected ? ACCENT_INDIGO : SURFACE_BORDER_SUBTLE
                      }`,
                      backgroundColor: isSelected
                        ? 'rgba(94, 106, 210, 0.24)'
                        : SURFACE_DARK_BG,
                      color: isSelected ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      ...getCommonFocusStyle(focusedId === `mdx-day-${idx}`),
                    }}
                  >
                    {day.dayCode}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                padding: '0.75rem',
                borderRadius: '12px',
                backgroundColor: SURFACE_DARK_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                minWidth: 0,
              }}
            >
              {isSelectedAthleteRestrictedFromStandardSession && (
                <div
                  role="alert"
                  data-rtp-launch-blocked="true"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.65rem',
                    padding: '0.75rem 0.85rem',
                    borderRadius: '10px',
                    backgroundColor: ERROR_SURFACE_BG,
                    border: `1px solid ${ERROR_BORDER_COLOR}`,
                    color: ERROR_TEXT_SAFE,
                  }}
                >
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, flex: '1 1 220px' }}>
                    Avvio seduta standard nel Workout Player bloccato: {activeAthleteSafeName} risulta in stato clinico {activeAthleteStatus.toUpperCase()}. Eseguire il percorso riabilitativo controllato nel modulo RTP 6 Fasi.
                  </span>
                  <button
                    type="button"
                    data-open-rtp-tab="true"
                    onClick={() => setActiveTab('rtp_6_phases')}
                    onFocus={(e) => handleFocus('open-rtp-tab', e)}
                    onBlur={handleBlur}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.45rem 0.9rem',
                      borderRadius: '8px',
                      border: `1px solid ${ERROR_BORDER_COLOR}`,
                      backgroundColor: SURFACE_DARK_BG,
                      color: ERROR_TEXT_SAFE,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      ...getCommonFocusStyle(focusedId === 'open-rtp-tab'),
                    }}
                  >
                    Apri Protocolli RTP (6 Fasi)
                  </button>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <h4
                  style={{
                    margin: 0,
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                >
                  {activeDay.dayLabel}
                </h4>
                <span style={{ fontSize: '0.76rem', color: ACCENT_CYAN, fontWeight: 700 }}>
                  RPE Target: {activeDay.rpeTarget}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                  gap: '0.75rem',
                }}
              >
                {/* Colonna Titolari */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SUCCESS_BORDER_COLOR}`,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: '0.82rem', fontWeight: 800, color: SUCCESS_TEXT_SAFE }}>
                      Coorte Titolari (&gt;= {MINUTES_STARTER_THRESHOLD} min)
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}>
                      Vol. {activeDay.starterVolumePct}%
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {activeDay.starterFocus}
                  </p>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: '1.1rem',
                      fontSize: '0.78rem',
                      color: TEXT_PRIMARY_CONTRAST,
                      lineHeight: 1.5,
                    }}
                  >
                    {activeDay.starterExercises.map((ex) => (
                      <li key={`starter-${ex.id}`}>
                        {ex.name} — {ex.sets} x {ex.reps} (RPE {ex.rpe})
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={
                      isSelectedAthleteRestrictedFromStandardSession ||
                      typeof onLaunchSessionInPlayer !== 'function'
                    }
                    onClick={() => handleLaunchPlayer('starter')}
                    onFocus={(e) => handleFocus('launch-starter-player', e)}
                    onBlur={handleBlur}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.5rem 0.9rem',
                      borderRadius: '10px',
                      border: `1px solid ${
                        isSelectedAthleteRestrictedFromStandardSession
                          ? ERROR_BORDER_COLOR
                          : ACCENT_INDIGO
                      }`,
                      backgroundColor: isSelectedAthleteRestrictedFromStandardSession
                        ? ERROR_SURFACE_BG
                        : 'rgba(94, 106, 210, 0.24)',
                      color: isSelectedAthleteRestrictedFromStandardSession
                        ? ERROR_TEXT_SAFE
                        : TEXT_PRIMARY_CONTRAST,
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: isSelectedAthleteRestrictedFromStandardSession
                        ? 'not-allowed'
                        : 'pointer',
                      opacity: isSelectedAthleteRestrictedFromStandardSession ? 0.65 : 1,
                      marginTop: 'auto',
                      ...getCommonFocusStyle(focusedId === 'launch-starter-player'),
                    }}
                  >
                    Avvia Seduta nel Workout Player
                  </button>
                </div>

                {/* Colonna Riserve */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    borderRadius: '10px',
                    backgroundColor: SURFACE_SUBTLE_BG,
                    border: `1px solid ${WARNING_BORDER_COLOR}`,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: '0.82rem', fontWeight: 800, color: WARNING_TEXT_SAFE }}>
                      Coorte Riserve (&lt; {MINUTES_STARTER_THRESHOLD} min)
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}>
                      Vol. {activeDay.reserveVolumePct}%
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {activeDay.reserveFocus}
                  </p>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: '1.1rem',
                      fontSize: '0.78rem',
                      color: TEXT_PRIMARY_CONTRAST,
                      lineHeight: 1.5,
                    }}
                  >
                    {activeDay.reserveExercises.map((ex) => (
                      <li key={`reserve-${ex.id}`}>
                        {ex.name} — {ex.sets} x {ex.reps} (RPE {ex.rpe})
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={
                      isSelectedAthleteRestrictedFromStandardSession ||
                      typeof onLaunchSessionInPlayer !== 'function'
                    }
                    onClick={() => handleLaunchPlayer('reserve')}
                    onFocus={(e) => handleFocus('launch-reserve-player', e)}
                    onBlur={handleBlur}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.5rem 0.9rem',
                      borderRadius: '10px',
                      border: `1px solid ${
                        isSelectedAthleteRestrictedFromStandardSession
                          ? ERROR_BORDER_COLOR
                          : WARNING_BORDER_COLOR
                      }`,
                      backgroundColor: isSelectedAthleteRestrictedFromStandardSession
                        ? ERROR_SURFACE_BG
                        : WARNING_SURFACE_BG,
                      color: isSelectedAthleteRestrictedFromStandardSession
                        ? ERROR_TEXT_SAFE
                        : WARNING_TEXT_SAFE,
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: isSelectedAthleteRestrictedFromStandardSession
                        ? 'not-allowed'
                        : 'pointer',
                      opacity: isSelectedAthleteRestrictedFromStandardSession ? 0.65 : 1,
                      marginTop: 'auto',
                      ...getCommonFocusStyle(focusedId === 'launch-reserve-player'),
                    }}
                  >
                    Avvia Seduta Riserve nel Workout Player
                  </button>
                </div>
              </div>

              {/* Barra condivisione scheda atleta & Link diretto Suite Video 4K */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                  paddingTop: '0.6rem',
                  borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                }}
              >
                <a
                  href={`${HASH_CATALOG_4K}?exercise=${encodeURIComponent(activeDay.video4kExerciseId)}`}
                  onFocus={(e) => handleFocus('link-catalog-4k', e)}
                  onBlur={handleBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.9rem',
                    borderRadius: '10px',
                    border: `1px solid ${INFO_BORDER_COLOR}`,
                    backgroundColor: INFO_SURFACE_BG,
                    color: ACCENT_CYAN,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    boxSizing: 'border-box',
                    ...getCommonFocusStyle(focusedId === 'link-catalog-4k'),
                  }}
                >
                  Video 4K & Errori da Evitare (#catalog-elite-4k)
                </a>

                <button
                  type="button"
                  onClick={handleShareAthleteCard}
                  onFocus={(e) => handleFocus('share-athlete-card', e)}
                  onBlur={handleBlur}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.95rem',
                    borderRadius: '10px',
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    backgroundColor: SURFACE_SUBTLE_BG,
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    ...getCommonFocusStyle(focusedId === 'share-athlete-card'),
                  }}
                >
                  Condividi Scheda Atleta con Link 4K
                </button>
              </div>

              {shareFeedback && (
                <div
                  role="status"
                  style={{
                    padding: '0.65rem 0.85rem',
                    borderRadius: '10px',
                    backgroundColor: SUCCESS_SURFACE_BG,
                    border: `1px solid ${SUCCESS_BORDER_COLOR}`,
                    color: SUCCESS_TEXT_SAFE,
                    fontSize: '0.78rem',
                    fontWeight: 600,
                  }}
                >
                  {shareFeedback}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: STAGIONE VIRTUALIZZATA 52 SETTIMANE */}
      {activeTab === 'season_52' && (
        <div
          role="tabpanel"
          id="mdx-tabpanel-season_52"
          aria-labelledby="mdx-tab-season_52"
        >
          <AnnualSeasonPlanner
            totalWeeks={seasonTotalWeeks}
            selectedWeekNumber={selectedWeekNumber}
            weeks={seasonWeeks}
            onSelectWeek={handleSelectSeasonWeek}
            onChangeTotalWeeks={handleChangeSeasonWeeks}
          />
        </div>
      )}

      {/* TAB 3: COACH STYLE CLONING SILO 2 KMS */}
      {activeTab === 'coach_style' && (
        <div
          role="tabpanel"
          id="mdx-tabpanel-coach_style"
          aria-labelledby="mdx-tab-coach_style"
        >
          <CoachStyleCloningCard
            tier={tier}
            siloPartition={dataSilo}
            clubId={activeClubId}
            initialProfile={syncedStyleProfile}
            onProfileSynced={setSyncedStyleProfile}
          />
        </div>
      )}

      {/* TAB 4: PROTOCOLLI RTP CLINICI A 6 FASI */}
      {activeTab === 'rtp_6_phases' && (
        <div
          role="tabpanel"
          id="mdx-tabpanel-rtp_6_phases"
          aria-labelledby="mdx-tab-rtp_6_phases"
        >
          <RtpRehabProtocolPlanner
            athleteId={activeAthleteSafeId}
            athleteName={activeAthleteSafeName}
            availabilityStatus={activeAthleteStatus}
            currentRtpPhase={selectedAthlete?.currentRtpPhase}
            clubId={activeClubId}
            role={role}
            hasClinicalLicense={hasClinicalLicense}
            tier={tier}
            siloPartition={dataSilo}
          />
        </div>
      )}
    </div>
  );
};

/**
 * Vista principale TASK-022 protetta da `FeatureGate` `requiredTier="tier3"` (FLOW-3C #15).
 *
 * @param props - Tab iniziale opzionale e callback avvio seduta nel Workout Player
 * @returns Vista protetta da Tier 3 senza `TierGatedAdBanner`
 */
export const TeamMicrocycleMDXView: React.FC<TeamMicrocycleMDXViewProps> = (props) => {
  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      title="Piano squadra e stagione (52 Settimane)"
      description="Microcicli di squadra calibrati sulle partite con split Titolari e Riserve (60 min), pianificazione stagionale fino a 52 settimane, preferenze di allenamento del club e protocolli riabilitativi a 6 fasi."
    >
      <TeamMicrocycleMDXWorkspace {...props} />
    </FeatureGate>
  );
};
