/**
 * src/services/api/pro-analysis-client.ts
 *
 * Scopo:
 * Facade BFF Thin-Client per TASK-025 (FLOW-4B #10 — Tier 2 Pro Data Analisi):
 * riesporta costanti e tipi da `src/services/api/pro-analysis/`, delega guardie e analizzatori
 * cinematici/lattato ad `analyzers.ts` ed estende `BaseBffClient` per il trasporto HTTP.
 *
 * Usato da:
 * - `src/services/api/index.ts`, `src/features/analysis/*`,
 *   `tests/live-camera-t7-ble-task025.test.ts`, `tests/audit-regressions-d4.test.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`, `src/services/api/base-bff-client.ts`, `src/services/api/contracts.ts`,
 *   `src/services/api/engine-adapter.ts`, `src/services/api/onboarding-client.ts`,
 *   `src/services/api/pro-analysis/*`
 *
 * Conforme ad ADR-01, ADR-02, ADR-03 e Regole 01/02/03.
 */

import { SILO1_PRO, TIER_LEVEL_PRO } from '../../types/tier';
import { BaseBffClient } from './base-bff-client';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  type EngineApiResponse,
} from './contracts';
import { generateUuidV4, nowMs } from './engine-adapter';
import { computeAuditSha256Hex } from './onboarding-client';
import {
  assertNotConsumerTier,
  assertValidT7Device,
  assertValidT7Serial,
  deriveLiveCorrectionsFromLandmarks,
  evaluateLactateStepSamples,
} from './pro-analysis/analyzers';
import {
  AI_INFERENCE_TIER_PRO_70,
  ANALYSIS_SESSION_ID_PREFIX,
  ANALYSIS_SESSION_ID_SLICE,
  ERR_BROADCAST_FORBIDDEN,
  ERR_CATALOG_CROSS_WRITE,
  ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED,
  HANDSHAKE_TOKEN_PREFIX,
  HANDSHAKE_TOKEN_SLICE,
  MAX_PRO_SHARE_RECIPIENTS,
  PRO_ANALYSIS_LACTATE_ENDPOINT,
  PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
  PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
  PRO_ANALYSIS_STORAGE_DESTINATION,
  SHARE_RECEIPT_ID_PREFIX,
  SHARE_RECEIPT_ID_SLICE,
  T7_DEVICE_HANDSHAKE_ENDPOINT,
} from './pro-analysis/constants';
import type {
  ProAnalysisClientOptions,
  ProAnalysisShare1To1Request,
  ProAnalysisShare1To1Response,
  ProLiveSessionRequest,
  ProLiveSessionResponse,
  T7DeviceHandshakeRequest,
  T7DeviceHandshakeResponse,
  T7LactateStepRequest,
  T7LactateStepResponse,
} from './pro-analysis/types';

export {
  AI_INFERENCE_TIER_PRO_70,
  ERR_BROADCAST_FORBIDDEN,
  ERR_CATALOG_CROSS_WRITE,
  ERR_NON_T7_WEARABLE,
  ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED,
  ERR_PRO_TIER_REQUIRED,
  PRO_ANALYSIS_LACTATE_ENDPOINT,
  PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
  PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
  PRO_ANALYSIS_STORAGE_DESTINATION,
  T7_DEVICE_HANDSHAKE_ENDPOINT,
  T7_SERIAL_PATTERN,
  UNCALIBRATED_HR_PROXY_WARNING,
} from './pro-analysis/constants';

export type {
  PoseLandmark2D,
  ProAnalysisClientOptions,
  ProAnalysisShare1To1Request,
  ProAnalysisShare1To1Response,
  ProLiveCorrectionCue,
  ProLiveSessionRequest,
  ProLiveSessionResponse,
  T7DeviceHandshakeRequest,
  T7DeviceHandshakeResponse,
  T7LactateStepRequest,
  T7LactateStepResponse,
  T7LactateStepSampleDto,
} from './pro-analysis/types';

const PRO_ANALYSIS_NETWORK_ERROR_MESSAGE = "Errore di rete durante l'analisi video.";

/**
 * Client Thin-Client per orchestrare Live Camera AI 70%, Handshake T7 BLE,
 * analisi incrementale lattato e condivisione 1:1 su Silo 1 Pro.
 */
