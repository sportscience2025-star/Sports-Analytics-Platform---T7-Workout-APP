/**
 * src/services/api/local-simulation-adapter.ts
 * Implementazione locale (DEV / Offline Simulation) di T7EngineAdapter.
 * Delega integralmente i calcoli ai motori esistenti in src/physics/, src/logic/ e src/rag/
 * senza duplicare alcuna formula matematica o regola clinica, etichettando ogni risposta
 * con executionSource = 'LOCAL_SIMULATION_DEV_ONLY'.
 *
 * Conforme a:
 * - ADR-01: Isolamento Thin-Client / API Boundary.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Zero formule duplicate, costanti in MAIUSCOLO, JSDoc completo.
 */

import { CM_PER_METER, MS_PER_SECOND } from '../../types/physics';
import type { ClinicalCondition } from '../../types/clinical';
import type { Exercise } from '../../types/exercise';
import {
  analyzeLoadVelocity,
  calculateRSISi,
  generateBryanMannVBTTable,
  generateLoadVelocityTable,
  generateVBTProgression,
  generateVelocityStepsTable,
} from '../../physics/physics-engine';
import {
  calculateCohensD,
  calculateCV,
  calculateHedgesG,
  calculatePairedTTest,
  calculatePotentiationResponse,
  calculateTwoSampleTTest,
  computeNeuromuscularProfile,
  computeRelativePowerWkg,
  evaluateSingleJumpMDC,
} from '../../physics/pap-stats-engine';
import { analyzeRiskProfile, classifyExercises } from '../../logic/risk-analyzer';
import { generateWorkoutProgram } from '../../logic/periodization';
import { searchChunksInStore } from '../../rag/vector-store';
import { allExercises } from '../../data/exercises';
import { clinicalConditions } from '../../data/conditions';
import {
  EXECUTION_SOURCE_LOCAL,
  type ClinicalRiskRequest,
  type ClinicalRiskResponse,
  type EngineApiResponse,
  type PapAnalysisRequest,
  type PapAnalysisResponse,
  type ProgramGenerationRequest,
  type ProgramGenerationResponse,
  type RagQueryRequest,
  type RagQueryResponse,
  type VbtAnalysisRequest,
  type VbtAnalysisResponse,
} from './contracts';
import {
  computeElapsedLatencyMs,
  generateUuidV4,
  nowMs,
  type T7EngineAdapter,
} from './engine-adapter';

const DEFAULT_PAP_JUMP_TYPE = 'CMJ' as const;
const ZERO_VALUE = 0;

/**
 * Costruisce una risposta EngineApiResponse standardizzata con executionSource locale.
 *
 * @param data - Payload tipizzato prodotto dal motore locale
 * @param startedAtMs - Timestamp di avvio dell'operazione
 * @returns Envelope EngineApiResponse con executionSource = 'LOCAL_SIMULATION_DEV_ONLY'
 */
function buildLocalResponse<T>(data: T, startedAtMs: number): EngineApiResponse<T> {
  return {
    data,
    executionSource: EXECUTION_SOURCE_LOCAL,
    latencyMs: computeElapsedLatencyMs(startedAtMs),
    requestId: generateUuidV4(),
  };
}

/**
 * Risolve gli oggetti ClinicalCondition univoci corrispondenti agli ID selezionati.
 *
 * @param selectedConditionIds - Lista di identificativi stringa delle patologie selezionate
 * @param catalog - Catalogo di riferimento delle condizioni cliniche
 * @returns Array ordinato e deduplicato delle condizioni cliniche attive
 */
function resolveActiveConditions(
  selectedConditionIds: readonly string[],
  catalog: readonly ClinicalCondition[]
): ClinicalCondition[] {
  const idSet = new Set<string>();
  for (const rawId of selectedConditionIds) {
    const trimmed = rawId.trim();
    if (trimmed.length > ZERO_VALUE) {
      idSet.add(trimmed);
    }
  }

  const resolved: ClinicalCondition[] = [];
  const seen = new Set<string>();
  for (const condition of catalog) {
    const normalizedId = condition.id.trim();
    if (idSet.has(normalizedId) && !seen.has(normalizedId)) {
      seen.add(normalizedId);
      resolved.push(condition);
    }
  }
  return resolved;
}

