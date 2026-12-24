/**
 * src/routing/index.ts
 * Scopo: Barrel export unificato del modulo di routing, deep-link gating e bridge API autenticato.
 * Usato da: src/App.tsx.
 * Dipende da: ./hashRouter, ./upgradeTargets, ./AuthBoundApiProvider.
 */

export {
  BUNKER_BLOCKED_ROLES,
  CALENDAR_HASH,
  CALENDAR_MODULE_ID,
  CATALOG_MODULE_ID,
  COMMUNICATIONS_HASH,
  CONSUMER_ONBOARDING_HASH,
  DASHBOARD_LEGACY_HASH,
  DEFAULT_PLAYER_BACK_LABEL,
  INBOX_MODULE_ID,
  INBOX_REQUIRED_TIER,
  NUTRITION_MODULE_ID,
  PROGRAMMING_MODULE_ID,
  RAG_MODULE_ID,
  RAG_REQUIRED_TIER,
  READINESS_HASH,
  READINESS_MODULE_ID,
  PHYSIO_REHAB_HASH,
  PHYSIO_REHAB_MODULE_ID,
  RESEARCH_HUB_HASH,
  RESEARCH_HUB_MODULE_ID,
  PROFILE_HASH,
  PROFILE_MODULE_ID,
  DEVICES_HASH,
  DEVICES_MODULE_ID,
  SUBSCRIPTIONS_HASH,
  SUBSCRIPTIONS_MODULE_ID,
  ROSTER_HASH,
  ROSTER_MODULE_ID,
  ROSTER_REQUIRED_TIER,
  SUSPENSE_SKELETON_ROWS,
  WORKOUT_PLAYER_HASH,
  buildHashUrl,
  buildWorkoutPlayerHash,
  extractDateParamFromHash,
  extractExerciseIdFromHash,
  extractHashQueryParam,
  extractPaperParamFromHash,
  extractReturnOriginFromHash,
  extractWorkoutIdFromHash,
  extractWorkoutTitleFromHash,
  getCurrentWindowHash,
  getInitialCandidateModule,
  getOnboardingFlagPatch,
  isAnamnesticProgrammingHash,
  isCalendarHash,
  isCommunicationsHash,
  isConsumerOnboardingHash,
  isEliteCollabCatalogHash,
  isEliteVideoCatalogHash,
  isEnterpriseOnboardingHash,
  isProOnboardingHash,
  isProVideoCatalogHash,
  isReadinessHash,
  isResearchHubHash,
  isProfileHash,
  isDevicesHash,
  isSubscriptionsHash,
  isRosterHash,
  isTeamMicrocycleHash,
  isWorkoutPlayerHash,
  parseHashRouteFlags,
  pushBrowserHash,
  readInitialHashRouteFlags,
  resolvePlayerBackLabel,
  resolveReturnModuleFromOrigin,
  resolveTargetModuleFromHash,
  stripHashQuery,
  syncBrowserHash,
  type HashRouteFlags
} from './hashRouter';

export {
  SECONDARY_UPGRADE_TARGETS,
  getUpgradeTargetForModule
} from './upgradeTargets';

export {
  AuthBoundApiProvider,
  type AuthBoundApiProviderProps
} from './AuthBoundApiProvider';
