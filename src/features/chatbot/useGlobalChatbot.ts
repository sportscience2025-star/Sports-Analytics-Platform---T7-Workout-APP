/**
 * src/features/chatbot/useGlobalChatbot.ts
 * Hook conversazionale unificato per il Chatbot AI 24/7 riservato al Piano Club (TASK-042).
 * Condiviso sullo stream SSE server-side (`/api/v1/club/chatbot/stream`) con `RLS-Before-LLM`:
 * nessun contesto clinico o nota EMR viene mai assemblata nel client.
 *
 * Conforme a ADR-01 (Thin Client), ADR-02 (Silo 2 KMS), GDPR Art. 9,
 * Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import { useState, useRef, useCallback } from 'react';
import { readApiEnvironment } from '../../services/api/api-client';
import {
  ENDPOINT_CLUB_CHATBOT_STREAM,
  MIME_TEXT_EVENT_STREAM,
  parseSseDataStream,
} from '../../services/api/elite-sources-client';
import {
  TIER_LEVEL_ELITE,
  type AppModuleId,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { generateUuidV4 } from '../../utils/uuid';

export const CHATBOT_ALLOWED_TIER: TierLevel = TIER_LEVEL_ELITE;
export const CHATBOT_BLOCKED_ROLES: readonly UserRole[] = Object.freeze([
  'athlete',
  'researcher',
]);

export const ERR_CHATBOT_TIER3_ONLY = 'ERR_CHATBOT_TIER3_ONLY';
export const ERR_CHATBOT_ROLE_FORBIDDEN = 'ERR_CHATBOT_ROLE_FORBIDDEN';
export const ERR_CHATBOT_CLIENT_CONTEXT_FORBIDDEN = 'ERR_CHATBOT_CLIENT_CONTEXT_FORBIDDEN';

export const CLIENT_CLINICAL_INJECTION_KEYS: readonly string[] = Object.freeze([
  'clinicalNotes',
  'medicalRecord',
  'emrPayload',
  'systemPromptOverride',
  'rawDiagnosis',
]);

export interface GlobalChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly timestampIso: string;
}

export interface ServerScopedChatRequest {
  readonly prompt: string;
  readonly activeModule: AppModuleId;
  readonly targetAthleteId?: string;
  readonly rlsPolicy: 'RLS_BEFORE_LLM';
  readonly contextType: 'global_club_assistant';
}

/**
 * Verifica in modo puro se la coppia `(tier, role)` è abilitata al Chatbot AI globale 24/7.
 * Consente l'accesso esclusivamente allo staff di club sul piano Enterprise.
 * @param tier Livello di abbonamento attivo
 * @param role Ruolo RBAC attivo
 * @returns `true` solo per Piano Club e ruoli staff abilitati (esclusi atleta e ricercatore)
 */
export function isGlobalChatbotEligible(tier: TierLevel, role: UserRole): boolean {
  if (tier !== CHATBOT_ALLOWED_TIER) {
    return false;
  }
  return !CHATBOT_BLOCKED_ROLES.includes(role);
}

/**
 * Verifica che un payload in uscita verso il server non contenga tentativi di
 * iniezione di dati clinici o prompt di sistema costruiti nel client.
 * @param payload Oggetto JSON candidato all'invio
 */
export function assertNoClientClinicalPromptInjection(payload: Record<string, unknown>): void {
  for (const key of CLIENT_CLINICAL_INJECTION_KEYS) {
    if (key in payload) {
      throw new Error(
        `${ERR_CHATBOT_CLIENT_CONTEXT_FORBIDDEN}: il contesto clinico (${key}) deve essere assemblato esclusivamente lato server.`
      );
    }
  }
}

/**
 * Costruisce il payload minimalista `RLS-Before-LLM` da inviare allo stream SSE del server.
 * Non include mai referti clinici, note EMR o istruzioni di sistema lato client.
 * @param params Testo richiesta, modulo attivo ed eventuale riferimento atleta
 * @returns Richiesta tipizzata conforme a `RLS-Before-LLM`
 */
export function buildServerScopedChatRequest(params: {
  readonly prompt: string;
  readonly activeModule: AppModuleId;
  readonly selectedAthleteId?: string;
}): ServerScopedChatRequest {
  const payload: ServerScopedChatRequest = {
    prompt: params.prompt.trim(),
    activeModule: params.activeModule,
    targetAthleteId: params.selectedAthleteId,
    rlsPolicy: 'RLS_BEFORE_LLM',
    contextType: 'global_club_assistant',
  };
  assertNoClientClinicalPromptInjection(payload as unknown as Record<string, unknown>);
  return payload;
}

