/**
 * src/features/analysis/useVbtAnalysis.ts
 * Custom hook Thin-Client per il cruscotto VBT & Profilo F-V connesso ad API Gateway (`useEngineApi`),
 * parser universale (`src/parser/`), `AthleteContext`, gating Tier 2 vs Tier 3 e telemetria BLE (`useBle`).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-03 (Unita SI), Regola 01 (zero any, zero emoji),
 * Regola 02 (costanti in MAIUSCOLO, JSDoc) e Regola 03 (zero placeholder 'Mario Rossi').
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { useBle } from '../../hooks/useBle';
import { useEngineApi } from '../../services/api/useEngineApi';
import {
  isThirdPartyEncoderSource,
  parseMeasurementBuffer,
  parseMeasurementFile,
  resolveAthleteName,
  type MeasurementFileResult,
} from '../../parser';
import type { EngineExecutionSource, VbtAnalysisResponse } from '../../services/api/contracts';
import type { Athlete } from '../../types/athlete';
import type {
  LoadVelocityPoint,
  BryanMannZoneRow,
  MetersPerSecond,
  Watts,
} from '../../types/physics';
import type { LinearTransducerRepetition } from '../../types/device';
import type { TierLevel } from '../../types/tier';

// ============================================================================
// COSTANTI BIOMECCANICHE, GATING & PRESET VBT (REGOLA 02)
// ============================================================================

export const GRAVITY_MPS2 = 9.81;
export const DEFAULT_MVT_VELOCITY_MPS = 0.30;
export const IQR_MULTIPLIER = 1.5;
export const DEFAULT_MVT_SQUAT = DEFAULT_MVT_VELOCITY_MPS;
export const DEFAULT_MVT_BENCH = 0.15;
export const MIN_POINTS_OLS = 2;
export const CONFIDENCE_T_95 = 2.447;
export const ERR_THIRD_PARTY_ENCODER_TIER3_ONLY = 'ERR_THIRD_PARTY_ENCODER_TIER3_ONLY';

const DEFAULT_FALLBACK_ATHLETE_NAME = 'Atleta Attivo';
const MIN_LOAD_KG = 0;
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
const UNSUPPORTED_XLS_FORMAT_MESSAGE =
  'Formato .xls non supportato: converti il foglio Excel in formato .xlsx (oppure CSV/TSV) e riprova.';

/**
 * Verifica se il file/strumento rilevato e autorizzato per il piano attivo:
 * - Tier 1: bloccato
 * - Tier 2: ammessi solo caricamenti manuali generici CSV/XLSX ed encoder proprietari T7
 * - Tier 3: accesso universale (Vitruve, GymAware, Beast, Speed4Lifts, pedane di forza, ecc.)
 *
 * @param tier - Livello di abbonamento attivo
 * @param fileName - Nome del file importato
 * @param instrumentLabel - Etichetta dello strumento rilevato
 * @param headers - Intestazioni del dataset importato
 * @returns true se l'ingestione e consentita nel piano attivo
 */
export function isThirdPartyEncoderAllowed(
  tier: TierLevel,
  fileName: string,
  instrumentLabel: string,
  headers: readonly string[] = []
): boolean {
  if (tier === 'tier1') {
    return false;
  }
  if (tier === 'tier3') {
    return true;
  }
  return !isThirdPartyEncoderSource(fileName, instrumentLabel, headers);
}

