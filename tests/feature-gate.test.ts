/**
 * tests/feature-gate.test.ts
 * Suite di test unitari per il componente FeatureGate e helper di valutazione Tier/RBAC (Wave 2).
 * Verifica gating su moduleId, requiredTier, featureKey, fallback custom,
 * Dark Cockpit lock card (>= 44px, zero emoji) e comportamento simulatorEnabled true/false.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  TierProvider,
  computeEffectivePermissions
} from '../src/context/TierContext';
import {
  FeatureGate,
  FEATURE_GATE_CLASS_NAME,
  FEATURE_GATE_BUTTON_MIN_HEIGHT_PX,
  isTierAtLeast,
  hasFeaturePermission,
  evaluateFeatureGateAccess,
  resolveRequiredTierForGate
} from '../src/components/common/FeatureGate';
import {
  TierLevel,
  UserRole,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
  TIER_LEVEL_ELITE
} from '../src/types/tier';

console.log('--- STARTING FEATURE GATE TEST SUITE ---');

// -------------------------------------------------------------
// 1. Ordinamento Tier (isTierAtLeast) e Permessi (hasFeaturePermission)
// -------------------------------------------------------------
console.log('[Test 1] Testing isTierAtLeast and hasFeaturePermission helpers...');
assert.strictEqual(isTierAtLeast(TIER_LEVEL_CONSUMER, TIER_LEVEL_CONSUMER), true);
assert.strictEqual(isTierAtLeast(TIER_LEVEL_CONSUMER, TIER_LEVEL_PRO), false);
assert.strictEqual(isTierAtLeast(TIER_LEVEL_CONSUMER, TIER_LEVEL_ELITE), false);

assert.strictEqual(isTierAtLeast(TIER_LEVEL_PRO, TIER_LEVEL_CONSUMER), true);
assert.strictEqual(isTierAtLeast(TIER_LEVEL_PRO, TIER_LEVEL_PRO), true);
assert.strictEqual(isTierAtLeast(TIER_LEVEL_PRO, TIER_LEVEL_ELITE), false);

assert.strictEqual(isTierAtLeast(TIER_LEVEL_ELITE, TIER_LEVEL_CONSUMER), true);
assert.strictEqual(isTierAtLeast(TIER_LEVEL_ELITE, TIER_LEVEL_PRO), true);
assert.strictEqual(isTierAtLeast(TIER_LEVEL_ELITE, TIER_LEVEL_ELITE), true);

const t1Perms = computeEffectivePermissions(TIER_LEVEL_CONSUMER, 'athlete');
const t2CoachPerms = computeEffectivePermissions(TIER_LEVEL_PRO, 'head_coach');
const t3AthletePerms = computeEffectivePermissions(TIER_LEVEL_ELITE, 'athlete');
const t3CoachPerms = computeEffectivePermissions(TIER_LEVEL_ELITE, 'head_coach');
const t3ResearcherPerms = computeEffectivePermissions(TIER_LEVEL_ELITE, 'researcher');

assert.strictEqual(hasFeaturePermission(t1Perms, 'canExportRawExcel'), false);
assert.strictEqual(hasFeaturePermission(t1Perms, 'maxAthletes'), false);
assert.strictEqual(hasFeaturePermission(t2CoachPerms, 'canExportRawExcel'), true);
assert.strictEqual(hasFeaturePermission(t2CoachPerms, 'maxAthletes'), true);
assert.strictEqual(hasFeaturePermission(t2CoachPerms, 'canAccessMultiStaffBunker'), false);
assert.strictEqual(hasFeaturePermission(t3AthletePerms, 'canAccessMultiStaffBunker'), false);
assert.strictEqual(hasFeaturePermission(t3CoachPerms, 'canAccessMultiStaffBunker'), true);
assert.strictEqual(hasFeaturePermission(t3CoachPerms, 'canAccessResearchWarehouse'), false);
assert.strictEqual(hasFeaturePermission(t3ResearcherPerms, 'canAccessResearchWarehouse'), true);

// -------------------------------------------------------------
// 2. Valutazione Congiunta e Risoluzione Tier Target
// -------------------------------------------------------------
console.log('[Test 2] Testing evaluateFeatureGateAccess and resolveRequiredTierForGate...');
assert.strictEqual(
  evaluateFeatureGateAccess({
    currentTier: TIER_LEVEL_PRO,
    permissions: t2CoachPerms,
    isModuleAllowed: (m) => t2CoachPerms.allowedModules.includes(m),
    moduleId: 'rag',
    requiredTier: TIER_LEVEL_ELITE
  }),
  false
);
assert.strictEqual(
  evaluateFeatureGateAccess({
    currentTier: TIER_LEVEL_ELITE,
    permissions: t3CoachPerms,
    isModuleAllowed: (m) => t3CoachPerms.allowedModules.includes(m),
    moduleId: 'rag',
    requiredTier: TIER_LEVEL_ELITE
  }),
  true
);
assert.strictEqual(
  evaluateFeatureGateAccess({
    currentTier: TIER_LEVEL_ELITE,
    permissions: t3AthletePerms,
    isModuleAllowed: (m) => t3AthletePerms.allowedModules.includes(m),
    featureKey: 'canAccessMultiStaffBunker'
  }),
  false
);

assert.strictEqual(resolveRequiredTierForGate('sources'), TIER_LEVEL_CONSUMER);
assert.strictEqual(resolveRequiredTierForGate('rag'), TIER_LEVEL_ELITE);
assert.strictEqual(resolveRequiredTierForGate('roster'), TIER_LEVEL_PRO);
assert.strictEqual(resolveRequiredTierForGate('research_hub'), TIER_LEVEL_ELITE);
assert.strictEqual(resolveRequiredTierForGate(undefined, undefined, 'canExportRawExcel'), TIER_LEVEL_PRO);
assert.strictEqual(resolveRequiredTierForGate(undefined, undefined, 'canAccessMultiStaffBunker'), TIER_LEVEL_ELITE);
assert.strictEqual(resolveRequiredTierForGate(undefined, TIER_LEVEL_ELITE, 'canExportRawExcel'), TIER_LEVEL_ELITE);

// -------------------------------------------------------------
// 3. Rendering Statico <FeatureGate> su Tier 1/2/3 e Ruoli RBAC
// -------------------------------------------------------------
console.log('[Test 3] Testing FeatureGate static rendering across Tiers, roles, fallback and simulator flags...');

/**
 * Helper di rendering statico con TierProvider configurabile.
 */
