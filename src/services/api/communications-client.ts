/**
 * src/services/api/communications-client.ts
 * Client BFF Thin-Client per TASK-015 (Centro Notifiche, Approvazioni Human-in-the-Loop & Chat Privata):
 * - Inbox unificata (`NotificationItem` + `ApprovalRequest`) con contatore badge reattivo
 * - Doppia firma digitale server-side su 2 account distinti (Medico/Sanitario + Coach/S&C)
 * - Chat privata cifrata TLS + KMS + WORM (1:1 in Tier 2/3, Gruppo Staff riservato a Tier 3)
 * - Isolamento assoluto da feed social e rilevamento fallback polling su iOS non standalone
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
} from '../../types/tier';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_NETWORK,
  API_ERROR_CODE_TIMEOUT,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  EXECUTION_SOURCE_CLOUD,
  EXECUTION_SOURCE_LOCAL,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  mapHttpStatusToGatewayError,
  type EngineApiResponse,
  type EngineExecutionSource,
} from './contracts';
import {
  computeElapsedLatencyMs,
  generateUuidV4,
  nowMs,
} from './engine-adapter';
import {
  AUTH_SCHEME_BEARER,
  DEFAULT_API_TIMEOUT_MS,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_REQUEST_ID,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type FetchLike,
} from './http-engine-adapter';
import { getApiAuthCallbacks } from './auth-context-registry';
import { CLOUD_BACKEND_FLAG_ENABLED, readApiEnvironment } from './api-client';
import { computeAuditSha256Hex } from './onboarding-client';

// ============================================================================
// COSTANTI ENDPOINT, RUOLI FIRMA, POLLING iOS & CODICI ERRORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_INBOX_NOTIFICATIONS = `${API_BASE_PATH}/communications/notifications`;
export const ENDPOINT_APPROVALS_DUAL_SIGN = `${API_BASE_PATH}/communications/approvals/sign`;
export const ENDPOINT_PRIVATE_CHAT_SEND = `${API_BASE_PATH}/communications/chat/messages`;

export const COMM_ERROR_DUAL_SIGN_SAME_ACCOUNT = 'ERR_DUAL_SIGN_SAME_ACCOUNT';
export const COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH = 'ERR_DUAL_SIGN_ROLE_MISMATCH';
export const COMM_ERROR_GROUP_CHAT_TIER3_ONLY = 'ERR_GROUP_CHAT_TIER3_ONLY';
export const COMM_ERROR_EMPTY_MESSAGE = 'ERR_EMPTY_MESSAGE';

export const IN_APP_POLLING_INTERVAL_MS = 15000;
export const ENCRYPTION_BADGE_LABEL = 'TLS + KMS + WORM' as const;

export const COACH_SIGNER_ROLES: readonly UserRole[] = Object.freeze([
  'head_coach',
  'sc_coach',
]);

const IOS_UA_REGEX = /iPad|iPhone|iPod/i;

// ============================================================================
// TIPI E CONTRATTI DTO NOTIFICHE, APPROVAZIONI & CHAT PRIVATA
// ============================================================================

export type NotificationCategory =
  | 'video_review'
  | 'pvt_completed'
  | 'hrv_anomaly'
  | 'clinical_red_flag'
  | 'approval_pending';

export type NotificationPriority = 'normal' | 'high' | 'critical';

/** Notifica operativa o clinica nella Inbox staff/coach */
export interface NotificationItem {
  readonly id: string;
  readonly category: NotificationCategory;
  readonly title: string;
  readonly summary: string;
  readonly athleteId?: string;
  readonly athleteName?: string;
  readonly createdAtUtc: string;
  readonly read: boolean;
  readonly priority: NotificationPriority;
  readonly siloPartition: DataSiloPartition;
  readonly isClinicalRestricted: boolean;
}

export type ApprovalRequestType = 'secret_vault_exercise' | 'rtp_progression';
export type ApprovalSignatureSlot = 'doctor' | 'coach';
export type ApprovalStatus = 'pending' | 'partially_signed' | 'approved' | 'rejected';

/** Singola firma digitale crittografica apposta su una richiesta Human-in-the-Loop */
export interface ApprovalSignature {
  readonly accountId: string;
  readonly signerLabel: string;
  readonly signerRole: UserRole;
  readonly signedAtUtc: string;
  readonly signatureHashSha256: string;
}

