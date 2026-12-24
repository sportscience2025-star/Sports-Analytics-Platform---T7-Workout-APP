/**
 * src/features/nutrition/DopingBatchVerifier.ts
 * Client proxy BFF Thin-Client per la verifica antidoping per lotto su `antidoping_batch_registry`.
 *
 * Vincolo di sicurezza assoluto:
 * - ZERO fetch diretti dal browser verso servizi esterni (`wetestyoutrust.com` o simili).
 * - Stato fail-safe obbligatorio `PENDING_VERIFICATION` quando il backend è offline o il lotto
 *   non risulta ancora certificato nel registro interno del club.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 e Regola 11.
 */

import { BaseBffClient, assertTier3Silo2, type BaseBffClientOptions } from '../../services/api/base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  type EngineApiResponse,
} from '../../services/api/contracts';
import { generateUuidV4 } from '../../utils/uuid';
import { nowMs } from '../../services/api/engine-adapter';
import { SILO2_CLUB_BUNKER, type DataSiloPartition, type TierLevel } from '../../types/tier';

export const ENDPOINT_DOPING_BATCH_VERIFY = `${API_BASE_PATH}/nutrition/elite/doping-batch-verify`;
export const ERR_DOPING_TIER3_ONLY = 'DOPING_BATCH_TIER3_ONLY';
export const ERR_DOPING_SILO2_REQUIRED = 'DOPING_BATCH_SILO2_REQUIRED';
export const ERR_DOPING_INVALID_BATCH = 'DOPING_BATCH_INVALID_INPUT';

const HTTP_STATUS_BAD_REQUEST = 400;

export type DopingBatchVerificationStatus =
  | 'CERTIFIED_CLEAN'
  | 'PENDING_VERIFICATION'
  | 'FLAGGED_CONTAMINATION';

export interface DopingBatchVerifyRequest {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly supplementName: string;
  readonly batchNumber: string;
  readonly simulateOffline?: boolean;
}

export interface DopingBatchVerifyResponse {
  readonly supplementName: string;
  readonly batchNumber: string;
  readonly status: DopingBatchVerificationStatus;
  readonly certifyingBody: string | null;
  readonly verifiedAt: string;
  readonly message: string;
}

// Registro locale di collaudo/sandbox (solo lotti espliciti; ogni lotto sconosciuto -> PENDING_VERIFICATION)
const SANDBOX_BATCH_REGISTRY: Readonly<
  Record<string, { readonly status: DopingBatchVerificationStatus; readonly body: string | null; readonly message: string }>
> = Object.freeze({
  'LOT-IS-2026-001': {
    status: 'CERTIFIED_CLEAN',
    body: 'Informed-Sport',
    message: 'Lotto verificato conforme nel registro interno certificato.',
  },
  'LOT-RISK-999': {
    status: 'FLAGGED_CONTAMINATION',
    body: 'Alert interno',
    message: 'Attenzione: lotto segnalato per possibile contaminazione. Sospendere la somministrazione.',
  },
});

/**
 * Client proxy server-side per la verifica lotti integratori nel registro antidoping del club.
 */
export class DopingBatchVerifier extends BaseBffClient {
  public constructor(options: BaseBffClientOptions = {}) {
    super({
      ...options,
      defaultSiloPartition: SILO2_CLUB_BUNKER,
    });
  }

  /**
   * Interroga il proxy backend (`POST /api/v1/nutrition/elite/doping-batch-verify`).
   * In assenza di rete o lotto non censito, restituisce fail-safe `PENDING_VERIFICATION`.
   */
  public async verifyBatch(
    request: DopingBatchVerifyRequest
  ): Promise<EngineApiResponse<DopingBatchVerifyResponse>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();

    assertTier3Silo2({
      tier: request.tier,
      siloPartition: request.siloPartition,
      requestId,
      endpoint: ENDPOINT_DOPING_BATCH_VERIFY,
      tierErrorCode: ERR_DOPING_TIER3_ONLY,
      siloErrorCode: ERR_DOPING_SILO2_REQUIRED,
      tierErrorMessage: 'La verifica antidoping per lotto è riservata al Piano Club.',
      siloErrorMessage: 'Operazione consentita esclusivamente nello spazio riservato del Club.',
    });

    const cleanName = request.supplementName.trim();
    const cleanBatch = request.batchNumber.trim().toUpperCase();
    if (!cleanName || !cleanBatch) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'Inserire sia il nome dell’integratore sia il codice di lotto.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_DOPING_BATCH_VERIFY,
        details: { errorCode: ERR_DOPING_INVALID_BATCH },
      });
    }

    if (this.shouldUseCloud(request.simulateOffline)) {
      return this.postJson<
        { readonly supplement_name: string; readonly batch_number: string },
        DopingBatchVerifyResponse
      >(
        ENDPOINT_DOPING_BATCH_VERIFY,
        {
          supplement_name: cleanName,
          batch_number: cleanBatch,
        },
        {
          clubId: request.clubId,
          siloPartition: SILO2_CLUB_BUNKER,
          requestId,
        }
      );
    }

    if (this.isRuntimeOffline(request.simulateOffline)) {
      return this.buildLocalResponse<DopingBatchVerifyResponse>(
        {
          supplementName: cleanName,
          batchNumber: cleanBatch,
          status: 'PENDING_VERIFICATION',
          certifyingBody: null,
          verifiedAt: new Date().toISOString(),
          message:
            'Verifica non completata offline: lotto impostato in stato cautelativo in attesa di verifica.',
        },
        startMs,
        requestId
      );
    }

    const match = SANDBOX_BATCH_REGISTRY[cleanBatch];
    if (match) {
      return this.buildLocalResponse<DopingBatchVerifyResponse>(
        {
          supplementName: cleanName,
          batchNumber: cleanBatch,
          status: match.status,
          certifyingBody: match.body,
          verifiedAt: new Date().toISOString(),
          message: match.message,
        },
        startMs,
        requestId
      );
    }

    // Fail-safe assoluto: mai restituire CERTIFIED_CLEAN per lotti non censiti
    return this.buildLocalResponse<DopingBatchVerifyResponse>(
      {
        supplementName: cleanName,
        batchNumber: cleanBatch,
        status: 'PENDING_VERIFICATION',
        certifyingBody: null,
        verifiedAt: new Date().toISOString(),
        message:
          'Lotto non presente nel registro certificato: verifica manuale richiesta allo staff medico.',
      },
      startMs,
      requestId
    );
  }
}

export function createDopingBatchVerifier(options?: BaseBffClientOptions): DopingBatchVerifier {
  return new DopingBatchVerifier(options);
}

export const dopingBatchVerifier = new DopingBatchVerifier();
