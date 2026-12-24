/**
 * src/features/monetization/ResearchRewardWalletCard.tsx
 * Portafoglio crediti/token premio guadagnati come volontario di ricerca (TASK-041).
 * Permette di monitorare il progresso e riscattare mesi gratuiti quando si raggiunge la soglia.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React from 'react';
import type { ResearchRewardWallet } from '../../services/api/monetization-client';

const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_SUCCESS = '#12B76A';

export interface ResearchRewardWalletCardProps {
  /** Stato corrente del portafoglio token premio. */
  readonly wallet: ResearchRewardWallet | null;
  /** Stato di riscatto in corso. */
  readonly isRedeeming?: boolean;
  /** Eventuale messaggio di conferma o esito riscatto. */
  readonly statusMessage?: string | null;
  /** Callback invocata al click sul riscatto di 1 mese gratuito. */
  readonly onRedeemFreeMonth: () => void;
}

/**
 * Renderizza il portafoglio token premio con progresso verso il prossimo mese gratuito.
 */
export const ResearchRewardWalletCard: React.FC<ResearchRewardWalletCardProps> = ({
  wallet,
  isRedeeming = false,
  statusMessage = null,
  onRedeemFreeMonth,
}) => {
  if (!wallet) {
    return null;
  }

  return (
    <section
      aria-labelledby="reward-wallet-heading"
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
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div>
          <h2 id="reward-wallet-heading" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}>
            Portafoglio crediti ricerca
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
            Partecipando volontariamente agli studi anonimi accumuli crediti convertibili in mesi gratuiti.
          </p>
        </div>

        <button
          type="button"
          disabled={!wallet.canRedeemFreeMonth || isRedeeming}
          onClick={onRedeemFreeMonth}
          style={{
            minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
            padding: '0.5rem 1rem',
            borderRadius: '10px',
            border: `1px solid ${wallet.canRedeemFreeMonth ? COLOR_SUCCESS : CARD_BORDER}`,
            backgroundColor: wallet.canRedeemFreeMonth
              ? 'rgba(18, 183, 106, 0.16)'
              : 'transparent',
            color: TEXT_PRIMARY,
            fontSize: '0.8125rem',
            fontWeight: 600,
            cursor: wallet.canRedeemFreeMonth && !isRedeeming ? 'pointer' : 'not-allowed',
            opacity: wallet.canRedeemFreeMonth ? 1 : 0.55,
          }}
        >
          {isRedeeming ? 'Riscatto in corso...' : 'Riscatta 1 mese gratuito'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
        <div style={{ backgroundColor: SUBTLE_SURFACE, borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Saldo disponibile</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: COLOR_SUCCESS, fontVariantNumeric: 'tabular-nums' }}>
            {wallet.balanceTokens.toLocaleString('it-IT')} crediti
          </div>
        </div>
        <div style={{ backgroundColor: SUBTLE_SURFACE, borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Soglia 1 mese gratuito</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY, fontVariantNumeric: 'tabular-nums' }}>
            {wallet.tokensPerFreeMonth.toLocaleString('it-IT')} crediti
          </div>
        </div>
        <div style={{ backgroundColor: SUBTLE_SURFACE, borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Mesi gratuiti riscattati</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY, fontVariantNumeric: 'tabular-nums' }}>
            {wallet.redeemedFreeMonths}
          </div>
        </div>
      </div>

      <div
        role="progressbar"
        aria-valuenow={wallet.progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Avanzamento verso il prossimo mese gratuito"
        style={{
          width: '100%',
          height: '8px',
          borderRadius: '999px',
          backgroundColor: SUBTLE_SURFACE,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${wallet.progressPct}%`,
            height: '100%',
            backgroundColor: COLOR_SUCCESS,
            borderRadius: '999px',
          }}
        />
      </div>

      {statusMessage && (
        <div
          role="status"
          style={{
            padding: '0.625rem 0.875rem',
            borderRadius: '10px',
            border: `1px solid ${COLOR_SUCCESS}`,
            backgroundColor: 'rgba(18, 183, 106, 0.14)',
            color: TEXT_PRIMARY,
            fontSize: '0.875rem',
          }}
        >
          {statusMessage}
        </div>
      )}
    </section>
  );
};
