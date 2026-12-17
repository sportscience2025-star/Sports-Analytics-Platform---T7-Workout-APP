/**
 * src/services/api/contracts.ts
 * Contratti DTO TypeScript strict e gestione errori normalizzata per il confine Thin-Client / API Gateway (ADR-01).
 * Allineato ad architecture-blueprint/03-database-silos-and-api-contracts/api-contracts-spec.json
 * e ai motori locali in src/physics/, src/logic/ e src/rag/.
 *
 * Conforme a:
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc su ogni classe/funzione, un file = una responsabilita.
 */

import type {
  BryanMannZoneRow,
  LoadVelocityPoint,
  LoadVelocityTableRow,
  VBTAnalysisResult,
  VBTProgressionItem,
  VelocityStepTableRow,
} from '../../types/physics';
import type {
  HedgesGResult,
  NeuromuscularProfileResult,
  PairedTTestResult,
  PotentiationResponse,
  SingleJumpEvaluation,
  TwoSampleTTestResult,
} from '../../types/pap';
import type { ClinicalCondition, RiskAnalysisProfile } from '../../types/clinical';
import type { Exercise } from '../../types/exercise';
import type { WorkoutProgram } from '../../types/program';
import type { RAGSearchResult, ScientificSource } from '../../types/rag';
import type { DataSiloPartition, TierLevel, UserRole } from '../../types/tier';
import type { PeriodizationSelectionParams } from '../../logic/periodization';
import type { ClassifiedExerciseCollection } from '../../logic/risk-analyzer';

// ============================================================================
// COSTANTI DI ESECUZIONE, ENDPOINT API E CODICI ERRORE GATEWAY
// ============================================================================

/** Identificatore di esecuzione remota su microservizi Cloud Run tramite API Gateway */
export const EXECUTION_SOURCE_CLOUD = 'CLOUD_RUN_HTTP' as const;

/** Identificatore di esecuzione simulata in locale (esclusivamente per sviluppo/offline dev) */
export const EXECUTION_SOURCE_LOCAL = 'LOCAL_SIMULATION_DEV_ONLY' as const;

/** Prefisso versionato dell'API Gateway (OpenAPI v1) */
export const API_BASE_PATH = '/api/v1';

/** Endpoint REST per il calcolo del profilo VBT, regressione OLS/quadratica e stima 1RM */
export const ENDPOINT_VBT_CALCULATE_PROFILE = `${API_BASE_PATH}/vbt/calculate-profile`;

/** Endpoint REST per analisi statistica PAP, t-test, Cohen's d, MDC 95% e RSI */
export const ENDPOINT_PAP_ANALYZE = `${API_BASE_PATH}/pap/analyze-potentiation`;

/** Endpoint REST per il triage clinico patologie e classificazione sicurezza esercizi */
export const ENDPOINT_CLINICAL_TRIAGE = `${API_BASE_PATH}/clinical/triage-impact`;

/** Endpoint REST per la generazione del macrociclo periodizzato */
export const ENDPOINT_PROGRAM_GENERATE = `${API_BASE_PATH}/programming/generate-macrocycle`;

/** Endpoint REST per la consultazione del motore RAG scientifico */
export const ENDPOINT_RAG_QUERY = `${API_BASE_PATH}/rag/query`;

export const HTTP_STATUS_UNAUTHORIZED = 401;
export const HTTP_STATUS_FORBIDDEN = 403;
export const HTTP_STATUS_CONFLICT = 409;
export const HTTP_STATUS_UNPROCESSABLE_ENTITY = 422;
export const HTTP_STATUS_TOO_MANY_REQUESTS = 429;
export const HTTP_STATUS_INTERNAL_SERVER_ERROR = 500;
export const HTTP_STATUS_SERVICE_UNAVAILABLE = 503;

export const API_ERROR_CODE_UNAUTHORIZED = 'UNAUTHORIZED' as const;
export const API_ERROR_CODE_FORBIDDEN = 'FORBIDDEN' as const;
export const API_ERROR_CODE_CONFLICT = 'CONFLICT' as const;
export const API_ERROR_CODE_VALIDATION = 'VALIDATION_ERROR' as const;
export const API_ERROR_CODE_RATE_LIMITED = 'RATE_LIMITED' as const;
export const API_ERROR_CODE_SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE' as const;
export const API_ERROR_CODE_TIMEOUT = 'TIMEOUT' as const;
export const API_ERROR_CODE_NETWORK = 'NETWORK_ERROR' as const;
export const API_ERROR_CODE_UNKNOWN = 'UNKNOWN_ERROR' as const;

