/**
 * src/services/api/elite-club-collab/rbacAndBatch.ts
 *
 * Scopo:
 * Guardia Tier 3 / Silo 2 Club Bunker, seed e mutazioni locali dei workgroup per reparto,
 * validazione batch multi-upload (cap 30 atleti, consenso GDPR Art. 9) e correzione AI locale.
 *
 * Usato da:
 * - `src/services/api/elite-club-collab-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/elite-club-collab/constants.ts`
 * - `src/services/api/elite-club-collab/types.ts`
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  type DataSiloPartition,
  type TierLevel,
} from '../../../types/tier';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
} from '../contracts';
import { generateUuidV4 } from '../engine-adapter';
import {
  AI_BIOMECH_CUES,
  DEFAULT_CLUB_ID,
  ENDPOINT_BATCH_ATHLETE_UPLOAD,
  ENDPOINT_CLUB_WORKGROUPS,
  ERR_BATCH_LIMIT_EXCEEDED,
  ERR_COLLAB_SILO2_REQUIRED,
  ERR_COLLAB_TIER3_ONLY,
  ERR_GDPR_CONSENT_REQUIRED,
  FULL_PROGRESS_PCT,
  ID_SLICE_LENGTH,
  MAX_BATCH_ATHLETES_UPLOAD,
  VALID_DEPARTMENTS,
  ZERO_PROGRESS_PCT,
} from './constants';
import type {
  BatchAthleteClipItem,
  BatchUploadJob,
  ClubWorkgroup,
  CreateWorkgroupRequest,
  RetryBatchClipRequest,
  SubmitBatchUploadRequest,
} from './types';

// ============================================================================
// GUARDIA RBAC TIER 3 / SILO 2 E LOGICA WORKGROUP + BATCH UPLOAD
// ============================================================================

/**
 * Verifica i vincoli obbligatori Tier 3 Elite e partizione Silo 2 Club Bunker.
 *
 * @param tier - Piano attivo del chiamante
 * @param siloPartition - Partizione Silo dichiarata
 * @param endpoint - Endpoint target per tracciamento errore
 * @param requestId - Identificativo richiesta
 */
export function assertCollabTier3Silo2(
  tier: TierLevel,
  siloPartition: DataSiloPartition,
  endpoint: string,
  requestId: string
): void {
  if (tier !== TIER_LEVEL_ELITE) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Gruppi di lavoro del club, caricamento multiplo fino a 30 atleti e annotazioni video sono riservati al piano Club Elite.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_COLLAB_TIER3_ONLY },
    });
  }

  if (siloPartition !== SILO2_CLUB_BUNKER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Accesso riservato all\'area protetta del club per la collaborazione di squadra.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_COLLAB_SILO2_REQUIRED },
    });
  }
}

/**
 * Genera una correzione biomeccanica AI deterministica lato server per un singolo atleta del batch.
 *
 * @param athleteName - Nome dell'atleta
 * @param exerciseName - Nome dell'esercizio
 * @param fileName - Nome della clip analizzata
 * @param index - Indice deterministico nel batch
 * @returns Sintesi testuale della correzione AI individualizzata
 */
export function buildDeterministicAiCorrection(
  athleteName: string,
  exerciseName: string,
  fileName: string,
  index: number
): string {
  const safeName = athleteName.trim() || 'Atleta';
  const safeExercise = exerciseName.trim() || 'Esercizio';
  const safeFile = fileName.trim() || 'clip.mp4';
  const cueIndex = Math.abs(index + safeName.length + safeFile.length) % AI_BIOMECH_CUES.length;
  return `[Analisi club] ${safeName} (${safeExercise} - ${safeFile}): ${AI_BIOMECH_CUES[cueIndex]}`;
}

/**
 * Crea i workgroup iniziali deterministici per un club su Silo 2 Club Bunker.
 *
 * @param clubId - Identificativo del club
 * @returns Elenco iniziale di workgroup per reparto
 */
