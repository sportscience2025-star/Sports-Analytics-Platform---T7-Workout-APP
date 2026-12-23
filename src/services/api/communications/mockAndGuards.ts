/**
 * src/services/api/communications/mockAndGuards.ts
 *
 * Scopo:
 * Guardie pure di controllo accessi/doppia firma Human-in-the-Loop, calcolo badge Inbox,
 * rilevamento fallback polling iOS non standalone e fixture deterministiche locali per TASK-015.
 *
 * Usato da:
 * - `src/services/api/communications-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/communications/constants.ts`
 * - `src/services/api/communications/types.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  isOrthopedicRehabClinician,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../../types/tier';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
} from '../contracts';
import {
  COACH_SIGNER_ROLES,
  COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH,
  COMM_ERROR_DUAL_SIGN_SAME_ACCOUNT,
  COMM_ERROR_EMPTY_MESSAGE,
  COMM_ERROR_GROUP_CHAT_TIER3_ONLY,
  ENCRYPTION_BADGE_LABEL,
  ENDPOINT_APPROVALS_DUAL_SIGN,
  ENDPOINT_PRIVATE_CHAT_SEND,
  IOS_UA_REGEX,
} from './constants';
import type {
  ApprovalRequest,
  ApprovalSignature,
  ApprovalStatus,
  ChatChannel,
  ChatChannelType,
  DualSignActionRequest,
  NotificationItem,
  PrivateChatMessage,
} from './types';

// ============================================================================
// GUARDIE PURE: RUOLI FIRMA, BADGE, TIER CHAT & FALLBACK POLLING iOS
// ============================================================================

/**
 * Verifica se un ruolo appartiene allo staff tecnico autorizzato alla firma lato Coach (`head_coach` | `sc_coach`).
 *
 * @param role - Ruolo RBAC dell'operatore
 * @returns `true` se il ruolo è autorizzato alla firma tecnica
 */
export function isCoachSignerRole(role: UserRole): boolean {
  return COACH_SIGNER_ROLES.some((item) => item === role);
}

/**
 * Calcola il contatore badge unificato della Inbox (notifiche non lette + approvazioni aperte/parziali).
 *
 * @param notifications - Elenco notifiche Inbox
 * @param approvals - Elenco richieste approvazione
 * @returns Numero totale di elementi che richiedono attenzione
 */
export function computeInboxBadgeCount(
  notifications: readonly NotificationItem[],
  approvals: readonly ApprovalRequest[]
): number {
  const unreadNotifications = notifications.filter((item) => !item.read).length;
  const openApprovals = approvals.filter(
    (item) => item.status === 'pending' || item.status === 'partially_signed'
  ).length;
  return unreadNotifications + openApprovals;
}

/**
 * Impone l'isolamento di Tier sui canali chat privati:
 * Tier 1 negato, Tier 2 solo `direct_1to1`, Tier 3 consente anche `staff_group`.
 *
 * @param channelType - Tipo di canale richiesto
 * @param tier - Livello di abbonamento del chiamante
 */
export function assertChatChannelTierAllowed(
  channelType: ChatChannelType,
  tier: TierLevel
): void {
  if (tier === TIER_LEVEL_CONSUMER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'La chat privata staff/atleta richiede almeno il piano Professionista.',
      retryable: false,
      endpoint: ENDPOINT_PRIVATE_CHAT_SEND,
      details: { internalCode: COMM_ERROR_GROUP_CHAT_TIER3_ONLY },
    });
  }
  if (tier === TIER_LEVEL_PRO && channelType === 'staff_group') {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Canali di gruppo staff non consentiti nel piano Professionista: consentita esclusivamente chat 1:1 coach-atleta.',
      retryable: false,
      endpoint: ENDPOINT_PRIVATE_CHAT_SEND,
      details: { internalCode: COMM_ERROR_GROUP_CHAT_TIER3_ONLY },
    });
  }
}

/**
 * Normalizza il testo di un messaggio chat verificando che non sia vuoto.
 *
 * @param body - Corpo grezzo inserito dall'utente
 * @param requestId - Identificativo richiesta per correlazione errori
 * @returns Testo normalizzato non vuoto
 */
