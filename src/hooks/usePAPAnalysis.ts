/**
 * src/hooks/usePAPAnalysis.ts
 * Custom Hook per la Suite Salto Verticale, Profilazione Neuromuscolare ed Effetto PAP.
 *
 * Conforme a:
 * - Regola R3: Isolamento della logica e dello state management dal rendering.
 * - Regola R1: Zero any, tipizzazione con interfacce da src/types/pap.ts.
 * - Regola 01: Zero emoji spontanee.
 */

import { useState, useMemo, useCallback } from 'react';
import { CM_PER_METER, MS_PER_SECOND } from '../types/physics';
import type {
  NeuromuscularProfileResult,
  PairedTTestResult,
  PotentiationResponse,
  SingleJumpEvaluation,
  TwoSampleTTestResult
} from '../types/pap';
import {
  computeNeuromuscularProfile,
  computeRelativePowerWkg,
  calculatePotentiationResponse,
  calculatePairedTTest,
  calculateTwoSampleTTest,
  calculateHedgesG,
  evaluateSingleJumpMDC
} from '../physics/pap-stats-engine';
import { calculateRSISi } from '../physics/physics-engine';

const MIN_PAIRED_SAMPLES = 2;

export type PapTTestMode = 'two_sample' | 'paired';

export interface UsePAPAnalysisReturn {
  // Input profilazione basale
  sjHeight: number;
  setSjHeight: (val: number) => void;
  cmjHeight: number;
  setCmjHeight: (val: number) => void;
  abkHeight: number;
  setAbkHeight: (val: number) => void;
  bodyMassKg: number;
  setBodyMassKg: (val: number) => void;
  contactTimeMs: number;
  setContactTimeMs: (val: number) => void;

  // Risultati biomeccanici
  neuromuscularProfile: NeuromuscularProfileResult;
  relativePowerWkg: number;
  rsiValue: number;

  // Input e calcolo protocollo PAP
  baselineJumps: number[];
  postJumps: number[];
  addBaselineJump: (h: number) => void;
  addPostJump: (h: number) => void;
  removeBaselineJump: (idx: number) => void;
  removePostJump: (idx: number) => void;
  clearPAPJumps: () => void;

  potentiationResult: PotentiationResponse;
  twoSampleTTest: TwoSampleTTestResult;
  pairedTTest: PairedTTestResult;
  singleJumpMdc: SingleJumpEvaluation;
  testMode: PapTTestMode;
  setTestMode: (mode: PapTTestMode) => void;
  canUsePairedTest: boolean;

  // Preset rapidi
  loadPresetResponder: () => void;
  loadPresetFatigue: () => void;
}

/**
 * Custom Hook per la gestione dello stato e dei calcoli biomeccanici della suite PAP e Salto Verticale.
 *
 * @returns Oggetto UsePAPAnalysisReturn con input, metriche SI/statistiche (incluso Cohen's d) e preset.
 */
