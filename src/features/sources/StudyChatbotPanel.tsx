/**
 * src/features/sources/StudyChatbotPanel.tsx
 * Pannello AI Studio e Chatbot documentale contestuale per il Piano Club (100% lato server).
 * - Sezione AI Studio: sintesi esecutiva, versione semplificata per atleta e traduzione tecnica multilingua.
 * - Sezione Chatbot documentale: domande contestuali via stream SSE condiviso con annullamento immediato.
 *
 * Conforme a:
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 11: Italiano corretto con accenti, zero ID tecnici o gergo interno in UI.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import type { ScientificSourceRecord } from '../../types/sources';
import { FeatureGate } from '../../components/common/FeatureGate';
import { useTier } from '../../hooks/useTier';
import { generateUuidV4 } from '../../utils/uuid';
import {
  eliteSourcesClient,
  type AiStudioLanguage,
  type AiStudioMode,
  type AiStudioResponse,
  type EliteSourcesClient,
  type StudyChatCitation,
} from '../../services/api/elite-sources-client';

const MIN_TOUCH_TARGET_PX = 44;
const DEFAULT_CLUB_TENANT_ID = 'active_club';

interface ChatMessageEntry {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly citations: readonly StudyChatCitation[];
  readonly isStreaming?: boolean;
}

const LANGUAGE_OPTIONS: ReadonlyArray<{ readonly value: AiStudioLanguage; readonly label: string }> =
  Object.freeze([
    { value: 'it', label: 'Italiano' },
    { value: 'en', label: 'Inglese' },
    { value: 'es', label: 'Spagnolo' },
    { value: 'fr', label: 'Francese' },
    { value: 'de', label: 'Tedesco' },
  ]);

const QUICK_QUESTIONS: readonly string[] = Object.freeze([
  'Qual è il protocollo operativo principale?',
  'Quali sono i limiti metodologici dello studio?',
  'Come applicarlo nella programmazione settimanale?',
]);

export interface StudyChatbotPanelProps {
  /** Studio scientifico attivo su cui operare con AI Studio e chatbot. */
  readonly source: ScientificSourceRecord;
  /** Client opzionale iniettabile per collaudi unitari. */
  readonly client?: EliteSourcesClient;
  /** Note personali opzionali dell'Area Studio per arricchire il contesto. */
  readonly studyNotesContext?: string;
  /** Callback opzionale di upgrade dal fallback per piani inferiori. */
  readonly onUpgradeClick?: () => void;
}

/**
 * Pannello integrato di AI Studio e Chatbot documentale SSE protetto da `FeatureGate` (Piano Club).
 *
 * @param props - Studio selezionato, contesto note opzionale e callback di upgrade
 * @returns Pannello interattivo oppure invito al Piano Club
 */
