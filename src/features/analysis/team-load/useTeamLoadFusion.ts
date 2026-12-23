/**
 * src/features/analysis/team-load/useTeamLoadFusion.ts
 * Scopo: Hook di stato e chiamate server-side (Engine 3 Z-Score + Engine 5 Export) per la dashboard Team Load Fusion.
 * Usato da: `TeamLoadFusionView.tsx`.
 * Dipende da: `useAthleteContext`, `useTier`, `team-load-fusion-client`, `UnifiedExportService`, `athlete`, `team-load-constants.ts`.
 */

import React, { useEffect, useState } from 'react';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import { useTier } from '../../../hooks/useTier';
import {
  teamLoadFusionClient,
  type ColdStartFallbackLevel,
  type GpsVendorId,
  type TeamZScoreMicrocycleResponse,
} from '../../../services/api/team-load-fusion-client';
import {
  unifiedExportService,
  type ExportFormat,
  type UnifiedExportResult,
} from '../../../services/export/UnifiedExportService';
import type { TacticalRole } from '../../../types/athlete';
import {
  DEFAULT_ACCELERATIONS_COUNT,
  DEFAULT_ATHLETE_HISTORY_DAYS,
  DEFAULT_ATHLETE_ID,
  DEFAULT_CLUB_COHORT_SIZE,
  DEFAULT_CLUB_ID,
  DEFAULT_HRV_RMSSD_MS,
  DEFAULT_HSR_DISTANCE_M,
  DEFAULT_PRIMARY_MINUTES,
  DEFAULT_PVT_REACTION_TIME_MS,
  DEFAULT_SECONDARY_MINUTES,
  DEFAULT_SPRINT_DISTANCE_M,
  DEFAULT_TOTAL_GPS_DISTANCE_M,
} from './team-load-constants';

/** Etichette italiane leggibili per la modalità di riferimento statistico del microciclo. */
const BASELINE_MODE_LABELS: Readonly<Record<ColdStartFallbackLevel, string>> = Object.freeze({
  INDIVIDUAL_HISTORICAL: 'Storico individuale (>= 28 giorni)',
  CLUB_COHORT_WEIGHTED_MEDIAN: 'Media ponderata del reparto',
  SILO3_BENCHMARK_BAND_20: 'Stima iniziale del profilo (banda ±20%)',
});

export interface UseTeamLoadFusionReturn {
  readonly athleteFullName: string;
  readonly gpsVendor: GpsVendorId;
  readonly setGpsVendor: React.Dispatch<React.SetStateAction<GpsVendorId>>;
  readonly athleteHistoryDays: number;
  readonly setAthleteHistoryDays: React.Dispatch<React.SetStateAction<number>>;
  readonly clubCohortSize: number;
  readonly setClubCohortSize: React.Dispatch<React.SetStateAction<number>>;
  readonly primaryRole: TacticalRole;
  readonly setPrimaryRole: React.Dispatch<React.SetStateAction<TacticalRole>>;
  readonly secondaryRole: TacticalRole | undefined;
  readonly setSecondaryRole: React.Dispatch<React.SetStateAction<TacticalRole | undefined>>;
  readonly primaryMinutes: number;
  readonly setPrimaryMinutes: React.Dispatch<React.SetStateAction<number>>;
  readonly secondaryMinutes: number;
  readonly setSecondaryMinutes: React.Dispatch<React.SetStateAction<number>>;
  readonly hrvRmssdMs: number;
  readonly setHrvRmssdMs: React.Dispatch<React.SetStateAction<number>>;
  readonly pvtReactionTimeMs: number;
  readonly setPvtReactionTimeMs: React.Dispatch<React.SetStateAction<number>>;
  readonly totalGpsDistanceM: number;
  readonly setTotalGpsDistanceM: React.Dispatch<React.SetStateAction<number>>;
  readonly hsrDistanceM: number;
  readonly setHsrDistanceM: React.Dispatch<React.SetStateAction<number>>;
  readonly sprintDistanceM: number;
  readonly setSprintDistanceM: React.Dispatch<React.SetStateAction<number>>;
  readonly accelerationsCount: number;
  readonly setAccelerationsCount: React.Dispatch<React.SetStateAction<number>>;
  readonly fusionResult: TeamZScoreMicrocycleResponse | null;
  readonly fusionError: string | null;
  readonly exportStatus: UnifiedExportResult | null;
  readonly exportError: string | null;
  readonly isExporting: boolean;
  readonly handleExport: (format: ExportFormat, preferCloudEngine5?: boolean) => Promise<void>;
}