/**
 * Risolve il pool di esercizi da classificare rispetto a eventuali esercizi espliciti o ID richiesti.
 *
 * @param request - Richiesta di triage clinico
 * @returns Elenco di Exercise su cui eseguire classifyExercises
 */
function resolveExercisePool(request: ClinicalRiskRequest): Exercise[] {
  if (request.exercises) {
    return [...request.exercises];
  }
  if (request.requestedExerciseIds && request.requestedExerciseIds.length > ZERO_VALUE) {
    const requestedSet = new Set(
      request.requestedExerciseIds.map((id) => id.trim().toLowerCase())
    );
    return allExercises.filter((exercise) =>
      requestedSet.has(exercise.id.trim().toLowerCase())
    );
  }
  return allExercises;
}

/**
 * Adapter locale di simulazione che esegue i 5 motori di calcolo T7 in-process.
 * Da utilizzare esclusivamente in sviluppo o modalita offline dev-only; in produzione
 * il client attiva HttpEngineAdapter verso i microservizi Cloud Run.
 */
export class LocalSimulationAdapter implements T7EngineAdapter {
  public readonly executionSource = EXECUTION_SOURCE_LOCAL;

  /**
   * Delega l'analisi del profilo VBT a analyzeLoadVelocity e ai generatori tabellari di physics-engine.
   *
   * @param request - Richiesta VBT con punti carico-velocita ed esercizio/MVT
   * @returns Risposta EngineApiResponse con VbtAnalysisResponse
   */
  public async analyzeVbt(
    request: VbtAnalysisRequest
  ): Promise<EngineApiResponse<VbtAnalysisResponse>> {
    const startedAtMs = nowMs();
    const mutablePoints = [...request.points];
    const result = analyzeLoadVelocity(mutablePoints, {
      mvt: request.mvt,
      regressionModel: request.regressionModel,
      bodyMassKg: request.bodyMassKg,
    });

    if (!result) {
      return buildLocalResponse<VbtAnalysisResponse>(
        {
          result: null,
          bryanMannZones: [],
          loadVelocityTable: [],
          velocityStepsTable: [],
          progression: [],
        },
        startedAtMs
      );
    }

    const oneRmEstimated = result.rm1.estimated;
    const bryanMannZones = generateBryanMannVBTTable(
      oneRmEstimated,
      result.regression,
      request.exerciseName ?? ''
    );
    const loadVelocityTable = generateLoadVelocityTable(oneRmEstimated, result.regression);
    const velocityStepsTable = generateVelocityStepsTable(oneRmEstimated, result.regression);
    const progression = generateVBTProgression(
      oneRmEstimated,
      result.regression,
      request.progressionWeeks
    );

    return buildLocalResponse<VbtAnalysisResponse>(
      {
        result,
        bryanMannZones,
        loadVelocityTable,
        velocityStepsTable,
        progression,
      },
      startedAtMs
    );
  }

