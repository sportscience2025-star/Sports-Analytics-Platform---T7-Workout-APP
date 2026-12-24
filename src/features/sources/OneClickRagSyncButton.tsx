/**
 * src/features/sources/OneClickRagSyncButton.tsx
 * Pulsante di sincronizzazione 1-Click verso il RAG del club (Bunker cifrato).
 * Supporta stato offline con accodamento trasparente e verifica i permessi di ruolo dello staff.
 *
 * Conforme a:
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 11: Italiano corretto con accenti, nessun ID tecnico o termine interno esposto.
 */

import React, { useState, useCallback } from 'react';
import type { ScientificSourceRecord } from '../../types/sources';
import { useTier } from '../../hooks/useTier';
import {
  canRoleSyncClubRag,
  eliteSourcesClient,
  type ClubRagSyncResponse,
  type EliteSourcesClient,
} from '../../services/api/elite-sources-client';

type SyncUiStatus = 'idle' | 'syncing' | 'synced' | 'queued_offline' | 'error';

const MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_CLUB_TENANT_ID = 'active_club';
const DEFAULT_USER_ID = 'active_staff_member';

const STATUS_MESSAGES: Readonly<Record<SyncUiStatus, string>> = Object.freeze({
  idle: 'Invia al RAG del team',
  syncing: 'Sincronizzazione in corso...',
  synced: 'Integrato nel RAG del team',
  queued_offline: 'In coda per la sincronizzazione',
  error: 'Riprova sincronizzazione',
});

export interface OneClickRagSyncButtonProps {
  /** Studio scientifico da indicizzare nel RAG del club. */
  readonly source: ScientificSourceRecord;
  /** Se includere eventuali appunti personali salvati nell'area studio. */
  readonly includePersonalNotes?: boolean;
  /** Se includere la mappa concettuale vettoriale. */
  readonly includeConceptMap?: boolean;
  /** Variante compatta per card del bollettino settimanale. */
  readonly compact?: boolean;
  /** Client opzionale iniettabile per collaudi unitari. */
  readonly client?: EliteSourcesClient;
  /** Callback opzionale eseguita al completamento o accodamento. */
  readonly onSynced?: (response: ClubRagSyncResponse) => void;
}

/**
 * Esegue la sincronizzazione 1-Click di uno studio scientifico nel patrimonio RAG della squadra.
 *
 * @param props - Studio target, opzioni note/mappa e callback di conferma
 * @returns Controllo accessibile con feedback di stato oppure `null` fuori dal Piano Club
 */
export const OneClickRagSyncButton: React.FC<OneClickRagSyncButtonProps> = ({
  source,
  includePersonalNotes = false,
  includeConceptMap = false,
  compact = false,
  client = eliteSourcesClient,
  onSynced,
}) => {
  const { tier, role, dataSilo, isTier3 } = useTier();
  const [status, setStatus] = useState<SyncUiStatus>('idle');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const isRoleAllowed = canRoleSyncClubRag(role);

  const handleSyncClick = useCallback(async (): Promise<void> => {
    if (!isTier3 || !isRoleAllowed || status === 'syncing') {
      return;
    }
    setStatus('syncing');
    setFeedbackMessage(null);

    try {
      const response = await client.syncSourceToClubRag({
        tier,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_TENANT_ID,
        userId: DEFAULT_USER_ID,
        authorizedByRole: role,
        paperId: source.id,
        sourceTitle: source.title,
        includePersonalNotes,
        includeConceptMap,
      });

      const nextStatus: SyncUiStatus =
        response.data.status === 'queued_offline' ? 'queued_offline' : 'synced';
      setStatus(nextStatus);
      setFeedbackMessage(response.data.message);
      onSynced?.(response.data);
    } catch (error: unknown) {
      setStatus('error');
      const safeMessage =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'Impossibile completare la sincronizzazione in questo momento.';
      setFeedbackMessage(safeMessage);
    }
  }, [
    client,
    includeConceptMap,
    includePersonalNotes,
    isRoleAllowed,
    isTier3,
    onSynced,
    role,
    dataSilo,
    source.id,
    source.title,
    status,
    tier,
  ]);

  if (!isTier3) {
    return null;
  }

  const isDisabled = !isRoleAllowed || status === 'syncing';
  const paletteByStatus: Readonly<Record<SyncUiStatus, { bg: string; border: string; color: string }>> = {
    idle: {
      bg: 'rgba(99, 102, 241, 0.2)',
      border: 'rgba(99, 102, 241, 0.55)',
      color: '#e0e7ff',
    },
    syncing: {
      bg: 'rgba(56, 189, 248, 0.14)',
      border: 'rgba(56, 189, 248, 0.45)',
      color: '#7dd3fc',
    },
    synced: {
      bg: 'rgba(16, 185, 129, 0.18)',
      border: 'rgba(16, 185, 129, 0.5)',
      color: '#6ee7b7',
    },
    queued_offline: {
      bg: 'rgba(245, 158, 11, 0.16)',
      border: 'rgba(245, 158, 11, 0.48)',
      color: '#fcd34d',
    },
    error: {
      bg: 'rgba(244, 63, 94, 0.16)',
      border: 'rgba(244, 63, 94, 0.5)',
      color: '#fda4af',
    },
  };

  const palette = isRoleAllowed
    ? paletteByStatus[status]
    : {
        bg: 'rgba(100, 116, 139, 0.16)',
        border: 'rgba(100, 116, 139, 0.35)',
        color: '#94a3b8',
      };

  const buttonTitle = !isRoleAllowed
    ? 'Permesso riservato ai profili staff tecnico, clinico o ricerca'
    : feedbackMessage ?? 'Integra questo studio nella base documentale condivisa della squadra';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: compact ? 'flex-start' : 'stretch' }}>
      <button
        type="button"
        onClick={() => {
          void handleSyncClick();
        }}
        disabled={isDisabled}
        title={buttonTitle}
        aria-busy={status === 'syncing'}
        style={{
          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
          padding: compact ? '0.45rem 0.85rem' : '0.55rem 1.05rem',
          borderRadius: '0.5rem',
          border: `1px solid ${palette.border}`,
          background: palette.bg,
          color: palette.color,
          fontSize: compact ? '0.78rem' : '0.84rem',
          fontWeight: 700,
          cursor: isDisabled ? 'not-allowed' : 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.45rem',
          boxSizing: 'border-box',
          whiteSpace: 'nowrap',
        }}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {status === 'synced' ? (
            <polyline points="20 6 9 17 4 12" />
          ) : (
            <>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </>
          )}
        </svg>
        <span>{isRoleAllowed ? STATUS_MESSAGES[status] : 'Richiesto ruolo staff'}</span>
      </button>

      {!compact && feedbackMessage && (
        <span
          role={status === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          style={{
            fontSize: '0.76rem',
            lineHeight: 1.4,
            color:
              status === 'error'
                ? '#fda4af'
                : status === 'queued_offline'
                  ? '#fcd34d'
                  : '#6ee7b7',
          }}
        >
          {feedbackMessage}
        </span>
      )}
    </div>
  );
};
