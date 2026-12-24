/**
 * src/services/api/monetization-client.ts
 * Client BFF Thin-Client per Abbonamenti Stripe, Token AI Manager (`BudgetConfig`),
 * Portafoglio Token Premio (`ResearchRewardWallet`) e Store Ufficiale Hardware T7 (TASK-041).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (3 Silos Stagni),
 * Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  type DataSiloPartition,
  type TierLevel,
} from '../../types/tier';
import { generateUuidV4 } from '../../utils/uuid';
import { BaseBffClient, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  type EngineApiResponse,
} from './contracts';
import { nowMs } from './engine-adapter';

// ============================================================================
// COSTANTI ENDPOINT, SOGLIE TOKEN AI E CATALOGO STORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_STRIPE_CHECKOUT = `${API_BASE_PATH}/billing/stripe-checkout`;
export const ENDPOINT_AI_TOKEN_BUDGET = `${API_BASE_PATH}/billing/ai-token-budget`;
export const ENDPOINT_RESEARCH_REWARDS = `${API_BASE_PATH}/billing/research-rewards`;

export const AI_TOKEN_WARNING_THRESHOLD_PCT = 80;
export const REWARD_TOKENS_PER_FREE_MONTH = 1000;
export const DEFAULT_PRO_AI_TOKEN_LIMIT = 250_000;
export const DEFAULT_PRO_AI_TOKEN_USED = 162_500;
export const DEFAULT_REWARD_BALANCE_TOKENS = 1_250;

export const ERR_INSUFFICIENT_REWARD_TOKENS = 'ERR_INSUFFICIENT_REWARD_TOKENS';
export const ERR_CHECKOUT_SAME_PLAN = 'ERR_CHECKOUT_SAME_PLAN';

// ============================================================================
// TIPI PUBBLICI DEL DOMINIO MONETIZZAZIONE E STORE
// ============================================================================

export interface SubscriptionPlanDescriptor {
  readonly tier: TierLevel;
  readonly displayName: string;
  readonly monthlyPriceEur: number;
  readonly priceLabel: string;
  readonly maxAthletesLabel: string;
  readonly adsLabel: string;
  readonly summary: string;
  readonly highlights: readonly string[];
}

export interface BudgetConfig {
  readonly tier: TierLevel;
  readonly monthlyLimitTokens: number;
  readonly consumedTokens: number;
  readonly remainingTokens: number;
  readonly usagePct: number;
  readonly isWarningThresholdReached: boolean;
  readonly inferenceProfileLabel: string;
  readonly resetsAtIso: string;
}

export interface ResearchRewardWallet {
  readonly balanceTokens: number;
  readonly tokensPerFreeMonth: number;
  readonly redeemedFreeMonths: number;
  readonly canRedeemFreeMonth: boolean;
  readonly progressPct: number;
  readonly lastUpdatedIso: string;
}

export interface T7StoreProduct {
  readonly productId: string;
  readonly name: string;
  readonly categoryLabel: string;
  readonly specLabel: string;
  readonly compatibilityLabel: string;
  readonly priceEur: number;
  readonly available: boolean;
}

export interface StripeCheckoutSessionResponse {
  readonly sessionId: string;
  readonly targetTier: TierLevel;
  readonly checkoutUrl: string;
  readonly billingPortalUrl: string;
  readonly externalWebCheckout: true;
  readonly message: string;
}

export interface RedeemRewardResponse {
  readonly wallet: ResearchRewardWallet;
  readonly message: string;
}

// ============================================================================
// CATALOGHI STATICI PIANI E STORE UFFICIALE HARDWARE T7
// ============================================================================

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlanDescriptor[] = Object.freeze([
  {
    tier: TIER_LEVEL_CONSUMER,
    displayName: 'Piano Base',
    monthlyPriceEur: 0,
    priceLabel: 'Gratuito',
    maxAthletesLabel: '1 profilo personale',
    adsLabel: 'Annunci non clinici',
    summary: 'Allenamento guidato, catalogo completo e monitoraggio personale essenziale.',
    highlights: Object.freeze([
      'Catalogo 328 esercizi e diario personale',
      'Esportazione PDF statica della scheda',
      'Nessuna pubblicità nelle aree salute e nutrizione',
    ]),
  },
  {
    tier: TIER_LEVEL_PRO,
    displayName: 'Piano Professionista',
    monthlyPriceEur: 49,
    priceLabel: '€49 / mese',
    maxAthletesLabel: 'Fino a 50 atleti',
    adsLabel: 'Annunci ridotti non clinici',
    summary: 'Pensato per preparatori e professionisti indipendenti con sensoristica T7.',
    highlights: Object.freeze([
      'Connessione certificata ai wearable proprietari T7',
      'Token AI mensili gestiti dal server',
      'Esportazione sbloccata in Excel, CSV e PDF',
    ]),
  },
  {
    tier: TIER_LEVEL_ELITE,
    displayName: 'Piano Club',
    monthlyPriceEur: 290,
    priceLabel: '€290 / mese',
    maxAthletesLabel: 'Atleti illimitati',
    adsLabel: 'Zero pubblicità',
    summary: 'Suite completa per società sportive e staff multidisciplinari con massima riservatezza.',
    highlights: Object.freeze([
      'Zero pubblicità in tutta la piattaforma',
      'Sensori universali e connettori Cloud API',
      'Staff multi-ruolo e protezione dati dedicata',
    ]),
  },
]);

export const T7_HARDWARE_PRODUCTS: readonly T7StoreProduct[] = Object.freeze([
  {
    productId: 't7-vbt-encoder-pro',
    name: 'Encoder Lineare T7 VBT',
    categoryLabel: 'Velocità e potenza',
    specLabel: 'Campionamento 100 Hz · Precisione ±0.01 m/s',
    compatibilityLabel: 'Piano Professionista e Club',
    priceEur: 349,
    available: true,
  },
  {
    productId: 't7-lactate-sensor',
    name: 'Sensore Lattato T7 Portable',
    categoryLabel: 'Fisiologia e soglie',
    specLabel: 'Range 0.3–25.0 mmol/L · Risultato in 15 s',
    compatibilityLabel: 'Piano Professionista e Club',
    priceEur: 289,
    available: true,
  },
  {
    productId: 't7-hr-strap-ble',
    name: 'Fascia Cardio T7 Pulse',
    categoryLabel: 'Frequenza cardiaca',
    specLabel: 'Range 30–240 bpm · Intervalli RR',
    compatibilityLabel: 'Piano Professionista e Club',
    priceEur: 79,
    available: true,
  },
]);

/**
 * Risolve la partizione dati coerente con il piano richiesto per il client di fatturazione.
 * @param tier Piano attivo
 * @returns Partizione di competenza
 */