/**
 * Esegue il parsing di fallback su file delimitati privi di riga d'intestazione
 * leggendo le prime due colonne come Carico (kg) e Velocita (m/s).
 *
 * @param text - Testo delimitato CSV/TSV grezzo
 * @returns Lista di punti Carico-Velocita entro i limiti fisiologici VBT (include load >= 0)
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
      loadVal >= MIN_LOAD_KG &&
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
  { name: 'Squat', defaultMvt: DEFAULT_MVT_VELOCITY_MPS },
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
  modelType: 'linear' | 'quadratic';
  coefficients?: {
    c2: number;
    c1: number;
    c0: number;
  };
  outlierCount: number;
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
  includeBodyMass: boolean;
  setIncludeBodyMass: (val: boolean) => void;
  detectedInstrumentLabel: string | null;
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
  bleNotice?: string | null;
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
 * consumato dai componenti grafici `ForceVelocityProfiler` e `BryanMannZonesTable`.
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
    modelType: res.modelType,
    coefficients: res.regression.coefficients,
    outlierCount: res.outlierCount ?? res.regression.outlierCount ?? 0,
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
 * Custom Hook Thin-Client per la modellazione VBT e curva Carico-Velocita via API Gateway,
 * con sincronizzazione su `AthleteContext`, gating encoder Tier 2/3 e telemetria BLE live.
 *
 * @returns Stato completo VBT, telemetria BLE live e azioni CRUD sui punti sperimentali
 */