export class ProAnalysisClient extends BaseBffClient {
  /** Inizializza il client BFF Pro Data Analisi leggendo la configurazione runtime. */
  public constructor(options: ProAnalysisClientOptions = {}) {
    super({
      baseUrl: options.baseUrl,
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
      getAuthToken: options.getAuthToken,
      cloudEnabled: options.cloudEnabled,
      defaultSiloPartition: SILO1_PRO,
    });
  }

  /** Verifica che il dispositivo BLE esponga un servizio GATT certificato T7 e seriale valido. */
  public async verifyT7DeviceHandshake(
    request: T7DeviceHandshakeRequest
  ): Promise<EngineApiResponse<T7DeviceHandshakeResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertNotConsumerTier(
      request.tier,
      'Connessione wearable T7 non consentita nel piano Base.',
      T7_DEVICE_HANDSHAKE_ENDPOINT,
      requestId
    );
    const normalizedUuid = assertValidT7Device(
      request.serviceUuid,
      request.deviceSerial,
      T7_DEVICE_HANDSHAKE_ENDPOINT,
      requestId
    );

    if (this.cloudEnabled) {
      return this.postJson<T7DeviceHandshakeRequest, T7DeviceHandshakeResponse>(
        T7_DEVICE_HANDSHAKE_ENDPOINT,
        request,
        { siloPartition: SILO1_PRO, networkErrorMessage: PRO_ANALYSIS_NETWORK_ERROR_MESSAGE }
      );
    }

    const verifiedAt = new Date().toISOString();
    const digest = await computeAuditSha256Hex(
      `${request.deviceId}:${request.deviceSerial}:${normalizedUuid}:${verifiedAt}`
    );

