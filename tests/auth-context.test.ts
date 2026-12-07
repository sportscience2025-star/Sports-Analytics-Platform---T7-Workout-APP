/**
 * tests/auth-context.test.ts
 * Suite di validazione completa per AuthContext, JWT claims (TTL 900s),
 * stripping payload PROD, single-flight refresh lock, HttpEngineAdapter 401 retry,
 * purge completo dei 4 store IndexedDB + FAVORITES_UPDATED_EVENT,
 * derivazione read-only di TierContext in produzione e GlobalHeader PROD (TASK-010B).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AUTH_ENDPOINT_CLUB_INVITE,
  AUTH_ENDPOINT_LOGIN,
  AUTH_ENDPOINT_LOGOUT,
  AUTH_ENDPOINT_REFRESH,
  AUTH_ENDPOINT_REGISTER,
  AuthContextValue,
  AuthProvider,
  AuthSession,
  JWT_ACCESS_TOKEN_TTL_MS,
  JWT_ACCESS_TOKEN_TTL_SECONDS,
  buildSimulatedAuthSession,
  isJwtClaimsExpired,
  isValidAuthSession,
  resolveSiloFromClaims,
} from '../src/context/AuthContext';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { BleProvider } from '../src/context/BleContext';
import { useAuth } from '../src/hooks/useAuth';
import { useTier } from '../src/hooks/useTier';
import {
  AUTH_REQUIRED_NOTICE,
  GlobalHeader,
} from '../src/components/layout/GlobalHeader';
import {
  FAVORITES_UPDATED_EVENT,
  athleteScopedStorage,
} from '../src/services/storage/athlete-scoped-storage';
import { indexedDBService } from '../src/services/storage/indexeddb';
import {
  STORE_FAVORITES_CACHE,
  STORE_OFFLINE_QUEUE,
  STORE_STUDY_NOTES,
  STORE_WORKOUT_SESSIONS,
  SYNC_STATE_PENDING,
} from '../src/services/storage/constants';
import {
  ApiGatewayError,
  HttpEngineAdapter,
  HEADER_AUTHORIZATION,
  createEngineClient,
} from '../src/services/api';

// ============================================================================
// COSTANTI DI TEST (REGOLA 02)
// ============================================================================

const TEST_NOW_MS = 1700000000000;
const TEST_API_BASE_URL = 'https://api.t7workout.test';
const MOCK_REFRESH_DELAY_MS = 15;
const EXPECTED_SINGLE_CALL = 1;
const EXPECTED_RETRY_CALLS = 2;

/**
 * Crea un oggetto Response JSON minimale per mock deterministici di fetch.
 *
 * @param status - Codice HTTP della risposta
 * @param body - Payload JSON da serializzare
 * @returns Oggetto Response conforme a Fetch API
 */
function createMockJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Cattura l'oggetto AuthContextValue esposto da AuthProvider durante il render SSR.
 *
 * @param props - Configurazione AuthProvider (`initialSession`, `useLocalSimulation`)
 * @returns Riferimento al valore AuthContextValue con callback e ref reali
 */
function captureAuthContext(props: {
  readonly initialSession: AuthSession | null;
  readonly useLocalSimulation: boolean;
}): AuthContextValue {
  let captured: AuthContextValue | null = null;
  const AuthProbe: React.FC = () => {
    captured = useAuth();
    return null;
  };
  renderToStaticMarkup(
    React.createElement(AuthProvider, props, React.createElement(AuthProbe))
  );
  assert.ok(captured !== null, 'AuthContextValue deve essere catturato da AuthProvider');
  return captured;
}

/**
 * Popola tutti i 4 store IndexedDB canonici per verificare l'integrita del purge multi-store.
 */
