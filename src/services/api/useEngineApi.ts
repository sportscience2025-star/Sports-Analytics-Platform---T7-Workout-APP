/**
 * src/services/api/useEngineApi.ts
 * Hook React e Context opzionale per esporre T7EngineAdapter alle view e feature (Wave 3).
 * Permette ai componenti UI di invocare i 5 motori asincroni senza importare direttamente
 * src/physics/, src/logic/ o src/rag/.
 *
 * Conforme a:
 * - ADR-01: Thin-Client API Boundary.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: JSDoc su ogni funzione e componente, file dedicato.
 */

import React, { createContext, useCallback, useContext, useMemo } from 'react';
import {
  EXECUTION_SOURCE_CLOUD,
  type ClinicalRiskRequest,
  type ClinicalRiskResponse,
  type EngineApiResponse,
  type EngineExecutionSource,
  type PapAnalysisRequest,
  type PapAnalysisResponse,
  type ProgramGenerationRequest,
  type ProgramGenerationResponse,
  type RagQueryRequest,
  type RagQueryResponse,
  type VbtAnalysisRequest,
  type VbtAnalysisResponse,
} from './contracts';
import type { T7EngineAdapter } from './engine-adapter';
import { engineApiClient } from './api-client';

/** Context React che espone l'istanza attiva di T7EngineAdapter (default: singleton engineApiClient) */
const EngineApiContext = createContext<T7EngineAdapter>(engineApiClient);

/** Props per il provider opzionale di dependency injection dell'adapter API */
export interface EngineApiProviderProps {
  readonly adapter?: T7EngineAdapter;
  readonly children: React.ReactNode;
}

/** Valore restituito dall'hook useEngineApi per le view e gli hook di feature */
export interface UseEngineApiReturn {
  readonly adapter: T7EngineAdapter;
  readonly executionSource: EngineExecutionSource;
  readonly isCloudBackend: boolean;
  readonly analyzeVbt: (
    request: VbtAnalysisRequest
  ) => Promise<EngineApiResponse<VbtAnalysisResponse>>;
  readonly analyzePap: (
    request: PapAnalysisRequest
  ) => Promise<EngineApiResponse<PapAnalysisResponse>>;
  readonly analyzeClinicalRisk: (
    request: ClinicalRiskRequest
  ) => Promise<EngineApiResponse<ClinicalRiskResponse>>;
  readonly generateProgram: (
    request: ProgramGenerationRequest
  ) => Promise<EngineApiResponse<ProgramGenerationResponse>>;
  readonly queryRag: (
    request: RagQueryRequest
  ) => Promise<EngineApiResponse<RagQueryResponse>>;
}

/**
 * Provider React opzionale per iniettare un T7EngineAdapter personalizzato (es. mock o HTTP dedicato).
 * Utilizza React.createElement per mantenere l'estensione .ts pura senza JSX.
 *
 * @param props - Adapter personalizzato opzionale e children React
 * @returns Elemento React Provider configurato con l'adapter attivo
 */
export function EngineApiProvider(props: EngineApiProviderProps): React.ReactElement {
  const activeAdapter = props.adapter ?? engineApiClient;
  return React.createElement(
    EngineApiContext.Provider,
    { value: activeAdapter },
    props.children
  );
}

/**
 * Custom hook React che espone il T7EngineAdapter attivo e i 5 metodi asincroni memoizzati.
 *
 * @param overrideAdapter - Adapter esplicito opzionale che prevale sul Context/singleton
 * @returns Oggetto UseEngineApiReturn pronto per le view React
 */
export function useEngineApi(overrideAdapter?: T7EngineAdapter): UseEngineApiReturn {
  const contextAdapter = useContext(EngineApiContext);
  const adapter = overrideAdapter ?? contextAdapter;

  const analyzeVbt = useCallback(
    (request: VbtAnalysisRequest) => adapter.analyzeVbt(request),
    [adapter]
  );

  const analyzePap = useCallback(
    (request: PapAnalysisRequest) => adapter.analyzePap(request),
    [adapter]
  );

  const analyzeClinicalRisk = useCallback(
    (request: ClinicalRiskRequest) => adapter.analyzeClinicalRisk(request),
    [adapter]
  );

  const generateProgram = useCallback(
    (request: ProgramGenerationRequest) => adapter.generateProgram(request),
    [adapter]
  );

  const queryRag = useCallback(
    (request: RagQueryRequest) => adapter.queryRag(request),
    [adapter]
  );

  return useMemo<UseEngineApiReturn>(
    () => ({
      adapter,
      executionSource: adapter.executionSource,
      isCloudBackend: adapter.executionSource === EXECUTION_SOURCE_CLOUD,
      analyzeVbt,
      analyzePap,
      analyzeClinicalRisk,
      generateProgram,
      queryRag,
    }),
    [
      adapter,
      analyzeVbt,
      analyzePap,
      analyzeClinicalRisk,
      generateProgram,
      queryRag,
    ]
  );
}
