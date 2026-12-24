/**
 * src/features/chatbot/index.ts
 * Barrel export dell'Assistente AI 24/7 flottante riservato al Piano Club (TASK-042).
 */

export {
  FAB_BOTTOM_MOBILE_CSS,
  FAB_RIGHT_OFFSET_PX,
  FAB_SAFE_GAP_PX,
  FAB_SIZE_PX,
  FloatingAiChatbotFab,
  Z_INDEX_CHATBOT_FAB,
  type FloatingAiChatbotFabProps,
} from './FloatingAiChatbotFab';
export {
  DRAWER_HEIGHT_CSS,
  GlobalAiChatbotDrawer,
  Z_INDEX_CHATBOT_DRAWER,
  type GlobalAiChatbotDrawerProps,
} from './GlobalAiChatbotDrawer';
export {
  CHATBOT_ALLOWED_TIER,
  CHATBOT_BLOCKED_ROLES,
  CLIENT_CLINICAL_INJECTION_KEYS,
  ERR_CHATBOT_CLIENT_CONTEXT_FORBIDDEN,
  ERR_CHATBOT_ROLE_FORBIDDEN,
  ERR_CHATBOT_TIER3_ONLY,
  assertNoClientClinicalPromptInjection,
  buildServerScopedChatRequest,
  isGlobalChatbotEligible,
  useGlobalChatbot,
  type GlobalChatMessage,
  type ServerScopedChatRequest,
  type UseGlobalChatbotOptions,
  type UseGlobalChatbotReturn,
} from './useGlobalChatbot';
