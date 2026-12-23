/**
 * src/features/analysis/TeamLoadFusionView.tsx
 * Scopo: Facade principale della dashboard Team GPS/HRV Fusion, Doppio Ruolo Tattico & Fallback Cold Start (Tier 3).
 * Usato da: `AnalysisView.tsx`, `src/features/analysis/index.ts`, `tests/team-load-fusion-task028.test.ts`.
 * Dipende da: `FeatureGate`, `ColdStartCohortBadge`, `DualRoleWeightingPanel`, `team-load/`.
 */

import React from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import type { GpsVendorId } from '../../services/api/team-load-fusion-client';
import { ColdStartCohortBadge } from './ColdStartCohortBadge';
import { DualRoleWeightingPanel } from './DualRoleWeightingPanel';
import {
  FusionResultsPanel,
  GPS_VENDORS,
  MIN_TOUCH_TARGET_PX,
  MicrocycleMetricsForm,
  SIM_COHORT_HISTORY_DAYS,
  SIM_COHORT_SIZE,
  SIM_COLD_START_COHORT_SIZE,
  SIM_COLD_START_HISTORY_DAYS,
  SIM_LONG_COHORT_SIZE,
  SIM_LONG_HISTORY_DAYS,
  TeamReportExportBar,
  useTeamLoadFusion,
} from './team-load';

/**
 * Dashboard Tier 3 per fusione GPS/HRV lagged (24-72h), doppio ruolo e export Engine 5.
 *
 * @returns Vista protetta da FeatureGate Tier 3 Elite su `silo2_club_bunker`
 */
export const TeamLoadFusionView: React.FC = () => {
  const state = useTeamLoadFusion();

  return (
    <FeatureGate
      requiredTier="tier3"
      featureKey="canAccessMultiStaffBunker"
      title="Carico squadra e recupero"
      description="L'analisi integrata di carico GPS e recupero HRV, la ponderazione del doppio ruolo tattico, la stima iniziale del profilo e l'esportazione del report di squadra sono riservate al Piano Elite."
    >
      <div
        data-testid="team-load-fusion-root"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1.15rem',
          backgroundColor: '#111827',
          border: '1px solid #1f293d',
          borderRadius: '0.85rem',
          padding: '1.15rem',
          color: '#f8fafc',
          fontVariantNumeric: 'tabular-nums',
          minWidth: 0,
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        {/* Header Carico squadra e recupero */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(56, 189, 248, 0.14)',
                  color: '#38bdf8',
                }}
              >
                Analisi protetta del club
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  color: '#34d399',
                }}
              >
                Dati sensibili elaborati in sicurezza sul server
              </span>
            </div>
            <h3 style={{ margin: '0.25rem 0 0', fontSize: '1.18rem', color: '#f8fafc' }}>
              Carico squadra e recupero — {state.athleteFullName || 'Atleta Club'}
            </h3>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
              Sorgente GPS Universale
            </span>
            <select
              aria-label="Seleziona vendor GPS"
              value={state.gpsVendor}
              onChange={(event) => state.setGpsVendor(event.target.value as GpsVendorId)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.75rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            >
              {GPS_VENDORS.map((vendor) => (
                <option key={vendor} value={vendor}>
                  {vendor}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Badge Stima iniziale del profilo + Selettori Rapidi Storico/Coorte */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <ColdStartCohortBadge
            baselineMode={state.fusionResult?.baselineMode ?? 'CLUB_COHORT_WEIGHTED_MEDIAN'}
            individualHistoryDays={state.athleteHistoryDays}
            clubCohortSize={state.clubCohortSize}
            confidenceBandPct={state.fusionResult?.confidenceBandPct}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => {
                state.setAthleteHistoryDays(SIM_LONG_HISTORY_DAYS);
                state.setClubCohortSize(SIM_LONG_COHORT_SIZE);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.85rem',
                borderRadius: '999px',
                border: '1px solid rgba(52, 211, 153, 0.35)',
                backgroundColor: '#0b0e14',
                color: '#34d399',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Simula storico &gt;= 28 gg
            </button>
            <button
              type="button"
              onClick={() => {
                state.setAthleteHistoryDays(SIM_COHORT_HISTORY_DAYS);
                state.setClubCohortSize(SIM_COHORT_SIZE);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.85rem',
                borderRadius: '999px',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                backgroundColor: '#0b0e14',
                color: '#38bdf8',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Simula gruppo di reparto (n=5)
            </button>
            <button
              type="button"
              onClick={() => {
                state.setAthleteHistoryDays(SIM_COLD_START_HISTORY_DAYS);
                state.setClubCohortSize(SIM_COLD_START_COHORT_SIZE);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.85rem',
                borderRadius: '999px',
                border: '1px solid rgba(251, 191, 36, 0.4)',
                backgroundColor: '#0b0e14',
                color: '#fbbf24',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Simula stima iniziale del profilo (±20%)
            </button>
          </div>
        </div>

        {/* Griglia Configurazione Doppio Ruolo & Metriche Microciclo */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
            gap: '1rem',
            alignItems: 'start',
          }}
        >
          <DualRoleWeightingPanel
            primaryRole={state.primaryRole}
            secondaryRole={state.secondaryRole}
            primaryMinutes={state.primaryMinutes}
            secondaryMinutes={state.secondaryMinutes}
            onPrimaryRoleChange={state.setPrimaryRole}
            onSecondaryRoleChange={state.setSecondaryRole}
            onPrimaryMinutesChange={state.setPrimaryMinutes}
            onSecondaryMinutesChange={state.setSecondaryMinutes}
          />

          <MicrocycleMetricsForm
            hrvRmssdMs={state.hrvRmssdMs}
            onHrvRmssdMsChange={state.setHrvRmssdMs}
            pvtReactionTimeMs={state.pvtReactionTimeMs}
            onPvtReactionTimeMsChange={state.setPvtReactionTimeMs}
            totalGpsDistanceM={state.totalGpsDistanceM}
            onTotalGpsDistanceMChange={state.setTotalGpsDistanceM}
            hsrDistanceM={state.hsrDistanceM}
            onHsrDistanceMChange={state.setHsrDistanceM}
            sprintDistanceM={state.sprintDistanceM}
            onSprintDistanceMChange={state.setSprintDistanceM}
            accelerationsCount={state.accelerationsCount}
            onAccelerationsCountChange={state.setAccelerationsCount}
          />
        </div>

        {state.fusionResult ? (
          <FusionResultsPanel fusionResult={state.fusionResult} />
        ) : null}

        {state.fusionError ? (
          <div role="alert" style={{ fontSize: '0.82rem', color: '#fda4af' }}>
            {state.fusionError}
          </div>
        ) : null}

        <TeamReportExportBar
          isExporting={state.isExporting}
          exportStatus={state.exportStatus}
          exportError={state.exportError}
          onExport={state.handleExport}
        />
      </div>
    </FeatureGate>
  );
};

export default TeamLoadFusionView;
