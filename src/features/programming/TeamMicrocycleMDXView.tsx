/**
 * src/features/programming/TeamMicrocycleMDXView.tsx
 * Scopo: Facciata snella della vista Piano squadra e stagione (52 Settimane), protetta da FeatureGate Tier 3 con stato e UI in ./microcycle-mdx/.
 * Usato da: ProgrammingView.tsx, index.ts, tests/team-microcycle-mdx.test.ts.
 * Dipende da: React, FeatureGate, AnnualSeasonPlanner, CoachStyleCloningCard, RtpRehabProtocolPlanner, ./microcycle-mdx/.
 */

import React from 'react';
import { TIER_LEVEL_ELITE } from '../../types/tier';
import { FeatureGate } from '../../components/common/FeatureGate';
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
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { MINUTES_STARTER_THRESHOLD } from '../../services/api/team-microcycle-client';
import { AnnualSeasonPlanner } from './AnnualSeasonPlanner';
import { CoachStyleCloningCard } from './CoachStyleCloningCard';
import { RtpRehabProtocolPlanner } from './RtpRehabProtocolPlanner';
import {
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  MdxAnthropometryBanner,
  MdxCongestionAndSplits,
  MdxDayPrescriptionPanel,
  SUB_TABS,
  VIEW_RADIUS_PX,
  useTeamMicrocycleState,
  type TeamMicrocycleMDXViewProps,
  type TeamMicrocycleSubTab,
} from './microcycle-mdx';

export type { TeamMicrocycleSubTab, TeamMicrocycleMDXViewProps };

/**
 * Contenuto operativo interno della vista Team Microcycle MD-X (renderizzato solo dentro FeatureGate Tier 3).
 *
 * @param props - Tab iniziale e callback di avvio nel Workout Player
 * @returns Interfaccia orchestrata per microciclo MD-X, stagione 52 sett., Coach Style e RTP
 */
const TeamMicrocycleMDXWorkspace: React.FC<TeamMicrocycleMDXViewProps> = ({
  initialTab = 'mdx',
  onLaunchSessionInPlayer,
}) => {
  const state = useTeamMicrocycleState({ initialTab, onLaunchSessionInPlayer });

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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
              Piano squadra e stagione (52 Settimane)
            </h2>
            <span style={{ fontSize: '0.82rem', color: TEXT_SECONDARY_CONTRAST }}>
              Squadra: {state.activeTeamLabel} | Settimana {state.selectedWeekNumber}/{state.seasonTotalWeeks}
              {state.selectedWeekIsDeload ? ' [SCARICO -40%]' : ''}
              {typeof state.selectedWeekTargetLoadPct === 'number'
                ? ` | Target Carico ${state.selectedWeekTargetLoadPct}%`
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

        <nav role="tablist" aria-label="Sezioni programmazione squadra e stagione" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {SUB_TABS.map((tab) => {
            const isActive = state.activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`mdx-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`mdx-tabpanel-${tab.id}`}
                data-mdx-tab={tab.id}
                onClick={() => state.setActiveTab(tab.id)}
                onFocus={(e) => state.handleFocus(`tab-${tab.id}`, e)}
                onBlur={state.handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.5rem 0.95rem',
                  borderRadius: '10px',
                  border: `1px solid ${isActive ? ACCENT_INDIGO : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: isActive ? 'rgba(94, 106, 210, 0.24)' : SURFACE_SUBTLE_BG,
                  color: isActive ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(state.focusedId === `tab-${tab.id}`),
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {state.activeTab === 'mdx' && (
        <div role="tabpanel" id="mdx-tabpanel-mdx" aria-labelledby="mdx-tab-mdx" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', minWidth: 0 }}>
          <MdxCongestionAndSplits
            selectedWeekNumber={state.selectedWeekNumber}
            congestionMode={state.congestionMode}
            microcyclePlan={state.microcyclePlan}
            cohortCounts={state.cohortCounts}
            focusedId={state.focusedId}
            onChangeCongestion={(mode) => {
              state.setCongestionMode(mode);
              state.setSelectedDayIndex(0);
            }}
            onUpdateMinutes={state.updateAthleteMinutes}
            onControlFocus={state.handleFocus}
            onControlBlur={state.handleBlur}
          />

          <MdxAnthropometryBanner
            activeAthleteSafeName={state.activeAthleteSafeName}
            selectedAthlete={state.selectedAthlete}
            dualRoleText={state.dualRoleText}
            focusedId={state.focusedId}
            onControlFocus={state.handleFocus}
            onControlBlur={state.handleBlur}
          />

          <MdxDayPrescriptionPanel
            microcyclePlan={state.microcyclePlan}
            selectedDayIndex={state.selectedDayIndex}
            activeDay={state.activeDay}
            activeAthleteSafeName={state.activeAthleteSafeName}
            activeAthleteStatus={state.activeAthleteStatus}
            isRestrictedFromStandardSession={state.isSelectedAthleteRestrictedFromStandardSession}
            canLaunchPlayerCallback={typeof onLaunchSessionInPlayer === 'function'}
            shareFeedback={state.shareFeedback}
            focusedId={state.focusedId}
            onSelectDay={state.setSelectedDayIndex}
            onOpenRtpTab={() => state.setActiveTab('rtp_6_phases')}
            onLaunchPlayer={state.handleLaunchPlayer}
            onShareCard={state.handleShareAthleteCard}
            onControlFocus={state.handleFocus}
            onControlBlur={state.handleBlur}
          />
        </div>
      )}

      {state.activeTab === 'season_52' && (
        <div role="tabpanel" id="mdx-tabpanel-season_52" aria-labelledby="mdx-tab-season_52">
          <AnnualSeasonPlanner
            totalWeeks={state.seasonTotalWeeks}
            selectedWeekNumber={state.selectedWeekNumber}
            weeks={state.seasonWeeks}
            onSelectWeek={state.handleSelectSeasonWeek}
            onChangeTotalWeeks={state.handleChangeSeasonWeeks}
          />
        </div>
      )}

      {state.activeTab === 'coach_style' && (
        <div role="tabpanel" id="mdx-tabpanel-coach_style" aria-labelledby="mdx-tab-coach_style">
          <CoachStyleCloningCard
            tier={state.tier}
            siloPartition={state.dataSilo}
            clubId={state.activeClubId}
            initialProfile={state.syncedStyleProfile}
            onProfileSynced={state.setSyncedStyleProfile}
          />
        </div>
      )}

      {state.activeTab === 'rtp_6_phases' && (
        <div role="tabpanel" id="mdx-tabpanel-rtp_6_phases" aria-labelledby="mdx-tab-rtp_6_phases">
          <RtpRehabProtocolPlanner
            athleteId={state.activeAthleteSafeId}
            athleteName={state.activeAthleteSafeName}
            availabilityStatus={state.activeAthleteStatus}
            currentRtpPhase={state.selectedAthlete?.currentRtpPhase}
            clubId={state.activeClubId}
            role={state.role}
            hasClinicalLicense={state.hasClinicalLicense}
            tier={state.tier}
            siloPartition={state.dataSilo}
          />
        </div>
      )}
    </div>
  );
};

/**
 * Vista principale di squadra protetta da `FeatureGate` `requiredTier="tier3"`.
 *
 * @param props - Tab iniziale opzionale e callback avvio seduta nel Workout Player
 * @returns Vista protetta da piano Elite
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
