/**
 * src/services/api/communications/constants.ts
 *
 * Scopo:
 * Costanti di endpoint REST, codici errore, intervallo polling fallback iOS, etichetta cifratura
 * e ruoli abilitati alla firma tecnica lato Coach per TASK-015 (Comunicazioni & Approvazioni).
 *
 * Usato da:
 * - `src/services/api/communications/types.ts`
 * - `src/services/api/communications/mockAndGuards.ts`
 * - `src/services/api/communications-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE).
 */

import type { UserRole } from '../../../types/tier';
import { API_BASE_PATH } from '../contracts';

// ============================================================================
// ENDPOINT REST, CODICI ERRORE, POLLING iOS & RUOLI FIRMA (REGOLA 02)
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

export const IOS_UA_REGEX = /iPad|iPhone|iPod/i;
export const MESSAGE_ID_PREFIX = 'msg_';
export const MESSAGE_ID_SLICE = 8;
export const COMMUNICATIONS_NETWORK_ERROR_MESSAGE =
  'Errore di rete durante la comunicazione con il servizio Inbox/Chat.';
