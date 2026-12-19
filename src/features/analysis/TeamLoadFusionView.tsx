/**
 * src/features/analysis/TeamLoadFusionView.tsx
 * Dashboard Team GPS/HRV Fusion, Doppio Ruolo Tattico & Fallback Cold Start (FLOW-4C #16 - Tier 3).
 * Elaborazione integrale server-side su Cloud Run Engine 3 (`POST /api/v1/team/z-score-microcycle`)
 * ed esportazione multi-formato tramite `UnifiedExportService` (`xlsx` sbloccato `protected: false`,
 * `csv` locale e `pdf` pesante / `docx` / `pptx` su Cloud Run Engine 5).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 Bunker KMS), ADR-03, ADR-04 e Regole 01/02/03/05.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import { FeatureGate } from '../../components/common/FeatureGate';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import {
  teamLoadFusionClient,
  type GpsVendorId,
  type TeamZScoreMicrocycleResponse,
} from '../../services/api/team-load-fusion-client';
import {
  unifiedExportService,
  type ExportFormat,
  type UnifiedExportResult,
} from '../../services/export/UnifiedExportService';
import type { TacticalRole } from '../../types/athlete';
import { formatNumericValue } from '../../utils/number-format';
import { ColdStartCohortBadge } from './ColdStartCohortBadge';
import { DualRoleWeightingPanel } from './DualRoleWeightingPanel';

ChartJS.register(...registerables);

const MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_CLUB_ID = 'CLUB_ELITE_01';
const GPS_VENDORS: readonly GpsVendorId[] = Object.freeze([
  'Catapult',
  'STATSports',
  'WIMU',
  'GPEXE',
  'T7 GPS',
]);

const ALERT_BADGE_MAP: Readonly<
  Record<TeamZScoreMicrocycleResponse['alertFlag'], { bg: string; border: string; text: string; label: string }>
> = Object.freeze({
  OPTIMAL: {
    bg: 'rgba(16, 185, 129, 0.12)',
    border: 'rgba(16, 185, 129, 0.38)',
    text: '#34d399',
    label: 'OTTIMALE',
  },
  MODERATE_FATIGUE: {
    bg: 'rgba(251, 191, 36, 0.12)',
    border: 'rgba(251, 191, 36, 0.42)',
    text: '#fbbf24',
    label: 'FATICA MODERATA',
  },
  HIGH_FATIGUE_RISK: {
    bg: 'rgba(244, 63, 94, 0.14)',
    border: 'rgba(244, 63, 94, 0.45)',
    text: '#fda4af',
    label: 'RISCHIO SOVRACCARICO',
  },
});

/**
 * Dashboard Tier 3 per fusione GPS/HRV lagged (24-72h), doppio ruolo e export Engine 5.
 *
 * @returns Vista protetta da FeatureGate Tier 3 Elite su `silo2_club_bunker`
 */
