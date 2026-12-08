/**
 * src/features/catalog/AiCoachRationaleCard.tsx
 * Modulo note tecniche manuali del Coach Pro + AI Coach 70% server-side
 * ancorato deterministicamente ai metadati dei 322 paper (NO RAG vettoriale in Tier 2)
 * con pannello comparativo Diff per revisione ed approvazione umana.
 *
 * Conforme a Regola 01 (zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e ADR-01.
 */

import React, { useState } from 'react';
import {
  proVideoClient,
  type AiCoachRationaleResponse,
  isApiGatewayError,
} from '../../services/api';
import { TIER_LEVEL_PRO, type TierLevel } from '../../types/tier';

export const AI_COACH_CARD_LABEL = 'AI Coach 70% Server-Side (Grounding Metadati 322 Paper - NO RAG Vettoriale)';

export interface AiCoachRationaleCardProps {
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly quality: string;
  readonly tier?: TierLevel;
  readonly initialStrengths?: string;
  readonly initialWeaknesses?: string;
  readonly onApplyRationale?: (payload: {
    readonly strengths: string;
    readonly weaknesses: string;
    readonly rationale: string;
  }) => void;
}

/**
 * Scheda editor punti di forza/debolezza + generazione razionale AI Coach 70% con Diff deterministico.
 *
 * @param props - Metadati dell'esercizio, bozza iniziale del coach e callback di applicazione Diff
 * @returns Pannello React accessibile con form manuale, citazioni 322 paper e modale Diff inline
 */
