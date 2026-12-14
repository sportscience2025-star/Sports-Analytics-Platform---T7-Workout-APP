/**
 * src/features/readiness/ReadinessDashboardView.tsx
 * Dashboard Master della Readiness Section a 6 Pilastri (FLOW-3C #15 — Tier 3 ONLY).
 * Integra: PVT-B 3-min, Dual Testing Protocol, 4 Domini Disaccoppiati, Robust Z-Score MAD,
 * Architettura Rischio Infortuni a Due Fasi server-side e Modulazione Carico selettiva.
 *
 * Conforme ad ADR-01 (Thin Client — zero motori statistici o predittivi nel client),
 * ADR-02 (Tier 3 + `silo2_club_bunker`), Regola 01 (zero emoji, strict TS) e Regola 02.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useBle } from '../../hooks/useBle';
import { useTier } from '../../hooks/useTier';
import {
  buildReadinessSnapshot,
  readinessClient,
  type ReadinessSnapshotResponse,
  type TeamReadinessOverviewItem,
} from '../../services/api';
import type { PvtBMetrics } from '../../types/readiness';
import { SILO2_CLUB_BUNKER } from '../../types/tier';
import { DecoupledSubScoresChart } from './DecoupledSubScoresChart';
import { DualTestingProtocolCard } from './DualTestingProtocolCard';
import { LoadModulationAdvisory } from './LoadModulationAdvisory';
import { PvtBTestModal } from './PvtBTestModal';

const DEFAULT_CLUB_ID = 'T7-CLUB-BUNKER';
const DEFAULT_FALLBACK_ATHLETE_ID = 'ath_elite_01';
const DEFAULT_FALLBACK_ATHLETE_NAME = 'Atleta Attivo';

/**
 * Vista principale dei 6 Pilastri Readiness per club Tier 3 Elite.
 *
 * @returns Dashboard Readiness protetta da `FeatureGate` (`tier3`) e `ViewStateContainer`
 */
