/**
 * tests/monetization-task041.test.ts
 * Suite di verifica deterministica per TASK-041: Pannello Abbonamenti,
 * Token AI Manager (`BudgetConfig`), Portafoglio Crediti Ricerca, Store T7
 * e Pubblicità Tier-Gated con deny-list assoluta GDPR Art. 9.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TierProvider } from '../src/context/TierContext';
import { resolveModuleFromHash } from '../src/components/layout/navigation-config';
import { isSubscriptionsHash } from '../src/routing/hashRouter';
import {
  ERR_CHECKOUT_SAME_PLAN,
  ERR_INSUFFICIENT_REWARD_TOKENS,
  MonetizationClient,
  REWARD_TOKENS_PER_FREE_MONTH,
  T7_HARDWARE_PRODUCTS,
  buildBudgetConfig,
} from '../src/services/api/monetization-client';
import { ApiGatewayError } from '../src/services/api/contracts';
import {
  AiTokenUsageMeter,
  CLINICAL_AD_DENY_LIST_MODULES,
  ResearchRewardWalletCard,
  SubscriptionsPanelView,
  T7HardwareStoreSection,
  TierGatedAdBanner,
  canRenderAdBanner,
} from '../src/features/monetization';

const FORBIDDEN_RULE11_PATTERNS: readonly RegExp[] = [
  /silo\s*[123]/i,
  /silo[123]_/i,
  /\bpartizion[ei]\b/i,
  /\btier\s*[123]\b/i,
  /TASK-\d+/i,
  /ADR-\d+/i,
  /FLOW-/i,
  /\bCockpit\b/i,
  /\bControl Room\b/i,
  /\bCommand Center\b/i,
];

function assertCondition(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`ASSERTION FAILED: ${message} (expected=${String(expected)}, actual=${String(actual)})`);
  }
}

function assertNoRule11Leak(html: string, label: string): void {
  const plainText = html.replace(/<[^>]+>/g, ' ');
  for (const pattern of FORBIDDEN_RULE11_PATTERNS) {
    assertCondition(
      !pattern.test(plainText),
      `[${label}] Pattern vietato Regola 11 rilevato: ${pattern}`
    );
  }
}

async function runTests(): Promise<void> {
  // 1. ZERO ADS in Tier 3 (always empty DOM)
  assertEqual(
    canRenderAdBanner({ tier: 'tier3', activeModule: 'subscriptions', currentHash: '#abbonamenti' }),
    false,
    'Tier 3 Zero Ads su subscriptions'
  );
  const tier3AdHtml = renderToStaticMarkup(
    React.createElement(TierGatedAdBanner, { tier: 'tier3', activeModule: 'subscriptions', currentHash: '#abbonamenti' })
  );
  assertEqual(tier3AdHtml, '', 'Tier 3 deve renderizzare 0 DOM per TierGatedAdBanner');

  // 2. Absolute deny-list GDPR Art. 9 on clinical, PAR-Q+, nutrition, profile, rehab modules (even Tier 1/2)
  for (const mod of CLINICAL_AD_DENY_LIST_MODULES) {
    assertEqual(
      canRenderAdBanner({ tier: 'tier1', activeModule: mod }),
      false,
      `Deny-list assoluta Tier 1 su ${mod}`
    );
    assertEqual(
      canRenderAdBanner({ tier: 'tier2', activeModule: mod }),
      false,
      `Deny-list assoluta Tier 2 su ${mod}`
    );
    const html = renderToStaticMarkup(
      React.createElement(TierGatedAdBanner, { tier: 'tier1', activeModule: mod })
    );
    assertEqual(html, '', `Zero DOM su modulo vietato ${mod}`);
  }

  assertEqual(
    canRenderAdBanner({
      tier: 'tier1',
      activeModule: 'programming',
      currentHash: '#programmazione-anamnestica',
    }),
    false,
    'Deny-list su sub-route anamnestica'
  );
  assertEqual(
    canRenderAdBanner({
      tier: 'tier2',
      activeModule: 'catalog',
      isClinicalContext: true,
    }),
    false,
    'Deny-list su flag isClinicalContext'
  );

  // 3. Allowed on Tier 1/2 non-clinical routes
  assertEqual(
    canRenderAdBanner({ tier: 'tier1', activeModule: 'subscriptions', currentHash: '#abbonamenti' }),
    true,
    'Consentito su Tier 1 subscriptions'
  );
  const tier1AdHtml = renderToStaticMarkup(
    React.createElement(TierGatedAdBanner, {
      tier: 'tier1',
      activeModule: 'subscriptions',
      currentHash: '#abbonamenti',
    })
  );
  assertCondition(tier1AdHtml.includes('Contenuto sponsorizzato'), 'Banner visibile in Tier 1');
  assertNoRule11Leak(tier1AdHtml, 'TierGatedAdBanner (tier1)');

  // 4. BudgetConfig warning threshold
  const normalBudget = buildBudgetConfig({
    tier: 'tier2',
    monthlyLimitTokens: 100_000,
    consumedTokens: 50_000,
    resetsAtIso: '2027-01-01T00:00:00.000Z',
  });
  assertEqual(normalBudget.usagePct, 50, 'usagePct 50%');
  assertEqual(normalBudget.isWarningThresholdReached, false, 'nessun warning al 50%');

  const highBudget = buildBudgetConfig({
    tier: 'tier2',
    monthlyLimitTokens: 100_000,
    consumedTokens: 85_000,
    resetsAtIso: '2027-01-01T00:00:00.000Z',
  });
  assertEqual(highBudget.isWarningThresholdReached, true, 'warning attivo all 85%');

  // 5. MonetizationClient flows (Stripe checkout + Reward wallet redeem + insufficient error)
  const client = new MonetizationClient({ cloudEnabled: false });

  const checkout = await client.createStripeCheckoutSession('tier1', 'tier2');
  assertEqual(checkout.data.externalWebCheckout, true, 'Stripe checkout esterno web');
  assertCondition(checkout.data.checkoutUrl.startsWith('https://checkout.stripe.com/'), 'URL Stripe valido');

  let samePlanFailed = false;
  try {
    await client.createStripeCheckoutSession('tier2', 'tier2');
  } catch (err) {
    assertCondition(err instanceof ApiGatewayError, 'Atteso ApiGatewayError');
    assertEqual((err as ApiGatewayError).details?.errorCode, ERR_CHECKOUT_SAME_PLAN, 'ERR_CHECKOUT_SAME_PLAN');
    samePlanFailed = true;
  }
  assertEqual(samePlanFailed, true, 'Checkout stesso piano rifiutato');

  const walletBefore = await client.getResearchRewardWallet();
  assertEqual(walletBefore.data.canRedeemFreeMonth, true, 'Saldo iniziale sufficiente');
  const redeemed = await client.redeemFreeMonthReward();
  assertEqual(redeemed.data.wallet.redeemedFreeMonths, 1, '1 mese gratuito riscattato');
  assertEqual(
    redeemed.data.wallet.balanceTokens,
    walletBefore.data.balanceTokens - REWARD_TOKENS_PER_FREE_MONTH,
    'Saldo aggiornato dopo riscatto'
  );

  let insufficientFailed = false;
  try {
    await client.redeemFreeMonthReward();
  } catch (err) {
    assertCondition(err instanceof ApiGatewayError, 'Atteso ApiGatewayError');
    assertEqual(
      (err as ApiGatewayError).details?.errorCode,
      ERR_INSUFFICIENT_REWARD_TOKENS,
      'ERR_INSUFFICIENT_REWARD_TOKENS'
    );
    insufficientFailed = true;
  }
  assertEqual(insufficientFailed, true, 'Riscatto con saldo insufficiente rifiutato');

  // 6. Routing #abbonamenti / #subscriptions / #store
  assertEqual(resolveModuleFromHash('#abbonamenti'), 'subscriptions', '#abbonamenti');
  assertEqual(resolveModuleFromHash('#subscriptions'), 'subscriptions', '#subscriptions');
  assertEqual(resolveModuleFromHash('#store'), 'subscriptions', '#store');
  assertEqual(isSubscriptionsHash('#abbonamenti'), true, 'isSubscriptionsHash #abbonamenti');
  assertEqual(isSubscriptionsHash('#store'), true, 'isSubscriptionsHash #store');
  assertEqual(isSubscriptionsHash('#dashboard'), false, 'isSubscriptionsHash #dashboard');

  // 7. SSR rendering + Rule 11 checks
  const tier1PanelHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', defaultRole: 'athlete', persistState: false, simulatorEnabled: true },
      React.createElement(SubscriptionsPanelView)
    )
  );
  assertCondition(tier1PanelHtml.includes('Abbonamenti e Store T7'), 'Titolo pannello');
  assertCondition(tier1PanelHtml.includes('Store ufficiale T7'), 'Sezione Store T7');
  assertCondition(tier1PanelHtml.includes('Contenuto sponsorizzato'), 'Banner Tier 1 visibile');
  assertNoRule11Leak(tier1PanelHtml, 'SubscriptionsPanelView (tier1)');

  const tier3PanelHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'admin', persistState: false, simulatorEnabled: true },
      React.createElement(SubscriptionsPanelView)
    )
  );
  assertCondition(!tier3PanelHtml.includes('Contenuto sponsorizzato'), 'ZERO ADS in Tier 3');
  assertNoRule11Leak(tier3PanelHtml, 'SubscriptionsPanelView (tier3)');

  const meterHtml = renderToStaticMarkup(
    React.createElement(AiTokenUsageMeter, { budget: highBudget })
  );
  assertCondition(meterHtml.includes('85% utilizzato'), 'Percentuale token');
  assertNoRule11Leak(meterHtml, 'AiTokenUsageMeter');

  const walletHtml = renderToStaticMarkup(
    React.createElement(ResearchRewardWalletCard, {
      wallet: walletBefore.data,
      onRedeemFreeMonth: () => undefined,
    })
  );
  assertCondition(walletHtml.includes('Portafoglio crediti ricerca'), 'Titolo wallet');
  assertNoRule11Leak(walletHtml, 'ResearchRewardWalletCard');

  const storeHtml = renderToStaticMarkup(
    React.createElement(T7HardwareStoreSection, { products: T7_HARDWARE_PRODUCTS })
  );
  assertCondition(storeHtml.includes('Encoder Lineare T7 VBT'), 'Prodotto T7 presente');
  assertNoRule11Leak(storeHtml, 'T7HardwareStoreSection');

  console.log('TASK-041 Monetization & TierGatedAdBanner tests passed (7/7 groups OK).');
}

runTests().catch((err) => {
  console.error(err);
  throw err;
});