/** Richiesta di approvazione a doppia firma (Medico/Sanitario + Coach/S&C) */
export interface ApprovalRequest {
  readonly id: string;
  readonly type: ApprovalRequestType;
  readonly title: string;
  readonly description: string;
  readonly athleteId?: string;
  readonly athleteName?: string;
  readonly requestedByAccountId: string;
  readonly requestedAtUtc: string;
  readonly status: ApprovalStatus;
  readonly doctorSignature: ApprovalSignature | null;
  readonly coachSignature: ApprovalSignature | null;
  readonly siloPartition: DataSiloPartition;
  readonly wormAuditSealSha256?: string;
}

export type ChatChannelType = 'direct_1to1' | 'staff_group';

/** Canale privato cifrato isolato da feed social */
export interface ChatChannel {
  readonly id: string;
  readonly type: ChatChannelType;
  readonly title: string;
  readonly participantLabels: readonly string[];
  readonly tierRequired: 'tier2' | 'tier3';
  readonly siloPartition: DataSiloPartition;
  readonly encryptionBadge: typeof ENCRYPTION_BADGE_LABEL;
  readonly isolatedFromSocial: true;
}

/** Messaggio privato cifrato TLS + KMS con sigillo WORM SHA-256 */
export interface PrivateChatMessage {
  readonly id: string;
  readonly channelId: string;
  readonly senderAccountId: string;
  readonly senderLabel: string;
  readonly senderRole: UserRole;
  readonly body: string;
  readonly sentAtUtc: string;
  readonly encryptedAtRest: true;
  readonly wormAuditSealSha256: string;
  readonly queuedOffline?: boolean;
}

/** Richiesta firma digitale su slot `doctor` oppure `coach` */
export interface DualSignActionRequest {
  readonly approvalId: string;
  readonly slot: ApprovalSignatureSlot;
  readonly signerAccountId: string;
  readonly signerLabel: string;
  readonly signerRole: UserRole;
  readonly signerHasClinicalLicense: boolean;
  readonly siloPartition: DataSiloPartition;
}

/** Richiesta invio messaggio privato in chat 1:1 oppure staff_group (solo Tier 3) */
export interface SendChatMessageRequest {
  readonly channelId: string;
  readonly channelType: ChatChannelType;
  readonly senderAccountId: string;
  readonly senderLabel: string;
  readonly senderRole: UserRole;
  readonly callerTier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly body: string;
}

export interface CommunicationsClientOptions {
  readonly useCloudBackend?: boolean | string;
  readonly apiBaseUrl?: string;
  readonly getAuthToken?: AuthTokenProvider;
  readonly timeoutMs?: number;
  readonly fetchFn?: FetchLike;
}

/** Contratto asincrono unificato del client Comunicazioni & Approvazioni */
export interface CommunicationsClient {
  readonly executionSource: EngineExecutionSource;
  getSeededNotifications(siloPartition: DataSiloPartition): readonly NotificationItem[];
  getSeededApprovals(siloPartition: DataSiloPartition): readonly ApprovalRequest[];
  getAvailableChannels(tier: TierLevel, siloPartition: DataSiloPartition): readonly ChatChannel[];
  getSeededMessages(channelId: string): readonly PrivateChatMessage[];
  signApprovalRequest(
    currentApproval: ApprovalRequest,
    request: DualSignActionRequest
  ): Promise<EngineApiResponse<ApprovalRequest>>;
  sendChatMessage(
    request: SendChatMessageRequest
  ): Promise<EngineApiResponse<PrivateChatMessage>>;
}

// ============================================================================
// HELPER PURI: BADGE UNIFICATO, DOPPIA FIRMA, TIER CHAT & FALLBACK POLLING iOS
// ============================================================================

/**
 * Verifica se un ruolo appartiene allo staff tecnico autorizzato alla firma lato Coach (`head_coach` | `sc_coach`).
 */
export function isCoachSignerRole(role: UserRole): boolean {
  return COACH_SIGNER_ROLES.some((item) => item === role);
}