export const AiCoachRationaleCard: React.FC<AiCoachRationaleCardProps> = ({
  exerciseName,
  primaryMuscle,
  quality,
  tier = TIER_LEVEL_PRO,
  initialStrengths = '',
  initialWeaknesses = '',
  onApplyRationale,
}) => {
  const [strengths, setStrengths] = useState<string>(initialStrengths);
  const [weaknesses, setWeaknesses] = useState<string>(initialWeaknesses);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [draft, setDraft] = useState<AiCoachRationaleResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const handleGenerateDraft = async (): Promise<void> => {
    setIsGenerating(true);
    setErrorMessage(null);
    setAppliedNotice(null);
    try {
      const response = await proVideoClient.generateAiCoachRationale({
        tier,
        exerciseName: exerciseName || 'Esercizio Custom Pro',
        primaryMuscle,
        quality,
        coachManualStrengths: strengths,
        coachManualWeaknesses: weaknesses,
        useVectorRag: false,
      });
      setDraft(response.data);
    } catch (err) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore nella generazione della bozza AI Coach.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAcceptAiDiff = (): void => {
    if (!draft) {
      return;
    }
    setStrengths(draft.suggestedStrengths);
    setWeaknesses(draft.suggestedWeaknesses);
    setAppliedNotice('Bozza AI Coach 70% applicata alle note tecniche.');
    if (onApplyRationale) {
      onApplyRationale({
        strengths: draft.suggestedStrengths,
        weaknesses: draft.suggestedWeaknesses,
        rationale: draft.suggestedRationale,
      });
    }
  };

  return (
    <section
      aria-label="Form analisi biomeccanica e AI Coach 70%"
      style={{
        background: '#0b0e14',
        border: '1px solid #1f293d',
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#f8fafc', textTransform: 'uppercase' }}>
            Note Biomeccaniche &amp; AI Coach (70% Server-Side)
          </h3>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
            {AI_COACH_CARD_LABEL}
          </p>
        </div>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            padding: '0.22rem 0.55rem',
            borderRadius: '4px',
            background: 'rgba(16, 185, 129, 0.14)',
            color: '#34d399',
            border: '1px solid rgba(16, 185, 129, 0.32)',
          }}
        >
          Zero RAG Vettoriale
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
          gap: '0.75rem',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', color: '#cbd5e1' }}>
          <span>Punti di Forza Esecutivi (Coach)</span>
          <textarea
            rows={3}
            value={strengths}
            onChange={(e) => setStrengths(e.target.value)}
            placeholder="Es. Controllo eccentrico 3s, allineamento ginocchio-punta..."
            style={{
              background: '#080c16',
              color: '#f8fafc',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              padding: '0.6rem',
              fontSize: '0.84rem',
              resize: 'vertical',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', color: '#cbd5e1' }}>
          <span>Punti di Debolezza / Compensi (Coach)</span>
          <textarea
            rows={3}
            value={weaknesses}
            onChange={(e) => setWeaknesses(e.target.value)}
            placeholder="Es. Valgismo dinamico o perdita lordosi lombare in buca..."
            style={{
              background: '#080c16',
              color: '#f8fafc',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              padding: '0.6rem',
              fontSize: '0.84rem',
              resize: 'vertical',
            }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          disabled={isGenerating}
          onClick={() => void handleGenerateDraft()}
          style={{
            minHeight: '42px',
            padding: '0.5rem 1rem',
            borderRadius: '0.375rem',
            border: '1px solid #6366f1',
            background: 'rgba(99, 102, 241, 0.22)',
            color: '#e0e7ff',
            fontSize: '0.84rem',
            fontWeight: 700,
            cursor: isGenerating ? 'wait' : 'pointer',
          }}
        >
          {isGenerating ? 'Generazione in corso...' : 'Genera Bozza AI Coach (70%) & Diff'}
        </button>

        {appliedNotice && (
          <span role="status" style={{ fontSize: '0.8rem', color: '#4ade80', fontWeight: 600 }}>
            {appliedNotice}
          </span>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          style={{
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            borderRadius: '0.375rem',
            padding: '0.65rem 0.85rem',
            fontSize: '0.82rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      {/* Pannello Diff Comparativo (Manuale Coach vs Suggerimento AI 70%) */}
      {draft && (
        <div
          role="region"
          aria-label="Confronto Diff note manuali vs AI Coach 70%"
          style={{
            background: '#080c16',
            border: '1px solid #334155',
            borderRadius: '0.5rem',
            padding: '0.9rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.86rem', color: '#f8fafc' }}>
              Revisione Diff AI Coach ({Math.round(draft.draftRatio * 100)}% Bozza Deterministica)
            </strong>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={handleAcceptAiDiff}
                style={{
                  minHeight: '36px',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: '1px solid #10b981',
                  background: 'rgba(16, 185, 129, 0.2)',
                  color: '#a7f3d0',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Applica Suggerimento AI
              </button>
              <button
                type="button"
                onClick={() => setDraft(null)}
                style={{
                  minHeight: '36px',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: '1px solid #334155',
                  background: '#111827',
                  color: '#cbd5e1',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Mantieni Bozza Manuale
              </button>
            </div>
          </div>

          {draft.diffEntries.map((entry) => (
            <div
              key={entry.field}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
                gap: '0.5rem',
                borderTop: '1px solid #1e293b',
                paddingTop: '0.55rem',
              }}
            >
              <div style={{ background: '#111827', padding: '0.55rem', borderRadius: '0.375rem', fontSize: '0.78rem', color: '#94a3b8' }}>
                <div style={{ fontWeight: 700, color: '#cbd5e1', marginBottom: '0.2rem' }}>{entry.label} (Manuale)</div>
                {entry.coachManualValue}
              </div>
              <div style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', padding: '0.55rem', borderRadius: '0.375rem', fontSize: '0.78rem', color: '#d1fae5' }}>
                <div style={{ fontWeight: 700, color: '#34d399', marginBottom: '0.2rem' }}>{entry.label} (Proposta AI 70%)</div>
                {entry.aiSuggestedValue}
              </div>
            </div>
          ))}

          {draft.citations.length > 0 && (
            <div style={{ borderTop: '1px solid #1e293b', paddingTop: '0.55rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', marginBottom: '0.3rem' }}>
                Grounding Deterministico Metadati ({draft.citations.length} studi)
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.76rem', color: '#cbd5e1' }}>
                {draft.citations.map((c) => (
                  <li key={c.sourceId} style={{ marginBottom: '0.2rem' }}>
                    <strong>{c.authors} ({c.year})</strong> — {c.title}
                    {c.pmid ? ` [PMID ${c.pmid}]` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