export function assertNonEmptyChatBody(body: string, requestId: string): string {
  const cleanBody = body.trim();
  if (!cleanBody) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Il messaggio non può essere vuoto.',
      retryable: false,
      requestId,
      endpoint: ENDPOINT_PRIVATE_CHAT_SEND,
      details: { internalCode: COMM_ERROR_EMPTY_MESSAGE },
    });
  }
  return cleanBody;
}

/**
 * Applica la transizione di stato per la doppia firma Human-in-the-Loop verificando ruolo/licenza,
 * divieto di firma sullo stesso account e promozione ad `approved` solo con entrambe le firme distinte.
 *
 * @param approval - Stato attuale della richiesta di approvazione
 * @param request - Richiesta di firma digitale su slot `doctor` o `coach`
 * @param signatureHashSha256 - Impronta crittografica SHA-256 della firma
 * @param signedAtUtc - Timestamp ISO-8601 UTC della firma
 * @returns Nuova istanza immutabile di `ApprovalRequest` aggiornata
 */
export function applyDualSignTransition(
  approval: ApprovalRequest,
  request: DualSignActionRequest,
  signatureHashSha256: string,
  signedAtUtc: string
): ApprovalRequest {
  const cleanAccountId = request.signerAccountId.trim();
  if (!cleanAccountId) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Identificativo account firmatario mancante per la doppia firma.',
      retryable: false,
      endpoint: ENDPOINT_APPROVALS_DUAL_SIGN,
    });
  }

  if (request.slot === 'doctor') {
    if (!isOrthopedicRehabClinician(request.signerRole) || !request.signerHasClinicalLicense) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Lo slot di firma sanitaria richiede un account Medico o Fisioterapista con licenza clinica attiva.',
        retryable: false,
        endpoint: ENDPOINT_APPROVALS_DUAL_SIGN,
        details: { internalCode: COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH },
      });
    }
    if (approval.coachSignature && approval.coachSignature.accountId === cleanAccountId) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Violazione controllo a 4 occhi: lo stesso account non può apporre entrambe le firme Medico + Coach.',
        retryable: false,
        endpoint: ENDPOINT_APPROVALS_DUAL_SIGN,
        details: { internalCode: COMM_ERROR_DUAL_SIGN_SAME_ACCOUNT },
      });
    }
  } else {
    if (!isCoachSignerRole(request.signerRole)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message: 'Lo slot di firma tecnica richiede un account Head Coach o S&C.',
        retryable: false,
        endpoint: ENDPOINT_APPROVALS_DUAL_SIGN,
        details: { internalCode: COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH },
      });
    }
    if (approval.doctorSignature && approval.doctorSignature.accountId === cleanAccountId) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_FORBIDDEN,
        status: HTTP_STATUS_FORBIDDEN,
        message:
          'Violazione controllo a 4 occhi: lo stesso account non può apporre entrambe le firme Medico + Coach.',
        retryable: false,
        endpoint: ENDPOINT_APPROVALS_DUAL_SIGN,
        details: { internalCode: COMM_ERROR_DUAL_SIGN_SAME_ACCOUNT },
      });
    }
  }

  const newSignature: ApprovalSignature = {
    accountId: cleanAccountId,
    signerLabel: request.signerLabel,
    signerRole: request.signerRole,
    signedAtUtc,
    signatureHashSha256,
  };

  const nextDoctor = request.slot === 'doctor' ? newSignature : approval.doctorSignature;
  const nextCoach = request.slot === 'coach' ? newSignature : approval.coachSignature;
  const nextStatus: ApprovalStatus =
    nextDoctor !== null && nextCoach !== null ? 'approved' : 'partially_signed';

  return {
    ...approval,
    doctorSignature: nextDoctor,
    coachSignature: nextCoach,
    status: nextStatus,
    wormAuditSealSha256: signatureHashSha256,
  };
}

/**
 * Rileva in modo SSR-safe se l'app è in esecuzione su iOS Safari non standalone
 * (dove le notifiche Web Push non sono disponibili e va attivato il polling in-app).
 *
 * @param userAgentOverride - Override opzionale di `navigator.userAgent`
 * @param isStandaloneOverride - Override opzionale dello stato PWA standalone
 * @returns `true` se va attivato il fallback di polling in-app
 */
