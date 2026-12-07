/**
 * tests/auth-context.test.ts
 * Suite di validazione per AuthContext, JWT claims (TTL 900s),
 * derivazione read-only di TierContext in produzione e purge sessione al logout (TASK-010B).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AuthProvider,
  JWT_ACCESS_TOKEN_TTL_SECONDS,
  JWT_ACCESS_TOKEN_TTL_MS,
  buildSimulatedAuthSession,
  isJwtClaimsExpired,
  resolveSiloFromClaims
} from '../src/context/AuthContext';
import { TierProvider } from '../src/context/TierContext';
import { useTier } from '../src/hooks/useTier';
import { athleteScopedStorage } from '../src/services/storage/athlete-scoped-storage';

console.log('=== RUNNING AUTH CONTEXT & JWT PRODUCTION HARDENING TESTS (TASK-010B) ===');

// -------------------------------------------------------------
// 1. Verifica TTL 900s, Scadenza Token & Silo Resolution
// -------------------------------------------------------------
console.log('[1/4] Testing JWT TTL (900s), expiration, and Silo resolution...');
assert.strictEqual(JWT_ACCESS_TOKEN_TTL_SECONDS, 900);
assert.strictEqual(JWT_ACCESS_TOKEN_TTL_MS, 900000);

const nowMs = 1700000000000;
const simSession = buildSimulatedAuthSession(
  {
    email: 'medico@club.it',
    displayName: 'Dr. Rossi',
    tier: 'tier3',
    role: 'team_doctor',
    hasClinicalLicense: true
  },
  nowMs
);

assert.strictEqual(simSession.claims.siloPartition, 'silo2_club_bunker');
assert.strictEqual(simSession.claims.hasClinicalLicense, true);
assert.strictEqual(simSession.claims.expiresAtMs - simSession.claims.issuedAtMs, 900000);
assert.strictEqual(isJwtClaimsExpired(simSession.claims, nowMs + 899999), false);
assert.strictEqual(isJwtClaimsExpired(simSession.claims, nowMs + 900000), true);
assert.strictEqual(resolveSiloFromClaims('tier2', 'sc_coach'), 'silo1_pro');
assert.strictEqual(resolveSiloFromClaims('tier3', 'researcher'), 'silo3_research');

// -------------------------------------------------------------
// 2. Verifica Blocco Licenza Clinica su Ruoli Non Sanitari
// -------------------------------------------------------------
console.log('[2/4] Testing Art. 348 c.p. clinical license guard in Auth claims...');
const coachSession = buildSimulatedAuthSession({
  email: 'coach@club.it',
  displayName: 'Coach Bianchi',
  tier: 'tier2',
  role: 'sc_coach',
  hasClinicalLicense: true
});
assert.strictEqual(coachSession.claims.hasClinicalLicense, false);

// -------------------------------------------------------------
// 3. Verifica Derivazione Read-Only di TierContext in Produzione
// -------------------------------------------------------------
console.log('[3/4] Testing production TierContext derivation from AuthProvider JWT claims...');
const TierProbe: React.FC = () => {
  const { tier, role, hasClinicalLicense, dataSilo, simulatorEnabled } = useTier();
  return React.createElement(
    'div',
    null,
    `${tier}|${role}|${String(hasClinicalLicense)}|${dataSilo}|${String(simulatorEnabled)}`
  );
};

const html = renderToStaticMarkup(
  React.createElement(
    AuthProvider,
    { initialSession: simSession, useLocalSimulation: false },
    React.createElement(
      TierProvider,
      { simulatorEnabled: false, persistState: false },
      React.createElement(TierProbe)
    )
  )
);

assert.ok(
  html.includes('tier3|team_doctor|true|silo2_club_bunker|false'),
  `Expected production JWT claims in TierContext, got: ${html}`
);

// -------------------------------------------------------------
// 4. Verifica Purge Sessione IndexedDB al Logout
// -------------------------------------------------------------
console.log('[4/4] Testing athleteScopedStorage.purgeSessionStorage()...');
async function runPurgeTest(): Promise<void> {
  await athleteScopedStorage.setFavorites({ athleteId: 'ath_test', siloPartition: 'silo1_pro' }, ['ex_1']);
  const before = await athleteScopedStorage.getFavorites({ athleteId: 'ath_test', siloPartition: 'silo1_pro' });
  assert.strictEqual(before.length, 1);

  await athleteScopedStorage.purgeSessionStorage();
  const after = await athleteScopedStorage.getFavorites({ athleteId: 'ath_test', siloPartition: 'silo1_pro' });
  assert.strictEqual(after.length, 0);
}

void runPurgeTest().then(() => {
  console.log('ALL AUTH CONTEXT TESTS (TASK-010B) PASSED.');
});