async function seedAllFourIndexedDbStores(): Promise<void> {
  await athleteScopedStorage.setFavorites(
    { athleteId: 'ath_purge_test', siloPartition: 'silo2_club_bunker' },
    ['ex_squat_01']
  );
  await indexedDBService.set(STORE_WORKOUT_SESSIONS, {
    sessionId: 'sess_purge_01',
    athleteId: 'ath_purge_test',
    programId: 'prog_01',
    siloPartition: 'silo2_club_bunker',
    startedAt: '2026-12-07T10:00:00.000Z',
    status: 'completed',
    sets: [],
    totalVolumeKg: 1200,
    syncState: SYNC_STATE_PENDING,
    updatedAt: '2026-12-07T10:00:00.000Z',
  });
  await indexedDBService.set(STORE_STUDY_NOTES, {
    noteId: 'note_purge_01',
    userId: 'usr_medico_club_it',
    sourceId: 'src_01',
    title: 'Nota Clinica Riservata',
    content: 'Contenuto sensibile GDPR Art. 9',
    tags: ['clinical'],
    siloPartition: 'silo2_club_bunker',
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  });
  await indexedDBService.set(STORE_OFFLINE_QUEUE, {
    transactionId: 'tx_purge_01',
    idempotencyKey: 'idem_purge_01',
    userId: 'usr_medico_club_it',
    endpoint: '/api/v1/engine/vbt/calculate-profile',
    method: 'POST',
    payload: { sets: [] },
    siloPartition: 'silo2_club_bunker',
    status: 'pending',
    retryCount: 0,
    maxRetries: 5,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  });
}

/**
 * Esegue l'intera suite di test AuthContext, HttpEngineAdapter, IndexedDB purge, TierContext e GlobalHeader.
 */
