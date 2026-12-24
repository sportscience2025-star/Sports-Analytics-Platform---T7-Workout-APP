/**
 * src/features/nutrition/NutritionalRagChatbot.tsx
 * Assistente nutrizionale del club connesso al canale SSE condiviso (`/api/v1/club/chatbot/stream`).
 * Zero RAG locale: tutte le risposte sono elaborate lato server con `RLS-Before-LLM`.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 e Regola 11.
 */

import React, { useState, useRef, useCallback } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import { useTier } from '../../hooks/useTier';
import {
  ENDPOINT_CLUB_CHATBOT_STREAM,
  parseSseDataStream,
} from '../../services/api/elite-sources-client';
import { readApiEnvironment } from '../../services/api/api-client';
import { generateUuidV4 } from '../../utils/uuid';

const MIN_TOUCH_TARGET_PX = 44;

const QUICK_NUTRITION_QUESTIONS: readonly string[] = Object.freeze([
  'Come modulare i carboidrati tra MD-1 e MD+1?',
  'Quali protocolli seguire se la disponibilità energetica scende sotto 30 kcal/kg FFM?',
  'Come gestire la caffeina nei match serali?',
]);

interface NutritionChatEntry {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

/**
 * Chatbot nutrizionale del club connesso allo stream SSE server-side condiviso.
 */
export const NutritionalRagChatbot: React.FC = () => {
  const { isTier3 } = useTier();
  const [messages, setMessages] = useState<NutritionChatEntry[]>([]);
  const [question, setQuestion] = useState<string>('');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleStop = useCallback((): void => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  }, []);

  const submitQuestion = useCallback(
    async (raw: string): Promise<void> => {
      const clean = raw.trim();
      if (!isTier3 || !clean || isStreaming) return;

      const userId = generateUuidV4();
      const assistantId = generateUuidV4();
      setQuestion('');
      setErrorMessage(null);
      setIsStreaming(true);
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', text: clean },
        { id: assistantId, role: 'assistant', text: '' },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const env = readApiEnvironment();
        if (env.useCloudBackend && typeof globalThis.fetch === 'function') {
          const response = await globalThis.fetch(
            `${env.apiBaseUrl.replace(/\/+$/, '')}${ENDPOINT_CLUB_CHATBOT_STREAM}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'text/event-stream',
              },
              body: JSON.stringify({
                contextType: 'club_nutrition',
                question: clean,
              }),
              signal: controller.signal,
            }
          );

          if (!response.ok || !response.body) {
            throw new Error(`Servizio assistente momentaneamente non disponibile (${response.status}).`);
          }

          await parseSseDataStream(
            response.body,
            (chunk) => {
              if (chunk.type === 'delta' && chunk.text) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, text: `${m.text}${chunk.text}` } : m
                  )
                );
              }
            },
            controller.signal
          );
        } else {
          const fallbackAnswer =
            `In risposta a "${clean}": nella modalità locale di anteprima, modulare i carboidrati in funzione del carico giornaliero del microciclo e verificare sempre eventuali allerte di disponibilità energetica con lo staff sanitario del club.`;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, text: fallbackAnswer } : m))
          );
        }
      } catch (error: unknown) {
        if (!controller.signal.aborted) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Errore nella comunicazione con l’assistente.'
          );
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [isStreaming, isTier3]
  );

  return (
    <FeatureGate
      requiredTier="tier3"
      title="Assistente nutrizionale del club"
      description="Chatbot nutrizionale connesso al patrimonio documentale riservato della società."
    >
      <section
        aria-label="Assistente nutrizionale del club"
        style={{
          background: '#111827',
          border: '1px solid #1f293d',
          borderRadius: '0.75rem',
          padding: '1.1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
          Assistente nutrizionale del club
        </h3>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          {QUICK_NUTRITION_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={isStreaming}
              onClick={() => {
                void submitQuestion(q);
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.35rem 0.75rem',
                borderRadius: '999px',
                border: '1px solid #334155',
                background: '#080c16',
                color: '#cbd5e1',
                fontSize: '0.76rem',
                cursor: isStreaming ? 'not-allowed' : 'pointer',
                textAlign: 'left',
                boxSizing: 'border-box',
              }}
            >
              {q}
            </button>
          ))}
        </div>

        {messages.length > 0 && (
          <div role="log" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '240px', overflowY: 'auto' }}>
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '92%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '0.55rem',
                  background: m.role === 'user' ? 'rgba(99, 102, 241, 0.22)' : '#080c16',
                  border: m.role === 'user' ? '1px solid rgba(99, 102, 241, 0.45)' : '1px solid #1f293d',
                  fontSize: '0.82rem',
                  color: '#e2e8f0',
                  lineHeight: 1.45,
                }}
              >
                {m.text || (isStreaming ? 'Generazione risposta...' : '')}
              </div>
            ))}
          </div>
        )}

        {errorMessage && (
          <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
            {errorMessage}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Fai una domanda su periodizzazione nutrizionale, recupero o idratazione..."
            aria-label="Domanda assistente nutrizionale"
            disabled={isStreaming}
            style={{
              flex: '1 1 220px',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0 0.8rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              background: '#080c16',
              color: '#f1f5f9',
              fontSize: '0.84rem',
              boxSizing: 'border-box',
            }}
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={handleStop}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.95rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(244, 63, 94, 0.5)',
                background: 'rgba(244, 63, 94, 0.16)',
                color: '#fda4af',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Interrompi
            </button>
          ) : (
            <button
              type="submit"
              disabled={!question.trim()}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 1.05rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(99, 102, 241, 0.55)',
                background: 'rgba(99, 102, 241, 0.2)',
                color: '#e0e7ff',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: !question.trim() ? 'not-allowed' : 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Invia
            </button>
          )}
        </form>
      </section>
    </FeatureGate>
  );
};
