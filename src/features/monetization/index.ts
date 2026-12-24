/**
 * src/features/monetization/index.ts
 * Barrel export del modulo Monetizzazione, Token AI, Store T7 & Pubblicità Tier-Gated (TASK-041).
 */

export { SubscriptionsPanelView } from './SubscriptionsPanelView';
export { AiTokenUsageMeter, type AiTokenUsageMeterProps } from './AiTokenUsageMeter';
export {
  ResearchRewardWalletCard,
  type ResearchRewardWalletCardProps,
} from './ResearchRewardWalletCard';
export {
  T7HardwareStoreSection,
  type T7HardwareStoreSectionProps,
} from './T7HardwareStoreSection';
export {
  CLINICAL_AD_DENY_LIST_MODULES,
  CLINICAL_AD_DENY_LIST_ROUTES,
  TierGatedAdBanner,
  canRenderAdBanner,
  type AdBannerPolicyInput,
  type TierGatedAdBannerProps,
} from './TierGatedAdBanner';