// ============================================================================
// TIPI ENVELOPE DI RISPOSTA E SORGENTE DI ESECUZIONE
// ============================================================================

/** Origine effettiva del calcolo restituito dal motore */
export type EngineExecutionSource =
  | typeof EXECUTION_SOURCE_CLOUD
  | typeof EXECUTION_SOURCE_LOCAL;

/** Envelope standardizzata restituita da ogni metodo di T7EngineAdapter */
export interface EngineApiResponse<T> {
  readonly data: T;
  readonly executionSource: EngineExecutionSource;
  readonly latencyMs: number;
  readonly requestId: string;
}

// ============================================================================
// DTO 1: VELOCITY BASED TRAINING (VBT) & FORCE-VELOCITY PROFILING
// ============================================================================

/** Payload di richiesta per il calcolo del profilo VBT e delle tabelle derivate */
export interface VbtAnalysisRequest {
  readonly athleteId?: string;
  readonly exerciseId?: string;
  readonly exerciseName?: string;
  readonly mvt?: number;
  readonly regressionModel?: 'auto_linear' | 'linear' | 'polynomial';
  readonly bodyMassKg?: number;
  readonly points: readonly LoadVelocityPoint[];
  readonly progressionWeeks?: number;
  readonly siloPartition?: DataSiloPartition;
}

/** Risposta normalizzata dell'analisi VBT conforme ai contratti SI e VBTAnalysisResult */
export interface VbtAnalysisResponse {
  readonly result: VBTAnalysisResult | null;
  readonly bryanMannZones: readonly BryanMannZoneRow[];
  readonly loadVelocityTable: readonly LoadVelocityTableRow[];
  readonly velocityStepsTable: readonly VelocityStepTableRow[];
  readonly progression: readonly VBTProgressionItem[];
}

// ============================================================================
// DTO 2: POST-ACTIVATION POTENTIATION (PAP) & ANALISI SALTO
// ============================================================================

/** Payload di richiesta per analisi potenziamento PAP, statistica inferenziale e RSI */
export interface PapAnalysisRequest {
  readonly athleteId?: string;
  readonly jumpType?: 'SJ' | 'CMJ' | 'ABK';
  readonly baselineJumps: readonly number[];
  readonly postJumps: readonly number[];
  readonly pooledSD?: number;
  readonly thresholdPercent?: number;
  readonly sjHeightCm?: number;
  readonly cmjHeightCm?: number;
  readonly abkHeightCm?: number;
  readonly bodyMassKg?: number;
  readonly contactTimeMs?: number;
  readonly siloPartition?: DataSiloPartition;
}

/** Valutazione Cohen's d con etichetta qualitativa */
export interface CohensDEstimate {
  readonly d: number;
  readonly label: 'Trascurabile' | 'Piccolo' | 'Medio' | 'Grande';
}

/** Risposta normalizzata della suite PAP con potenziamento, t-test, Cohen's d, MDC 95% e RSI */
export interface PapAnalysisResponse {
  readonly meanBaseline: number;
  readonly meanPost: number;
  readonly potentiation: PotentiationResponse;
  readonly pairedTTest: PairedTTestResult;
  readonly twoSampleTTest: TwoSampleTTestResult;
  readonly hedgesG: HedgesGResult;
  readonly cohensD: CohensDEstimate;
  readonly singleJumpMdc: SingleJumpEvaluation;
  readonly rsiValue: number;
  readonly neuromuscularProfile?: NeuromuscularProfileResult;
  readonly relativePowerWkg?: number;
}

// ============================================================================
// DTO 3: TRIAGE CLINICO & ANALISI RISCHIO
// ============================================================================

/** Payload di richiesta per stratificazione del rischio clinico e classificazione esercizi */
export interface ClinicalRiskRequest {
  readonly athleteId?: string;
  readonly selectedConditionIds: readonly string[];
  readonly requestedExerciseIds?: readonly string[];
  readonly exercises?: readonly Exercise[];
  readonly allConditions?: readonly ClinicalCondition[];
  readonly siloPartition?: DataSiloPartition;
}

/** Risposta del triage clinico con RiskAnalysisProfile e bucket esercizi classificati */
export interface ClinicalRiskResponse {
  readonly riskProfile: RiskAnalysisProfile;
  readonly activeConditions: readonly ClinicalCondition[];
  readonly classifiedExercises: ClassifiedExerciseCollection;
}

// ============================================================================
// DTO 4: GENERAZIONE MACROCICLO E PERIODIZZAZIONE
// ============================================================================