export function buildInitialClubWorkgroups(clubId: string): ClubWorkgroup[] {
  const normalizedClub = clubId.trim() || DEFAULT_CLUB_ID;
  const nowIso = '2026-12-10T09:00:00.000Z';
  return [
    {
      id: `wg_${normalizedClub.toLowerCase()}_prima_squadra`,
      name: 'Prima Squadra - Forza & Potenza',
      department: 'prima_squadra',
      clubId: normalizedClub,
      siloPartition: 'silo2_club_bunker',
      memberAthleteIds: ['ath_01', 'ath_02'],
      staffRoles: ['head_coach', 'sc_coach', 'match_analyst'],
      sharedExerciseIds: ['cli_01'],
      technicalNotes: 'Focus controllo valgo dinamico e tempo eccentrico 3s.',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: `wg_${normalizedClub.toLowerCase()}_riabilitazione`,
      name: 'Area Clinica & Return-to-Play',
      department: 'riabilitazione',
      clubId: normalizedClub,
      siloPartition: 'silo2_club_bunker',
      memberAthleteIds: ['ath_03', 'ath_04'],
      staffRoles: ['team_doctor', 'physiotherapist', 'sc_coach'],
      sharedExerciseIds: [],
      technicalNotes: 'Monitoraggio asimmetria forza/stress durante progressione RTP.',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];
}

/**
 * Valida la richiesta di creazione workgroup e restituisce il nome normalizzato.
 *
 * @param request - Payload di creazione workgroup
 * @param requestId - Identificativo richiesta per diagnostica
 * @returns Nome del gruppo di lavoro normalizzato
 */
export function validateCreateWorkgroupRequest(
  request: CreateWorkgroupRequest,
  requestId: string
): string {
  const normalizedName = request.name.trim();
  if (!normalizedName) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Nome del gruppo di lavoro obbligatorio.',
      retryable: false,
      requestId,
      endpoint: ENDPOINT_CLUB_WORKGROUPS,
    });
  }

  if (!VALID_DEPARTMENTS.includes(request.department)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Reparto del club non riconosciuto.',
      retryable: false,
      requestId,
      endpoint: ENDPOINT_CLUB_WORKGROUPS,
    });
  }

  return normalizedName;
}

/**
 * Crea un record locale `ClubWorkgroup` pronto per il salvataggio in-memory su Silo 2.
 *
 * @param request - Richiesta validata di creazione
 * @param normalizedName - Nome già normalizzato
 * @returns Nuovo oggetto `ClubWorkgroup`
 */
export function createLocalWorkgroupRecord(
  request: CreateWorkgroupRequest,
  normalizedName: string
): ClubWorkgroup {
  const nowIso = new Date().toISOString();
  return {
    id: `wg_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
    name: normalizedName,
    department: request.department,
    clubId: request.clubId.trim() || DEFAULT_CLUB_ID,
    siloPartition: 'silo2_club_bunker',
    memberAthleteIds: Array.from(new Set(request.memberAthleteIds)),
    staffRoles: Array.from(new Set(request.staffRoles)),
    sharedExerciseIds: [],
    technicalNotes: (request.technicalNotes ?? '').trim(),
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

/**
 * Verifica che il numero di clip del batch rientri in `[1..MAX_BATCH_ATHLETES_UPLOAD]`.
 *
 * @param itemsCount - Numero di elementi ricevuti nel batch
 * @param requestId - Identificativo richiesta per diagnostica
 */
export function assertBatchUploadSize(itemsCount: number, requestId: string): void {
  if (itemsCount === 0) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Selezionare almeno una clip atleta prima di avviare il caricamento multiplo.',
      retryable: false,
      requestId,
      endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
    });
  }

  if (itemsCount > MAX_BATCH_ATHLETES_UPLOAD) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: `Limite batch superato: massimo ${MAX_BATCH_ATHLETES_UPLOAD} atleti per upload (ricevuti ${itemsCount}).`,
      retryable: false,
      requestId,
      endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
      details: {
        errorCode: ERR_BATCH_LIMIT_EXCEEDED,
        maxBatch: MAX_BATCH_ATHLETES_UPLOAD,
        receivedCount: itemsCount,
      },
    });
  }
}

/**
 * Costruisce un `BatchUploadJob` locale applicando blocco GDPR Art. 9 per singola clip,
 * stato `queued` in caso offline/coda oppure completamento immediato con correzione AI.
 *
 * @param request - Richiesta di upload batch
 * @param clubId - Identificativo club normalizzato
 * @param willQueueOffline - Flag di accodamento offline
 * @returns Job batch pronto per la risposta o la coda offline
 */
export function buildLocalBatchUploadJob(
  request: SubmitBatchUploadRequest,
  clubId: string,
  willQueueOffline: boolean
): BatchUploadJob {
  const items: BatchAthleteClipItem[] = request.items.map((rawItem, idx) => {
    const clipId =
      rawItem.clipId?.trim() ||
      `clip_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}_${idx + 1}`;
    if (!rawItem.gdprArt9Consent) {
      return {
        clipId,
        athleteId: rawItem.athleteId,
        athleteName: rawItem.athleteName,
        fileName: rawItem.fileName,
        gdprArt9Consent: false,
        status: 'consent_blocked',
        progressPct: ZERO_PROGRESS_PCT,
        aiCorrectionSummary: null,
        retryCount: 0,
        errorMessage: `${ERR_GDPR_CONSENT_REQUIRED}: Consenso esplicito GDPR Art. 9 mancante per ${rawItem.athleteName}.`,
      };
    }

    if (willQueueOffline) {
      return {
        clipId,
        athleteId: rawItem.athleteId,
        athleteName: rawItem.athleteName,
        fileName: rawItem.fileName,
        gdprArt9Consent: true,
        status: 'queued',
        progressPct: ZERO_PROGRESS_PCT,
        aiCorrectionSummary: null,
        retryCount: 0,
      };
    }

    return {
      clipId,
      athleteId: rawItem.athleteId,
      athleteName: rawItem.athleteName,
      fileName: rawItem.fileName,
      gdprArt9Consent: true,
      status: 'completed',
      progressPct: FULL_PROGRESS_PCT,
      aiCorrectionSummary: buildDeterministicAiCorrection(
        rawItem.athleteName,
        request.exerciseName,
        rawItem.fileName,
        idx
      ),
      retryCount: 0,
    };
  });

  return {
    jobId: `batch_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
    exerciseId: request.exerciseId,
    exerciseName: request.exerciseName,
    clubId,
    siloPartition: 'silo2_club_bunker',
    items,
    queuedOffline: willQueueOffline,
    createdAtIso: new Date().toISOString(),
  };
}

