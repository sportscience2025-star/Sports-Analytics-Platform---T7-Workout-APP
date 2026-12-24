/**
 * src/features/chatbot/GlobalAiChatbotDrawer.tsx
 * Drawer laterale accessibile (`useModalDialog`, `role="dialog"`, focus trap, `Escape`, `100dvh`)
 * per l'Assistente AI 24/7 riservato allo staff del Piano Club (TASK-042).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useState, useCallback } from 'react';
import { Z_INDEX_MODAL } from '../../components/layout/navigation-config';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  isGlobalChatbotEligible,
  useGlobalChatbot,
} from './useGlobalChatbot';
import type { AppModuleId, TierLevel, UserRole } from '../../types/tier';

export const Z_INDEX_CHATBOT_DRAWER = Z_INDEX_MODAL + 10;
export const DRAWER_HEIGHT_CSS = '100dvh';
const DRAWER_MAX_WIDTH_PX = 420;
const MIN_TOUCH_HEIGHT_PX = 44;
const DRAWER_BG = '#151921';
const SUBTLE_SURFACE = '#1E2430';
const BORDER_COLOR = 'rgba(255, 255, 255, 0.12)';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_DANGER = '#F04438';

const QUICK_PROMPTS: readonly string[] = Object.freeze([
  'Riassumi i segnali di carico della settimana corrente.',
  'Quali accorgimenti adottare tra una gara e la successiva?',
  'Verifica le linee guida di recupero muscolare disponibili.',
]);

export interface GlobalAiChatbotDrawerProps {
  /** Stato apertura del drawer. */
  readonly isOpen: boolean;
  /** Piano di abbonamento attivo. */
  readonly tier: TierLevel;
  /** Ruolo RBAC attivo. */
  readonly role: UserRole;
  /** Modulo applicativo corrente. */
  readonly activeModule: AppModuleId;
  /** Riferimento opzionale all'atleta selezionato (solo identificativo per risoluzione server-side). */
  readonly selectedAthleteId?: string;
  /** Callback chiusura drawer. */
  readonly onClose: () => void;
}

/**
 * Renderizza il drawer conversazionale accessibile con altezza `100dvh` per tastiera virtuale iOS.
 */
export const GlobalAiChatbotDrawer: React.FC<GlobalAiChatbotDrawerProps> = ({
  isOpen,
  tier,
  role,
  activeModule,
  selectedAthleteId,
  onClose,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({ isOpen, onClose });
  const [draft, setDraft] = useState<string>('');
  const {
    messages,
    isStreaming,
    errorMessage,
    sendMessage,
    stopStreaming,
    clearHistory,
  } = useGlobalChatbot({
    tier,
    role,
    activeModule,
    selectedAthleteId,
  });

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      if (!draft.trim() || isStreaming) {
        return;
      }
      const next = draft;
      setDraft('');
      void sendMessage(next);
    },
    [draft, isStreaming, sendMessage]
  );

  if (!isOpen || !isGlobalChatbotEligible(tier, role)) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX_CHATBOT_DRAWER,
        backgroundColor: 'rgba(9, 11, 14, 0.72)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        style={{
          width: '100%',
          maxWidth: `${DRAWER_MAX_WIDTH_PX}px`,
          height: DRAWER_HEIGHT_CSS,
          maxHeight: DRAWER_HEIGHT_CSS,
          backgroundColor: DRAWER_BG,
          borderLeft: `1px solid ${BORDER_COLOR}`,
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
        }}
      >
        <header
          style={{
            padding: '1rem',
            borderBottom: `1px solid ${BORDER_COLOR}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '0.75rem',
          }}
        >
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.125rem', fontWeight: 700, color: TEXT_PRIMARY }}>
              Assistente AI 24/7
            </h2>
            <p id={descriptionId} style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: TEXT_SECONDARY }}>
              Risposte filtrate lato server in base al tuo ruolo professionale.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.375rem' }}>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearHistory}
                style={{
                  minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                  padding: '0 0.75rem',
                  borderRadius: '10px',
                  border: `1px solid ${BORDER_COLOR}`,
                  backgroundColor: SUBTLE_SURFACE,
                  color: TEXT_SECONDARY,
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Pulisci
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Assistente AI"
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                minWidth: `${MIN_TOUCH_HEIGHT_PX}px`,
                padding: '0 0.75rem',
                borderRadius: '10px',
                border: `1px solid ${BORDER_COLOR}`,
                backgroundColor: SUBTLE_SURFACE,
                color: TEXT_PRIMARY,
                fontSize: '0.8125rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Chiudi
            </button>
          </div>
        </header>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          {messages.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: TEXT_SECONDARY }}>
                Chiedi un supporto operativo rapido o scegli una domanda suggerita:
              </p>
              {QUICK_PROMPTS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    void sendMessage(suggestion);
                  }}
                  style={{
                    minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                    padding: '0.625rem 0.875rem',
                    borderRadius: '10px',
                    border: `1px solid ${BORDER_COLOR}`,
                    backgroundColor: SUBTLE_SURFACE,
                    color: TEXT_PRIMARY,
                    fontSize: '0.8125rem',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  style={{
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: '88%',
                    padding: '0.75rem 0.875rem',
                    borderRadius: '12px',
                    border: `1px solid ${isUser ? COLOR_ACCENT : BORDER_COLOR}`,
                    backgroundColor: isUser ? 'rgba(94, 106, 210, 0.22)' : SUBTLE_SURFACE,
                    color: TEXT_PRIMARY,
                    fontSize: '0.875rem',
                    lineHeight: 1.45,
                  }}
                >
                  {msg.text || (isStreaming && !isUser ? 'Elaborazione in corso...' : '')}
                </div>
              );
            })
          )}

          {errorMessage && (
            <div
              role="alert"
              style={{
                padding: '0.625rem 0.875rem',
                borderRadius: '10px',
                border: `1px solid ${COLOR_DANGER}`,
                backgroundColor: 'rgba(240, 68, 56, 0.14)',
                color: TEXT_PRIMARY,
                fontSize: '0.8125rem',
              }}
            >
              {errorMessage}
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          style={{
            padding: '0.875rem 1rem calc(0.875rem + env(safe-area-inset-bottom, 0px))',
            borderTop: `1px solid ${BORDER_COLOR}`,
            display: 'flex',
            gap: '0.5rem',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Scrivi la tua domanda..."
            aria-label="Scrivi un messaggio per l’Assistente AI"
            style={{
              flex: 1,
              minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              border: `1px solid ${BORDER_COLOR}`,
              backgroundColor: SUBTLE_SURFACE,
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
            }}
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                padding: '0 0.875rem',
                borderRadius: '10px',
                border: `1px solid ${COLOR_DANGER}`,
                backgroundColor: 'rgba(240, 68, 56, 0.18)',
                color: TEXT_PRIMARY,
                fontSize: '0.8125rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Interrompi
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                padding: '0 1rem',
                borderRadius: '10px',
                border: `1px solid ${COLOR_ACCENT}`,
                backgroundColor: 'rgba(94, 106, 210, 0.28)',
                color: TEXT_PRIMARY,
                fontSize: '0.8125rem',
                fontWeight: 600,
                cursor: draft.trim() ? 'pointer' : 'not-allowed',
                opacity: draft.trim() ? 1 : 0.55,
              }}
            >
              Invia
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
