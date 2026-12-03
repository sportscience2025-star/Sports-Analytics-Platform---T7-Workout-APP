/**
 * src/services/api/engine-adapter.ts
 * Interfaccia astratta T7EngineAdapter (ADR-01 Thin-Client API Boundary) e utility di correlazione richieste.
 * Tutte le view React e i moduli feature devono invocare i 5 motori di calcolo esclusivamente
 * tramite questa interfaccia asincrona, garantendo l'intercambiabilita tra simulazione locale
 * e microservizi Cloud Run.
 *
 * Conforme a:
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc su ogni funzione/interfaccia.
 */

import type {
  ClinicalRiskRequest,
  ClinicalRiskResponse,
  EngineApiResponse,
  EngineExecutionSource,
  PapAnalysisRequest,
  PapAnalysisResponse,
  ProgramGenerationRequest,
  ProgramGenerationResponse,
  RagQueryRequest,
  RagQueryResponse,
  VbtAnalysisRequest,
  VbtAnalysisResponse,
} from './contracts';

const TYPEOF_UNDEFINED = 'undefined';
const TYPEOF_FUNCTION = 'function';
const UUID_V4_TEMPLATE = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
const UUID_HEX_RADIX = 16;
const UUID_VARIANT_MASK = 0x3;
const UUID_VARIANT_PREFIX = 0x8;
const LATENCY_DECIMAL_FACTOR = 100;

/**
 * Contratto asincrono unificato dei 5 motori proprietari della piattaforma T7 Workout:
 * 1. VBT Engine (Regressione OLS/Quadratica, F-v, 1RM)
 * 2. PAP Stats Engine (Potenziamento, t-test appaiato/indipendente, Cohen's d, MDC 95%, RSI)
 * 3. Clinical Risk Engine (Stratificazione rischio e classificazione sicurezza esercizi)
 * 4. Periodization Engine (Generatore macrocicli DUP/Blocchi/Lineare/Clinico)
 * 5. RAG Engine (Ricerca lessicale/semantica sulla conoscenza scientifica)
 */
export interface T7EngineAdapter {
  /** Sorgente di esecuzione dichiarata dall'adapter attivo */
  readonly executionSource: EngineExecutionSource;

  /**
   * Analizza il profilo carico-velocita VBT e restituisce 1RM, parametri F-v e tabelle derivate.
   *
   * @param request - Punti grezzi carico-velocita e configurazione esercizio/MVT
   * @returns Risposta envelope EngineApiResponse contenente VbtAnalysisResponse
   */
  analyzeVbt(request: VbtAnalysisRequest): Promise<EngineApiResponse<VbtAnalysisResponse>>;

  /**
   * Elabora le serie di salti pre/post protocollo PAP e le metriche neuromuscolari/RSI.
   *
   * @param request - Serie baseline/post, eventuale pooledSD e misure salto opzionali
   * @returns Risposta envelope EngineApiResponse contenente PapAnalysisResponse
   */
  analyzePap(request: PapAnalysisRequest): Promise<EngineApiResponse<PapAnalysisResponse>>;

  /**
   * Calcola il profilo di rischio clinico e classifica gli esercizi rispetto alle patologie selezionate.
   *
   * @param request - Elenco ID patologie attive ed eventuale pool esercizi
   * @returns Risposta envelope EngineApiResponse contenente ClinicalRiskResponse
   */
  analyzeClinicalRisk(
    request: ClinicalRiskRequest
  ): Promise<EngineApiResponse<ClinicalRiskResponse>>;

  /**
   * Genera un programma di allenamento periodizzato con filtraggio clinico rigoroso.
   *
   * @param request - Parametri di periodizzazione, profilo di rischio e patologie attive
   * @returns Risposta envelope EngineApiResponse contenente ProgramGenerationResponse
   */
  generateProgram(
    request: ProgramGenerationRequest
  ): Promise<EngineApiResponse<ProgramGenerationResponse>>;

  /**
   * Interroga il motore RAG scientifico per recuperare i chunk piu rilevanti.
   *
   * @param request - Testo della query e limite massimo di risultati
   * @returns Risposta envelope EngineApiResponse contenente RagQueryResponse
   */
  queryRag(request: RagQueryRequest): Promise<EngineApiResponse<RagQueryResponse>>;
}

/**
 * Genera un identificatore UUID v4 conforme a RFC 4122 utilizzabile come requestId o Idempotency-Key.
 * Supporta sia browser/Web Crypto API sia ambienti Node/TSX senza dipendenze esterne.
 *
 * @returns Stringa UUID v4 univoca in formato canonico 8-4-4-4-12
 */
export function generateUuidV4(): string {
  if (typeof crypto !== TYPEOF_UNDEFINED && typeof crypto.randomUUID === TYPEOF_FUNCTION) {
    return crypto.randomUUID();
  }
  return UUID_V4_TEMPLATE.replace(/[xy]/g, (char) => {
    const randomNibble = Math.floor(Math.random() * UUID_HEX_RADIX);
    const value =
      char === 'x'
        ? randomNibble
        : (randomNibble & UUID_VARIANT_MASK) | UUID_VARIANT_PREFIX;
    return value.toString(UUID_HEX_RADIX);
  });
}

/**
 * Restituisce un timestamp ad alta risoluzione in millisecondi per il tracciamento della latenza.
 *
 * @returns Valore numerico monotono in millisecondi
 */
export function nowMs(): number {
  if (typeof performance !== TYPEOF_UNDEFINED && typeof performance.now === TYPEOF_FUNCTION) {
    return performance.now();
  }
  return Date.now();
}

/**
 * Calcola la latenza trascorsa non negativa arrotondata al centesimo di millisecondo.
 *
 * @param startedAtMs - Timestamp iniziale ottenuto tramite nowMs()
 * @returns Latenza in millisecondi >= 0
 */
export function computeElapsedLatencyMs(startedAtMs: number): number {
  const rawElapsed = Math.max(0, nowMs() - startedAtMs);
  return Math.round(rawElapsed * LATENCY_DECIMAL_FACTOR) / LATENCY_DECIMAL_FACTOR;
}
