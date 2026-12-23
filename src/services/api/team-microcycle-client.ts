/**
 * src/services/api/team-microcycle-client.ts
 *
 * Scopo:
 * Facade sottile del client BFF Thin-Client per TASK-022 (Team Microcycle MD-X, Coach Style Cloning
 * & 52-Week Season - FLOW-3C #15 Tier 3). Estende `BaseBffClient` e riesporta integralmente costanti,
 * tipi, costruttori puri e macchina a stati RTP dai sottomoduli in `./team-microcycle/`.
 *
 * Usato da:
 * - `src/services/api/index.ts`
 * - `src/features/programming/*` (`TeamMicrocycleMDXView`, `AnnualSeasonPlanner`, `CoachStyleCloningCard`, `RtpRehabProtocolPlanner`)
 * - `tests/team-microcycle-mdx.test.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/storage/sync-queue.ts`
 * - `src/services/api/base-bff-client.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/team-microcycle/*`
 */

import { SILO2_CLUB_BUNKER, type UserRole } from '../../types/tier';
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
  buildTeamMicrocyclePlan,
  buildVirtual52WeekSeason,
  classifyPlayerLoadCohort,
  normalizeStringTags,
  resolveMatchCountForCongestion,
} from './team-microcycle/builders';
import {
  COACH_EMBEDDINGS_COLLECTION,
  CONGESTED_THREE_MATCH_WEEK,
  CONGESTED_TWO_MATCH_WEEK,
  DEFAULT_CLUB_ID,
  DEFAULT_SEASON_WEEKS,
  DEFAULT_USER_ID,
  ENDPOINT_COACH_STYLE_EMBEDDINGS,
  ENDPOINT_RTP_ADVANCE_PHASE,
  ENDPOINT_TEAM_MICROCYCLE_MDX,
  ERR_MDX_SILO2_REQUIRED,
  ERR_MDX_TIER3_ONLY,
  ERR_RTP_CLINICAL_ROLE_REQUIRED,
  ERR_RTP_CRITERIA_INCOMPLETE,
  ID_SLICE_LENGTH,
  MAX_SEASON_WEEKS,
  MINUTES_STARTER_THRESHOLD,
  RTP_TOTAL_PHASES,
} from './team-microcycle/constants';
import {
  advanceRtpPhaseWithClinicalSignoff,
  assertTier3Silo2Access,
  createInitialRtpProtocol,
} from './team-microcycle/rtpStateMachine';
import type {
  AdvanceRtpPhaseClientInput,
  BuildSeasonRequest,
  CoachStyleProfile,
  GenerateTeamMicrocycleRequest,
  RtpRehabProtocol,
  SeasonWeekPlan,
  SyncCoachStyleCloningInput,
  TeamMicrocycleClientOptions,
  TeamMicrocyclePlan,
} from './team-microcycle/types';

// Riesportazioni pubbliche invariate per piena retrocompatibilità
export {
  MINUTES_STARTER_THRESHOLD,
  MAX_SEASON_WEEKS,
  DEFAULT_SEASON_WEEKS,
  CONGESTED_TWO_MATCH_WEEK,
  CONGESTED_THREE_MATCH_WEEK,
  RTP_TOTAL_PHASES,
  COACH_EMBEDDINGS_COLLECTION,
  ENDPOINT_TEAM_MICROCYCLE_MDX,
  ENDPOINT_COACH_STYLE_EMBEDDINGS,
  ENDPOINT_RTP_ADVANCE_PHASE,
  ERR_MDX_TIER3_ONLY,
  ERR_MDX_SILO2_REQUIRED,
  ERR_RTP_CLINICAL_ROLE_REQUIRED,
  ERR_RTP_CRITERIA_INCOMPLETE,
  resolveMatchCountForCongestion,
  classifyPlayerLoadCohort,
  buildTeamMicrocyclePlan,
  buildVirtual52WeekSeason,
  createInitialRtpProtocol,
  advanceRtpPhaseWithClinicalSignoff,
};