/**
 * Esegue il retry locale di una singola clip dentro un `BatchUploadJob` rispettando il consenso GDPR Art. 9.
 *
 * @param request - Job corrente, clip target ed eventuale override consenso
 * @param targetIndex - Indice già verificato della clip nel job
 * @returns Job aggiornato con nuovo stato e `retryCount` incrementato
 */
export function applyLocalBatchClipRetry(
  request: RetryBatchClipRequest,
  targetIndex: number
): BatchUploadJob {
  const currentItem = request.job.items[targetIndex];
  const effectiveConsent =
    request.gdprArt9ConsentOverride !== undefined
      ? request.gdprArt9ConsentOverride
      : currentItem.gdprArt9Consent;

  const nextItem: BatchAthleteClipItem = !effectiveConsent
    ? {
        ...currentItem,
        gdprArt9Consent: false,
        status: 'consent_blocked',
        progressPct: ZERO_PROGRESS_PCT,
        aiCorrectionSummary: null,
        retryCount: currentItem.retryCount + 1,
        errorMessage: `${ERR_GDPR_CONSENT_REQUIRED}: Consenso esplicito GDPR Art. 9 mancante per ${currentItem.athleteName}.`,
      }
    : {
        ...currentItem,
        gdprArt9Consent: true,
        status: 'completed',
        progressPct: FULL_PROGRESS_PCT,
        aiCorrectionSummary: buildDeterministicAiCorrection(
          currentItem.athleteName,
          request.job.exerciseName,
          currentItem.fileName,
          targetIndex + currentItem.retryCount + 1
        ),
        retryCount: currentItem.retryCount + 1,
        errorMessage: undefined,
      };

  return {
    ...request.job,
    queuedOffline: false,
    items: request.job.items.map((item, idx) => (idx === targetIndex ? nextItem : item)),
  };
}

/**
 * Aggiorna in-place un workgroup condividendo l'esercizio indicato e le relative note tecniche.
 *
 * @param clubList - Elenco locale dei workgroup del club
 * @param workgroupId - Identificativo workgroup target
 * @param exerciseId - Identificativo esercizio normalizzato
 * @param technicalNotes - Note tecniche opzionali
 * @param requestId - Identificativo richiesta per diagnostica
 * @returns Workgroup aggiornato
 */
export function applyExerciseShareToWorkgroupList(
  clubList: ClubWorkgroup[],
  workgroupId: string,
  exerciseId: string,
  technicalNotes: string,
  requestId: string
): ClubWorkgroup {
  const targetIdx = clubList.findIndex((wg) => wg.id === workgroupId);
  if (targetIdx < 0) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: `Gruppo di lavoro ${workgroupId} non trovato nell'area del club.`,
      retryable: false,
      requestId,
      endpoint: ENDPOINT_CLUB_WORKGROUPS,
    });
  }
  const current = clubList[targetIdx];
  const updated: ClubWorkgroup = {
    ...current,
    sharedExerciseIds: current.sharedExerciseIds.includes(exerciseId)
      ? current.sharedExerciseIds
      : [...current.sharedExerciseIds, exerciseId],
    technicalNotes: technicalNotes.trim() || current.technicalNotes,
    updatedAtIso: new Date().toISOString(),
  };
  clubList[targetIdx] = updated;
  return updated;
}

/**
 * Individua l'indice di una clip dentro un job batch sollevando errore 422 se assente.
 *
 * @param job - Job batch corrente
 * @param clipId - Identificativo clip cercata
 * @param requestId - Identificativo richiesta per diagnostica
 * @returns Indice numerico valido della clip in `job.items`
 */
export function findBatchClipIndex(
  job: BatchUploadJob,
  clipId: string,
  requestId: string
): number {
  const targetIndex = job.items.findIndex((item) => item.clipId === clipId);
  if (targetIndex < 0) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: `Clip ${clipId} non trovata nel job ${job.jobId}.`,
      retryable: false,
      requestId,
      endpoint: ENDPOINT_BATCH_ATHLETE_UPLOAD,
    });
  }
  return targetIndex;
}