export function detectIosNonStandalonePollingFallback(
  userAgentOverride?: string,
  isStandaloneOverride?: boolean
): boolean {
  const ua =
    userAgentOverride ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (!IOS_UA_REGEX.test(ua)) {
    return false;
  }
  if (isStandaloneOverride !== undefined) {
    return !isStandaloneOverride;
  }
  if (typeof window !== 'undefined') {
    const navStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    const displayStandalone =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    return !navStandalone && !displayStandalone;
  }
  return true;
}

// ============================================================================
// FIXTURE DETERMINISTICHE LOCALI (SILO 1 PRO / SILO 2 CLUB BUNKER)
// ============================================================================

/**
 * Restituisce le notifiche seed deterministiche associate alla partizione Silo attiva.
 *
 * @param siloPartition - Partizione Silo attiva
 * @returns Elenco immutabile di notifiche demo/dev
 */
export function buildSeededNotifications(
  siloPartition: DataSiloPartition
): readonly NotificationItem[] {
  return [
    {
      id: 'notif_video_01',
      category: 'video_review',
      title: 'Nuovo video biomeccanica Squat da revisionare',
      summary: 'Marco Rossi ha caricato 2 clip 120fps con tracking ginocchio.',
      athleteId: 'ath_01',
      athleteName: 'Marco Rossi',
      createdAtUtc: '2026-12-08T08:15:00Z',
      read: false,
      priority: 'normal',
      siloPartition,
      isClinicalRestricted: false,
    },
    {
      id: 'notif_pvt_02',
      category: 'pvt_completed',
      title: 'Test PVT mattutino completato',
      summary: 'Luca Bianchi: tempo di reazione medio 248 ms (+6% rispetto alla baseline).',
      athleteId: 'ath_02',
      athleteName: 'Luca Bianchi',
      createdAtUtc: '2026-12-08T08:30:00Z',
      read: false,
      priority: 'high',
      siloPartition,
      isClinicalRestricted: false,
    },
    {
      id: 'notif_hrv_03',
      category: 'hrv_anomaly',
      title: 'Anomalia HRV rMSSD rilevata',
      summary: 'Variazione rMSSD -24% su 7 giorni consecutivi in fase di carico intenso.',
      athleteId: 'ath_03',
      athleteName: 'Alessandro Esposito',
      createdAtUtc: '2026-12-08T09:00:00Z',
      read: false,
      priority: 'high',
      siloPartition,
      isClinicalRestricted: false,
    },
    {
      id: 'notif_redflag_04',
      category: 'clinical_red_flag',
      title: 'Red Flag Clinica: limitazione ROM attiva',
      summary: 'Segnalazione precauzionale attiva: evitare sovraccarico assiale e pliometria.',
      athleteId: 'ath_02',
      athleteName: 'Luca Bianchi',
      createdAtUtc: '2026-12-08T09:10:00Z',
      read: false,
      priority: 'critical',
      siloPartition,
      isClinicalRestricted: true,
    },
  ];
}

/**
 * Restituisce le richieste di approvazione seed a doppia firma per la partizione Silo attiva.
 *
 * @param siloPartition - Partizione Silo attiva
 * @returns Elenco immutabile di richieste approvazione
 */
export function buildSeededApprovals(
  siloPartition: DataSiloPartition
): readonly ApprovalRequest[] {
  return [
    {
      id: 'apr_vault_01',
      type: 'secret_vault_exercise',
      title: 'Pubblicazione in Archivio esercizi del club: Nordic Eccentric Progressivo',
      description:
        'Richiede doppia firma Medico/Fisio + Head Coach prima della visibilità al roster.',
      requestedByAccountId: 'acc_sc_creator',
      requestedAtUtc: '2026-12-08T07:45:00Z',
      status: 'pending',
      doctorSignature: null,
      coachSignature: null,
      siloPartition,
    },
    {
      id: 'apr_rtp_02',
      type: 'rtp_progression',
      title: 'Convalida progressione Return to Play: Fase Return to Training',
      description:
        'Passaggio da stato rehab (Giallo) a lavoro di gruppo controllato previa doppia firma.',
      athleteId: 'ath_02',
      athleteName: 'Luca Bianchi',
      requestedByAccountId: 'acc_physio_01',
      requestedAtUtc: '2026-12-08T08:50:00Z',
      status: 'partially_signed',
      doctorSignature: {
        accountId: 'acc_physio_01',
        signerLabel: 'P. Gialli (FNOFI)',
        signerRole: 'physiotherapist',
        signedAtUtc: '2026-12-08T08:52:00Z',
        signatureHashSha256: 'a'.repeat(64),
      },
      coachSignature: null,
      siloPartition,
    },
  ];
}

