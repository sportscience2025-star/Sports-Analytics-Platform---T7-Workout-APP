/**
 * src/features/analysis/useVbtAnalysis.ts
 * Custom hook per il cruscotto VBT & Profilo F-V connesso ad API Gateway (`useEngineApi`),
 * `AthleteContext` e streaming telemetria BLE (`useBle`).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-03 (Unita SI), Regola 01 (zero any, zero emoji),
 * Regola 02 (costanti in MAIUSCOLO, JSDoc) e Regola 03 (zero placeholder 'Mario Rossi').
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import ExcelJS from 'exceljs';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { useBle } from '../../hooks/useBle';
import { useEngineApi } from '../../services/api/useEngineApi';
import type { EngineExecutionSource, VbtAnalysisResponse } from '../../services/api/contracts';
import type { Athlete } from '../../types/athlete';
import type {
  LoadVelocityPoint,
  BryanMannZoneRow,
  MetersPerSecond,
  Watts,
} from '../../types/physics';
import type { LinearTransducerRepetition } from '../../types/device';

// ============================================================================
// COSTANTI BIOMECCANICHE E PRESET VBT (REGOLA 02)
// ============================================================================

export const GRAVITY_MPS2 = 9.81;
export const DEFAULT_MVT_SQUAT = 0.30;
export const DEFAULT_MVT_BENCH = 0.15;
export const MIN_POINTS_OLS = 2;
export const CONFIDENCE_T_95 = 2.447;

const DEFAULT_FALLBACK_ATHLETE_NAME = 'Atleta Attivo';
const MIN_LOAD_KG = 1;
const MAX_LOAD_KG = 500;
const MIN_VELOCITY_MPS = 0.05;
const MAX_VELOCITY_MPS = 3.5;
const MAX_BLE_POINTS_WINDOW = 24;
const DECIMAL_1_FACTOR = 10;
const DECIMAL_2_FACTOR = 100;
const DECIMAL_3_FACTOR = 1000;

export interface VbtExercisePreset {
  name: string;
  defaultMvt: number;
}

export const EXERCISE_PRESETS: VbtExercisePreset[] = [
  { name: 'Squat', defaultMvt: 0.30 },
  { name: 'Panca Piana', defaultMvt: 0.15 },
  { name: 'Stacco da Terra', defaultMvt: 0.15 },
  { name: 'Hip Thrust', defaultMvt: 0.25 },
  { name: 'Military Press', defaultMvt: 0.20 },
  { name: 'Trazioni Zavorrate', defaultMvt: 0.20 },
];

export const DEMO_VBT_POINTS: LoadVelocityPoint[] = [
  { load: 40, velocity: 1.02 },
  { load: 60, velocity: 0.84 },
  { load: 80, velocity: 0.65 },
  { load: 100, velocity: 0.48 },
];

export interface VbtCalculatedResults {
  oneRM: {
    value: number;
    ci95Min: number;
    ci95Max: number;
    margin: number;
  };
  f0_N: number;
  f0_kg: number;
  v0: number;
  pmax: number;
  pmaxLoad: number;
  pmaxVelocity: number;
  slope: number;
  intercept: number;
  rSquared: number;
  see: number;
  equation: string;
  qualityLabel: string;
  sfvPercent: number;
  imbalanceLabel: string;
  mannZones: BryanMannZoneRow[];
  velocitySteps: Array<{
    velocity: number;
    loadKg: number;
    pct1RM: number;
  }>;
}

export interface UseVbtAnalysisReturn {
  selectedAthlete: Athlete | null;
  athleteName: string;
  setAthleteName: (name: string) => void;
  exerciseName: string;
  setExerciseName: (name: string) => void;
  mvt: number;
  setMvt: (mvt: number) => void;
  stepMvt: (delta: number) => void;
  regressionModel: 'auto_linear' | 'linear' | 'polynomial';
  setRegressionModel: (model: 'auto_linear' | 'linear' | 'polynomial') => void;
  points: LoadVelocityPoint[];
  addPoint: (point: LoadVelocityPoint) => void;
  updatePoint: (index: number, field: 'load' | 'velocity', value: number) => void;
  removePoint: (index: number) => void;
  clearPoints: () => void;
  loadDemoData: () => void;
  setPoints: (points: LoadVelocityPoint[]) => void;
  handleFileUpload: (file: File) => Promise<{ success: boolean; message: string; count?: number }>;
  results: VbtCalculatedResults | null;
  isValid: boolean;
  isAnalyzing: boolean;
  analysisError: string | null;
  executionSource: EngineExecutionSource;
  bleConnected: boolean;
  bleSimulatorActive: boolean;
  bleStatusLabel: string;
  liveVelocityMps: MetersPerSecond | null;
  livePowerW: Watts | null;
  latestRepetition: LinearTransducerRepetition | null;
  liveBleRepsCount: number;
}

/**
 * Arrotonda in sicurezza un valore numerico al numero di decimali richiesto.
 *
 * @param value - Numero da arrotondare
 * @param factor - Fattore decimale (10, 100, 1000)
 * @returns Numero arrotondato o 0 se non finito
 */