function renderGate(
  tier: TierLevel,
  role: UserRole,
  gateProps: Omit<React.ComponentProps<typeof FeatureGate>, 'children'>,
  simulatorEnabled = true
): string {
  return renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: tier, defaultRole: role, persistState: false, simulatorEnabled },
      React.createElement(FeatureGate, {
        ...gateProps,
        children: React.createElement('div', { id: 'protected-payload' }, 'Contenuto Protetto Autorizzato')
      })
    )
  );
}

// 3a. Modulo 'rag' bloccato in Tier 1 -> Lock card Dark Cockpit con CTA >= 44px
const ragTier1Html = renderGate('tier1', 'athlete', { moduleId: 'rag' });
assert.strictEqual(ragTier1Html.includes('protected-payload'), false);
assert.ok(ragTier1Html.includes(FEATURE_GATE_CLASS_NAME));
assert.ok(ragTier1Html.includes('RICHIEDE Piano Club • SQUADRA E STAFF'));
assert.ok(ragTier1Html.includes(`min-height:${FEATURE_GATE_BUTTON_MIN_HEIGHT_PX}px`));
assert.ok(ragTier1Html.includes('Sblocca con Piano Club'));

// 3b. Modulo 'rag' bloccato anche in Tier 2 -> non deve esporre RagView
const ragTier2Html = renderGate('tier2', 'head_coach', { moduleId: 'rag', requiredTier: 'tier3' });
assert.strictEqual(ragTier2Html.includes('protected-payload'), false);
assert.ok(ragTier2Html.includes('RICHIEDE Piano Club • SQUADRA E STAFF'));

// 3c. Modulo 'rag' autorizzato in Tier 3 -> renderizza children
const ragTier3Html = renderGate('tier3', 'head_coach', { moduleId: 'rag', requiredTier: 'tier3' });
assert.ok(ragTier3Html.includes('protected-payload'));
assert.strictEqual(ragTier3Html.includes(FEATURE_GATE_CLASS_NAME), false);

// 3d. Modulo 'sources' autorizzato gia in Tier 1
const sourcesTier1Html = renderGate('tier1', 'athlete', { moduleId: 'sources' });
assert.ok(sourcesTier1Html.includes('protected-payload'));

// 3e. featureKey 'canAccessMultiStaffBunker': bloccato per athlete in Tier 3, autorizzato per team_doctor in Tier 3
const bunkerAthleteHtml = renderGate('tier3', 'athlete', {
  featureKey: 'canAccessMultiStaffBunker',
  title: 'Bunker Clinico Riservato'
});
assert.strictEqual(bunkerAthleteHtml.includes('protected-payload'), false);
assert.ok(bunkerAthleteHtml.includes('Bunker Clinico Riservato'));

const bunkerDoctorHtml = renderGate('tier3', 'team_doctor', {
  featureKey: 'canAccessMultiStaffBunker'
});
assert.ok(bunkerDoctorHtml.includes('protected-payload'));

// 3f. featureKey 'canAccessResearchWarehouse': bloccato per head_coach in Tier 3, autorizzato per researcher
const researchCoachHtml = renderGate('tier3', 'head_coach', {
  featureKey: 'canAccessResearchWarehouse'
});
assert.strictEqual(researchCoachHtml.includes('protected-payload'), false);

const researchUserHtml = renderGate('tier3', 'researcher', {
  featureKey: 'canAccessResearchWarehouse'
});
assert.ok(researchUserHtml.includes('protected-payload'));

// 3g. Fallback custom sostitutivo della lock card
const customFallbackHtml = renderGate('tier1', 'athlete', {
  requiredTier: 'tier2',
  fallback: React.createElement('span', { id: 'custom-lock' }, 'Fallback Personalizzato')
});
assert.ok(customFallbackHtml.includes('custom-lock'));
assert.strictEqual(customFallbackHtml.includes(FEATURE_GATE_CLASS_NAME), false);

// 3h. Modalita produzione (simulatorEnabled: false) mostra CTA "Scopri Piano Club"
const prodGateHtml = renderGate('tier1', 'athlete', { moduleId: 'rag' }, false);
assert.ok(prodGateHtml.includes('Scopri Piano Club • Squadra e Staff'));
assert.strictEqual(prodGateHtml.includes('Sblocca con Piano Club'), false);

// -------------------------------------------------------------
// 4. Verifica Zero Emoji (Regola 01)
// -------------------------------------------------------------
console.log('[Test 4] Verifying zero spontaneous emojis in FeatureGate markup...');
const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
assert.strictEqual(emojiRegex.test(ragTier1Html), false);
assert.strictEqual(emojiRegex.test(ragTier2Html), false);
assert.strictEqual(emojiRegex.test(bunkerAthleteHtml), false);
assert.strictEqual(emojiRegex.test(prodGateHtml), false);

console.log('--- ALL FEATURE GATE TESTS PASSED (100% OK) ---');