    return this.buildLocalResponse<T7DeviceHandshakeResponse>(
      {
        verified: true,
        handshakeToken: `${HANDSHAKE_TOKEN_PREFIX}${digest.slice(0, HANDSHAKE_TOKEN_SLICE)}`,
        deviceId: request.deviceId,
        deviceSerial: request.deviceSerial.trim().toUpperCase(),
        serviceUuid: normalizedUuid,
        vendor: 'T7_LABS',
        verifiedAt,
      },
      startMs,
      requestId
    );
  }

  /** Valuta i landmark 2D AI 70% e salva in Data Analysis Vault bloccando il Catalogo Esercizi. */
  public async evaluateLivePoseAndSaveSession(
    request: ProLiveSessionRequest
  ): Promise<EngineApiResponse<ProLiveSessionResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertNotConsumerTier(
      request.tier,
      'Analisi video in tempo reale disponibile esclusivamente dal piano Professionista.',
      PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
      requestId
    );

    if (request.catalogSync === true && request.tier === TIER_LEVEL_PRO) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          "Salvataggio nel Catalogo Esercizi non consentito nel piano Professionista: le analisi video restano confinate nell'archivio di Data Analysis.",
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
        details: { errorCode: ERR_CATALOG_CROSS_WRITE },
      });
    }

    if (request.landmarksSample.length === 0) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Nessun landmark 2D estratto dal Worker on-device.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<ProLiveSessionRequest, ProLiveSessionResponse>(
        PRO_ANALYSIS_LIVE_SESSION_ENDPOINT,
        { ...request, catalogSync: false, siloPartition: SILO1_PRO },
        { siloPartition: SILO1_PRO, networkErrorMessage: PRO_ANALYSIS_NETWORK_ERROR_MESSAGE }
      );
    }

    const derived = deriveLiveCorrectionsFromLandmarks(
      request.landmarksSample,
      request.videoMetadata.aspectRatio
    );

    return this.buildLocalResponse<ProLiveSessionResponse>(
      {
        status: 'success',
        analysisSessionId: `${ANALYSIS_SESSION_ID_PREFIX}${generateUuidV4().slice(0, ANALYSIS_SESSION_ID_SLICE)}`,
        storageDestination: PRO_ANALYSIS_STORAGE_DESTINATION,
        catalogSyncPermitted: false,
        inferenceTier: AI_INFERENCE_TIER_PRO_70,
        primaryAngles: derived.primaryAngles,
        specificAngles: derived.specificAngles,
        realtimeCorrections: derived.realtimeCorrections,
        summaryConsiderations: derived.summaryConsiderations,
        createdAt: new Date().toISOString(),
      },
      startMs,
      requestId
    );
  }

  /** Analizza un protocollo incrementale lattato T7 senza estrapolare soglie fuori intervallo. */
  public async analyzeT7LactateStepTest(
    request: T7LactateStepRequest
  ): Promise<EngineApiResponse<T7LactateStepResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertNotConsumerTier(
      request.tier,
      'Analisi soglie lattato T7 riservata ai piani Professionista e Club Elite.',
      PRO_ANALYSIS_LACTATE_ENDPOINT,
      requestId
    );
    assertValidT7Serial(request.t7DeviceSerial, PRO_ANALYSIS_LACTATE_ENDPOINT, requestId);

    if (this.cloudEnabled) {
      return this.postJson<T7LactateStepRequest, T7LactateStepResponse>(
        PRO_ANALYSIS_LACTATE_ENDPOINT,
        request,
        { siloPartition: SILO1_PRO, networkErrorMessage: PRO_ANALYSIS_NETWORK_ERROR_MESSAGE }
      );
    }

    return this.buildLocalResponse<T7LactateStepResponse>(
      evaluateLactateStepSamples(request.samples),
      startMs,
      requestId
    );
  }

  /** Condivide una sessione di analisi video Pro in rapporto strettamente 1:1 con consenso GDPR. */
  public async shareProAnalysisOneToOne(
    request: ProAnalysisShare1To1Request
  ): Promise<EngineApiResponse<ProAnalysisShare1To1Response>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertNotConsumerTier(
      request.tier,
      'Condivisione 1:1 analisi biomeccanica non disponibile nel piano Base.',
      PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
      requestId
    );

    if (request.recipientAthleteIds.length !== MAX_PRO_SHARE_RECIPIENTS) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Condivisione multipla o massiva non consentita nel piano Professionista: seleziona esattamente 1 singolo atleta destinatario.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
        details: { errorCode: ERR_BROADCAST_FORBIDDEN },
      });
    }

    if (!request.gdprConsentConfirmed) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Conferma il consenso esplicito GDPR Art. 9 prima della condivisione 1:1.',
        retryable: false,
        requestId,
        endpoint: PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
        details: { errorCode: ERR_PRO_ANALYSIS_GDPR_CONSENT_REQUIRED },
      });
    }

    if (this.cloudEnabled) {
      return this.postJson<ProAnalysisShare1To1Request, ProAnalysisShare1To1Response>(
        PRO_ANALYSIS_SHARE_1TO1_ENDPOINT,
        request,
        { siloPartition: SILO1_PRO, networkErrorMessage: PRO_ANALYSIS_NETWORK_ERROR_MESSAGE }
      );
    }

    const recipientAthleteId = request.recipientAthleteIds[0];
    const sharedAt = new Date().toISOString();
    const auditHashSha256 = await computeAuditSha256Hex(
      `${request.analysisSessionId}:${request.coachId}:${recipientAthleteId}:${SILO1_PRO}:${sharedAt}`
    );

    return this.buildLocalResponse<ProAnalysisShare1To1Response>(
      {
        status: 'success',
        shareReceiptId: `${SHARE_RECEIPT_ID_PREFIX}${generateUuidV4().slice(0, SHARE_RECEIPT_ID_SLICE)}`,
        analysisSessionId: request.analysisSessionId,
        recipientAthleteId,
        storageDestination: PRO_ANALYSIS_STORAGE_DESTINATION,
        auditHashSha256,
        sharedAt,
      },
      startMs,
      requestId
    );
  }
}

/** Factory per istanziare un client BFF `ProAnalysisClient` dedicato. */
export function createProAnalysisClient(
  options: ProAnalysisClientOptions = {}
): ProAnalysisClient {
  return new ProAnalysisClient(options);
}

/** Istanza singleton predefinita per il modulo Data Analisi Pro (FLOW-4B #10) */
export const proAnalysisClient = new ProAnalysisClient();