export const TeamLoadFusionView: React.FC = () => {
  const { tier, role, dataSilo, isTier3 } = useTier();
  const { selectedAthlete, athleteFullName } = useAthleteContext();

  const couplingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const couplingChartRef = useRef<ChartJS | null>(null);

  const [gpsVendor, setGpsVendor] = useState<GpsVendorId>('Catapult');
  const [athleteHistoryDays, setAthleteHistoryDays] = useState<number>(14);
  const [clubCohortSize, setClubCohortSize] = useState<number>(5);
  const [primaryRole, setPrimaryRole] = useState<TacticalRole>(
    selectedAthlete?.tacticalRole ?? 'full_back'
  );
  const [secondaryRole, setSecondaryRole] = useState<TacticalRole | undefined>(
    selectedAthlete?.dualRole?.secondaryRole ?? 'winger'
  );
  const [primaryMinutes, setPrimaryMinutes] = useState<number>(75);
  const [secondaryMinutes, setSecondaryMinutes] = useState<number>(15);

  const [hrvRmssdMs, setHrvRmssdMs] = useState<number>(48.5);
  const [pvtReactionTimeMs, setPvtReactionTimeMs] = useState<number>(245);
  const [totalGpsDistanceM, setTotalGpsDistanceM] = useState<number>(28400);
  const [hsrDistanceM, setHsrDistanceM] = useState<number>(3200);
  const [sprintDistanceM, setSprintDistanceM] = useState<number>(850);
  const [accelerationsCount, setAccelerationsCount] = useState<number>(64);

  const [fusionResult, setFusionResult] = useState<TeamZScoreMicrocycleResponse | null>(null);
  const [fusionError, setFusionError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<UnifiedExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Sincronizza ruolo tattico quando cambia l'atleta attivo nel Selettore Globale
  useEffect(() => {
    if (selectedAthlete) {
      setPrimaryRole(selectedAthlete.dualRole?.primaryRole ?? selectedAthlete.tacticalRole);
      setSecondaryRole(selectedAthlete.dualRole?.secondaryRole);
    }
  }, [selectedAthlete]);

  // Invoca Cloud Run Engine 3 quando l'utente e Tier 3
  useEffect(() => {
    if (!isTier3) {
      return;
    }

    let cancelled = false;
    setFusionError(null);

    const run = async (): Promise<void> => {
      try {
        const res = await teamLoadFusionClient.calculateMicrocycleZScore({
          tier,
          siloPartition: dataSilo,
          clubId: DEFAULT_CLUB_ID,
          athleteId: selectedAthlete?.id ?? 'ath_01',
          athleteHistoryDays,
          clubCohortSize,
          gpsVendor,
          primaryRole,
          secondaryRole,
          primaryMinutes,
          secondaryMinutes,
          currentMicrocycleMetrics: {
            hrvRmssdMs,
            pvtReactionTimeMs,
            totalGpsDistanceM,
            highSpeedRunningDistanceM: hsrDistanceM,
            sprintDistanceM,
            accelerationsCount,
          },
        });
        if (!cancelled) {
          setFusionResult(res.data);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setFusionError(
            err instanceof Error ? err.message : 'Errore durante il calcolo di carico squadra e recupero.'
          );
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [
    isTier3,
    tier,
    dataSilo,
    selectedAthlete?.id,
    athleteHistoryDays,
    clubCohortSize,
    gpsVendor,
    primaryRole,
    secondaryRole,
    primaryMinutes,
    secondaryMinutes,
    hrvRmssdMs,
    pvtReactionTimeMs,
    totalGpsDistanceM,
    hsrDistanceM,
    sprintDistanceM,
    accelerationsCount,
  ]);

  // Rendering Chart.js bar chart per Lagged Coupling 24h / 48h / 72h
  useEffect(() => {
    if (!couplingCanvasRef.current || !fusionResult) {
      if (couplingChartRef.current) {
        couplingChartRef.current.destroy();
        couplingChartRef.current = null;
      }
      return;
    }

    if (couplingChartRef.current) {
      couplingChartRef.current.destroy();
      couplingChartRef.current = null;
    }

    const ctx = couplingCanvasRef.current.getContext('2d');
    if (!ctx) {
      return;
    }

    couplingChartRef.current = new ChartJS(ctx, {
      type: 'bar',
      data: {
        labels: ['Lag 24h', 'Lag 48h', 'Lag 72h'],
        datasets: [
          {
            label: 'Coupling GPS -> ln(rMSSD) (r)',
            data: [
              fusionResult.laggedCoupling24hR,
              fusionResult.laggedCoupling48hR,
              fusionResult.laggedCoupling72hR,
            ],
            backgroundColor: ['#38bdf8', '#fbbf24', '#34d399'],
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255, 255, 255, 0.08)' },
            ticks: { color: '#94a3b8', font: { size: 11 } },
          },
          y: {
            min: -1,
            max: 0,
            grid: { color: 'rgba(255, 255, 255, 0.08)' },
            ticks: { color: '#94a3b8', font: { size: 10 } },
          },
        },
      },
    });

    return () => {
      if (couplingChartRef.current) {
        couplingChartRef.current.destroy();
        couplingChartRef.current = null;
      }
    };
  }, [fusionResult]);

  /**
   * Esporta il dossier team multi-formato via `UnifiedExportService` / `Engine 5`.
   */
  const handleExport = async (
    format: ExportFormat,
    preferCloudEngine5: boolean = false
  ): Promise<void> => {
    setExportError(null);
    setIsExporting(true);
    try {
      const targetName = athleteFullName.trim() || 'Rosa Club';
      const result = await unifiedExportService.export({
        format,
        filename: `team-load-fusion-${selectedAthlete?.id ?? 'club'}`,
        tier,
        role,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_ID,
        title: `Carico squadra e recupero — ${targetName}`,
        subtitle: `Sorgente GPS: ${gpsVendor} | Riferimento: ${fusionResult?.baselineMode ?? 'N/D'}`,
        headers: ['Metrica', 'Valore', 'Unità SI'],
        rows: [
          ['Indice di recupero combinato (Z)', fusionResult?.compositeReadinessZ ?? '--', 'SD'],
          ['ln(rMSSD)', fusionResult?.lnRmssd ?? '--', 'ln(ms)'],
          ['HRV rMSSD', hrvRmssdMs, 'ms'],
          ['Distanza GPS Totale', totalGpsDistanceM, 'm'],
          ['Corsa ad alta velocità (HSR)', hsrDistanceM, 'm'],
          ['Distanza sprint', sprintDistanceM, 'm'],
          ['Correlazione ritardata 48h', fusionResult?.laggedCoupling48hR ?? '--', 'r'],
        ],
        preferCloudEngine5,
        autoDownload: typeof document !== 'undefined',
      });
      setExportStatus(result);
    } catch (err: unknown) {
      setExportError(
        err instanceof Error ? err.message : 'Errore durante l\'esportazione del report di squadra.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const alertStyle = fusionResult ? ALERT_BADGE_MAP[fusionResult.alertFlag] : ALERT_BADGE_MAP.OPTIMAL;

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
              Carico squadra e recupero — {athleteFullName || 'Atleta Club'}
            </h3>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
              Sorgente GPS Universale
            </span>
            <select
              aria-label="Seleziona vendor GPS"
              value={gpsVendor}
              onChange={(event) => setGpsVendor(event.target.value as GpsVendorId)}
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
            baselineMode={fusionResult?.baselineMode ?? 'CLUB_COHORT_WEIGHTED_MEDIAN'}
            individualHistoryDays={athleteHistoryDays}
            clubCohortSize={clubCohortSize}
            confidenceBandPct={fusionResult?.confidenceBandPct}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setAthleteHistoryDays(45);
                setClubCohortSize(6);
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
                setAthleteHistoryDays(12);
                setClubCohortSize(5);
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
                setAthleteHistoryDays(2);
                setClubCohortSize(1);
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
            primaryRole={primaryRole}
            secondaryRole={secondaryRole}
            primaryMinutes={primaryMinutes}
            secondaryMinutes={secondaryMinutes}
            onPrimaryRoleChange={setPrimaryRole}
            onSecondaryRoleChange={setSecondaryRole}
            onPrimaryMinutesChange={setPrimaryMinutes}
            onSecondaryMinutesChange={setSecondaryMinutes}
          />

          {/* Input Metriche Microciclo GPS + HRV */}
          <div
            style={{
              backgroundColor: '#0b0e14',
              border: '1px solid #1e293b',
              borderRadius: '0.75rem',
              padding: '1rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))',
              gap: '0.65rem',
              minWidth: 0,
              boxSizing: 'border-box',
            }}
          >
            <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              HRV rMSSD (ms)
              <input
                type="number"
                step="0.5"
                value={hrvRmssdMs}
                onChange={(e) => setHrvRmssdMs(Number(e.target.value) || 0)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  marginTop: '0.2rem',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#34d399',
                  padding: '0 0.55rem',
                  fontWeight: 700,
                }}
              />
            </label>
            <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              PVT RT (ms)
              <input
                type="number"
                value={pvtReactionTimeMs}
                onChange={(e) => setPvtReactionTimeMs(Number(e.target.value) || 0)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  marginTop: '0.2rem',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#f8fafc',
                  padding: '0 0.55rem',
                  fontWeight: 700,
                }}
              />
            </label>
            <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              Distanza GPS (m)
              <input
                type="number"
                step="100"
                value={totalGpsDistanceM}
                onChange={(e) => setTotalGpsDistanceM(Number(e.target.value) || 0)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  marginTop: '0.2rem',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#38bdf8',
                  padding: '0 0.55rem',
                  fontWeight: 700,
                }}
              />
            </label>
            <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              HSR &gt;19,8 km/h (m)
              <input
                type="number"
                step="50"
                value={hsrDistanceM}
                onChange={(e) => setHsrDistanceM(Number(e.target.value) || 0)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  marginTop: '0.2rem',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#fbbf24',
                  padding: '0 0.55rem',
                  fontWeight: 700,
                }}
              />
            </label>
            <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              Distanza sprint (m)
              <input
                type="number"
                step="25"
                value={sprintDistanceM}
                onChange={(e) => setSprintDistanceM(Number(e.target.value) || 0)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  marginTop: '0.2rem',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#f8fafc',
                  padding: '0 0.55rem',
                  fontWeight: 700,
                }}
              />
            </label>
            <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              Accelerazioni (#)
              <input
                type="number"
                value={accelerationsCount}
                onChange={(e) => setAccelerationsCount(Number(e.target.value) || 0)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  marginTop: '0.2rem',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  backgroundColor: '#111827',
                  color: '#f8fafc',
                  padding: '0 0.55rem',
                  fontWeight: 700,
                }}
              />
            </label>
          </div>
        </div>

        {/* Risultati Server-Side Engine 3 & Lagged Coupling 24-72h */}
        {fusionResult ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
              gap: '1rem',
              alignItems: 'stretch',
            }}
          >
            <div
              style={{
                backgroundColor: alertStyle.bg,
                border: `1px solid ${alertStyle.border}`,
                borderRadius: '0.75rem',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: alertStyle.text }}>
                  {`STATO FUSIONE: ${alertStyle.label}`}
                </span>
                <strong style={{ fontSize: '1.35rem', color: '#f8fafc' }}>
                  {`Z = ${formatNumericValue(fusionResult.compositeReadinessZ, 2)}`}
                </strong>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem' }}>
                <div style={{ backgroundColor: '#0b0e14', borderRadius: '0.5rem', padding: '0.55rem' }}>
                  <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>ln(rMSSD)</span>
                  <strong style={{ display: 'block', fontSize: '0.95rem', color: '#34d399' }}>
                    {formatNumericValue(fusionResult.lnRmssd, 2)}
                  </strong>
                </div>
                <div style={{ backgroundColor: '#0b0e14', borderRadius: '0.5rem', padding: '0.55rem' }}>
                  <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>HRV Z</span>
                  <strong style={{ display: 'block', fontSize: '0.95rem', color: '#38bdf8' }}>
                    {formatNumericValue(fusionResult.lnRmssdZ, 2)}
                  </strong>
                </div>
                <div style={{ backgroundColor: '#0b0e14', borderRadius: '0.5rem', padding: '0.55rem' }}>
                  <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>GPS Load Z</span>
                  <strong style={{ display: 'block', fontSize: '0.95rem', color: '#fbbf24' }}>
                    {formatNumericValue(fusionResult.externalLoadZ, 2)}
                  </strong>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.8rem', color: '#e2e8f0', lineHeight: 1.45 }}>
                {fusionResult.recommendedAction}
              </p>
            </div>

            <div
              style={{
                backgroundColor: '#0b0e14',
                border: '1px solid #1e293b',
                borderRadius: '0.75rem',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>
                  Lagged Coupling GPS -&gt; ln(rMSSD) (24h-72h)
                </strong>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                  {`24h: ${formatNumericValue(fusionResult.laggedCoupling24hR, 2)} · 48h: ${formatNumericValue(fusionResult.laggedCoupling48hR, 2)} · 72h: ${formatNumericValue(fusionResult.laggedCoupling72hR, 2)}`}
                </span>
              </div>
              <div style={{ position: 'relative', height: '140px', width: '100%' }}>
                <canvas ref={couplingCanvasRef} />
              </div>
            </div>
          </div>
        ) : null}

        {fusionError ? (
          <div role="alert" style={{ fontSize: '0.82rem', color: '#fda4af' }}>
            {fusionError}
          </div>
        ) : null}

        {/* Barra Esportazione Report di squadra */}
        <section
          aria-label="Esporta report di squadra"
          style={{
            backgroundColor: '#0b0e14',
            border: '1px solid #1e293b',
            borderRadius: '0.75rem',
            padding: '0.9rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            minWidth: 0,
            overflowX: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>
              Esporta report di squadra
            </strong>
            <span style={{ fontSize: '0.72rem', color: '#34d399' }}>
              Excel modificabile, CSV, PDF, Word e PowerPoint
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                void handleExport('xlsx', false);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.9rem',
                borderRadius: '0.5rem',
                border: 'none',
                backgroundColor: '#10b981',
                color: '#0b0e14',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Excel (.xlsx modificabile)
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                void handleExport('csv', false);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.9rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              CSV (.csv)
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                void handleExport('pdf', true);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.9rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#f8fafc',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Report PDF (.pdf)
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                void handleExport('docx', true);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.9rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#38bdf8',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Word (.docx)
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                void handleExport('pptx', true);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.9rem',
                borderRadius: '0.5rem',
                border: 'none',
                backgroundColor: '#fbbf24',
                color: '#0b0e14',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              PowerPoint (.pptx)
            </button>
          </div>

          {exportStatus ? (
            <div role="status" style={{ fontSize: '0.78rem', color: '#6ee7b7' }}>
              {exportStatus.message}
            </div>
          ) : null}

          {exportError ? (
            <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
              {exportError}
            </div>
          ) : null}
        </section>
      </div>
    </FeatureGate>
  );
};

export default TeamLoadFusionView;