function roundWithFactor(value: number, factor: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * factor) / factor;
}

/**
 * Converte la risposta `VbtAnalysisResponse` del gateway API nel modello `VbtCalculatedResults`
 * consumato dai componenti grafici `VbtCharts` e `BryanMannZonesTable`.
 *
 * @param response - Risposta normalizzata restituita da `useEngineApi().analyzeVbt`
 * @returns Oggetto `VbtCalculatedResults` oppure null se punti insufficienti
 */
function mapApiResponseToVbtResults(
  response: VbtAnalysisResponse
): VbtCalculatedResults | null {
  const res = response.result;
  if (!res) {
    return null;
  }

  const oneRMVal = roundWithFactor(res.rm1.estimated ?? res.rm1.value, DECIMAL_1_FACTOR);
  const f0Kg = roundWithFactor(res.f0, DECIMAL_1_FACTOR);
  const f0Newton = Math.round(res.f0_N ?? f0Kg * GRAVITY_MPS2);
  const sfvPercent = Math.round(res.regression.sfvp ?? 0);

  return {
    oneRM: {
      value: oneRMVal,
      ci95Min: roundWithFactor(res.rm1.ci95Min, DECIMAL_1_FACTOR),
      ci95Max: roundWithFactor(res.rm1.ci95Max, DECIMAL_1_FACTOR),
      margin: roundWithFactor(res.rm1.margin, DECIMAL_1_FACTOR),
    },
    f0_N: f0Newton,
    f0_kg: f0Kg,
    v0: roundWithFactor(res.v0, DECIMAL_2_FACTOR),
    pmax: Math.round(res.pmax),
    pmaxLoad: roundWithFactor(res.pmaxLoad ?? res.regression.pmaxLoad ?? 0, DECIMAL_1_FACTOR),
    pmaxVelocity: roundWithFactor(
      res.pmaxVelocity ?? res.regression.pmaxVelocity ?? 0,
      DECIMAL_2_FACTOR
    ),
    slope: res.slope,
    intercept: res.intercept,
    rSquared: res.rSquared,
    see: roundWithFactor(res.see ?? res.regression.see ?? 0, DECIMAL_3_FACTOR),
    equation: res.equation ?? res.regression.equation,
    qualityLabel: res.qualityLabel ?? res.regression.qualityLabel ?? 'Valutata',
    sfvPercent,
    imbalanceLabel: res.regression.fvBias ?? 'Profilo Bilanciato',
    mannZones: [...response.bryanMannZones],
    velocitySteps: response.velocityStepsTable.map((row) => ({
      velocity: parseFloat(row.velocity) || 0,
      loadKg: row.load2_5kg,
      pct1RM: parseInt(row.pct, 10) || 0,
    })),
  };
}

/**
 * Custom Hook per la modellazione VBT e curva Carico-Velocita via API Gateway,
 * con sincronizzazione su `AthleteContext` e sottoscrizione live alla telemetria BLE.
 *
 * @returns Stato completo VBT, telemetria BLE live e azioni CRUD sui punti sperimentali
 */