export type {
  MatchCongestionMode,
  PlayerLoadCohort,
  MdxDayCode,
  SeasonMacroPhase,
  RtpStageNumber,
  MdxAthleteInput,
  MdxAthleteSplitEntry,
  MdxDayPrescription,
  TeamMicrocyclePlan,
  SeasonWeekPlan,
  CoachStyleProfile,
  RtpStageCriterion,
  RtpPhaseRecord,
  RtpRehabProtocol,
  BuildTeamMicrocyclePlanParams,
  GenerateTeamMicrocycleRequest,
  BuildSeasonRequest,
  SyncCoachStyleCloningInput,
  AdvanceRtpPhaseInput,
  AdvanceRtpPhaseClientInput,
  TeamMicrocycleClientOptions,
} from './team-microcycle/types';

// ============================================================================
// CLIENT BFF TEAM MICROCYCLE MD-X, COACH STYLE CLONING & RTP 6 FASI
// ============================================================================

/**
 * Client BFF Thin-Client per orchestrazione MD-X, stagione 52 settimane,
 * Coach Style Cloning su Silo 2 KMS (`coach_methodology_embeddings`) e RTP clinico.
 */
export class TeamMicrocycleClient extends BaseBffClient {
  private readonly syncQueue: SyncQueueService;

  /**
   * Inizializza il client BFF Team Microcycle Tier 3.
   *
   * @param options - Opzioni opzionali di baseUrl, cloudEnabled, timeout, fetch e syncQueue
   */
  constructor(options: TeamMicrocycleClientOptions = {}) {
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
   * Genera il piano microciclo MD-X con enforcement Tier 3 + Silo 2 Club Bunker.
   *
   * @param request - Richiesta microciclo completa di tier, siloPartition e rosa atleti
   * @returns Envelope con `TeamMicrocyclePlan`
   */
  public async generateTeamMicrocyclePlan(
    request: GenerateTeamMicrocycleRequest
  ): Promise<EngineApiResponse<TeamMicrocyclePlan>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier3Silo2Access(
      request.tier,
      request.siloPartition,
      ENDPOINT_TEAM_MICROCYCLE_MDX,
      requestId
    );

    if (this.shouldUseCloud()) {
      try {
        return await this.postJson<GenerateTeamMicrocycleRequest, TeamMicrocyclePlan>(
          ENDPOINT_TEAM_MICROCYCLE_MDX,
          request,
          { clubId: request.clubId, siloPartition: SILO2_CLUB_BUNKER }
        );
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    const plan = buildTeamMicrocyclePlan(request);
    return this.buildLocalResponse(plan, startMs, requestId);
  }

  /**
   * Restituisce la pianificazione stagionale virtualizzata (1..52 settimane) su Silo 2 Tier 3.
   *
   * @param request - Richiesta stagione con tier, siloPartition, clubId e totale settimane
   * @returns Envelope con `readonly SeasonWeekPlan[]`
   */
  public async buildSeason52Weeks(
    request: BuildSeasonRequest
  ): Promise<EngineApiResponse<readonly SeasonWeekPlan[]>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier3Silo2Access(
      request.tier,
      request.siloPartition,
      ENDPOINT_TEAM_MICROCYCLE_MDX,
      requestId
    );

    const weeks = buildVirtual52WeekSeason(request.totalWeeks, request.congestedWeekNumbers);
    return this.buildLocalResponse(weeks, startMs, requestId);
  }

  /**
   * Sincronizza il profilo Coach Style Cloning verso Silo 2 KMS (`coach_methodology_embeddings`)
   * senza mai toccare `vector-store.ts` locale (`localVectorStoreUsed: false`), accodando su
   * `syncQueueService` quando offline o non in modalità cloud.
   *
   * @param input - Dati metodologici del coach, tier e partizione Silo 2
   * @returns `CoachStyleProfile` sincronizzato o accodato
   */
  public async syncCoachStyleCloningToBunker(
    input: SyncCoachStyleCloningInput
  ): Promise<CoachStyleProfile> {
    const requestId = generateUuidV4();
    assertTier3Silo2Access(
      input.tier,
      input.siloPartition,
      ENDPOINT_COACH_STYLE_EMBEDDINGS,
      requestId
    );

    const safeCoachName = input.coachName.trim();
    if (safeCoachName.length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Il nominativo del coach e obbligatorio per sincronizzare il profilo stile.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_COACH_STYLE_EMBEDDINGS,
      });
    }