/** Payload di richiesta per la generazione di un programma periodizzato sicuro */
export interface ProgramGenerationRequest {
  readonly athleteId?: string;
  readonly params: PeriodizationSelectionParams;
  readonly riskProfile: RiskAnalysisProfile;
  readonly selectedConditions: readonly ClinicalCondition[];
  readonly siloPartition?: DataSiloPartition;
}

/** Risposta contenente il WorkoutProgram completo e validato */
export interface ProgramGenerationResponse {
  readonly program: WorkoutProgram;
}

// ============================================================================
// DTO 5: RICERCA KNOWLEDGE HUB / RAG SCIENTIFICO
// ============================================================================

/** Payload di richiesta per query sul motore RAG scientifico */
export interface RagQueryRequest {
  readonly query: string;
  readonly limit?: number;
  readonly athleteId?: string;
  readonly siloPartition?: DataSiloPartition;
}

/** Risposta normalizzata della ricerca RAG con risultati ordinati per rilevanza */
export interface RagQueryResponse {
  readonly query: string;
  readonly results: readonly RAGSearchResult[];
  readonly totalMatches: number;
}

// ============================================================================
// NORMALIZZAZIONE ERRORI API GATEWAY (401/403/409/422/429/503/TIMEOUT/NETWORK)
// ============================================================================

/** Codice categorico normalizzato per tutti gli errori di confine API */
export type ApiGatewayErrorCode =
  | typeof API_ERROR_CODE_UNAUTHORIZED
  | typeof API_ERROR_CODE_FORBIDDEN
  | typeof API_ERROR_CODE_CONFLICT
  | typeof API_ERROR_CODE_VALIDATION
  | typeof API_ERROR_CODE_RATE_LIMITED
  | typeof API_ERROR_CODE_SERVICE_UNAVAILABLE
  | typeof API_ERROR_CODE_TIMEOUT
  | typeof API_ERROR_CODE_NETWORK
  | typeof API_ERROR_CODE_UNKNOWN;

/** Parametri di costruzione per un errore normalizzato ApiGatewayError */
export interface ApiGatewayErrorParams {
  readonly code: ApiGatewayErrorCode;
  readonly status: number | null;
  readonly message: string;
  readonly retryable: boolean;
  readonly requestId?: string;
  readonly endpoint?: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/**
 * Classe di errore normalizzata emessa dal layer API Gateway per codici HTTP
 * (401, 403, 409, 422, 429, 503), timeout client (AbortController) ed errori di rete.
 */
export class ApiGatewayError extends Error {
  public readonly code: ApiGatewayErrorCode;
  public readonly status: number | null;
  public readonly retryable: boolean;
  public readonly requestId?: string;
  public readonly endpoint?: string;
  public readonly details?: Readonly<Record<string, unknown>>;

