/**
 * src/services/api/pro-analysis/types.ts
 *
 * Scopo:
 * Contratti DTO request/response e opzioni client per FLOW-4B #10 (Tier 2 Pro Data Analisi):
 * handshake hardware T7 BLE, analisi pose 2D AI 70%, test incrementale lattato e condivisione 1:1.
 *
 * Usato da:
 * - `src/services/api/pro-analysis/analyzers.ts`
 * - `src/services/api/pro-analysis-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/http-engine-adapter.ts`
 * - `src/services/api/pro-analysis/constants.ts`
 *
 * Conforme ad ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import type { DataSiloPartition, TierLevel } from '../../../types/tier';
import type { AuthTokenProvider, FetchLike } from '../http-engine-adapter';
import type {
  AI_INFERENCE_TIER_PRO_70,
  PRO_ANALYSIS_STORAGE_DESTINATION,
} from './constants';

/** Landmark anatomico 2D normalizzato estratto on-device dal Worker */
export interface PoseLandmark2D {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly confidence?: number;
}

/** Richiesta di handshake crittografico hardware BLE ufficiale T7 */
export interface T7DeviceHandshakeRequest {
  readonly tier: TierLevel;
  readonly deviceId: string;
  readonly deviceSerial: string;
  readonly serviceUuid: string;
  readonly challengeNonce?: string;
}

/** Risposta di verifica handshake hardware T7 */
export interface T7DeviceHandshakeResponse {
  readonly verified: true;
  readonly handshakeToken: string;
  readonly deviceId: string;
  readonly deviceSerial: string;
  readonly serviceUuid: string;
  readonly vendor: 'T7_LABS';
  readonly verifiedAt: string;
}

/** Payload compatto di sessione analisi video live AI 70% su Silo 1 Pro */
export interface ProLiveSessionRequest {
  readonly tier: TierLevel;
  readonly coachId: string;
  readonly athleteId: string;
  readonly exerciseName: string;
  readonly t7DeviceSerial?: string;
  readonly catalogSync?: boolean;
  readonly videoMetadata: {
    readonly durationSec: number;
    readonly resolution: '720p' | '1080p';
    readonly fps: number;
    readonly aspectRatio?: number;
  };
  readonly landmarksSample: readonly PoseLandmark2D[];
  readonly siloPartition?: DataSiloPartition;
}

/** Singolo suggerimento correttivo cinematico in tempo reale */
export interface ProLiveCorrectionCue {
  readonly timestampSec: number;
  readonly severity: 'info' | 'warning' | 'critical';
  readonly note: string;
}

/** Risposta di valutazione pose 2D AI 70% e salvataggio isolato in Data Analysis Vault */
export interface ProLiveSessionResponse {
  readonly status: 'success';
  readonly analysisSessionId: string;
  readonly storageDestination: typeof PRO_ANALYSIS_STORAGE_DESTINATION;
  readonly catalogSyncPermitted: false;
  readonly inferenceTier: typeof AI_INFERENCE_TIER_PRO_70;
  readonly primaryAngles: {
    readonly kneeFlexionDeg: number;
    readonly hipAngleDeg: number;
  };
  readonly specificAngles: {
    readonly kneeValgusDeg: number;
    readonly pelvicTiltDeg: number;
    readonly asymmetryLeftRightPct: number;
  };
  readonly realtimeCorrections: readonly ProLiveCorrectionCue[];
  readonly summaryConsiderations: string;
  readonly createdAt: string;
}

/** Singolo gradino di un test incrementale lattato su sensore T7 */
export interface T7LactateStepSampleDto {
  readonly step: number;
  readonly externalLoad: number;
  readonly externalLoadUnit: 'km/h' | 'W';
  readonly hrBpm: number;
  readonly bloodLactateMmolL?: number | null;
}

/** Richiesta di analisi incrementale delle soglie LT1/LT2 */
export interface T7LactateStepRequest {
  readonly tier: TierLevel;
  readonly t7DeviceSerial: string;
  readonly handshakeToken?: string;
  readonly testType: 'INCREMENTAL_LACTATE_STEP';
  readonly samples: readonly T7LactateStepSampleDto[];
}

/** Risposta di stima soglie lattato calibrate o proxy FC non calibrato */
export interface T7LactateStepResponse {
  readonly status: 'success';
  readonly mode: 'CALIBRATED_BLOOD_LACTATE' | 'UNCALIBRATED_HR_PROXY';
  readonly inferenceTier: typeof AI_INFERENCE_TIER_PRO_70;
  readonly aerobicThresholdEstHr: number | null;
  readonly anaerobicThresholdEstHr: number | null;
  readonly aerobicThresholdEstLoad: number | null;
  readonly anaerobicThresholdEstLoad: number | null;
  readonly warningMessage: string | null;
  readonly computedAt: string;
}

/** Richiesta di condivisione 1:1 auditata con consenso GDPR Art. 9 */
export interface ProAnalysisShare1To1Request {
  readonly tier: TierLevel;
  readonly analysisSessionId: string;
  readonly coachId: string;
  readonly recipientAthleteIds: readonly string[];
  readonly gdprConsentConfirmed: boolean;
  readonly note?: string;
}

/** Ricevuta auditata della condivisione 1:1 */
export interface ProAnalysisShare1To1Response {
  readonly status: 'success';
  readonly shareReceiptId: string;
  readonly analysisSessionId: string;
  readonly recipientAthleteId: string;
  readonly storageDestination: typeof PRO_ANALYSIS_STORAGE_DESTINATION;
  readonly auditHashSha256: string;
  readonly sharedAt: string;
}

/** Opzioni di configurazione per `ProAnalysisClient` */
export interface ProAnalysisClientOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: FetchLike;
  readonly getAuthToken?: AuthTokenProvider;
  readonly cloudEnabled?: boolean;
}
