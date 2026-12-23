/**
 * src/features/programming/microcycle-mdx/useTeamMicrocycleState.ts
 * Scopo: Hook di stato, effetti di reset cross-atleta/squadra e calcoli memoizzati per il modulo TeamMicrocycleMDXView.
 * Usato da: ../TeamMicrocycleMDXView.tsx.
 * Dipende da: React, useAthleteContext, useTier, useDismissiblePopover, team-microcycle-client, ./mdxConstants.
 */

import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import type { Athlete } from '../../../types/athlete';
import type { FormattedExercise } from '../../../types/program';
import { sanitizeDisplayText } from '../../../components/common/ui-state-utils';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import { useTier } from '../../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../../hooks/useDismissiblePopover';
import {
  DEFAULT_SEASON_WEEKS,
  MAX_SEASON_WEEKS,
  buildTeamMicrocyclePlan,
  buildVirtual52WeekSeason,
  type CoachStyleProfile,
  type MatchCongestionMode,
  type MdxAthleteInput,
  type MdxDayPrescription,
  type SeasonWeekPlan,
} from '../../../services/api/team-microcycle-client';
import {
  MAX_SIM_MINUTES,
  MIN_SIM_MINUTES,
  PERCENT_DIVISOR,
  TACTICAL_ROLE_LABELS,
  resolveDefaultMinutesForAthlete,
  type TeamMicrocycleSubTab,
} from './mdxConstants';

export interface UseTeamMicrocycleStateParams {
  /** Tab interna iniziale. */
  readonly initialTab: TeamMicrocycleSubTab;
  /** Callback opzionale di lancio seduta nel Workout Player. */
  readonly onLaunchSessionInPlayer?: (
    sessionTitle: string,
    exercises: readonly FormattedExercise[]
  ) => void;
}

/**
 * Centralizza lo stato del microciclo MD-X, il reset automatico al cambio atleta/squadra,
 * la simulazione minuti partita e le azioni di navigazione e condivisione scheda.
 *
 * @param params - Tab iniziale e callback avvio player
 * @returns Stato derivato e handler pronti per TeamMicrocycleMDXWorkspace
 */
export function useTeamMicrocycleState({
  initialTab,
  onLaunchSessionInPlayer,
}: UseTeamMicrocycleStateParams) {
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
      if (split.cohort === 'starter') starters += 1;
      else reserves += 1;
    }
    return { starters, reserves };
  }, [microcyclePlan.athleteSplits]);

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) setFocusedId(id);
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  const updateAthleteMinutes = useCallback((athleteId: string, rawMinutes: number): void => {
    const safeMinutes = Number.isFinite(rawMinutes)
      ? Math.max(MIN_SIM_MINUTES, Math.min(MAX_SIM_MINUTES, Math.round(rawMinutes)))
      : MIN_SIM_MINUTES;
    setMinutesByAthleteId((prev) => ({ ...prev, [athleteId]: safeMinutes }));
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

  /** Prepara il feedback di condivisione scheda senza esporre ID o ancore tecniche interne. */
  const handleShareAthleteCard = useCallback((): void => {
    const targetName = sanitizeDisplayText(athleteFullName, 'Atleta Selezionato');
    setShareFeedback(
      `Scheda ${activeDay.dayCode} (${activeDay.dayLabel}) preparata per ${targetName} con collegamento al video 4K.`
    );
  }, [athleteFullName, activeDay]);

  const activeAthleteSafeName = sanitizeDisplayText(
    athleteFullName,
    effectiveAthletes[0]
      ? `${effectiveAthletes[0].name} ${effectiveAthletes[0].surname}`
      : 'Atleta Club'
  );
  const activeAthleteSafeId = selectedAthlete?.id ?? effectiveAthletes[0]?.id ?? 'ath_01';
  const activeAthleteStatus =
    selectedAthlete?.availabilityStatus ?? effectiveAthletes[0]?.availabilityStatus ?? 'fit';
  const isSelectedAthleteRestrictedFromStandardSession =
    activeAthleteStatus === 'injured' || activeAthleteStatus === 'rehab';

  const handleLaunchPlayer = useCallback(
    (cohortType: 'starter' | 'reserve'): void => {
      if (isSelectedAthleteRestrictedFromStandardSession || typeof onLaunchSessionInPlayer !== 'function') {
        return;
      }
      const exercises = cohortType === 'starter' ? activeDay.starterExercises : activeDay.reserveExercises;
      const cohortLabel = cohortType === 'starter' ? 'Titolari (>=60m)' : 'Riserve (<60m)';
      onLaunchSessionInPlayer(
        `${activeDay.dayCode} • ${cohortLabel} • Sett. ${selectedWeekNumber}`,
        exercises
      );
    },
    [isSelectedAthleteRestrictedFromStandardSession, onLaunchSessionInPlayer, activeDay, selectedWeekNumber]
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

  return {
    tier,
    role,
    hasClinicalLicense,
    dataSilo,
    selectedAthlete,
    activeTab,
    setActiveTab,
    seasonTotalWeeks,
    selectedWeekNumber,
    congestionMode,
    setCongestionMode,
    selectedWeekIsDeload,
    selectedWeekTargetLoadPct,
    syncedStyleProfile,
    setSyncedStyleProfile,
    selectedDayIndex,
    setSelectedDayIndex,
    shareFeedback,
    focusedId,
    seasonWeeks,
    activeClubId,
    activeTeamLabel,
    microcyclePlan,
    activeDay,
    cohortCounts,
    activeAthleteSafeName,
    activeAthleteSafeId,
    activeAthleteStatus,
    isSelectedAthleteRestrictedFromStandardSession,
    dualRoleText,
    handleFocus,
    handleBlur,
    updateAthleteMinutes,
    handleSelectSeasonWeek,
    handleChangeSeasonWeeks,
    handleShareAthleteCard,
    handleLaunchPlayer,
  };
}