export const ReadinessDashboardView: React.FC = () => {
  const { tier, isTier3, dataSilo } = useTier();
  const { selectedAthlete, roster, athleteFullName } = useAthleteContext();
  const { connectionStatusLabel } = useBle();

  const effectiveSilo = isTier3 ? SILO2_CLUB_BUNKER : dataSilo;
  const targetAthleteId = selectedAthlete?.id ?? DEFAULT_FALLBACK_ATHLETE_ID;
  const targetAthleteName = athleteFullName || DEFAULT_FALLBACK_ATHLETE_NAME;

  const [viewMode, setViewMode] = useState<'athlete' | 'team'>('athlete');
  const [isPvtModalOpen, setIsPvtModalOpen] = useState<boolean>(false);
  const [latestPvtSession, setLatestPvtSession] = useState<PvtBMetrics | null>(null);
  const [snapshot, setSnapshot] = useState<ReadinessSnapshotResponse | null>(() => {
    if (!isTier3) {
      return null;
    }
    return buildReadinessSnapshot({
      tier,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: DEFAULT_CLUB_ID,
      athleteId: targetAthleteId,
      athleteName: targetAthleteName,
    });
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSnapshot = useCallback(async (): Promise<void> => {
    if (!isTier3) {
      return;
    }
    setErrorMsg(null);
    try {
      const response = await readinessClient.getAthleteReadinessSnapshot({
        tier,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: DEFAULT_CLUB_ID,
        athleteId: targetAthleteId,
        athleteName: targetAthleteName,
        latestPvtSession,
      });
      setSnapshot(response.data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Errore caricamento snapshot Readiness.'
      );
    }
  }, [isTier3, latestPvtSession, targetAthleteId, targetAthleteName, tier]);

  useEffect(() => {
    if (isTier3) {
      void loadSnapshot();
    }
  }, [isTier3, loadSnapshot]);

  const teamOverview = useMemo<readonly TeamReadinessOverviewItem[]>(() => {
    if (!isTier3) {
      return [];
    }
    const rosterList =
      roster.length > 0
        ? roster.map((a) => ({ id: a.id, fullName: `${a.name} ${a.surname}`.trim() }))
        : [{ id: targetAthleteId, fullName: targetAthleteName }];
    return readinessClient.getTeamReadinessOverview(
      tier,
      SILO2_CLUB_BUNKER,
      DEFAULT_CLUB_ID,
      rosterList
    );
  }, [isTier3, roster, targetAthleteId, targetAthleteName, tier]);

  const handlePvtCompleted = useCallback((metrics: PvtBMetrics): void => {
    setLatestPvtSession(metrics);
  }, []);

  const viewState = !isTier3
    ? 'populated'
    : errorMsg
    ? 'error'
    : !snapshot
    ? 'loading'
    : 'populated';

  return (
    <FeatureGate
      requiredTier="tier3"
      title="Readiness Section a 6 Pilastri — Esclusiva Tier 3 Elite"
      description="Sblocca PVT-B 3-min, Dual Testing Protocol, 4 Domini Disaccoppiati, Robust Z-Score MAD server-side e Two-Phase Injury Risk su Silo 2 Club Bunker."
    >
      <ViewStateContainer
        state={viewState}
        populatedAriaLabel="Dashboard Readiness 6 Pilastri"
        loadingProps={{
          variant: 'card',
          rows: 4,
          label: `Sincronizzazione Readiness per ${targetAthleteName}...`,
        }}
        errorProps={{
          title: 'Errore caricamento Readiness',
          error: errorMsg ?? 'Servizio non raggiungibile.',
          onRetry: () => void loadSnapshot(),
        }}
      >
        <div
          style={{
            maxWidth: '1280px',
            width: '100%',
            margin: '0 auto',
            padding: '1rem 1.25rem 2rem',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.15rem',
          }}
        >
          {/* Header Readiness */}
          <section
            style={{
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '10px',
              padding: '1rem 1.15rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.85rem',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    padding: '0.18rem 0.5rem',
                    borderRadius: '6px',
                    backgroundColor: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.30)',
                    color: ACCENT_CYAN,
                  }}
                >
                  TIER 3 · SILO 2 BUNKER KMS
                </span>
                <span style={{ fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>
                  Sensore BLE/HRV: {connectionStatusLabel}
                </span>
              </div>
              <h2 style={{ margin: '0.35rem 0 0', fontSize: '1.35rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                Readiness Section (6 Pilastri) — {targetAthleteName}
              </h2>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
                Standardizzazione Robust Z-Score (MAD 28g) e architettura rischio a due fasi lato server.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                aria-pressed={viewMode === 'athlete'}
                onClick={() => setViewMode('athlete')}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '8px',
                  border: viewMode === 'athlete' ? `1px solid ${ACCENT_CYAN}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: viewMode === 'athlete' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                  color: viewMode === 'athlete' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                Vista Atleta
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'team'}
                onClick={() => setViewMode('team')}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '8px',
                  border: viewMode === 'team' ? `1px solid ${ACCENT_CYAN}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: viewMode === 'team' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                  color: viewMode === 'team' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                Vista Squadra ({teamOverview.length})
              </button>
              <button
                type="button"
                onClick={() => setIsPvtModalOpen(true)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.95rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(22, 199, 132, 0.45)',
                  backgroundColor: 'rgba(22, 199, 132, 0.16)',
                  color: '#16C784',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                Avvia Test PVT-B (3 min)
              </button>
            </div>
          </section>

          {viewMode === 'athlete' && snapshot && (
            <>
              <DecoupledSubScoresChart domains={snapshot.domains} />
              <DualTestingProtocolCard
                morningFasted={snapshot.morningFastedPvt}
                preSessionAcute={snapshot.preSessionAcutePvt}
              />
              <LoadModulationAdvisory riskEvaluation={snapshot.riskEvaluation} />
            </>
          )}

          {viewMode === 'team' && (
            <section className="t7-table-scroll-wrap" aria-label="Tabella Readiness Squadra">
              <table className="t7-timeline-table">
                <thead>
                  <tr>
                    <th>Atleta</th>
                    <th className="t7-col-nowrap">Fisiologico</th>
                    <th className="t7-col-nowrap">Neurocognitivo</th>
                    <th className="t7-col-nowrap">Neuromuscolare</th>
                    <th className="t7-col-nowrap">Tolleranza Carico</th>
                    <th className="t7-col-nowrap">ACWR / Asimm.</th>
                    <th className="t7-col-nowrap">Stato Two-Phase</th>
                  </tr>
                </thead>
                <tbody>
                  {teamOverview.map((row) => (
                    <tr key={row.athleteId}>
                      <td style={{ fontWeight: 600 }}>{row.athleteName}</td>
                      {row.domains.map((d) => (
                        <td
                          key={d.id}
                          className="t7-col-nowrap"
                          style={{
                            fontWeight: 700,
                            color:
                              d.statusColor === 'green'
                                ? '#16C784'
                                : d.statusColor === 'yellow'
                                ? '#F0B429'
                                : '#F04438',
                          }}
                        >
                          {d.score}/100
                        </td>
                      ))}
                      <td className="t7-col-nowrap" style={{ color: TEXT_SECONDARY_CONTRAST }}>
                        {row.acwrEwma.toFixed(2)} / {row.asymmetryPct.toFixed(1)}%
                      </td>
                      <td
                        className="t7-col-nowrap"
                        style={{
                          fontWeight: 700,
                          color: row.hasRedFlags ? '#FCA5A5' : '#16C784',
                        }}
                      >
                        {row.hasRedFlags ? 'Red Flag Attivo' : 'Idoneo'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>

        <PvtBTestModal
          isOpen={isPvtModalOpen}
          onClose={() => setIsPvtModalOpen(false)}
          tier={tier}
          siloPartition={effectiveSilo}
          athleteId={targetAthleteId}
          athleteName={targetAthleteName}
          onSessionCompleted={handlePvtCompleted}
        />
      </ViewStateContainer>
    </FeatureGate>
  );
};