function resolveBillingSilo(tier: TierLevel): DataSiloPartition {
  if (tier === TIER_LEVEL_ELITE) {
    return SILO2_CLUB_BUNKER;
  }
  if (tier === TIER_LEVEL_PRO) {
    return SILO1_PRO;
  }
  return SILO1_CONSUMER;
}

/**
 * Calcola in modo puro il modello `BudgetConfig` a partire da limite e consumo token.
 * @param params Piano, limite mensile, consumo attuale e data reset
 * @returns Oggetto `BudgetConfig` immutabile
 */
export function buildBudgetConfig(params: {
  readonly tier: TierLevel;
  readonly monthlyLimitTokens: number;
  readonly consumedTokens: number;
  readonly resetsAtIso: string;
}): BudgetConfig {
  const safeLimit = Math.max(1, Math.floor(params.monthlyLimitTokens));
  const safeConsumed = Math.max(0, Math.min(safeLimit, Math.floor(params.consumedTokens)));
  const remainingTokens = safeLimit - safeConsumed;
  const usagePct = Math.round((safeConsumed / safeLimit) * 100);

  return {
    tier: params.tier,
    monthlyLimitTokens: safeLimit,
    consumedTokens: safeConsumed,
    remainingTokens,
    usagePct,
    isWarningThresholdReached: usagePct >= AI_TOKEN_WARNING_THRESHOLD_PCT,
    inferenceProfileLabel:
      params.tier === TIER_LEVEL_ELITE
        ? 'Motore AI avanzato dedicato'
        : 'Motore AI standard (70%)',
    resetsAtIso: params.resetsAtIso,
  };
}

/**
 * Costruisce il modello `ResearchRewardWallet` dai parametri numerici.
 */
function buildRewardWallet(
  balanceTokens: number,
  redeemedFreeMonths: number,
  lastUpdatedIso: string
): ResearchRewardWallet {
  const safeBalance = Math.max(0, Math.floor(balanceTokens));
  const progressPct = Math.min(
    100,
    Math.round((safeBalance / REWARD_TOKENS_PER_FREE_MONTH) * 100)
  );
  return {
    balanceTokens: safeBalance,
    tokensPerFreeMonth: REWARD_TOKENS_PER_FREE_MONTH,
    redeemedFreeMonths,
    canRedeemFreeMonth: safeBalance >= REWARD_TOKENS_PER_FREE_MONTH,
    progressPct,
    lastUpdatedIso,
  };
}

// ============================================================================
// CLASSE CLIENT BFF MONETIZZAZIONE & BILLING
// ============================================================================

/**
 * Client Thin-Client per abbonamenti Stripe Checkout, budget Token AI e crediti premio ricerca.
 */
export class MonetizationClient extends BaseBffClient {
  private consumedTokens: number = DEFAULT_PRO_AI_TOKEN_USED;
  private rewardBalanceTokens: number = DEFAULT_REWARD_BALANCE_TOKENS;
  private redeemedFreeMonths: number = 0;

  /**
   * Inizializza il client di fatturazione e monetizzazione.
   * @param options Opzioni BFF opzionali
   */
  constructor(options: BaseBffClientOptions = {}) {
    super({
      ...options,
      defaultSiloPartition: options.defaultSiloPartition ?? SILO1_CONSUMER,
    });
  }