async function main(): Promise<void> {
  console.log('=== RUNNING AUTH CONTEXT & JWT PRODUCTION HARDENING TESTS (TASK-010B) ===');

  // -------------------------------------------------------------
  // 1. Verifica TTL 900s, Scadenza Token, Silo & Costanti Endpoint
  // -------------------------------------------------------------
  console.log('[1/9] Testing JWT TTL (900s), expiration, Silo resolution, and endpoints...');
  assert.strictEqual(JWT_ACCESS_TOKEN_TTL_SECONDS, 900);
  assert.strictEqual(JWT_ACCESS_TOKEN_TTL_MS, 900000);
  assert.strictEqual(AUTH_ENDPOINT_CLUB_INVITE, '/api/v1/auth/club-invite');

  const simSession = buildSimulatedAuthSession(
    {
      email: 'medico@club.it',
      displayName: 'Dr. Rossi',
      tier: 'tier3',
      role: 'team_doctor',
      hasClinicalLicense: true,
      tenantId: 'club_elite_01',
    },
    TEST_NOW_MS
  );

  assert.strictEqual(simSession.claims.siloPartition, 'silo2_club_bunker');
  assert.strictEqual(simSession.claims.hasClinicalLicense, true);
  assert.strictEqual(simSession.claims.expiresAtMs - simSession.claims.issuedAtMs, 900000);
  assert.strictEqual(isJwtClaimsExpired(simSession.claims, TEST_NOW_MS + 899999), false);
  assert.strictEqual(isJwtClaimsExpired(simSession.claims, TEST_NOW_MS + 900000), true);
  assert.strictEqual(resolveSiloFromClaims('tier2', 'sc_coach'), 'silo1_pro');
  assert.strictEqual(resolveSiloFromClaims('tier3', 'researcher'), 'silo3_research');

  const coachSession = buildSimulatedAuthSession({
    email: 'coach@club.it',
    displayName: 'Coach Bianchi',
    tier: 'tier2',
    role: 'sc_coach',
    hasClinicalLicense: true,
  });
  assert.strictEqual(coachSession.claims.hasClinicalLicense, false);

  // -------------------------------------------------------------
  // 2. Verifica Runtime Type Guard isValidAuthSession (F-09)
  // -------------------------------------------------------------
  console.log('[2/9] Testing isValidAuthSession runtime type guard...');
  assert.strictEqual(isValidAuthSession(simSession), true);
  assert.strictEqual(isValidAuthSession(null), false);
  assert.strictEqual(isValidAuthSession('invalid'), false);
  assert.strictEqual(isValidAuthSession({ accessToken: '', claims: simSession.claims }), false);
  assert.strictEqual(
    isValidAuthSession({
      ...simSession,
      claims: { ...simSession.claims, tier: 'tier99' },
    }),
    false
  );
  assert.strictEqual(
    isValidAuthSession({
      ...simSession,
      claims: { ...simSession.claims, role: 'super_root' },
    }),
    false
  );
  assert.strictEqual(
    isValidAuthSession({
      ...simSession,
      claims: { ...simSession.claims, expiresAtMs: Number.NaN },
    }),
    false
  );

  // -------------------------------------------------------------
  // 3. Verifica PROD login() & register() Payload Stripping (F-04, F-09)
  // -------------------------------------------------------------
  console.log('[3/9] Testing PROD login() & register() payload stripping and malformed response rejection...');
  const originalFetch = globalThis.fetch;
  try {
    const capturedRequests: Array<{ readonly url: string; readonly body: Record<string, unknown> }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      const parsedBody = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      capturedRequests.push({ url, body: parsedBody });
      return createMockJsonResponse(200, simSession);
    }) as typeof globalThis.fetch;

    const prodAuth = captureAuthContext({ initialSession: null, useLocalSimulation: false });
    await prodAuth.login({
      email: 'medico@club.it',
      password: 'secret-password',
      requestedTier: 'tier3',
      requestedRole: 'team_doctor',
      hasClinicalLicense: true,
      tenantId: 'injected_tenant',
    });

    assert.strictEqual(capturedRequests.length, 1);
    assert.strictEqual(capturedRequests[0].url, AUTH_ENDPOINT_LOGIN);
    assert.deepStrictEqual(Object.keys(capturedRequests[0].body).sort(), ['email', 'password']);
    assert.strictEqual(capturedRequests[0].body.requestedTier, undefined);
    assert.strictEqual(capturedRequests[0].body.requestedRole, undefined);
    assert.strictEqual(capturedRequests[0].body.hasClinicalLicense, undefined);
    assert.strictEqual(capturedRequests[0].body.tenantId, undefined);

    await prodAuth.register({
      email: 'nuovo@club.it',
      displayName: 'Nuovo Utente',
      tier: 'tier3',
      role: 'admin',
      companyCode: 'CLUB-2026',
    });

    assert.strictEqual(capturedRequests.length, 2);
    assert.strictEqual(capturedRequests[1].url, AUTH_ENDPOINT_REGISTER);
    assert.deepStrictEqual(
      Object.keys(capturedRequests[1].body).sort(),
      ['companyCode', 'displayName', 'email']
    );
    assert.strictEqual(capturedRequests[1].body.tier, undefined);
    assert.strictEqual(capturedRequests[1].body.role, undefined);

    // Verifica rifiuto risposta JSON malformata dal BFF
    globalThis.fetch = (async (): Promise<Response> =>
      createMockJsonResponse(200, { accessToken: 'tok', claims: { sub: '' } })) as typeof globalThis.fetch;

    await assert.rejects(
      () => prodAuth.login({ email: 'bad@club.it', password: 'pw' }),
      /non valida/i
    );

    // -------------------------------------------------------------
    // 4. Verifica PROD logout() con Bearer & Purge Storage
    // -------------------------------------------------------------
    console.log('[4/9] Testing PROD logout() Bearer dispatch and IndexedDB purge...');
    await seedAllFourIndexedDbStores();
    let logoutAuthHeader: string | undefined;
    let logoutUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      logoutUrl = typeof input === 'string' ? input : input.toString();
      const headers = init?.headers as Record<string, string> | undefined;
      logoutAuthHeader = headers?.Authorization;
      return createMockJsonResponse(200, { ok: true });
    }) as typeof globalThis.fetch;

    const authedProd = captureAuthContext({ initialSession: simSession, useLocalSimulation: false });
    await authedProd.logout();

    assert.strictEqual(logoutUrl, AUTH_ENDPOINT_LOGOUT);
    assert.strictEqual(logoutAuthHeader, `Bearer ${simSession.accessToken}`);
    assert.strictEqual((await indexedDBService.getAll(STORE_FAVORITES_CACHE)).length, 0);
    assert.strictEqual((await indexedDBService.getAll(STORE_WORKOUT_SESSIONS)).length, 0);
    assert.strictEqual((await indexedDBService.getAll(STORE_STUDY_NOTES)).length, 0);
    assert.strictEqual((await indexedDBService.getAll(STORE_OFFLINE_QUEUE)).length, 0);

    // -------------------------------------------------------------
    // 5. Verifica PROD refreshSession() 401 Auto-Logout & Single-Flight Lock (F-05)
    // -------------------------------------------------------------
    console.log('[5/9] Testing PROD refreshSession() single-flight lock and 401 auto-logout...');
    let refreshCallCount = 0;
    const rotatedSession = buildSimulatedAuthSession(
      {
        email: simSession.claims.email,
        displayName: simSession.claims.displayName,
        tier: simSession.claims.tier,
        role: simSession.claims.role,
        hasClinicalLicense: simSession.claims.hasClinicalLicense,
        tenantId: simSession.claims.tenantId,
      },
      TEST_NOW_MS + 1000
    );

    globalThis.fetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === AUTH_ENDPOINT_REFRESH) {
        refreshCallCount += 1;
        await new Promise((resolve) => setTimeout(resolve, MOCK_REFRESH_DELAY_MS));
        return createMockJsonResponse(200, rotatedSession);
      }
      return createMockJsonResponse(200, { ok: true });
    }) as typeof globalThis.fetch;

    const concurrentAuth = captureAuthContext({ initialSession: simSession, useLocalSimulation: false });
    const [resA, resB, resC] = await Promise.all([
      concurrentAuth.refreshSession(),
      concurrentAuth.refreshSession(),
      concurrentAuth.refreshSession(),
    ]);

    assert.strictEqual(refreshCallCount, EXPECTED_SINGLE_CALL);
    assert.strictEqual(resA?.accessToken, rotatedSession.accessToken);
    assert.strictEqual(resB?.accessToken, rotatedSession.accessToken);
    assert.strictEqual(resC?.accessToken, rotatedSession.accessToken);

    // Verifica auto-logout + purge su 401 Unauthorized durante refreshSession
    await seedAllFourIndexedDbStores();
    let logoutTriggeredOn401 = false;
    globalThis.fetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === AUTH_ENDPOINT_REFRESH) {
        return createMockJsonResponse(401, { message: 'Refresh token revoked' });
      }
      if (url === AUTH_ENDPOINT_LOGOUT) {
        logoutTriggeredOn401 = true;
        return createMockJsonResponse(200, { ok: true });
      }
      return createMockJsonResponse(500, {});
    }) as typeof globalThis.fetch;

    const expiredAuth = captureAuthContext({ initialSession: simSession, useLocalSimulation: false });
    const refreshAfter401 = await expiredAuth.refreshSession();
    assert.strictEqual(refreshAfter401, null);
    assert.strictEqual(logoutTriggeredOn401, true);
    assert.strictEqual((await indexedDBService.getAll(STORE_OFFLINE_QUEUE)).length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // -------------------------------------------------------------
  // 6. Verifica HttpEngineAdapter 401 -> onUnauthorized -> Single Retry (F-01)
  // -------------------------------------------------------------
  console.log('[6/9] Testing HttpEngineAdapter 401 single-retry via onUnauthorized...');
  const authHeadersSeen: string[] = [];
  let onUnauthorizedCount = 0;

  const adapter = createEngineClient({
    useCloudBackend: true,
    apiBaseUrl: TEST_API_BASE_URL,
    getAuthToken: () => 'expired_token_v1',
    getClubTenantId: () => 'club_elite_01',
    onUnauthorized: async () => {
      onUnauthorizedCount += 1;
      return 'refreshed_token_v2';
    },
    fetchFn: async (_input, init) => {
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      authHeadersSeen.push(hdrs[HEADER_AUTHORIZATION] ?? '');
      if (authHeadersSeen.length === 1) {
        return createMockJsonResponse(401, { message: 'Token expired' });
      }
      return createMockJsonResponse(200, {
        query: 'vbt',
        totalFound: 0,
        chunks: [],
      });
    },
  });

  const ragResult = await adapter.queryRag({ query: 'vbt', limit: 3 });
  assert.strictEqual(ragResult.data.query, 'vbt');
  assert.strictEqual(onUnauthorizedCount, EXPECTED_SINGLE_CALL);
  assert.strictEqual(authHeadersSeen.length, EXPECTED_RETRY_CALLS);
  assert.strictEqual(authHeadersSeen[0], 'Bearer expired_token_v1');
  assert.strictEqual(authHeadersSeen[1], 'Bearer refreshed_token_v2');

  // Verifica nessun loop infinito se anche il retry risponde 401
  let persistent401FetchCalls = 0;
  let persistent401RefreshCalls = 0;
  const failingAdapter = new HttpEngineAdapter({
    baseUrl: TEST_API_BASE_URL,
    getAuthToken: () => 'stale_token',
    onUnauthorized: async () => {
      persistent401RefreshCalls += 1;
      return 'still_invalid_token';
    },
    fetchFn: async () => {
      persistent401FetchCalls += 1;
      return createMockJsonResponse(401, { message: 'Still unauthorized' });
    },
  });

  await assert.rejects(
    () => failingAdapter.queryRag({ query: 'vbt', limit: 1 }),
    (err: unknown) => err instanceof ApiGatewayError && err.status === 401
  );
  assert.strictEqual(persistent401FetchCalls, EXPECTED_RETRY_CALLS);
  assert.strictEqual(persistent401RefreshCalls, EXPECTED_SINGLE_CALL);

  // -------------------------------------------------------------
  // 7. Verifica Purge 4 Store IndexedDB + FAVORITES_UPDATED_EVENT + User Switch (F-02)
  // -------------------------------------------------------------
  console.log('[7/9] Testing 4-store IndexedDB purge, FAVORITES_UPDATED_EVENT, and user-switch purge...');
  await seedAllFourIndexedDbStores();

  const dispatchedEvents: CustomEvent[] = [];
  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const previousWindow = globalRecord.window;
  globalRecord.window = {
    dispatchEvent: (event: Event): boolean => {
      dispatchedEvents.push(event as CustomEvent);
      return true;
    },
  };

  try {
    await athleteScopedStorage.purgeSessionStorage();
  } finally {
    if (previousWindow === undefined) {
      delete globalRecord.window;
    } else {
      globalRecord.window = previousWindow;
    }
  }

  assert.strictEqual((await indexedDBService.getAll(STORE_FAVORITES_CACHE)).length, 0);
  assert.strictEqual((await indexedDBService.getAll(STORE_WORKOUT_SESSIONS)).length, 0);
  assert.strictEqual((await indexedDBService.getAll(STORE_STUDY_NOTES)).length, 0);
  assert.strictEqual((await indexedDBService.getAll(STORE_OFFLINE_QUEUE)).length, 0);
  assert.strictEqual(
    dispatchedEvents.some((ev) => ev.type === FAVORITES_UPDATED_EVENT && ev.detail == null),
    true,
    'purgeSessionStorage deve emettere FAVORITES_UPDATED_EVENT senza detail per azzerare useFavorites'
  );

  // Verifica user-switch purge tramite AuthProvider (User A -> User B)
  await seedAllFourIndexedDbStores();
  const switchAuth = captureAuthContext({ initialSession: simSession, useLocalSimulation: true });
  await switchAuth.login({ email: 'altro_utente@club.it', requestedTier: 'tier2', requestedRole: 'sc_coach' });
  assert.strictEqual((await indexedDBService.getAll(STORE_WORKOUT_SESSIONS)).length, 0);
  assert.strictEqual((await indexedDBService.getAll(STORE_STUDY_NOTES)).length, 0);
  assert.strictEqual((await indexedDBService.getAll(STORE_OFFLINE_QUEUE)).length, 0);

  // -------------------------------------------------------------
  // 8. Verifica TierContext PROD: Authenticated, Unauthenticated Fallback & Malformed Claims (F-03)
  // -------------------------------------------------------------
  console.log('[8/9] Testing TierContext PROD authenticated, unauthenticated fallback, and malformed claims...');
  const TierProbe: React.FC = () => {
    const { tier, role, hasClinicalLicense, dataSilo, simulatorEnabled, isClinical } = useTier();
    return React.createElement(
      'div',
      null,
      `${tier}|${role}|${String(hasClinicalLicense)}|${dataSilo}|${String(simulatorEnabled)}|${String(isClinical)}`
    );
  };

  const prodAuthedHtml = renderToStaticMarkup(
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
    prodAuthedHtml.includes('tier3|team_doctor|true|silo2_club_bunker|false|true'),
    `Expected authenticated PROD claims in TierContext, got: ${prodAuthedHtml}`
  );

  // Unauthenticated PROD deve ignorare defaultTier/defaultRole elevati e applicare privilegio minimo
  const prodUnauthedHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      { initialSession: null, useLocalSimulation: false },
      React.createElement(
        TierProvider,
        {
          simulatorEnabled: false,
          persistState: false,
          defaultTier: 'tier3',
          defaultRole: 'team_doctor',
          defaultClinicalLicense: true,
        },
        React.createElement(TierProbe)
      )
    )
  );
  assert.ok(
    prodUnauthedHtml.includes('tier1|athlete|false|silo1_consumer|false|false'),
    `Expected least-privilege fallback for unauthenticated PROD, got: ${prodUnauthedHtml}`
  );

  // Malformed claim { tier: 'tier1', role: 'team_doctor', hasClinicalLicense: true } normalizzato
  const malformedSession: AuthSession = {
    accessToken: 'jwt_malformed_claims',
    claims: {
      ...simSession.claims,
      tier: 'tier1',
      role: 'team_doctor',
      hasClinicalLicense: true,
    },
  };
  const prodMalformedHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      { initialSession: malformedSession, useLocalSimulation: false },
      React.createElement(
        TierProvider,
        { simulatorEnabled: false, persistState: false },
        React.createElement(TierProbe)
      )
    )
  );
  assert.ok(
    prodMalformedHtml.includes('tier1|athlete|false|silo1_consumer|false|false'),
    `Expected malformed claim normalization in PROD TierContext, got: ${prodMalformedHtml}`
  );

  // -------------------------------------------------------------
  // 9. Verifica GlobalHeader PROD Unauthenticated Rendering (F-06)
  // -------------------------------------------------------------
  console.log('[9/9] Testing GlobalHeader PROD unauthenticated rendering (no dev simulator button)...');
  const headerProdUnauthedHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      { initialSession: null, useLocalSimulation: false },
      React.createElement(
        TierProvider,
        { simulatorEnabled: false, persistState: false },
        React.createElement(
          AthleteProvider,
          { enforceSingleAthlete: true },
          React.createElement(
            BleProvider,
            { allowedTier: 'tier1' },
            React.createElement(GlobalHeader, { defaultSessionPopoverOpen: true })
          )
        )
      )
    )
  );
  assert.strictEqual(
    headerProdUnauthedHtml.includes('Accedi (Simulatore Dev)'),
    false,
    'GlobalHeader in PROD non autenticato non deve mai mostrare il pulsante Simulatore Dev'
  );
  assert.strictEqual(
    headerProdUnauthedHtml.includes(AUTH_REQUIRED_NOTICE),
    true,
    'GlobalHeader in PROD non autenticato deve mostrare l avviso read-only di accesso richiesto'
  );

  const headerDevUnauthedHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      { initialSession: null, useLocalSimulation: true },
      React.createElement(
        TierProvider,
        { simulatorEnabled: true, persistState: false },
        React.createElement(
          AthleteProvider,
          { enforceSingleAthlete: true },
          React.createElement(
            BleProvider,
            { allowedTier: 'tier1' },
            React.createElement(GlobalHeader, { defaultSessionPopoverOpen: true })
          )
        )
      )
    )
  );
  assert.strictEqual(
    headerDevUnauthedHtml.includes('Accedi (Simulatore Dev)'),
    true,
    'GlobalHeader in DEV con simulatorEnabled=true deve mostrare il pulsante Simulatore Dev'
  );

  console.log('ALL AUTH CONTEXT TESTS (TASK-010B) PASSED.');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