export function useVbtAnalysis(): UseVbtAnalysisReturn {
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const { tier, dataSilo, isTier1 } = useTier();
  const {
    isVbtConnected,
    isSimulatorActive,
    connectionStatusLabel,
    vbtVelocity,
    vbtPower,
    latestRepetition,
  } = useBle();
  const { analyzeVbt, executionSource } = useEngineApi();

  const resolvedAthleteName = athleteFullName.trim() || DEFAULT_FALLBACK_ATHLETE_NAME;

  const [athleteName, setAthleteName] = useState<string>(resolvedAthleteName);
  const [exerciseName, setExerciseNameState] = useState<string>('Squat');
  const [mvt, setMvt] = useState<number>(DEFAULT_MVT_VELOCITY_MPS);
  const [regressionModel, setRegressionModel] = useState<'auto_linear' | 'linear' | 'polynomial'>(
    'auto_linear'
  );
  const [includeBodyMass, setIncludeBodyMass] = useState<boolean>(false);
  const [detectedInstrumentLabel, setDetectedInstrumentLabel] = useState<string | null>(null);
  const [points, setPoints] = useState<LoadVelocityPoint[]>(DEMO_VBT_POINTS);
  const [results, setResults] = useState<VbtCalculatedResults | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [liveBleRepsCount, setLiveBleRepsCount] = useState<number>(0);
  const [bleNotice, setBleNotice] = useState<string | null>(null);

  const lastSyncedAthleteIdRef = useRef<string | null>(selectedAthlete?.id ?? null);
  const lastBleRepRef = useRef<LinearTransducerRepetition | null>(null);
  const lastConfiguredLoadKgRef = useRef<number | null>(
    DEMO_VBT_POINTS.length > 0 ? DEMO_VBT_POINTS[DEMO_VBT_POINTS.length - 1].load : null
  );

  // Mantiene aggiornato l'ultimo carico bilanciere configurato per l'acquisizione BLE
  useEffect(() => {
    const lastValidPoint = [...points]
      .reverse()
      .find((pt) => Number.isFinite(pt.load) && pt.load >= MIN_LOAD_KG && pt.load <= MAX_LOAD_KG);
    lastConfiguredLoadKgRef.current = lastValidPoint ? lastValidPoint.load : null;
  }, [points]);

  // Sincronizza e isola lo stato VBT quando cambia l'atleta selezionato nel Selettore Globale
  useEffect(() => {
    const nextId = selectedAthlete?.id ?? null;
    if (nextId !== lastSyncedAthleteIdRef.current) {
      lastSyncedAthleteIdRef.current = nextId;
      lastBleRepRef.current = null;
      lastConfiguredLoadKgRef.current = null;
      setPoints([]);
      setResults(null);
      setDetectedInstrumentLabel(null);
      setAnalysisError(null);
      setLiveBleRepsCount(0);
      setBleNotice(null);
    }
    setAthleteName(athleteFullName.trim() || DEFAULT_FALLBACK_ATHLETE_NAME);
  }, [selectedAthlete?.id, athleteFullName]);

  // Sottoscrive la sessione VBT alle nuove ripetizioni BLE identificandole per identità oggetto (no timestamp 10 Hz)
  useEffect(() => {
    if ((!isVbtConnected && !isSimulatorActive) || !latestRepetition) {
      return;
    }
    if (latestRepetition === lastBleRepRef.current) {
      return;
    }
    lastBleRepRef.current = latestRepetition;

    const configuredLoadKg = lastConfiguredLoadKgRef.current;
    if (configuredLoadKg === null || !Number.isFinite(configuredLoadKg) || configuredLoadKg < MIN_LOAD_KG) {
      setBleNotice(
        'Carico bilanciere non impostato: inserisci almeno un carico di riferimento prima di acquisire le ripetizioni dal sensore.'
      );
      return;
    }

    const derivedVelocityMps = roundWithFactor(
      latestRepetition.meanPropulsiveVelocityMps,
      DECIMAL_2_FACTOR
    );

    if (
      Number.isFinite(derivedVelocityMps) &&
      derivedVelocityMps >= MIN_VELOCITY_MPS &&
      derivedVelocityMps <= MAX_VELOCITY_MPS
    ) {
      setBleNotice(null);
      setPoints((prev) => {
        const nextPoint: LoadVelocityPoint = {
          load: configuredLoadKg,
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
    exerciseName,
    athleteName,
  ]);

  // Esegue la modellazione biomeccanica esclusivamente attraverso l'API Gateway (ADR-01),
  // saltando la chiamata quando il piano attivo è Base (isTier1 === true)
  useEffect(() => {
    if (isTier1) {
      setResults(null);
      setAnalysisError(null);
      setIsAnalyzing(false);
      return;
    }

    const valid = points.filter((p) => Number.isFinite(p.load) && p.load >= MIN_LOAD_KG && p.velocity > 0);
    if (valid.length < MIN_POINTS_OLS) {
      setResults(null);
      setAnalysisError(null);
      setIsAnalyzing(false);
      return;
    }

    let cancelled = false;
    setIsAnalyzing(true);
    setAnalysisError(null);

    const effectiveBodyMassKg =
      includeBodyMass &&
      typeof selectedAthlete?.currentWeightKg === 'number' &&
      Number.isFinite(selectedAthlete.currentWeightKg) &&
      selectedAthlete.currentWeightKg > 0
        ? selectedAthlete.currentWeightKg
        : undefined;

    const runAnalysis = async (): Promise<void> => {
      try {
        const response = await analyzeVbt({
          athleteId: selectedAthlete?.id,
          exerciseName,
          mvt,
          regressionModel,
          bodyMassKg: effectiveBodyMassKg,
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
  }, [
    isTier1,
    points,
    mvt,
    regressionModel,
    includeBodyMass,
    selectedAthlete?.currentWeightKg,
    exerciseName,
    selectedAthlete?.id,
    dataSilo,
    analyzeVbt,
  ]);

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
    if (Number.isFinite(point.load) && point.load >= MIN_LOAD_KG && point.velocity > 0) {
      setPoints((prev) => [...prev, point]);
    }
  }, []);

  const updatePoint = useCallback((index: number, field: 'load' | 'velocity', value: number) => {
    if (!Number.isFinite(value)) {
      return;
    }
    if (field === 'load' && (value < MIN_LOAD_KG || value > MAX_LOAD_KG)) {
      return;
    }
    if (field === 'velocity' && (value <= 0 || value > MAX_VELOCITY_MPS)) {
      return;
    }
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
   * Effettua l'ingestione e il parsing unificato di file Excel (.xlsx) o CSV/TSV/TXT
   * delegando interamente a `src/parser/` e applicando il gating encoder Tier 2 vs Tier 3.
   *
   * @param file - File caricato dall'utente
   * @returns Oggetto con esito e messaggio di notifica
   */
  const handleFileUpload = useCallback(
    async (file: File): Promise<{ success: boolean; message: string; count?: number }> => {
      try {
        const fileNameLower = file.name.toLowerCase();
        if (fileNameLower.endsWith('.xls')) {
          return {
            success: false,
            message: UNSUPPORTED_XLS_FORMAT_MESSAGE,
          };
        }

        let parsedResult: MeasurementFileResult;
        let fallbackRawText = '';

        if (fileNameLower.endsWith('.xlsx')) {
          const buffer = await file.arrayBuffer();
          parsedResult = await parseMeasurementBuffer(buffer, file.name);
        } else {
          fallbackRawText = await file.text();
          if (!fallbackRawText.trim()) {
            return { success: false, message: 'File vuoto o privo di righe dati.' };
          }
          parsedResult = parseMeasurementFile(fallbackRawText, file.name);
        }

        if (
          !isThirdPartyEncoderAllowed(
            tier,
            file.name,
            parsedResult.instrument.label,
            parsedResult.headers
          )
        ) {
          return {
            success: false,
            message: `${ERR_THIRD_PARTY_ENCODER_TIER3_ONLY}: nel Piano Pro sono consentiti solo caricamenti manuali CSV/XLSX ed encoder proprietari T7. L'importazione diretta da "${parsedResult.instrument.label}" richiede il Piano Elite.`,
          };
        }

        let extractedPoints = parsedResult.points.filter(
          (pt) =>
            Number.isFinite(pt.load) &&
            Number.isFinite(pt.velocity) &&
            pt.load >= MIN_LOAD_KG &&
            pt.load <= MAX_LOAD_KG &&
            pt.velocity > MIN_VELOCITY_MPS &&
            pt.velocity <= MAX_VELOCITY_MPS
        );

        // Ripiega sul parser senza intestazione per file testuali a 2 colonne numeriche pure
        if (extractedPoints.length < MIN_POINTS_OLS && fallbackRawText.trim()) {
          extractedPoints = parseHeaderlessLoadVelocityFallback(fallbackRawText);
        }

        if (extractedPoints.length < MIN_POINTS_OLS) {
          return {
            success: false,
            message:
              'Trovati meno di 2 punti validi nel file. Assicurati che contenga colonne per Carico (kg) e Velocità (m/s).',
          };
        }

        extractedPoints.sort((a, b) => a.load - b.load);
        setDetectedInstrumentLabel(parsedResult.instrument.label);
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

        // Mantieni sempre l'atleta reale attivo nel contesto globale senza sovrascriverlo col filename
        const trimmedContextAthlete = athleteFullName.trim();
        const hasGlobalAthlete =
          trimmedContextAthlete.length > 0 &&
          trimmedContextAthlete !== GENERIC_PARSER_ATHLETE &&
          trimmedContextAthlete !== DEFAULT_FALLBACK_ATHLETE_NAME;

        if (!hasGlobalAthlete) {
          const resolvedFromFile = resolveAthleteName(
            parsedResult.athleteName === GENERIC_PARSER_ATHLETE ? '' : parsedResult.athleteName,
            GENERIC_PARSER_ATHLETE,
            file.name
          );
          const candidateLower = resolvedFromFile.toLowerCase();
          const finalAthleteLabel =
            resolvedFromFile.length >= MIN_ATHLETE_FILENAME_LEN &&
            !candidateLower.includes('data') &&
            !candidateLower.includes('test')
              ? resolvedFromFile
              : GENERIC_PARSER_ATHLETE;
          setAthleteName(finalAthleteLabel);
        }

        return {
          success: true,
          message: `Acquisiti con successo ${extractedPoints.length} punti Carico-Velocità da "${file.name}" (${parsedResult.instrument.label}).`,
          count: extractedPoints.length,
        };
      } catch (err) {
        return {
          success: false,
          message: `Errore durante il parsing del file: ${err instanceof Error ? err.message : 'formato non supportato'}`,
        };
      }
    },
    [setExerciseName, tier, athleteFullName]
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
    includeBodyMass,
    setIncludeBodyMass,
    detectedInstrumentLabel,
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
    bleNotice,
  };
}
