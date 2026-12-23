/**
 * src/services/api/readiness-client.ts
 *
 * Scopo:
 * Facade sottile del client BFF Thin-Client per TASK-023: Readiness Section — I 6 Pilastri
 * Metodologici (Tier 3 ONLY). Estende `BaseBffClient` e riesporta integralmente costanti, tipi,
 * analitica PVT-B, Z-Score MAD e valutazione rischio a due fasi dai sottomoduli in `./readiness/`.
 *
 * Usato da:
 * - `src/services/api/index.ts`
 * - `src/features/readiness/*`
 * - `tests/readiness-six-pillars.test.ts`, `tests/readiness-suite.test.ts`, `tests/audit-regressions-d4.test.ts`
 *
 * Dipende da:
 * - `src/types/athlete.ts`
 * - `src/types/tier.ts`
 * - `src/services/storage/sync-queue.ts`
 * - `src/services/api/base-bff-client.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/readiness/*`
 */

import type { Athlete } from '../../types/athlete';
import {
  SILO2_CLUB_BUNKER,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';
import { BaseBffClient, isNetworkOrTimeoutError } from './base-bff-client';
import {
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  type EngineApiResponse,
} from './contracts';
import { generateUuidV4, nowMs } from './engine-adapter';
import { HTTP_METHOD_POST } from './http-engine-adapter';
import {
  ACWR_HARD_STOP_THRESHOLD,
  ACWR_RED_FLAG_THRESHOLD,
  ASYMMETRY_HARD_STOP_PCT,
  ASYMMETRY_RED_FLAG_PCT,
  BASELINE_ROLLING_WINDOW_DAYS,
  DEFAULT_CLUB_ID,
  DEFAULT_USER_ID,
  ENDPOINT_READINESS_EVALUATE,
  ENDPOINT_READINESS_PVTB_SUBMIT,
  ERR_READINESS_ROLE_DENIED,
  ERR_READINESS_SILO2_REQUIRED,
  ERR_READINESS_TIER3_ONLY,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  MEAN_AD_CONSISTENCY_CONSTANT,
  MIN_BASELINE_SAMPLES,
  NEURAL_ZSCORE_RED_FLAG,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSES_RED_FLAG_COUNT,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_MAX_ISI_MS,
  PVTB_MAX_VALID_RT_MS,
  PVTB_MIN_ISI_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
  READINESS_BLOCKED_ROLES,
  TWO_PHASE_RATIONALE_MAX_PCT,
} from './readiness/constants';
import {
  compareDualTestingProtocols,
  computePvtBMetricsFromTrials,
  mapSubScoresToFourDomains,
} from './readiness/pvtbAnalytics';
import {
  assertReadinessTier3Access,
  buildDefaultReadinessInputForAthlete,
  computeRobustZScoreWindow,
  evaluateTwoPhaseInjuryRisk,
} from './readiness/riskAndZScore';
import type {
  PvtBSubmissionInput,
  PvtBSubmissionResponse,
  ReadinessClientOptions,
  ReadinessEvaluationInput,
  ReadinessEvaluationResponse,
  TeamReadinessOverviewItem,
} from './readiness/types';

// Riesportazioni pubbliche invariate per piena retrocompatibilità
export {
  MIN_BASELINE_SAMPLES,
  MEAN_AD_CONSISTENCY_CONSTANT,
  ASYMMETRY_RED_FLAG_PCT,
  ACWR_RED_FLAG_THRESHOLD,
  PVTB_MIN_ISI_MS,
  PVTB_MAX_ISI_MS,
  NEURAL_ZSCORE_RED_FLAG,
  ENDPOINT_READINESS_EVALUATE,
  ENDPOINT_READINESS_PVTB_SUBMIT,
  ERR_READINESS_TIER3_ONLY,
  ERR_READINESS_SILO2_REQUIRED,
  ERR_READINESS_ROLE_DENIED,
  READINESS_BLOCKED_ROLES,
  PVTB_LAPSES_RED_FLAG_COUNT,
  ASYMMETRY_HARD_STOP_PCT,
  ACWR_HARD_STOP_THRESHOLD,
  TWO_PHASE_RATIONALE_MAX_PCT,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_MAX_VALID_RT_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  BASELINE_ROLLING_WINDOW_DAYS,
  assertReadinessTier3Access,
  computePvtBMetricsFromTrials,
  compareDualTestingProtocols,
  mapSubScoresToFourDomains,
  computeRobustZScoreWindow,
  evaluateTwoPhaseInjuryRisk,
  buildDefaultReadinessInputForAthlete,
};

export type {
  BaselineCalibrationStatus,
  LoadModulationAction,
  RedFlagCode,
  PvtBTrialInput,
  ReadinessFourDomainsView,
  ZScoreDirection,
  RobustZScoreResult,
  DualTestingComparison,
  RedFlagTrigger,
  LoadModulationRecommendation,
  ReadinessEvaluationInput,
  ReadinessEvaluationResponse,
  PvtBSubmissionInput,
  PvtBSubmissionResponse,
  ReadinessClientOptions,
  TeamReadinessOverviewItem,
} from './readiness/types';

// ============================================================================
// CLIENT BFF THIN-CLIENT (HTTP CLOUD RUN + SIMULAZIONE LOCALE + OFFLINE QUEUE)
// ============================================================================

/**
 * Client BFF Thin-Client dedicato alla sezione Readiness (Tier 3 Club Bunker).
 */
export class ReadinessClient extends BaseBffClient {
  private readonly syncQueue: SyncQueueService;

  /**
   * Inizializza il client BFF Readiness.
   *
   * @param options - Opzioni opzionali di configurazione rete, timeout e coda offline
   */
  constructor(options: ReadinessClientOptions = {}) {
    super({
      baseUrl: options.baseUrl,
      cloudEnabled: options.cloudEnabled,
      timeoutMs: options.timeoutMs,
      getAuthToken: options.getAuthToken,
      fetchImpl: options.fetchImpl,
      defaultSiloPartition: SILO2_CLUB_BUNKER,
    });
    this.syncQueue = options.syncQueue ?? syncQueueService;
  }

  /**
   * Valuta la Readiness completa a 6 Pilastri dietro gateway Tier 3 + Silo 2 + Staff Club.
   *
   * @param input - Dati atleta, domini disaccoppiati, Z-Score MAD e metriche PVT-B
   * @returns Envelope con `ReadinessEvaluationResponse`
   */
  public async evaluateReadiness(
    input: ReadinessEvaluationInput
  ): Promise<EngineApiResponse<ReadinessEvaluationResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertReadinessTier3Access(
      input.tier,
      input.siloPartition,
      input.role,
      ENDPOINT_READINESS_EVALUATE,
      requestId
    );

    if (this.shouldUseCloud(input.simulateOffline)) {
      try {
        return await this.postJson<ReadinessEvaluationInput, ReadinessEvaluationResponse>(
          ENDPOINT_READINESS_EVALUATE,
          input,
          { clubId: input.clubId, siloPartition: SILO2_CLUB_BUNKER }
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    const evaluation = evaluateTwoPhaseInjuryRisk(input);
    return this.buildLocalResponse(evaluation, startMs, requestId);
  }

  /**
   * Elabora e trasmette un test PVT-B da 3 minuti con validazione visibilità finestra
   * e accodamento offline resiliente su `syncQueueService`.
   *
   * @param input - Dati sessione PVT-B, array di trial e stato visibilità scheda
   * @returns Envelope con `PvtBSubmissionResponse`
   */
  public async submitPvtBTest(
    input: PvtBSubmissionInput
  ): Promise<EngineApiResponse<PvtBSubmissionResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertReadinessTier3Access(
      input.tier,
      input.siloPartition,
      input.role,
      ENDPOINT_READINESS_PVTB_SUBMIT,
      requestId
    );

    if (!Array.isArray(input.trials)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Elenco trial PVT-B non valido.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_READINESS_PVTB_SUBMIT,
      });
    }

    const metrics = computePvtBMetricsFromTrials(
      input.trials,
      input.context,
      input.wasTabHidden,
      input.testTimestamp
    );

    const safeClubId = input.clubId?.trim() || DEFAULT_CLUB_ID;
    const userId = input.userId?.trim() || DEFAULT_USER_ID;

    const payload: PvtBSubmissionResponse = {
      metrics,
      acceptedForBaseline: metrics.isTestValid,
      validationMessage: input.wasTabHidden
        ? 'Test invalidato automaticamente: la scheda del browser ha perso visibilità durante la prova.'
        : metrics.isTestValid
          ? 'Test PVT-B validato e registrato per il confronto baseline individuale.'
          : 'Test privo di risposte valide nell\'intervallo [100..2000 ms].',
    };

    if (this.shouldUseCloud(input.simulateOffline)) {
      try {
        return await this.postJson<PvtBSubmissionInput, PvtBSubmissionResponse>(
          ENDPOINT_READINESS_PVTB_SUBMIT,
          input,
          { clubId: safeClubId, siloPartition: SILO2_CLUB_BUNKER }
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    await this.syncQueue.enqueue({
      idempotencyKey: requestId,
      endpoint: ENDPOINT_READINESS_PVTB_SUBMIT,
      method: HTTP_METHOD_POST,
      payload: {
        athleteId: input.athleteId,
        tier: input.tier,
        siloPartition: input.siloPartition,
        role: input.role,
        context: input.context,
        trials: input.trials,
        wasTabHidden: input.wasTabHidden,
        testTimestamp: input.testTimestamp ?? metrics.testTimestamp,
        clubId: safeClubId,
        userId,
        metrics,
      },
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: safeClubId,
      userId,
    });

    return this.buildLocalResponse(payload, startMs, requestId);
  }

  /**
   * Restituisce una panoramica readiness di squadra (RBAC + Tier 3 + Silo 2) calcolata
   * a partire dallo stato di disponibilità reale di ciascun atleta nel roster.
   *
   * @param tier - Piano attivo del chiamante
   * @param siloPartition - Partizione dati attiva
   * @param role - Ruolo RBAC corrente (blocca `athlete` e `researcher`)
   * @param athletes - Elenco atleti del roster da valutare
   * @returns Elenco di `TeamReadinessOverviewItem`
   */
  public getTeamReadinessOverview(
    tier: TierLevel,
    siloPartition: DataSiloPartition,
    role: UserRole,
    athletes: readonly Athlete[]
  ): readonly TeamReadinessOverviewItem[] {
    const requestId = generateUuidV4();
    assertReadinessTier3Access(
      tier,
      siloPartition,
      role,
      ENDPOINT_READINESS_EVALUATE,
      requestId
    );

    return athletes.map((athlete) => {
      const input = buildDefaultReadinessInputForAthlete(athlete, role, tier, siloPartition);
      const evaluation = evaluateTwoPhaseInjuryRisk(input);
      const athleteName = `${athlete.name} ${athlete.surname}`.trim() || 'Atleta Selezionato';

      return {
        athleteId: athlete.id,
        athleteName,
        alertLevel: evaluation.riskEvaluation.alertLevel,
        fourDomains: evaluation.fourDomains,
        baselineStatus: evaluation.baselineStatus,
        acwrValue: input.acwrValue ?? 0,
        asymmetryPct: input.asymmetryPct ?? 0,
        hasRedFlags: evaluation.riskEvaluation.hasRedFlags,
      };
    });
  }
}

/**
 * Factory helper per istanziare `ReadinessClient` con opzioni personalizzate o mock di test.
 *
 * @param options - Configurazione endpoint, cloud, timeout e syncQueue
 * @returns Nuova istanza di `ReadinessClient`
 */
export function createReadinessClient(options: ReadinessClientOptions = {}): ReadinessClient {
  return new ReadinessClient(options);
}

export const readinessClient = new ReadinessClient();