/**
 * Gestisce parametri microciclo GPS/HRV, doppio ruolo tattico, calcolo Z-Score su Engine 3 ed export report.
 *
 * @returns Stato completo e handler per `TeamLoadFusionView`
 */
export function useTeamLoadFusion(): UseTeamLoadFusionReturn {
  const { tier, role, dataSilo, isTier3 } = useTier();
  const { selectedAthlete, athleteFullName } = useAthleteContext();

  const [gpsVendor, setGpsVendor] = useState<GpsVendorId>('Catapult');
  const [athleteHistoryDays, setAthleteHistoryDays] = useState<number>(DEFAULT_ATHLETE_HISTORY_DAYS);
  const [clubCohortSize, setClubCohortSize] = useState<number>(DEFAULT_CLUB_COHORT_SIZE);
  const [primaryRole, setPrimaryRole] = useState<TacticalRole>(
    selectedAthlete?.tacticalRole ?? 'full_back'
  );
  const [secondaryRole, setSecondaryRole] = useState<TacticalRole | undefined>(
    selectedAthlete?.dualRole?.secondaryRole ?? 'winger'
  );
  const [primaryMinutes, setPrimaryMinutes] = useState<number>(DEFAULT_PRIMARY_MINUTES);
  const [secondaryMinutes, setSecondaryMinutes] = useState<number>(DEFAULT_SECONDARY_MINUTES);

  const [hrvRmssdMs, setHrvRmssdMs] = useState<number>(DEFAULT_HRV_RMSSD_MS);
  const [pvtReactionTimeMs, setPvtReactionTimeMs] = useState<number>(DEFAULT_PVT_REACTION_TIME_MS);
  const [totalGpsDistanceM, setTotalGpsDistanceM] = useState<number>(DEFAULT_TOTAL_GPS_DISTANCE_M);
  const [hsrDistanceM, setHsrDistanceM] = useState<number>(DEFAULT_HSR_DISTANCE_M);
  const [sprintDistanceM, setSprintDistanceM] = useState<number>(DEFAULT_SPRINT_DISTANCE_M);
  const [accelerationsCount, setAccelerationsCount] = useState<number>(DEFAULT_ACCELERATIONS_COUNT);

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
          athleteId: selectedAthlete?.id ?? DEFAULT_ATHLETE_ID,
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

  /**
   * Esporta il dossier team multi-formato via `UnifiedExportService` / `Engine 5`.
   *
   * @param format Formato di destinazione (`xlsx`, `csv`, `pdf`, `docx`, `pptx`)
   * @param preferCloudEngine5 Se true delega il rendering pesante al server Cloud Run Engine 5
   */
  const handleExport = async (
    format: ExportFormat,
    preferCloudEngine5: boolean = false
  ): Promise<void> => {
    setExportError(null);
    setIsExporting(true);
    try {
      const targetName = athleteFullName.trim() || 'Rosa Club';
      const baselineLabel = fusionResult?.baselineMode
        ? BASELINE_MODE_LABELS[fusionResult.baselineMode]
        : 'N/D';
      const result = await unifiedExportService.export({
        format,
        filename: `team-load-fusion-${selectedAthlete?.id ?? 'club'}`,
        tier,
        role,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_ID,
        title: `Carico squadra e recupero — ${targetName}`,
        subtitle: `Sorgente GPS: ${gpsVendor} | Riferimento: ${baselineLabel}`,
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

  return {
    athleteFullName,
    gpsVendor,
    setGpsVendor,
    athleteHistoryDays,
    setAthleteHistoryDays,
    clubCohortSize,
    setClubCohortSize,
    primaryRole,
    setPrimaryRole,
    secondaryRole,
    setSecondaryRole,
    primaryMinutes,
    setPrimaryMinutes,
    secondaryMinutes,
    setSecondaryMinutes,
    hrvRmssdMs,
    setHrvRmssdMs,
    pvtReactionTimeMs,
    setPvtReactionTimeMs,
    totalGpsDistanceM,
    setTotalGpsDistanceM,
    hsrDistanceM,
    setHsrDistanceM,
    sprintDistanceM,
    setSprintDistanceM,
    accelerationsCount,
    setAccelerationsCount,
    fusionResult,
    fusionError,
    exportStatus,
    exportError,
    isExporting,
    handleExport,
  };
}