    const safeClubId = input.clubId.trim() || DEFAULT_CLUB_ID;
    const profile: CoachStyleProfile = {
      profileId: `style_${safeClubId.toLowerCase()}_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
      clubId: safeClubId,
      coachName: safeCoachName,
      lexiconTags: normalizeStringTags(input.lexiconTags),
      methodologyPrinciples: normalizeStringTags(input.methodologyPrinciples),
      preferredFormations: normalizeStringTags(input.preferredFormations),
      embeddingTarget: COACH_EMBEDDINGS_COLLECTION,
      siloPartition: SILO2_CLUB_BUNKER as 'silo2_club_bunker',
      localVectorStoreUsed: false,
      syncedAtIso: new Date().toISOString(),
    };

    const userId = input.userId?.trim() || DEFAULT_USER_ID;

    if (this.shouldUseCloud(input.simulateOffline)) {
      try {
        const response = await this.postJson<
          { readonly profile: CoachStyleProfile },
          CoachStyleProfile
        >(
          ENDPOINT_COACH_STYLE_EMBEDDINGS,
          { profile },
          { clubId: safeClubId, siloPartition: SILO2_CLUB_BUNKER }
        );
        return {
          ...response.data,
          embeddingTarget: COACH_EMBEDDINGS_COLLECTION,
          siloPartition: SILO2_CLUB_BUNKER as 'silo2_club_bunker',
          localVectorStoreUsed: false,
        };
      } catch (err) {
        if (!isNetworkOrTimeoutError(err)) {
          throw err;
        }
      }
    }

    await this.syncQueue.enqueue({
      idempotencyKey: requestId,
      endpoint: ENDPOINT_COACH_STYLE_EMBEDDINGS,
      method: HTTP_METHOD_POST,
      payload: profile,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: safeClubId,
      userId,
    });

    return profile;
  }

  /**
   * Avanza la fase RTP tramite gateway BFF con enforcement Tier 3, Silo 2 Bunker,
   * guardia legale Art. 348 c.p. e accodamento offline resiliente.
   *
   * @param input - Dati avanzamento fase RTP, ruolo sanitario, licenza e contesto club
   * @returns Envelope con `RtpRehabProtocol` aggiornato
   */
  public async advanceRtpPhase(
    input: AdvanceRtpPhaseClientInput
  ): Promise<EngineApiResponse<RtpRehabProtocol>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier3Silo2Access(
      input.tier,
      input.siloPartition,
      ENDPOINT_RTP_ADVANCE_PHASE,
      requestId
    );

    const updatedProtocol = advanceRtpPhaseWithClinicalSignoff(input);
    const safeClubId = input.clubId.trim() || DEFAULT_CLUB_ID;
    const userId = input.userId?.trim() || DEFAULT_USER_ID;

    if (this.shouldUseCloud(input.simulateOffline)) {
      try {
        return await this.postJson<
          { readonly protocol: RtpRehabProtocol; readonly role: UserRole },
          RtpRehabProtocol
        >(
          ENDPOINT_RTP_ADVANCE_PHASE,
          { protocol: updatedProtocol, role: input.role },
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
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      method: HTTP_METHOD_POST,
      payload: updatedProtocol,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: safeClubId,
      userId,
    });

    return this.buildLocalResponse(updatedProtocol, startMs, requestId);
  }
}

/**
 * Factory helper per istanziare `TeamMicrocycleClient` con opzioni personalizzate o mock di test.
 *
 * @param options - Opzioni opzionali di endpoint, cloud, timeout e coda offline
 * @returns Nuova istanza di `TeamMicrocycleClient`
 */
export function createTeamMicrocycleClient(
  options: TeamMicrocycleClientOptions = {}
): TeamMicrocycleClient {
  return new TeamMicrocycleClient(options);
}

export const teamMicrocycleClient = new TeamMicrocycleClient();

/**
 * Funzione di utilità esportata per sincronizzare il Coach Style Cloning verso Silo 2 KMS
 * delegando al client singleton `teamMicrocycleClient`.
 *
 * @param input - Configurazione stile coach, tier e partizione Silo 2
 * @returns Promise risolta con `CoachStyleProfile` (`localVectorStoreUsed: false`)
 */
export async function syncCoachStyleCloningToBunker(
  input: SyncCoachStyleCloningInput
): Promise<CoachStyleProfile> {
  return teamMicrocycleClient.syncCoachStyleCloningToBunker(input);
}
