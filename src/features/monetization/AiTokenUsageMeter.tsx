/**
 * src/features/monetization/AiTokenUsageMeter.tsx
 * Contatore visivo server-side del budget mensile Token AI (`BudgetConfig`, TASK-041).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno).
 */

import React from 'react';
import type { BudgetConfig } from '../../services/api/monetization-client';

const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_WARNING = '#F79009';

export interface AiTokenUsageMeterProps {
  /** Budget token AI restituito dal server. */
  readonly budget: BudgetConfig | null;
}

/**
 * Formatta un intero in notazione leggibile italiana (`250.000`).
 */
function formatTokenCount(value: number): string {
  return Math.round(value).toLocaleString('it-IT');
}

/**
 * Renderizza l'indicatore di consumo mensile dei Token AI con soglia di attenzione.
 */
export const AiTokenUsageMeter: React.FC<AiTokenUsageMeterProps> = ({ budget }) => {
  if (!budget) {
    return null;
  }

  const barColor = budget.isWarningThresholdReached ? COLOR_WARNING : COLOR_ACCENT;
  const resetDate = new Date(budget.resetsAtIso);
  const resetLabel = Number.isNaN(resetDate.getTime())
    ? 'prossimo rinnovo'
    : resetDate.toLocaleDateString('it-IT', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });

  return (
    <section
      aria-labelledby="ai-token-meter-heading"
      style={{
        backgroundColor: CARD_BG,
        border: `1px solid ${CARD_BORDER}`,
        borderRadius: '16px',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.875rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h2 id="ai-token-meter-heading" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}>
            Consumo Token AI
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
            {budget.inferenceProfileLabel} · Rinnovo previsto il {resetLabel}
          </p>
        </div>

        <strong style={{ fontSize: '1.125rem', color: barColor, fontVariantNumeric: 'tabular-nums' }}>
          {budget.usagePct}% utilizzato
        </strong>
      </div>

      <div
        role="progressbar"
        aria-valuenow={budget.usagePct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Percentuale di token AI mensili utilizzati"
        style={{
          width: '100%',
          height: '10px',
          borderRadius: '999px',
          backgroundColor: SUBTLE_SURFACE,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${Math.min(100, Math.max(0, budget.usagePct))}%`,
            height: '100%',
            backgroundColor: barColor,
            borderRadius: '999px',
          }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
        <div style={{ backgroundColor: SUBTLE_SURFACE, borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Token utilizzati</div>
          <div style={{ fontSize: '1.125rem', fontWeight: 700, color: TEXT_PRIMARY, fontVariantNumeric: 'tabular-nums' }}>
            {formatTokenCount(budget.consumedTokens)}
          </div>
        </div>
        <div style={{ backgroundColor: SUBTLE_SURFACE, borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Token residui</div>
          <div style={{ fontSize: '1.125rem', fontWeight: 700, color: TEXT_PRIMARY, fontVariantNumeric: 'tabular-nums' }}>
            {formatTokenCount(budget.remainingTokens)}
          </div>
        </div>
        <div style={{ backgroundColor: SUBTLE_SURFACE, borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Soglia mensile</div>
          <div style={{ fontSize: '1.125rem', fontWeight: 700, color: TEXT_PRIMARY, fontVariantNumeric: 'tabular-nums' }}>
            {formatTokenCount(budget.monthlyLimitTokens)}
          </div>
        </div>
      </div>

      {budget.isWarningThresholdReached && (
        <div
          role="status"
          style={{
            padding: '0.625rem 0.875rem',
            borderRadius: '10px',
            border: `1px solid ${COLOR_WARNING}`,
            backgroundColor: 'rgba(247, 144, 9, 0.14)',
            color: TEXT_PRIMARY,
            fontSize: '0.8125rem',
          }}
        >
          Hai superato l’80% della soglia mensile: valuta il passaggio a un piano superiore per evitare limiti.
        </div>
      )}
    </section>
  );
};