export interface UseGlobalChatbotOptions {
  /** Piano di abbonamento attivo. */
  readonly tier: TierLevel;
  /** Ruolo RBAC attivo. */
  readonly role: UserRole;
  /** Modulo applicativo attivo al momento dell'invio. */
  readonly activeModule: AppModuleId;
  /** Riferimento opzionale all'atleta selezionato (solo ID per risoluzione server-side). */
  readonly selectedAthleteId?: string;
}

export interface UseGlobalChatbotReturn {
  readonly messages: readonly GlobalChatMessage[];
  readonly isStreaming: boolean;
  readonly errorMessage: string | null;
  readonly isEligible: boolean;
  readonly sendMessage: (rawText: string) => Promise<void>;
  readonly stopStreaming: () => void;
  readonly clearHistory: () => void;
}

/**
 * Costruisce la risposta locale simulata quando il backend cloud non è attivo in sviluppo.
 */
function buildLocalAssistantReply(prompt: string, activeModule: AppModuleId): string {
  return (
    `Richiesta ricevuta per il modulo "${activeModule}": "${prompt}". ` +
    'In ambiente connesso il contesto viene filtrato automaticamente lato server secondo il tuo ruolo ' +
    'prima della generazione della risposta, tutelando sempre la riservatezza dei dati sanitari.'
  );
}

/**
 * Hook React che gestisce la conversazione con il Chatbot AI 24/7 del club via SSE server-side.
 */
export function useGlobalChatbot(options: UseGlobalChatbotOptions): UseGlobalChatbotReturn {
  const { tier, role, activeModule, selectedAthleteId } = options;
  const isEligible = isGlobalChatbotEligible(tier, role);

  const [messages, setMessages] = useState<readonly GlobalChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stopStreaming = useCallback((): void => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  }, []);

  const clearHistory = useCallback((): void => {
    stopStreaming();
    setMessages([]);
    setErrorMessage(null);
  }, [stopStreaming]);

  const sendMessage = useCallback(
    async (rawText: string): Promise<void> => {
      const clean = rawText.trim();
      if (!isEligible || !clean || isStreaming) {
        return;
      }

      const requestPayload = buildServerScopedChatRequest({
        prompt: clean,
        activeModule,
        selectedAthleteId,
      });

      const userMsg: GlobalChatMessage = {
        id: generateUuidV4(),
        role: 'user',
        text: clean,
        timestampIso: new Date().toISOString(),
      };
      const assistantId = generateUuidV4();
      const assistantPlaceholder: GlobalChatMessage = {
        id: assistantId,
        role: 'assistant',
        text: '',
        timestampIso: new Date().toISOString(),
      };

      setErrorMessage(null);
      setIsStreaming(true);
      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);

      const env = readApiEnvironment();
      if (!env.useCloudBackend || typeof globalThis.fetch !== 'function') {
        const localReply = buildLocalAssistantReply(clean, activeModule);
        setMessages((prev) =>
          prev.map((msg) => (msg.id === assistantId ? { ...msg, text: localReply } : msg))
        );
        setIsStreaming(false);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const base = env.apiBaseUrl.trim().replace(/\/+$/, '');
        const response = await globalThis.fetch(`${base}${ENDPOINT_CLUB_CHATBOT_STREAM}`, {
          method: 'POST',
          headers: {
            Accept: MIME_TEXT_EVENT_STREAM,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestPayload),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const fallbackText = buildLocalAssistantReply(clean, activeModule);
          setMessages((prev) =>
            prev.map((msg) => (msg.id === assistantId ? { ...msg, text: fallbackText } : msg))
          );
          return;
        }

        let accumulated = '';
        await parseSseDataStream(
          response.body,
          (chunk) => {
            if (chunk.type === 'delta') {
              accumulated += chunk.text;
              setMessages((prev) =>
                prev.map((msg) => (msg.id === assistantId ? { ...msg, text: accumulated } : msg))
              );
            }
          },
          controller.signal
        );
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Connessione temporaneamente non disponibile con l’assistente.'
          );
          setMessages((prev) => prev.filter((msg) => msg.id !== assistantId || msg.text.length > 0));
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [activeModule, isEligible, isStreaming, selectedAthleteId]
  );

  return {
    messages,
    isStreaming,
    errorMessage,
    isEligible,
    sendMessage,
    stopStreaming,
    clearHistory,
  };
}