  /**
   * Restituisce il budget mensile dei Token AI gestito lato server.
   * @param tier Piano di abbonamento attivo
   * @returns Oggetto `BudgetConfig` reattivo
   */
  public async getAiTokenBudget(
    tier: TierLevel
  ): Promise<EngineApiResponse<BudgetConfig>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();

    if (this.shouldUseCloud()) {
      return this.getJson<BudgetConfig>(`${ENDPOINT_AI_TOKEN_BUDGET}?tier=${tier}`, {
        siloPartition: resolveBillingSilo(tier),
        requestId,
      });
    }

    const monthlyLimit =
      tier === TIER_LEVEL_ELITE
        ? 1_000_000
        : tier === TIER_LEVEL_PRO
          ? DEFAULT_PRO_AI_TOKEN_LIMIT
          : 25_000;

    const resetDate = new Date();
    resetDate.setMonth(resetDate.getMonth() + 1, 1);

    const budget = buildBudgetConfig({
      tier,
      monthlyLimitTokens: monthlyLimit,
      consumedTokens: this.consumedTokens,
      resetsAtIso: resetDate.toISOString(),
    });

    return this.buildLocalResponse(budget, startedAtMs, requestId);
  }

  /**
   * Restituisce lo stato attuale del portafoglio token premio per volontari di ricerca.
   */
  public async getResearchRewardWallet(): Promise<EngineApiResponse<ResearchRewardWallet>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();

    if (this.shouldUseCloud()) {
      return this.getJson<ResearchRewardWallet>(ENDPOINT_RESEARCH_REWARDS, {
        siloPartition: SILO1_CONSUMER,
        requestId,
      });
    }

    return this.buildLocalResponse(
      buildRewardWallet(this.rewardBalanceTokens, this.redeemedFreeMonths, new Date().toISOString()),
      startedAtMs,
      requestId
    );
  }

  /**
   * Riscatta un mese gratuito sottraendo la soglia di token premio dal portafoglio.
   */
  public async redeemFreeMonthReward(): Promise<EngineApiResponse<RedeemRewardResponse>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();

    if (this.rewardBalanceTokens < REWARD_TOKENS_PER_FREE_MONTH) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: `Servono almeno ${REWARD_TOKENS_PER_FREE_MONTH} token premio per riscattare 1 mese gratuito.`,
        retryable: false,
        details: { errorCode: ERR_INSUFFICIENT_REWARD_TOKENS },
      });
    }

    if (this.shouldUseCloud()) {
      return this.postJson<{ readonly action: 'redeem_free_month' }, RedeemRewardResponse>(
        ENDPOINT_RESEARCH_REWARDS,
        { action: 'redeem_free_month' },
        { siloPartition: SILO1_CONSUMER, requestId }
      );
    }

    this.rewardBalanceTokens -= REWARD_TOKENS_PER_FREE_MONTH;
    this.redeemedFreeMonths += 1;

    const wallet = buildRewardWallet(
      this.rewardBalanceTokens,
      this.redeemedFreeMonths,
      new Date().toISOString()
    );

    return this.buildLocalResponse(
      {
        wallet,
        message: 'Hai riscattato 1 mese gratuito. Il credito è stato applicato al tuo profilo.',
      },
      startedAtMs,
      requestId
    );
  }

  /**
   * Crea una sessione esterna Stripe Checkout per l'upgrade del piano.
   * @param currentTier Piano attivo
   * @param targetTier Piano desiderato
   */
  public async createStripeCheckoutSession(
    currentTier: TierLevel,
    targetTier: TierLevel
  ): Promise<EngineApiResponse<StripeCheckoutSessionResponse>> {
    const startedAtMs = nowMs();
    const requestId = generateUuidV4();

    if (currentTier === targetTier) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
        message: 'Il piano selezionato è già attivo sul tuo account.',
        retryable: false,
        details: { errorCode: ERR_CHECKOUT_SAME_PLAN },
      });
    }

    if (this.shouldUseCloud()) {
      return this.postJson<
        { readonly currentTier: TierLevel; readonly targetTier: TierLevel },
        StripeCheckoutSessionResponse
      >(
        ENDPOINT_STRIPE_CHECKOUT,
        { currentTier, targetTier },
        { siloPartition: resolveBillingSilo(currentTier), requestId }
      );
    }

    const sessionId = `cs_live_${generateUuidV4().replace(/-/g, '').slice(0, 18)}`;
    const planLabel =
      SUBSCRIPTION_PLANS.find((plan) => plan.tier === targetTier)?.displayName ?? targetTier;

    return this.buildLocalResponse(
      {
        sessionId,
        targetTier,
        checkoutUrl: `https://checkout.stripe.com/c/pay/${sessionId}`,
        billingPortalUrl: 'https://billing.stripe.com/p/login/t7-workout',
        externalWebCheckout: true,
        message: `Sessione di pagamento esterna pronta per ${planLabel}.`,
      },
      startedAtMs,
      requestId
    );
  }
}

export const monetizationClient = new MonetizationClient();