export const StudyChatbotPanel: React.FC<StudyChatbotPanelProps> = ({
  source,
  client = eliteSourcesClient,
  studyNotesContext,
  onUpgradeClick,
}) => {
  const { tier, dataSilo, isTier3 } = useTier();
  const [selectedLanguage, setSelectedLanguage] = useState<AiStudioLanguage>('it');
  const [aiResult, setAiResult] = useState<AiStudioResponse | null>(null);
  const [aiLoadingMode, setAiLoadingMode] = useState<AiStudioMode | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);

  const [messages, setMessages] = useState<ChatMessageEntry[]>([]);
  const [questionInput, setQuestionInput] = useState<string>('');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setAiResult(null);
    setAiError(null);
    setMessages([]);
    setChatError(null);
    setQuestionInput('');
    return () => {
      streamAbortRef.current?.abort();
    };
  }, [source.id]);

  const handleAiStudioAction = useCallback(
    async (mode: AiStudioMode): Promise<void> => {
      if (!isTier3 || aiLoadingMode !== null) {
        return;
      }
      setAiLoadingMode(mode);
      setAiError(null);
      setCopiedNotice(false);

      try {
        const response = await client.requestAiStudioAction({
          tier,
          siloPartition: dataSilo,
          clubId: DEFAULT_CLUB_TENANT_ID,
          paperId: source.id,
          source,
          mode,
          targetLanguage: selectedLanguage,
        });
        setAiResult(response.data);
      } catch (error: unknown) {
        const message =
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : 'Elaborazione non disponibile al momento.';
        setAiError(message);
      } finally {
        setAiLoadingMode(null);
      }
    },
    [aiLoadingMode, client, dataSilo, isTier3, selectedLanguage, source, tier]
  );

  const handleCopyAiResult = useCallback(async (): Promise<void> => {
    if (!aiResult || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    const textToCopy = [
      aiResult.heading,
      aiResult.content,
      ...aiResult.keyPoints.map((pt) => `- ${pt}`),
      `Fonte: ${aiResult.sourceCitation}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedNotice(true);
    } catch {
      setCopiedNotice(false);
    }
  }, [aiResult]);

  const handleStopStream = useCallback((): void => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((msg) => (msg.isStreaming ? { ...msg, isStreaming: false } : msg))
    );
  }, []);

  const submitQuestion = useCallback(
    async (rawQuestion: string): Promise<void> => {
      const question = rawQuestion.trim();
      if (!isTier3 || !question || isStreaming) {
        return;
      }

      const userMessageId = generateUuidV4();
      const assistantMessageId = generateUuidV4();
      const history = messages.map((msg) => ({ role: msg.role, content: msg.content }));

      setChatError(null);
      setQuestionInput('');
      setIsStreaming(true);
      setMessages((prev) => [
        ...prev,
        { id: userMessageId, role: 'user', content: question, citations: [] },
        { id: assistantMessageId, role: 'assistant', content: '', citations: [], isStreaming: true },
      ]);

      const controller = new AbortController();
      streamAbortRef.current = controller;

      try {
        await client.streamStudyChat(
          {
            tier,
            siloPartition: dataSilo,
            clubId: DEFAULT_CLUB_TENANT_ID,
            paperId: source.id,
            source,
            question,
            conversationHistory: history,
            studyNotesContext,
          },
          (chunk) => {
            if (chunk.type === 'delta' && chunk.text) {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === assistantMessageId
                    ? { ...msg, content: `${msg.content}${chunk.text}` }
                    : msg
                )
              );
            } else if (chunk.type === 'citation' && chunk.citation) {
              const citation = chunk.citation;
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === assistantMessageId
                    ? { ...msg, citations: [...msg.citations, citation] }
                    : msg
                )
              );
            } else if (chunk.type === 'error' && chunk.errorMessage) {
              setChatError(chunk.errorMessage);
            }
          },
          controller.signal
        );
      } catch (error: unknown) {
        if (!controller.signal.aborted) {
          const message =
            error instanceof Error && error.message.trim().length > 0
              ? error.message
              : 'Impossibile completare la risposta sullo studio.';
          setChatError(message);
        }
      } finally {
        if (streamAbortRef.current === controller) {
          streamAbortRef.current = null;
        }
        setIsStreaming(false);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId ? { ...msg, isStreaming: false } : msg
          )
        );
      }
    },
    [client, dataSilo, isStreaming, isTier3, messages, source, studyNotesContext, tier]
  );

  const handleFormSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      void submitQuestion(questionInput);
    },
    [questionInput, submitQuestion]
  );

  return (
    <FeatureGate
      requiredTier="tier3"
      title="AI Studio & Chatbot documentale"
      description="Ottieni sintesi esecutive, versioni semplificate per l'atleta, traduzioni tecniche e interroga direttamente lo studio scientifico."
      onUpgradeClick={onUpgradeClick}
      fallback={
        <section
          role="region"
          aria-label="Strumenti AI disponibili nel Piano Club"
          style={{
            background: 'rgba(99, 102, 241, 0.08)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            borderRadius: '0.65rem',
            padding: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ flex: '1 1 240px' }}>
            <strong style={{ fontSize: '0.85rem', color: '#c7d2fe', display: 'block' }}>
              AI Studio & Chatbot sullo studio (Piano Club)
            </strong>
            <span style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
              Passa al Piano Club per generare sintesi istantanee, traduzioni tecniche e interrogare ogni pubblicazione con citazioni puntuali.
            </span>
          </div>
          {onUpgradeClick && (
            <button
              type="button"
              onClick={onUpgradeClick}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.95rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(99, 102, 241, 0.5)',
                background: 'rgba(99, 102, 241, 0.2)',
                color: '#e0e7ff',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Scopri Piano Club
            </button>
          )}
        </section>
      }
    >
      <section
        aria-label="AI Studio e assistente documentale"
        style={{
          background: '#080c16',
          border: '1px solid #1f293d',
          borderRadius: '0.65rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        {/* Sezione 1: Azioni rapide AI Studio */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 700, color: '#e2e8f0' }}>
              Elaborazioni AI dello studio
            </h4>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.76rem', color: '#94a3b8' }}>
              <span>Lingua traduzione</span>
              <select
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value as AiStudioLanguage)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: '#111827',
                  border: '1px solid #334155',
                  color: '#f1f5f9',
                  borderRadius: '0.4rem',
                  padding: '0 0.65rem',
                  fontSize: '0.8rem',
                  boxSizing: 'border-box',
                }}
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {(
              [
                { mode: 'executive_summary', label: 'Sintesi esecutiva' },
                { mode: 'athlete_simplified', label: 'Versione per atleta' },
                { mode: 'technical_translation', label: 'Traduzione tecnica' },
              ] as const
            ).map((action) => (
              <button
                key={action.mode}
                type="button"
                disabled={aiLoadingMode !== null}
                onClick={() => {
                  void handleAiStudioAction(action.mode);
                }}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.9rem',
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(56, 189, 248, 0.42)',
                  background:
                    aiLoadingMode === action.mode
                      ? 'rgba(56, 189, 248, 0.25)'
                      : 'rgba(56, 189, 248, 0.12)',
                  color: '#e0f2fe',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: aiLoadingMode !== null ? 'wait' : 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                {aiLoadingMode === action.mode ? 'Elaborazione...' : action.label}
              </button>
            ))}
          </div>

          {aiError && (
            <div role="alert" style={{ fontSize: '0.8rem', color: '#fda4af' }}>
              {aiError}
            </div>
          )}

          {aiResult && (
            <article
              aria-live="polite"
              style={{
                background: '#111827',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: '0.55rem',
                padding: '0.9rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <strong style={{ fontSize: '0.86rem', color: '#38bdf8' }}>{aiResult.heading}</strong>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyAiResult();
                    }}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.35rem 0.75rem',
                      borderRadius: '0.4rem',
                      border: '1px solid #334155',
                      background: '#1e293b',
                      color: '#cbd5e1',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      boxSizing: 'border-box',
                    }}
                  >
                    {copiedNotice ? 'Copiato' : 'Copia'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiResult(null)}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.35rem 0.75rem',
                      borderRadius: '0.4rem',
                      border: '1px solid #334155',
                      background: 'transparent',
                      color: '#94a3b8',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      boxSizing: 'border-box',
                    }}
                  >
                    Chiudi
                  </button>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: '0.83rem', color: '#e2e8f0', lineHeight: 1.55 }}>
                {aiResult.content}
              </p>
              {aiResult.keyPoints.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.8rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                  {aiResult.keyPoints.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', fontStyle: 'italic' }}>
                Fonte: {aiResult.sourceCitation}
              </div>
            </article>
          )}
        </div>

        {/* Sezione 2: Chatbot documentale contestuale */}
        <div
          style={{
            borderTop: '1px solid #1f293d',
            paddingTop: '0.9rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <h4 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 700, color: '#e2e8f0' }}>
            Domande dirette sullo studio
          </h4>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {QUICK_QUESTIONS.map((q) => (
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
                  background: '#111827',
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
            <div
              role="log"
              aria-live="polite"
              style={{
                maxHeight: '260px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
                paddingRight: '0.25rem',
              }}
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '92%',
                    background:
                      msg.role === 'user' ? 'rgba(99, 102, 241, 0.22)' : '#111827',
                    border:
                      msg.role === 'user'
                        ? '1px solid rgba(99, 102, 241, 0.4)'
                        : '1px solid #1f293d',
                    borderRadius: '0.55rem',
                    padding: '0.65rem 0.85rem',
                    fontSize: '0.82rem',
                    color: '#e2e8f0',
                    lineHeight: 1.5,
                  }}
                >
                  <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {msg.content || (msg.isStreaming ? 'Generazione risposta in corso...' : '')}
                  </div>
                  {msg.citations.length > 0 && (
                    <div
                      style={{
                        marginTop: '0.45rem',
                        paddingTop: '0.4rem',
                        borderTop: '1px solid rgba(148, 163, 184, 0.2)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                      }}
                    >
                      {msg.citations.map((cit, index) => (
                        <span key={`${msg.id}-cit-${index}`} style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                          <strong style={{ color: '#38bdf8' }}>{cit.section}:</strong> {cit.excerpt}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {chatError && (
            <div role="alert" style={{ fontSize: '0.8rem', color: '#fda4af' }}>
              {chatError}
            </div>
          )}

          <form
            onSubmit={handleFormSubmit}
            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}
          >
            <input
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              placeholder="Fai una domanda specifica su metodi, risultati o carichi..."
              aria-label="Domanda sullo studio scientifico"
              disabled={isStreaming}
              style={{
                flex: '1 1 220px',
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.85rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                background: '#111827',
                color: '#f1f5f9',
                fontSize: '0.84rem',
                boxSizing: 'border-box',
              }}
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopStream}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.5rem 0.95rem',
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
                Interrompi generazione
              </button>
            ) : (
              <button
                type="submit"
                disabled={questionInput.trim().length === 0}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.5rem 1.05rem',
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(99, 102, 241, 0.55)',
                  background: 'rgba(99, 102, 241, 0.22)',
                  color: '#e0e7ff',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: questionInput.trim().length === 0 ? 'not-allowed' : 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                Invia domanda
              </button>
            )}
          </form>
        </div>
      </section>
    </FeatureGate>
  );
};
