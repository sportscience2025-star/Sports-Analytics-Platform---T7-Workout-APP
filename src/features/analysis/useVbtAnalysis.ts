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
import { parseMeasurementFile } from '../../parser';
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
const MIN_ATHLETE_FILENAME_LEN = 3;
const GENERIC_PARSER_ATHLETE = 'Atleta';
const UNKNOWN_PARSER_LABEL = 'Sconosciuto';

/**
 * Estrae una rappresentazione testuale pulita da una cella ExcelJS senza usare `any`.
 *
 * @param cellValue - Valore tipizzato della cella ExcelJS
 * @returns Stringa pronta per serializzazione tabellare
 */
function formatExcelCellValue(cellValue: ExcelJS.CellValue): string {
  if (cellValue === null || cellValue === undefined) {
    return '';
  }
  if (typeof cellValue === 'number' || typeof cellValue === 'string' || typeof cellValue === 'boolean') {
    return String(cellValue).trim();
  }
  if (cellValue instanceof Date) {
    return cellValue.toISOString();
  }
  if (typeof cellValue === 'object') {
    if ('result' in cellValue && cellValue.result !== undefined && cellValue.result !== null) {
      return String(cellValue.result).trim();
    }
    if ('richText' in cellValue && Array.isArray(cellValue.richText)) {
      return cellValue.richText.map((part) => part.text).join('').trim();
    }
    if ('text' in cellValue && typeof cellValue.text === 'string') {
      return cellValue.text.trim();
    }
  }
  return '';
}

/**
 * Serializza un foglio ExcelJS in stringa TSV compatibile con `parseMeasurementFile`.
 *
 * @param worksheet - Primo foglio di lavoro Excel carico in memoria
 * @returns Testo delimitato da tabulazioni (TSV)
 */
function serializeWorksheetToTsv(worksheet: ExcelJS.Worksheet): string {
  const lines: string[] = [];
  worksheet.eachRow((row) => {
    const cells: string[] = [];
    const colCount = row.cellCount;
    for (let colIdx = 1; colIdx <= colCount; colIdx++) {
      cells.push(formatExcelCellValue(row.getCell(colIdx).value).replace(/[\t\r\n]+/g, ' '));
    }
    if (cells.some((c) => c.length > 0)) {
      lines.push(cells.join('\t'));
    }
  });
  return lines.join('\n');
}

/**
 * Esegue il parsing di fallback su file delimitati privi di riga d'intestazione
 * leggendo le prime due colonne come Carico (kg) e Velocita (m/s).
 *
 * @param text - Testo delimitato CSV/TSV grezzo
 * @returns Lista di punti Carico-Velocita entro i limiti fisiologici VBT
 */
function parseHeaderlessLoadVelocityFallback(text: string): LoadVelocityPoint[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  if (lines.length < MIN_POINTS_OLS) {
    return [];
  }
  const delimiter = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const points: LoadVelocityPoint[] = [];

  for (const line of lines) {
    const cols = line.split(delimiter).map((col) => col.trim().replace(/"/g, ''));
    if (cols.length < 2) {
      continue;
    }
    const loadVal = parseFloat(cols[0].replace(',', '.'));
    const velocityVal = parseFloat(cols[1].replace(',', '.'));
    if (
      !Number.isNaN(loadVal) &&
      !Number.isNaN(velocityVal) &&
      loadVal > 0 &&
      loadVal <= MAX_LOAD_KG &&
      velocityVal > MIN_VELOCITY_MPS &&
      velocityVal <= MAX_VELOCITY_MPS
    ) {
      points.push({ load: loadVal, velocity: velocityVal });
    }
  }
  return points;
}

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
        let delimitedText = '';

        if (fileNameLower.endsWith('.xlsx') || fileNameLower.endsWith('.xls')) {
          const buffer = await file.arrayBuffer();
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(buffer);
          const worksheet = workbook.worksheets[0];
          if (!worksheet) {
            return { success: false, message: 'Nessun foglio di lavoro trovato nel file Excel.' };
          }
          delimitedText = serializeWorksheetToTsv(worksheet);
        } else {
          delimitedText = await file.text();
        }

        if (!delimitedText.trim()) {
          return { success: false, message: 'File vuoto o privo di righe dati.' };
        }

        const parsedResult = parseMeasurementFile(delimitedText, file.name);
        let extractedPoints = parsedResult.points.filter(
          (pt) =>
            Number.isFinite(pt.load) &&
            Number.isFinite(pt.velocity) &&
            pt.load > 0 &&
            pt.load <= MAX_LOAD_KG &&
            pt.velocity > MIN_VELOCITY_MPS &&
            pt.velocity <= MAX_VELOCITY_MPS
        );

        // Ripiega sul parser senza intestazione per file a 2 colonne numeriche pure
        if (extractedPoints.length < MIN_POINTS_OLS) {
          extractedPoints = parseHeaderlessLoadVelocityFallback(delimitedText);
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

        const resolvedExLower = parsedResult.exerciseName.toLowerCase();
        if (
          parsedResult.exerciseName !== UNKNOWN_PARSER_LABEL &&
          EXERCISE_PRESETS.some((preset) => preset.name === parsedResult.exerciseName)
        ) {
          setExerciseName(parsedResult.exerciseName);
        } else if (resolvedExLower === 'stacco' || fileNameLower.includes('stacco') || fileNameLower.includes('deadlift')) {
          setExerciseName('Stacco da Terra');
        } else if (fileNameLower.includes('squat')) {
          setExerciseName('Squat');
        } else if (fileNameLower.includes('panca') || fileNameLower.includes('bench')) {
          setExerciseName('Panca Piana');
        }

        const cleanFileName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
        if (
          parsedResult.athleteName &&
          parsedResult.athleteName !== GENERIC_PARSER_ATHLETE &&
          !parsedResult.athleteName.toLowerCase().includes('data') &&
          !parsedResult.athleteName.toLowerCase().includes('test')
        ) {
          setAthleteName(parsedResult.athleteName);
        } else if (
          cleanFileName.length > MIN_ATHLETE_FILENAME_LEN &&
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