  /**
   * Crea una nuova istanza ApiGatewayError tipizzata e ispezionabile dai chiamanti UI/worker.
   *
   * @param params - Parametri strutturati dell'errore di gateway
   */
  constructor(params: ApiGatewayErrorParams) {
    super(params.message);
    this.name = 'ApiGatewayError';
    this.code = params.code;
    this.status = params.status;
    this.retryable = params.retryable;
    this.requestId = params.requestId;
    this.endpoint = params.endpoint;
    this.details = params.details;
  }
}

/**
 * Type guard che verifica se un valore sconosciuto e un'istanza di ApiGatewayError.
 *
 * @param error - Valore catturato in un blocco catch
 * @returns true se il valore e un ApiGatewayError, false altrimenti
 */
export function isApiGatewayError(error: unknown): error is ApiGatewayError {
  return error instanceof ApiGatewayError;
}

/**
 * Converte uno status HTTP non-2xx in codice normalizzato ApiGatewayErrorCode e flag di retryabilita.
 *
 * @param status - Codice di stato HTTP ricevuto dal gateway
 * @returns Coppia con codice di errore normalizzato, messaggio di default e flag retryable
 */
export function mapHttpStatusToGatewayError(status: number): {
  readonly code: ApiGatewayErrorCode;
  readonly defaultMessage: string;
  readonly retryable: boolean;
} {
  switch (status) {
    case HTTP_STATUS_UNAUTHORIZED:
      return {
        code: API_ERROR_CODE_UNAUTHORIZED,
        defaultMessage: 'Autenticazione richiesta o token JWT scaduto (HTTP 401).',
        retryable: false,
      };
    case HTTP_STATUS_FORBIDDEN:
      return {
        code: API_ERROR_CODE_FORBIDDEN,
        defaultMessage: 'Accesso negato per ruolo, piano abbonamento o isolamento tenant (HTTP 403).',
        retryable: false,
      };
    case HTTP_STATUS_CONFLICT:
      return {
        code: API_ERROR_CODE_CONFLICT,
        defaultMessage: 'Conflitto di stato o chiave di idempotenza gia elaborata (HTTP 409).',
        retryable: false,
      };
    case HTTP_STATUS_UNPROCESSABLE_ENTITY:
      return {
        code: API_ERROR_CODE_VALIDATION,
        defaultMessage: 'Payload o unita fisiche SI non validi (HTTP 422).',
        retryable: false,
      };
    case HTTP_STATUS_TOO_MANY_REQUESTS:
      return {
        code: API_ERROR_CODE_RATE_LIMITED,
        defaultMessage: 'Limite di richieste API superato, riprovare dopo backoff (HTTP 429).',
        retryable: true,
      };
    case HTTP_STATUS_SERVICE_UNAVAILABLE:
      return {
        code: API_ERROR_CODE_SERVICE_UNAVAILABLE,
        defaultMessage: 'Servizio backend temporaneamente non disponibile (HTTP 503).',
        retryable: true,
      };
    default:
      return {
        code: API_ERROR_CODE_UNKNOWN,
        defaultMessage: `Errore imprevisto dal gateway API (HTTP ${status}).`,
        retryable: status >= HTTP_STATUS_INTERNAL_SERVER_ERROR,
      };
  }
}

// ============================================================================
// DTO 6: ANAMNESTIC TRIAGE 119 & TIER 2 MACROCYCLE PERIODIZATION (TASK-021)
// ============================================================================

/** Stato ternario di sicurezza clinica di un esercizio rispetto alle patologie attive */
export type TriageClassificationStatus = 'EXCLUDED' | 'ADAPTED' | 'AVAILABLE';

/** Riepilogo aggregato del classificatore ternario clinico 119 */
export interface TernaryTriageSummary {
  readonly excludedCount: number;
  readonly adaptedCount: number;
  readonly availableCount: number;
  readonly excludedItems: ReadonlyArray<Exercise & { reason: string }>;
  readonly adaptedItems: ReadonlyArray<Exercise & { modification: string }>;
}

/** Payload di richiesta per il triage anamnestico sulle 119 patologie cliniche */
export interface AnamnesticTriageRequest {
  readonly athleteId: string;
  readonly selectedConditionIds: readonly string[];
  readonly injuryHistoryNotes: string;
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly siloPartition: DataSiloPartition;
  readonly tier?: TierLevel;
}

/** Risposta normalizzata del triage anamnestico 119 con guardia legale Art. 348 c.p. */
export interface AnamnesticTriageResponse {
  readonly riskProfile: RiskAnalysisProfile;
  readonly activeConditions: readonly ClinicalCondition[];
  readonly classifiedExercises: ClassifiedExerciseCollection;
  readonly summary: TernaryTriageSummary;
  readonly clinicalGuardWarning?: string;
  readonly requiresClinicalSupervision: boolean;
}

/** Modelli di periodizzazione supportati dal flusso Tier 2 (FLOW-3B #09) */
export type Tier2PeriodizationModel = 'DUP' | 'BLOCK';

/** Payload di richiesta per la generazione del macrociclo anamnestico 4-24 settimane Tier 2 */
export interface MacrocycleTier2Request {
  readonly athleteId: string;
  readonly athleteName: string;
  readonly durationWeeks: number;
  readonly daysPerWeek: number;
  readonly model: Tier2PeriodizationModel;
  readonly goal: string;
  readonly level: string;
  readonly sport: string;
  readonly patientType: 'Atleta' | 'Clinico' | 'Clinico_Anziano' | string;
  readonly selectedConditionIds: readonly string[];
  readonly injuryHistoryNotes: string;
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly siloPartition: DataSiloPartition;
  readonly tier: TierLevel;
}

/** Risposta del macrociclo Tier 2 con scarico -40%, citazioni reali e ragUsed: false */
export interface MacrocycleTier2Response {
  readonly program: WorkoutProgram;
  readonly triage: AnamnesticTriageResponse;
  readonly deloadVolumeFactor: number;
  readonly deloadWeekNumbers: readonly number[];
  readonly aiQuotaPct: number;
  readonly ragUsed: false;
  readonly groundedSourceIds: readonly string[];
  readonly groundedSources: readonly ScientificSource[];
}