  /**
   * Delega l'analisi PAP, statistica inferenziale (t-test, Cohen's d, Hedges' g, MDC 95%)
   * e metriche neuromuscolari/RSI a pap-stats-engine e physics-engine senza duplicare formule.
   *
   * @param request - Serie baseline/post, eventuale pooledSD e parametri salto opzionali
   * @returns Risposta EngineApiResponse con PapAnalysisResponse
   */
  public async analyzePap(
    request: PapAnalysisRequest
  ): Promise<EngineApiResponse<PapAnalysisResponse>> {
    const startedAtMs = nowMs();
    const baselineSeries = [...request.baselineJumps];
    const postSeries = [...request.postJumps];

    const baselineStats = calculateCV(baselineSeries);
    const postStats = calculateCV(postSeries);
    const meanBaseline = baselineStats.mean;
    const meanPost = postStats.mean;

    const pairedTTest = calculatePairedTTest(baselineSeries, postSeries);
    const twoSampleTTest = calculateTwoSampleTTest(baselineSeries, postSeries);
    const hedgesG = calculateHedgesG(baselineSeries, postSeries);

    const effectivePooledSd =
      request.pooledSD !== undefined
        ? request.pooledSD
        : hedgesG.pooledSD > ZERO_VALUE
          ? hedgesG.pooledSD
          : undefined;

    const potentiation = calculatePotentiationResponse(meanBaseline, meanPost, {
      thresholdPercent: request.thresholdPercent,
      pooledSD: effectivePooledSd,
    });
    const cohensD = calculateCohensD(meanBaseline, meanPost, effectivePooledSd ?? ZERO_VALUE);
    const singleJumpMdc = evaluateSingleJumpMDC(
      request.jumpType ?? DEFAULT_PAP_JUMP_TYPE,
      meanBaseline,
      meanPost
    );

    // Calcolo RSI in unita SI delegato a calculateRSISi quando altezza e tempo di contatto sono disponibili
    const rsiHeightCm = request.cmjHeightCm ?? meanPost;
    const rsiValue =
      request.contactTimeMs !== undefined &&
      Number.isFinite(request.contactTimeMs) &&
      request.contactTimeMs > ZERO_VALUE &&
      Number.isFinite(rsiHeightCm) &&
      rsiHeightCm > ZERO_VALUE
        ? calculateRSISi(rsiHeightCm / CM_PER_METER, request.contactTimeMs / MS_PER_SECOND)
        : ZERO_VALUE;

    const neuromuscularProfile =
      request.sjHeightCm !== undefined && request.cmjHeightCm !== undefined
        ? computeNeuromuscularProfile(
            request.sjHeightCm,
            request.cmjHeightCm,
            request.abkHeightCm
          )
        : undefined;

    const relativePowerWkg =
      request.sjHeightCm !== undefined && request.bodyMassKg !== undefined
        ? computeRelativePowerWkg(request.sjHeightCm, request.bodyMassKg)
        : undefined;

    return buildLocalResponse<PapAnalysisResponse>(
      {
        meanBaseline,
        meanPost,
        potentiation,
        pairedTTest,
        twoSampleTTest,
        hedgesG,
        cohensD,
        singleJumpMdc,
        rsiValue,
        neuromuscularProfile,
        relativePowerWkg,
      },
      startedAtMs
    );
  }

  /**
   * Delega la stratificazione del rischio clinico e la classificazione degli esercizi
   * ad analyzeRiskProfile e classifyExercises di src/logic/risk-analyzer.ts.
   *
   * @param request - ID delle patologie selezionate e pool esercizi opzionale
   * @returns Risposta EngineApiResponse con ClinicalRiskResponse
   */
  public async analyzeClinicalRisk(
    request: ClinicalRiskRequest
  ): Promise<EngineApiResponse<ClinicalRiskResponse>> {
    const startedAtMs = nowMs();
    const conditionCatalog = request.allConditions
      ? [...request.allConditions]
      : clinicalConditions;

    const activeConditions = resolveActiveConditions(
      request.selectedConditionIds,
      conditionCatalog
    );
    const riskProfile = analyzeRiskProfile(
      [...request.selectedConditionIds],
      conditionCatalog
    );
    const exercisePool = resolveExercisePool(request);
    const classifiedExercises = classifyExercises(exercisePool, activeConditions);

    return buildLocalResponse<ClinicalRiskResponse>(
      {
        riskProfile,
        activeConditions,
        classifiedExercises,
      },
      startedAtMs
    );
  }

  /**
   * Delega la generazione del macrociclo periodizzato a generateWorkoutProgram di src/logic/periodization.ts.
   *
   * @param request - Parametri di periodizzazione, profilo di rischio e patologie attive
   * @returns Risposta EngineApiResponse con ProgramGenerationResponse
   */
  public async generateProgram(
    request: ProgramGenerationRequest
  ): Promise<EngineApiResponse<ProgramGenerationResponse>> {
    const startedAtMs = nowMs();
    const program = generateWorkoutProgram(
      request.params,
      request.riskProfile,
      [...request.selectedConditions]
    );

    return buildLocalResponse<ProgramGenerationResponse>({ program }, startedAtMs);
  }

  /**
   * Delega la ricerca lessicale TF-IDF a searchChunksInStore di src/rag/vector-store.ts.
   *
   * @param request - Query di ricerca e limite massimo di chunk restituiti
   * @returns Risposta EngineApiResponse con RagQueryResponse
   */
  public async queryRag(
    request: RagQueryRequest
  ): Promise<EngineApiResponse<RagQueryResponse>> {
    const startedAtMs = nowMs();
    const results = await searchChunksInStore(request.query, request.limit);

    return buildLocalResponse<RagQueryResponse>(
      {
        query: request.query,
        results,
        totalMatches: results.length,
      },
      startedAtMs
    );
  }
}