/**
 * Calcola il contatore badge unificato della Inbox (notifiche non lette + approvazioni aperte/parziali).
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
 * - Tier 1: accesso negato
 * - Tier 2: consentito solo `direct_1to1`; `staff_group` vietato (HTTP 403)
 * - Tier 3: consentiti `direct_1to1` e `staff_group`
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
 * Applica la transizione di stato per la doppia firma Human-in-the-Loop verificando:
 * 1. Idoneita di ruolo/licenza sullo slot (`doctor` -> staff sanitario con licenza; `coach` -> head_coach/sc_coach)
 * 2. Divieto assoluto che lo stesso `signerAccountId` firmi entrambi gli slot
 * 3. Promozione ad `approved` solo in presenza di tutte e due le firme distinte.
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
 * Rileva in modo SSR-safe se l'app e in esecuzione su iOS Safari non standalone
 * (dove le notifiche Web Push non sono disponibili e va attivato il polling in-app).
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
// FIXTURE DETERMINISTICHE & IMPLEMENTAZIONI LOCAL / HTTP
// ============================================================================

function buildSeededNotifications(siloPartition: DataSiloPartition): readonly NotificationItem[] {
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

function buildSeededApprovals(siloPartition: DataSiloPartition): readonly ApprovalRequest[] {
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

function buildChannelsForTier(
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

const SEEDED_CHAT_MESSAGES: Readonly<Record<string, readonly PrivateChatMessage[]>> = Object.freeze({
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

function joinGatewayUrl(baseUrl: string, endpoint: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${cleanBase}${cleanEndpoint}`;
}

async function readHttpErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === 'object' && parsed !== null && 'message' in parsed) {
      const candidate = (parsed as { message?: unknown }).message;
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }
  } catch {
    // Ignora errori JSON
  }
  return fallback;
}

/**
 * Simulazione locale dev conforme ad ADR-01 / ADR-02 per notifiche, doppia firma e chat cifrata.
 */
export class LocalCommunicationsSimulationClient implements CommunicationsClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_LOCAL;

  public getSeededNotifications(siloPartition: DataSiloPartition): readonly NotificationItem[] {
    return buildSeededNotifications(siloPartition);
  }

  public getSeededApprovals(siloPartition: DataSiloPartition): readonly ApprovalRequest[] {
    return buildSeededApprovals(siloPartition);
  }

  public getAvailableChannels(
    tier: TierLevel,
    siloPartition: DataSiloPartition
  ): readonly ChatChannel[] {
    return buildChannelsForTier(tier, siloPartition);
  }

  public getSeededMessages(channelId: string): readonly PrivateChatMessage[] {
    return SEEDED_CHAT_MESSAGES[channelId] ?? [];
  }

  public async signApprovalRequest(
    currentApproval: ApprovalRequest,
    request: DualSignActionRequest
  ): Promise<EngineApiResponse<ApprovalRequest>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const signedAtUtc = new Date().toISOString();
    const seal = await computeAuditSha256Hex(
      JSON.stringify({
        approvalId: currentApproval.id,
        slot: request.slot,
        signerAccountId: request.signerAccountId,
        signerRole: request.signerRole,
        signedAtUtc,
        siloPartition: request.siloPartition,
      })
    );
    const updated = applyDualSignTransition(currentApproval, request, seal, signedAtUtc);
    return {
      data: updated,
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }

  public async sendChatMessage(
    request: SendChatMessageRequest
  ): Promise<EngineApiResponse<PrivateChatMessage>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    assertChatChannelTierAllowed(request.channelType, request.callerTier);

    const cleanBody = request.body.trim();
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

    const sentAtUtc = new Date().toISOString();
    const wormAuditSealSha256 = await computeAuditSha256Hex(
      JSON.stringify({
        channelId: request.channelId,
        senderAccountId: request.senderAccountId,
        sentAtUtc,
        siloPartition: request.siloPartition,
      })
    );

    return {
      data: {
        id: `msg_${generateUuidV4().slice(0, 8)}`,
        channelId: request.channelId,
        senderAccountId: request.senderAccountId,
        senderLabel: request.senderLabel,
        senderRole: request.senderRole,
        body: cleanBody,
        sentAtUtc,
        encryptedAtRest: true,
        wormAuditSealSha256,
      },
      executionSource: this.executionSource,
      latencyMs: computeElapsedLatencyMs(startedAt),
      requestId,
    };
  }
}

/**
 * Implementazione HTTP di produzione verso Cloud Run Gateway per Inbox/Approvazioni/Chat KMS.
 */
export class HttpCommunicationsClient implements CommunicationsClient {
  public readonly executionSource: EngineExecutionSource = EXECUTION_SOURCE_CLOUD;

  private readonly baseUrl: string;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;

  constructor(options: {
    readonly baseUrl: string;
    readonly getAuthToken?: AuthTokenProvider;
    readonly timeoutMs?: number;
    readonly fetchFn?: FetchLike;
  }) {
    this.baseUrl = options.baseUrl;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
    this.fetchFn =
      options.fetchFn ??
      ((input: string, init?: RequestInit) => globalThis.fetch(input, init));
  }