/**
 * Restituisce i canali chat privati ammessi per il Tier e il Silo specificati.
 *
 * @param tier - Piano attivo dell'utente
 * @param siloPartition - Partizione Silo corrente
 * @returns Elenco dei canali `ChatChannel` accessibili
 */
export function buildChannelsForTier(
  tier: TierLevel,
  siloPartition: DataSiloPartition
): readonly ChatChannel[] {
  if (tier === TIER_LEVEL_CONSUMER) {
    return [];
  }
  const directChannels: ChatChannel[] = [
    {
      id: 'ch_1to1_ath01',
      type: 'direct_1to1',
      title: 'Canale 1:1 — Marco Rossi',
      participantLabels: ['Coach / Staff', 'Marco Rossi'],
      tierRequired: 'tier2',
      siloPartition: tier === TIER_LEVEL_PRO ? SILO1_PRO : siloPartition,
      encryptionBadge: ENCRYPTION_BADGE_LABEL,
      isolatedFromSocial: true,
    },
    {
      id: 'ch_1to1_ath02',
      type: 'direct_1to1',
      title: 'Canale 1:1 — Luca Bianchi',
      participantLabels: ['Coach / Staff', 'Luca Bianchi'],
      tierRequired: 'tier2',
      siloPartition: tier === TIER_LEVEL_PRO ? SILO1_PRO : siloPartition,
      encryptionBadge: ENCRYPTION_BADGE_LABEL,
      isolatedFromSocial: true,
    },
  ];

  if (tier === TIER_LEVEL_ELITE) {
    directChannels.push({
      id: 'ch_staff_group_bunker',
      type: 'staff_group',
      title: 'Sala Staff Tecnico-Sanitaria (Solo Piano Club)',
      participantLabels: ['Head Coach', 'Medico Sociale', 'Fisioterapista', 'Head S&C'],
      tierRequired: 'tier3',
      siloPartition: SILO2_CLUB_BUNKER,
      encryptionBadge: ENCRYPTION_BADGE_LABEL,
      isolatedFromSocial: true,
    });
  }

  return directChannels;
}

/** Messaggi iniziali cifrati di simulazione indicizzati per identificativo canale */
export const SEEDED_CHAT_MESSAGES: Readonly<Record<string, readonly PrivateChatMessage[]>> =
  Object.freeze({
    ch_1to1_ath01: [
      {
        id: 'msg_init_1',
        channelId: 'ch_1to1_ath01',
        senderAccountId: 'acc_coach_01',
        senderLabel: 'Head S&C',
        senderRole: 'sc_coach',
        body: 'Confermata la sessione VBT alle 15:30. Carica il feedback RPE a fine seduta.',
        sentAtUtc: '2026-12-08T08:05:00Z',
        encryptedAtRest: true,
        wormAuditSealSha256: 'b'.repeat(64),
      },
    ],
    ch_staff_group_bunker: [
      {
        id: 'msg_init_2',
        channelId: 'ch_staff_group_bunker',
        senderAccountId: 'acc_doc_01',
        senderLabel: 'Dott.ssa E. Neri',
        senderRole: 'team_doctor',
        body: 'Aggiornata la valutazione RTP di Luca Bianchi: in attesa firma tecnica per return to training.',
        sentAtUtc: '2026-12-08T08:55:00Z',
        encryptedAtRest: true,
        wormAuditSealSha256: 'c'.repeat(64),
      },
    ],
  });