export function useVbtAnalysis(): UseVbtAnalysisReturn {
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const { dataSilo } = useTier();
  const {
    isVbtConnected,
    isSimulatorActive,
    connectionStatusLabel,
    vbtVelocity,
    vbtPower,
    latestRepetition,
    liveTelemetry,
  } = useBle();
  const { analyzeVbt, executionSource } = useEngineApi();

  const resolvedAthleteName = athleteFullName.trim() || DEFAULT_FALLBACK_ATHLETE_NAME;

  const [athleteName, setAthleteName] = useState<string>(resolvedAthleteName);
  const [exerciseName, setExerciseNameState] = useState<string>('Squat');
  const [mvt, setMvt] = useState<number>(DEFAULT_MVT_SQUAT);
  const [regressionModel, setRegressionModel] = useState<'auto_linear' | 'linear' | 'polynomial'>(
    'auto_linear'
  );
  const [points, setPoints] = useState<LoadVelocityPoint[]>(DEMO_VBT_POINTS);
  const [results, setResults] = useState<VbtCalculatedResults | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [liveBleRepsCount, setLiveBleRepsCount] = useState<number>(0);

  const lastSyncedAthleteIdRef = useRef<string | null>(selectedAthlete?.id ?? null);
  const lastBleRepKeyRef = useRef<string | null>(null);

  // Sincronizza nome atleta quando cambia l'atleta selezionato nel Selettore Globale
  useEffect(() => {
    const nextId = selectedAthlete?.id ?? null;
    if (nextId !== lastSyncedAthleteIdRef.current) {
      lastSyncedAthleteIdRef.current = nextId;
      setLiveBleRepsCount(0);
    }
    setAthleteName(athleteFullName.trim() || DEFAULT_FALLBACK_ATHLETE_NAME);
  }, [selectedAthlete?.id, athleteFullName]);

  // Sottoscrive la sessione VBT alle ripetizioni BLE live/simulate quando un encoder o simulatore e attivo
  useEffect(() => {
    if ((!isVbtConnected && !isSimulatorActive) || !latestRepetition) {
      return;
    }
    const repTimestamp = liveTelemetry?.lastUpdatedMs ?? latestRepetition.durationMs;
    const repKey = `${latestRepetition.repNumber}:${repTimestamp}`;
    if (lastBleRepKeyRef.current === repKey) {
      return;
    }
    lastBleRepKeyRef.current = repKey;

    const meanForceN = latestRepetition.meanForceN ?? 0;
    const derivedLoadKg = roundWithFactor(
      meanForceN / GRAVITY_MPS2,
      DECIMAL_1_FACTOR
    );
    const derivedVelocityMps = roundWithFactor(
      latestRepetition.meanPropulsiveVelocityMps,
      DECIMAL_2_FACTOR
    );

    if (
      Number.isFinite(derivedLoadKg) &&
      derivedLoadKg >= MIN_LOAD_KG &&
      derivedLoadKg <= MAX_LOAD_KG &&
      Number.isFinite(derivedVelocityMps) &&
      derivedVelocityMps >= MIN_VELOCITY_MPS &&
      derivedVelocityMps <= MAX_VELOCITY_MPS
    ) {
      setPoints((prev) => {
        const nextPoint: LoadVelocityPoint = {
          load: derivedLoadKg,
          velocity: derivedVelocityMps,
          exercise: exerciseName,
          athlete: athleteName,
          reps: 1,
          date: new Date().toISOString(),
        };
        const updated = [...prev, nextPoint];
        return updated.length > MAX_BLE_POINTS_WINDOW
          ? updated.slice(updated.length - MAX_BLE_POINTS_WINDOW)
          : updated;
      });
      setLiveBleRepsCount((prev) => prev + 1);
    }
  }, [
    isVbtConnected,
    isSimulatorActive,
    latestRepetition,
    liveTelemetry?.lastUpdatedMs,
    exerciseName,
    athleteName,
  ]);

  // Esegue la modellazione biomeccanica esclusivamente attraverso l'API Gateway (ADR-01)
  useEffect(() => {
    const valid = points.filter((p) => p.load > 0 && p.velocity > 0);
    if (valid.length < MIN_POINTS_OLS) {
      setResults(null);
      setAnalysisError(null);
      setIsAnalyzing(false);
      return;
    }

    let cancelled = false;
    setIsAnalyzing(true);
    setAnalysisError(null);

    const runAnalysis = async (): Promise<void> => {
      try {
        const response = await analyzeVbt({
          athleteId: selectedAthlete?.id,
          exerciseName,
          mvt,
          points: valid,
          siloPartition: dataSilo,
        });
        if (!cancelled) {
          setResults(mapApiResponseToVbtResults(response.data));
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setAnalysisError(
            err instanceof Error ? err.message : 'Errore analisi biomeccanica VBT.'
          );
          setResults(null);
        }
      } finally {
        if (!cancelled) {
          setIsAnalyzing(false);
        }
      }
    };

    void runAnalysis();

    return () => {
      cancelled = true;
    };
  }, [points, mvt, exerciseName, selectedAthlete?.id, dataSilo, analyzeVbt]);

  const setExerciseName = useCallback((newEx: string) => {
    setExerciseNameState(newEx);
    const found = EXERCISE_PRESETS.find((p) => p.name.toLowerCase() === newEx.toLowerCase());
    if (found) {
      setMvt(found.defaultMvt);
    }
  }, []);

  const stepMvt = useCallback((delta: number) => {
    setMvt((prev) => {
      const next = parseFloat((prev + delta).toFixed(2));
      return next > 0.05 && next < 1.0 ? next : prev;
    });
  }, []);

  const addPoint = useCallback((point: LoadVelocityPoint) => {
    if (point.load > 0 && point.velocity > 0) {
      setPoints((prev) => [...prev, point]);
    }
  }, []);

  const updatePoint = useCallback((index: number, field: 'load' | 'velocity', value: number) => {
    setPoints((prev) => {
      const updated = [...prev];
      if (updated[index]) {
        updated[index] = { ...updated[index], [field]: value };
      }
      return updated;
    });
  }, []);

  const removePoint = useCallback((index: number) => {
    setPoints((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const clearPoints = useCallback(() => {
    setPoints([]);
  }, []);

  const loadDemoData = useCallback(() => {
    setPoints(DEMO_VBT_POINTS);
  }, []);

  /**
   * Effettua l'ingestione e il parsing di file Excel (.xlsx/.xls) o CSV/TSV/TXT da encoder/pedane.
   *
   * @param file - File caricato dall'utente
   * @returns Oggetto con esito e messaggio di notifica
   */
  const handleFileUpload = useCallback(
    async (file: File): Promise<{ success: boolean; message: string; count?: number }> => {
      try {
        const fileNameLower = file.name.toLowerCase();
        const extractedPoints: LoadVelocityPoint[] = [];

        if (fileNameLower.endsWith('.xlsx') || fileNameLower.endsWith('.xls')) {
          const buffer = await file.arrayBuffer();
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(buffer);
          const worksheet = workbook.worksheets[0];
          if (!worksheet) {
            return { success: false, message: 'Nessun foglio di lavoro trovato nel file Excel.' };
          }

          let loadColIdx = -1;
          let velColIdx = -1;

          worksheet.eachRow((row, rowNumber) => {
            if (rowNumber === 1 || (loadColIdx === -1 && velColIdx === -1)) {
              row.eachCell((cell, colNumber) => {
                const text = String(cell.value || '').toLowerCase();
                if (
                  text.includes('load') ||
                  text.includes('carico') ||
                  text.includes('peso') ||
                  text.includes('kg')
                ) {
                  loadColIdx = colNumber;
                } else if (
                  text.includes('vel') ||
                  text.includes('speed') ||
                  text.includes('v_mean') ||
                  text.includes('vmean') ||
                  text.includes('m/s')
                ) {
                  velColIdx = colNumber;
                }
              });
            } else {
              const loadCell = row.getCell(loadColIdx >= 1 ? loadColIdx : 1).value;
              const velCell = row.getCell(velColIdx >= 1 ? velColIdx : 2).value;
              const l =
                typeof loadCell === 'number'
                  ? loadCell
                  : parseFloat(String(loadCell || '').replace(',', '.'));
              const v =
                typeof velCell === 'number'
                  ? velCell
                  : parseFloat(String(velCell || '').replace(',', '.'));
              if (
                !isNaN(l) &&
                !isNaN(v) &&
                l > 0 &&
                l <= MAX_LOAD_KG &&
                v > MIN_VELOCITY_MPS &&
                v <= MAX_VELOCITY_MPS
              ) {
                extractedPoints.push({ load: l, velocity: v });
              }
            }
          });
        } else {
          const text = await file.text();
          const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
          if (lines.length < 2) {
            return { success: false, message: 'File vuoto o privo di righe dati.' };
          }

          const delimiter = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
          const headers = lines[0].split(delimiter).map((h) => h.trim().toLowerCase());

          let loadIdx = headers.findIndex(
            (h) =>
              h.includes('load') || h.includes('carico') || h.includes('peso') || h.includes('kg')
          );
          let velIdx = headers.findIndex(
            (h) =>
              h.includes('vel') ||
              h.includes('speed') ||
              h.includes('v_mean') ||
              h.includes('vmean') ||
              h.includes('m/s')
          );

          const startRow = loadIdx >= 0 && velIdx >= 0 ? 1 : 0;
          if (loadIdx < 0 || velIdx < 0) {
            loadIdx = 0;
            velIdx = 1;
          }

          for (let i = startRow; i < lines.length; i++) {
            const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/"/g, ''));
            if (cols.length > Math.max(loadIdx, velIdx)) {
              const l = parseFloat(cols[loadIdx].replace(',', '.'));
              const v = parseFloat(cols[velIdx].replace(',', '.'));
              if (
                !isNaN(l) &&
                !isNaN(v) &&
                l > 0 &&
                l <= MAX_LOAD_KG &&
                v > MIN_VELOCITY_MPS &&
                v <= MAX_VELOCITY_MPS
              ) {
                extractedPoints.push({ load: l, velocity: v });
              }
            }
          }
        }

        if (extractedPoints.length < MIN_POINTS_OLS) {
          return {
            success: false,
            message:
              'Trovati meno di 2 punti validi nel file. Assicurati che contenga colonne per Carico (kg) e Velocita (m/s).',
          };
        }

        extractedPoints.sort((a, b) => a.load - b.load);
        setPoints(extractedPoints);

        if (fileNameLower.includes('squat')) {
          setExerciseName('Squat');
        } else if (fileNameLower.includes('panca') || fileNameLower.includes('bench')) {
          setExerciseName('Panca Piana');
        } else if (fileNameLower.includes('stacco') || fileNameLower.includes('deadlift')) {
          setExerciseName('Stacco da Terra');
        }

        const cleanFileName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
        if (
          cleanFileName.length > 3 &&
          !cleanFileName.toLowerCase().includes('data') &&
          !cleanFileName.toLowerCase().includes('test')
        ) {
          setAthleteName(cleanFileName);
        }

        return {
          success: true,
          message: `Acquisiti con successo ${extractedPoints.length} punti Carico-Velocita da "${file.name}".`,
          count: extractedPoints.length,
        };
      } catch (err) {
        return {
          success: false,
          message: `Errore durante il parsing del file: ${err instanceof Error ? err.message : 'formato non supportato'}`,
        };
      }
    },
    [setExerciseName]
  );

  return {
    selectedAthlete,
    athleteName,
    setAthleteName,
    exerciseName,
    setExerciseName,
    mvt,
    setMvt,
    stepMvt,
    regressionModel,
    setRegressionModel,
    points,
    addPoint,
    updatePoint,
    removePoint,
    clearPoints,
    loadDemoData,
    setPoints,
    handleFileUpload,
    results,
    isValid: results !== null,
    isAnalyzing,
    analysisError,
    executionSource,
    bleConnected: isVbtConnected,
    bleSimulatorActive: isSimulatorActive,
    bleStatusLabel: connectionStatusLabel,
    liveVelocityMps: vbtVelocity,
    livePowerW: vbtPower,
    latestRepetition,
    liveBleRepsCount,
  };
}