export function usePAPAnalysis(): UsePAPAnalysisReturn {
  // Parametri salto singolo e profilo
  const [sjHeight, setSjHeight] = useState<number>(34.0);
  const [cmjHeight, setCmjHeight] = useState<number>(39.5);
  const [abkHeight, setAbkHeight] = useState<number>(45.2);
  const [bodyMassKg, setBodyMassKg] = useState<number>(75.0);
  const [contactTimeMs, setContactTimeMs] = useState<number>(210);

  // Misure serie PAP pre/post e modalita test inferenziale
  const [baselineJumps, setBaselineJumps] = useState<number[]>([38.5, 39.0, 38.7]);
  const [postJumps, setPostJumps] = useState<number[]>([41.5, 42.0, 41.8]);
  const [testMode, setTestMode] = useState<PapTTestMode>('paired');

  // Calcolo Profilo Neuromuscolare (EUR, deficit, transfer braccia)
  const neuromuscularProfile = useMemo<NeuromuscularProfileResult>(() => {
    return computeNeuromuscularProfile(sjHeight, cmjHeight, abkHeight);
  }, [sjHeight, cmjHeight, abkHeight]);

  // Potenza relativa di picco secondo Sayers (W/kg)
  const relativePowerWkg = useMemo<number>(() => {
    return computeRelativePowerWkg(sjHeight, bodyMassKg);
  }, [sjHeight, bodyMassKg]);

  // Reactive Strength Index (RSI = altezza volo m / tempo contatto s)
  const rsiValue = useMemo<number>(() => {
    if (
      !Number.isFinite(contactTimeMs) ||
      contactTimeMs <= 0 ||
      !Number.isFinite(cmjHeight) ||
      cmjHeight <= 0
    ) {
      return 0;
    }
    const heightM = cmjHeight / CM_PER_METER;
    const tcSec = contactTimeMs / MS_PER_SECOND;
    return parseFloat(calculateRSISi(heightM, tcSec).toFixed(2));
  }, [cmjHeight, contactTimeMs]);

  // Media delle serie e Risultato Potenziamento PAP (con pooledSD per calcolo Cohen's d)
  const meanBaseline = useMemo<number>(() => {
    const valid = baselineJumps.filter((v) => Number.isFinite(v) && v > 0);
    if (valid.length === 0) return 0;
    return parseFloat((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(2));
  }, [baselineJumps]);

  const meanPost = useMemo<number>(() => {
    const valid = postJumps.filter((v) => Number.isFinite(v) && v > 0);
    if (valid.length === 0) return 0;
    return parseFloat((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(2));
  }, [postJumps]);

  const potentiationResult = useMemo<PotentiationResponse>(() => {
    const hedges = calculateHedgesG(baselineJumps, postJumps);
    return calculatePotentiationResponse(meanBaseline, meanPost, {
      pooledSD: hedges.pooledSD > 0 ? hedges.pooledSD : undefined
    });
  }, [meanBaseline, meanPost, baselineJumps, postJumps]);

  const canUsePairedTest = useMemo<boolean>(() => {
    const validPre = baselineJumps.filter((v) => Number.isFinite(v) && v > 0);
    const validPost = postJumps.filter((v) => Number.isFinite(v) && v > 0);
    return validPre.length >= MIN_PAIRED_SAMPLES && validPre.length === validPost.length;
  }, [baselineJumps, postJumps]);

  // Statistica inferenziale t-test (due campioni indipendenti e appaiato) + MDC 95%
  const twoSampleTTest = useMemo<TwoSampleTTestResult>(() => {
    return calculateTwoSampleTTest(baselineJumps, postJumps);
  }, [baselineJumps, postJumps]);

  const pairedTTest = useMemo<PairedTTestResult>(() => {
    return calculatePairedTTest(baselineJumps, postJumps);
  }, [baselineJumps, postJumps]);

  const singleJumpMdc = useMemo<SingleJumpEvaluation>(() => {
    return evaluateSingleJumpMDC('CMJ', meanBaseline, meanPost);
  }, [meanBaseline, meanPost]);

  // Operazioni su vettori PAP
  const addBaselineJump = useCallback((h: number) => {
    if (Number.isFinite(h) && h > 0) setBaselineJumps((prev) => [...prev, h]);
  }, []);

  const addPostJump = useCallback((h: number) => {
    if (Number.isFinite(h) && h > 0) setPostJumps((prev) => [...prev, h]);
  }, []);

  const removeBaselineJump = useCallback((idx: number) => {
    setBaselineJumps((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const removePostJump = useCallback((idx: number) => {
    setPostJumps((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const clearPAPJumps = useCallback(() => {
    setBaselineJumps([]);
    setPostJumps([]);
  }, []);

  // Preset
  const loadPresetResponder = useCallback(() => {
    setSjHeight(35.0);
    setCmjHeight(41.0);
    setAbkHeight(47.5);
    setBodyMassKg(78.0);
    setContactTimeMs(195);
    setBaselineJumps([39.2, 39.5, 39.0]);
    setPostJumps([42.4, 43.1, 42.8]);
  }, []);

  const loadPresetFatigue = useCallback(() => {
    setSjHeight(33.0);
    setCmjHeight(36.5);
    setAbkHeight(40.0);
    setBodyMassKg(82.0);
    setContactTimeMs(240);
    setBaselineJumps([38.0, 38.4, 38.1]);
    setPostJumps([35.5, 35.0, 35.2]);
  }, []);

  return {
    sjHeight,
    setSjHeight,
    cmjHeight,
    setCmjHeight,
    abkHeight,
    setAbkHeight,
    bodyMassKg,
    setBodyMassKg,
    contactTimeMs,
    setContactTimeMs,

    neuromuscularProfile,
    relativePowerWkg,
    rsiValue,

    baselineJumps,
    postJumps,
    addBaselineJump,
    addPostJump,
    removeBaselineJump,
    removePostJump,
    clearPAPJumps,

    potentiationResult,
    twoSampleTTest,
    pairedTTest,
    singleJumpMdc,
    testMode,
    setTestMode,
    canUsePairedTest,

    loadPresetResponder,
    loadPresetFatigue
  };
}
