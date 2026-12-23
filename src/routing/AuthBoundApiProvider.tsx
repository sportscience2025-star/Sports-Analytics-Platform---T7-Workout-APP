/**
 * src/routing/AuthBoundApiProvider.tsx
 * Scopo: Bridge React che collega AuthContext all'adapter API di EngineApiProvider,
 *        registra i callback di autenticazione nel registro globale e gestisce il
 *        ciclo di vita del SyncDrainWorker offline-first.
 * Usato da: src/App.tsx, src/routing/index.ts.
 * Dipende da: src/hooks/useAuth.ts, src/services/api/api-client.ts,
 *             src/services/api/useEngineApi.tsx, src/services/api/auth-context-registry.ts.
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';
import { createEngineClient, SyncDrainWorker } from '../services/api/api-client';
import { EngineApiProvider } from '../services/api/useEngineApi';
import {
  clearApiAuthCallbacks,
  registerApiAuthCallbacks,
  type ApiAuthCallbacks
} from '../services/api/auth-context-registry';

/**
 * Proprietà accettate dal componente `AuthBoundApiProvider`.
 */
export interface AuthBoundApiProviderProps {
  readonly children: React.ReactNode;
}

/**
 * Collega AuthContext (JWT Bearer, tenant Club e silent refresh su HTTP 401)
 * all'adapter API esposto tramite EngineApiProvider, registra i callback nel registro globale
 * per i client singleton e avvia il SyncDrainWorker offline-first.
 * @param props Figli React da avvolgere nel contesto API autenticato
 * @returns EngineApiProvider configurato con i callback auth più recenti tramite ref
 */
export const AuthBoundApiProvider: React.FC<AuthBoundApiProviderProps> = ({ children }) => {
  const auth = useAuth();
  const authRef = useRef(auth);
  authRef.current = auth;

  const authCallbacks = useMemo<ApiAuthCallbacks>(
    () => ({
      getAuthToken: () => authRef.current.getValidAccessToken(),
      getClubTenantId: () => authRef.current.claims?.tenantId,
      onUnauthorized: async () => {
        const refreshed = await authRef.current.refreshSession();
        return refreshed?.accessToken ?? null;
      }
    }),
    []
  );

  // Registrazione immediata tramite ref per rendere disponibili i callback auth fin dal primo render
  registerApiAuthCallbacks(authCallbacks);

  useEffect(() => {
    registerApiAuthCallbacks(authCallbacks);
    const syncWorker = new SyncDrainWorker({
      getAuthToken: () => authRef.current.getValidAccessToken()
    });
    syncWorker.start();
    return () => {
      syncWorker.stop();
      clearApiAuthCallbacks();
    };
  }, [authCallbacks]);

  const adapter = useMemo(
    () =>
      createEngineClient({
        getAuthToken: authCallbacks.getAuthToken,
        getClubTenantId: authCallbacks.getClubTenantId,
        onUnauthorized: authCallbacks.onUnauthorized
      }),
    [authCallbacks]
  );

  return <EngineApiProvider adapter={adapter}>{children}</EngineApiProvider>;
};
