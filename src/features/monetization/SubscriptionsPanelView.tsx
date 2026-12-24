/**
 * src/features/monetization/SubscriptionsPanelView.tsx
 * Vista master del pannello Abbonamenti, Token AI Manager, Store T7 e Pubblicità Tier-Gated (TASK-041).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useTier } from '../../hooks/useTier';
import {
  SUBSCRIPTION_PLANS,
  monetizationClient,
  type BudgetConfig,
  type ResearchRewardWallet,
  type T7StoreProduct,
} from '../../services/api/monetization-client';
import type { TierLevel } from '../../types/tier';
import { AiTokenUsageMeter } from './AiTokenUsageMeter';
import { ResearchRewardWalletCard } from './ResearchRewardWalletCard';
import { T7HardwareStoreSection } from './T7HardwareStoreSection';
import { TierGatedAdBanner } from './TierGatedAdBanner';

const PAGE_MAX_WIDTH_PX = 1280;
const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_SUCCESS = '#12B76A';

/**
 * Vista principale per gestione abbonamento, budget Token AI, portafoglio crediti ricerca e Store T7.
 */
export const SubscriptionsPanelView: React.FC = () => {
  const { tier } = useTier();

  const [budget, setBudget] = useState<BudgetConfig | null>(null);
  const [wallet, setWallet] = useState<ResearchRewardWallet | null>(null);
  const [isRedeeming, setIsRedeeming] = useState<boolean>(false);
  const [rewardStatus, setRewardStatus] = useState<string | null>(null);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      monetizationClient.getAiTokenBudget(tier),
      monetizationClient.getResearchRewardWallet(),
    ])
      .then(([budgetRes, walletRes]) => {
        if (!cancelled) {
          setBudget(budgetRes.data);
          setWallet(walletRes.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Impossibile caricare i dettagli del piano.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tier]);

  const handleCheckoutPlan = useCallback(
    async (targetTier: TierLevel): Promise<void> => {
      setErrorMessage(null);
      setCheckoutMessage(null);
      try {
        const res = await monetizationClient.createStripeCheckoutSession(tier, targetTier);
        setCheckoutMessage(
          `${res.data.message} Verrai reindirizzato al pagamento sicuro sul web.`
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Impossibile avviare il pagamento esterno.'
        );
      }
    },
    [tier]
  );

  const handleRedeemReward = useCallback(async (): Promise<void> => {
    setIsRedeeming(true);
    setErrorMessage(null);
    setRewardStatus(null);
    try {
      const res = await monetizationClient.redeemFreeMonthReward();
      setWallet(res.data.wallet);
      setRewardStatus(res.data.message);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Impossibile completare il riscatto del credito.'
      );
    } finally {
      setIsRedeeming(false);
    }
  }, []);

  const handleSelectProduct = useCallback((product: T7StoreProduct): void => {
    setCheckoutMessage(
      `Richiesta d’acquisto preparata per ${product.name} (€${product.priceEur.toLocaleString('it-IT')}) sullo Store ufficiale T7.`
    );
  }, []);

  const activePlan = SUBSCRIPTION_PLANS.find((plan) => plan.tier === tier) ?? SUBSCRIPTION_PLANS[0];

  return (
    <main
      style={{
        maxWidth: `${PAGE_MAX_WIDTH_PX}px`,
        margin: '0 auto',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        boxSizing: 'border-box',
      }}
    >
      <header
        style={{
          backgroundColor: CARD_BG,
          border: `1px solid ${CARD_BORDER}`,
          borderRadius: '16px',
          padding: '1.25rem',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: TEXT_PRIMARY }}>
            Abbonamenti e Store T7
          </h1>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.9375rem', color: TEXT_SECONDARY }}>
            Piano attivo: {activePlan.displayName} ({activePlan.priceLabel}) · {activePlan.adsLabel}
          </p>
        </div>

        <span
          style={{
            padding: '0.45rem 0.875rem',
            borderRadius: '999px',
            border: `1px solid ${COLOR_SUCCESS}`,
            color: COLOR_SUCCESS,
            fontSize: '0.8125rem',
            fontWeight: 600,
          }}
        >
          Attivo: {activePlan.displayName}
        </span>
      </header>

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: '0.875rem 1rem',
            borderRadius: '12px',
            border: '1px solid #F04438',
            backgroundColor: 'rgba(240, 68, 56, 0.14)',
            color: TEXT_PRIMARY,
            fontSize: '0.875rem',
          }}
        >
          {errorMessage}
        </div>
      )}

      {checkoutMessage && (
        <div
          role="status"
          style={{
            padding: '0.875rem 1rem',
            borderRadius: '12px',
            border: `1px solid ${COLOR_SUCCESS}`,
            backgroundColor: 'rgba(18, 183, 106, 0.14)',
            color: TEXT_PRIMARY,
            fontSize: '0.875rem',
          }}
        >
          {checkoutMessage}
        </div>
      )}

      <section
        aria-labelledby="subscription-plans-heading"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1rem',
        }}
      >
        <h2 id="subscription-plans-heading" style={{ position: 'absolute', left: '-9999px' }}>
          Confronto piani di abbonamento
        </h2>
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isCurrent = plan.tier === tier;
          return (
            <article
              key={plan.tier}
              style={{
                backgroundColor: CARD_BG,
                border: `1px solid ${isCurrent ? COLOR_ACCENT : CARD_BORDER}`,
                borderRadius: '16px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '1rem',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 700, color: TEXT_PRIMARY }}>
                    {plan.displayName}
                  </h3>
                  {isCurrent && (
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: COLOR_SUCCESS }}>
                      Piano attuale
                    </span>
                  )}
                </div>
                <strong style={{ fontSize: '1.5rem', fontWeight: 700, color: TEXT_PRIMARY }}>
                  {plan.priceLabel}
                </strong>
                <div style={{ fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
                  {plan.maxAthletesLabel} · {plan.adsLabel}
                </div>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
                  {plan.summary}
                </p>
                <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.125rem', color: TEXT_PRIMARY, fontSize: '0.8125rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {plan.highlights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent}
                onClick={() => {
                  void handleCheckoutPlan(plan.tier);
                }}
                style={{
                  minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                  borderRadius: '10px',
                  border: `1px solid ${isCurrent ? CARD_BORDER : COLOR_ACCENT}`,
                  backgroundColor: isCurrent ? SUBTLE_SURFACE : 'rgba(94, 106, 210, 0.22)',
                  color: TEXT_PRIMARY,
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: isCurrent ? 'default' : 'pointer',
                  opacity: isCurrent ? 0.7 : 1,
                }}
              >
                {isCurrent ? 'Piano attivo' : `Passa a ${plan.displayName}`}
              </button>
            </article>
          );
        })}
      </section>

      <AiTokenUsageMeter budget={budget} />

      <ResearchRewardWalletCard
        wallet={wallet}
        isRedeeming={isRedeeming}
        statusMessage={rewardStatus}
        onRedeemFreeMonth={() => {
          void handleRedeemReward();
        }}
      />

      <T7HardwareStoreSection onSelectProduct={handleSelectProduct} />

      <TierGatedAdBanner
        tier={tier}
        activeModule="subscriptions"
        onUpgradeClick={() => {
          void handleCheckoutPlan('tier3');
        }}
      />
    </main>
  );
};