  public getSeededNotifications(siloPartition: DataSiloPartition): readonly NotificationItem[] {
    return buildSeededNotifications(siloPartition);
  }

  public getSeededApprovals(siloPartition: DataSiloPartition): readonly ApprovalRequest[] {
    return buildSeededApprovals(siloPartition);
  }

  public getAvailableChannels(
    tier: TierLevel,
    siloPartition: DataSiloPartition
  ): readonly ChatChannel[] {
    return buildChannelsForTier(tier, siloPartition);
  }

  public getSeededMessages(channelId: string): readonly PrivateChatMessage[] {
    return SEEDED_CHAT_MESSAGES[channelId] ?? [];
  }

  private async postJson<TReq, TRes>(
    endpoint: string,
    siloPartition: DataSiloPartition,
    payload: TReq
  ): Promise<EngineApiResponse<TRes>> {
    const startedAt = nowMs();
    const requestId = generateUuidV4();
    const url = joinGatewayUrl(this.baseUrl, endpoint);

    const headers: Record<string, string> = {
      [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
      [HEADER_ACCEPT]: MIME_APPLICATION_JSON,
      [HEADER_REQUEST_ID]: requestId,
      [HEADER_IDEMPOTENCY_KEY]: generateUuidV4(),
      [HEADER_SILO_PARTITION]: siloPartition,
    };

    if (this.getAuthToken) {
      const token = await this.getAuthToken();
      if (token && token.trim().length > 0) {
        headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${token.trim()}`;
      }
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: HTTP_METHOD_POST,
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const mapped = mapHttpStatusToGatewayError(response.status);
        const serverMessage = await readHttpErrorMessage(response, mapped.defaultMessage);
        throw new ApiGatewayError({
          code: mapped.code,
          status: response.status,
          message: serverMessage,
          retryable: mapped.retryable,
          requestId,
          endpoint,
        });
      }

      const data = (await response.json()) as TRes;
      return {
        data,
        executionSource: this.executionSource,
        latencyMs: computeElapsedLatencyMs(startedAt),
        requestId,
      };
    } catch (error) {
      if (error instanceof ApiGatewayError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiGatewayError({
          code: API_ERROR_CODE_TIMEOUT,
          status: null,
          message: `Timeout richiesta comunicazioni dopo ${this.timeoutMs}ms.`,
          retryable: true,
          requestId,
          endpoint,
        });
      }
      throw new ApiGatewayError({
        code: API_ERROR_CODE_NETWORK,
        status: null,
        message: 'Errore di rete durante la comunicazione con il servizio Inbox/Chat.',
        retryable: true,
        requestId,
        endpoint,
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  public async signApprovalRequest(
    currentApproval: ApprovalRequest,
    request: DualSignActionRequest
  ): Promise<EngineApiResponse<ApprovalRequest>> {
    applyDualSignTransition(
      currentApproval,
      request,
      'precheck',
      new Date().toISOString()
    );
    return this.postJson<DualSignActionRequest, ApprovalRequest>(
      ENDPOINT_APPROVALS_DUAL_SIGN,
      request.siloPartition,
      request
    );
  }

  public async sendChatMessage(
    request: SendChatMessageRequest
  ): Promise<EngineApiResponse<PrivateChatMessage>> {
    assertChatChannelTierAllowed(request.channelType, request.callerTier);
    return this.postJson<SendChatMessageRequest, PrivateChatMessage>(
      ENDPOINT_PRIVATE_CHAT_SEND,
      request.siloPartition,
      request
    );
  }
}

/**
 * Factory deterministica del client Comunicazioni & Approvazioni (TASK-015).
 */
export function createCommunicationsClient(
  options: CommunicationsClientOptions = {}
): CommunicationsClient {
  const env = readApiEnvironment();
  const useCloud =
    options.useCloudBackend !== undefined
      ? options.useCloudBackend === true ||
        (typeof options.useCloudBackend === 'string' &&
          options.useCloudBackend.trim().toLowerCase() === CLOUD_BACKEND_FLAG_ENABLED)
      : env.useCloudBackend;

  const resolvedBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();

  if (useCloud && resolvedBaseUrl.length > 0) {
    return new HttpCommunicationsClient({
      baseUrl: resolvedBaseUrl,
      getAuthToken: options.getAuthToken,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new LocalCommunicationsSimulationClient();
}
