/**
 * src/context/AuthContext.tsx
 * Provider di autenticazione JWT e gestione sessione sicura per T7 Workout Platform (TASK-010B).
 * Gestisce ciclo di vita accessToken (TTL 900s), silent refresh su 401 Unauthorized,
 * flussi BFF (/api/v1/auth/*) con fallback locale in sviluppo e purge completo della sessione al logout.
 * Conforme a ADR-01 (Thin Client), ADR-02 (3 Silos), GDPR Art. 9, Regola 01 e Regola 02.
 */

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  DataSiloPartition,
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  SILO3_RESEARCH,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  TierLevel,
  UserRole
} from '../types/tier';
import { athleteScopedStorage } from '../services/storage/athlete-scoped-storage';
import { canHoldClinicalLicense, resolveDefaultSimulatorEnabled } from './TierContext';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE AUTH & JWT (REGOLA 02)
// ============================================================================

export const JWT_ACCESS_TOKEN_TTL_SECONDS = 900;
export const JWT_ACCESS_TOKEN_TTL_MS = JWT_ACCESS_TOKEN_TTL_SECONDS * 1000;
export const AUTH_ENDPOINT_LOGIN = '/api/v1/auth/login';
export const AUTH_ENDPOINT_REGISTER = '/api/v1/auth/register';
export const AUTH_ENDPOINT_REFRESH = '/api/v1/auth/refresh';
export const AUTH_ENDPOINT_LOGOUT = '/api/v1/auth/logout';
export const HTTP_STATUS_UNAUTHORIZED = 401;

const DEFAULT_TENANT_ID = 'tenant_consumer_default';
const DEFAULT_USER_EMAIL = 'atleta@t7workout.local';
const DEFAULT_DISPLAY_NAME = 'Marco Rossi';
const AUTH_ERROR_OUTSIDE_PROVIDER = 'useAuth deve essere utilizzato dentro un AuthProvider.';

// ============================================================================
// INTERFACCE DI SESSIONE & CLAIM JWT
// ============================================================================

export interface JwtClaims {
  readonly sub: string;
  readonly email: string;
  readonly displayName: string;
  readonly tier: TierLevel;
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly tenantId: string;
  readonly siloPartition: DataSiloPartition;
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
}

export interface AuthSession {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly claims: JwtClaims;
}

export interface LoginCredentials {
  readonly email: string;
  readonly password?: string;
  readonly requestedTier?: TierLevel;
  readonly requestedRole?: UserRole;
  readonly hasClinicalLicense?: boolean;
  readonly tenantId?: string;
}

export interface RegisterPayload {
  readonly email: string;
  readonly displayName: string;
  readonly tier?: TierLevel;
  readonly role?: UserRole;
  readonly companyCode?: string;
}

export interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly claims: JwtClaims | null;
  readonly isAuthenticated: boolean;
  readonly isRefreshing: boolean;
  readonly authError: string | null;
  readonly isTokenExpired: boolean;
  readonly login: (credentials: LoginCredentials) => Promise<AuthSession>;
  readonly register: (payload: RegisterPayload) => Promise<AuthSession>;
  readonly refreshSession: () => Promise<AuthSession | null>;
  readonly logout: () => Promise<void>;
  readonly getValidAccessToken: () => Promise<string | undefined>;
}

// ============================================================================
// HELPER PURI DI RISOLUZIONE CLAIM & VALIDAZIONE TOKEN
// ============================================================================

/**
 * Risolve la partizione Silo deterministica dai claim di tier e ruolo (ADR-02).
 * @param tier Livello di abbonamento dell'utente
 * @param role Ruolo RBAC assegnato
 * @returns Partizione Silo di appartenenza
 */
export function resolveSiloFromClaims(tier: TierLevel, role: UserRole): DataSiloPartition {
  if (tier === TIER_LEVEL_ELITE) {
    if (role === 'researcher') {
      return SILO3_RESEARCH;
    }
    if (role === 'athlete') {
      return SILO1_CONSUMER;
    }
    return SILO2_CLUB_BUNKER;
  }
  if (tier === TIER_LEVEL_PRO) {
    return SILO1_PRO;
  }
  return SILO1_CONSUMER;
}

/**
 * Verifica in modo puro se un token JWT (tramite `expiresAtMs`) risulta scaduto.
 * @param claims Claim JWT della sessione attiva
 * @param nowMs Timestamp corrente in millisecondi (default `Date.now()`)
 * @returns true se la sessione e scaduta o assente
 */
export function isJwtClaimsExpired(claims: JwtClaims | null, nowMs: number = Date.now()): boolean {
  if (!claims) {
    return true;
  }
  return nowMs >= claims.expiresAtMs;
}

/**
 * Costruisce una sessione locale deterministica per sviluppo e collaudo (TTL 900s).
 * @param params Parametri identitari e di ruolo richiesti
 * @param nowMs Timestamp di emissione
 * @returns Oggetto AuthSession completo con scadenza a 900 secondi
 */
export function buildSimulatedAuthSession(
  params: {
    readonly email: string;
    readonly displayName: string;
    readonly tier: TierLevel;
    readonly role: UserRole;
    readonly hasClinicalLicense: boolean;
    readonly tenantId?: string;
  },
  nowMs: number = Date.now()
): AuthSession {
  const safeLicense = params.hasClinicalLicense && canHoldClinicalLicense(params.tier, params.role);
  const siloPartition = resolveSiloFromClaims(params.tier, params.role);
  const claims: JwtClaims = {
    sub: `usr_${params.email.replace(/[^a-z0-9]/gi, '_').toLowerCase()}`,
    email: params.email,
    displayName: params.displayName,
    tier: params.tier,
    role: params.role,
    hasClinicalLicense: safeLicense,
    tenantId: params.tenantId ?? DEFAULT_TENANT_ID,
    siloPartition,
    issuedAtMs: nowMs,
    expiresAtMs: nowMs + JWT_ACCESS_TOKEN_TTL_MS
  };

  return {
    accessToken: `sim_jwt_${claims.sub}_${nowMs}`,
    refreshToken: `sim_rt_${claims.sub}_${nowMs}`,
    claims
  };
}

// ============================================================================
// REACT CONTEXT E PROVIDER
// ============================================================================

export const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  readonly children?: React.ReactNode;
  readonly initialSession?: AuthSession | null;
  readonly useLocalSimulation?: boolean;
}

/**
 * Provider globale per autenticazione JWT, refresh su 401 e purge IndexedDB al logout.
 * @param props Figli React, sessione iniziale opzionale e flag simulazione dev
 * @returns Provider AuthContext
 */
export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  initialSession = null,
  useLocalSimulation = resolveDefaultSimulatorEnabled()
}) => {
  const [session, setSession] = useState<AuthSession | null>(initialSession);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const lastSubjectRef = useRef<string | null>(initialSession?.claims.sub ?? null);

  const purgeIfSubjectChanged = useCallback(async (nextSub: string | null): Promise<void> => {
    if (lastSubjectRef.current && lastSubjectRef.current !== nextSub) {
      await athleteScopedStorage.purgeSessionStorage();
    }
    lastSubjectRef.current = nextSub;
  }, []);

  const login = useCallback(async (credentials: LoginCredentials): Promise<AuthSession> => {
    setAuthError(null);
    const email = credentials.email.trim() || DEFAULT_USER_EMAIL;
    const tier = credentials.requestedTier ?? TIER_LEVEL_CONSUMER;
    const role = credentials.requestedRole ?? 'athlete';
    const hasClinicalLicense = Boolean(credentials.hasClinicalLicense);

    if (useLocalSimulation) {
      const nextSession = buildSimulatedAuthSession({
        email,
        displayName: DEFAULT_DISPLAY_NAME,
        tier,
        role,
        hasClinicalLicense,
        tenantId: credentials.tenantId
      });
      await purgeIfSubjectChanged(nextSession.claims.sub);
      setSession(nextSession);
      return nextSession;
    }

    const response = await fetch(AUTH_ENDPOINT_LOGIN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    });
    if (!response.ok) {
      const msg = `Autenticazione fallita (HTTP ${response.status}).`;
      setAuthError(msg);
      throw new Error(msg);
    }
    const nextSession = (await response.json()) as AuthSession;
    await purgeIfSubjectChanged(nextSession.claims.sub);
    setSession(nextSession);
    return nextSession;
  }, [useLocalSimulation, purgeIfSubjectChanged]);

  const register = useCallback(async (payload: RegisterPayload): Promise<AuthSession> => {
    setAuthError(null);
    if (useLocalSimulation) {
      const nextSession = buildSimulatedAuthSession({
        email: payload.email.trim() || DEFAULT_USER_EMAIL,
        displayName: payload.displayName.trim() || DEFAULT_DISPLAY_NAME,
        tier: payload.tier ?? TIER_LEVEL_CONSUMER,
        role: payload.role ?? 'athlete',
        hasClinicalLicense: false
      });
      await purgeIfSubjectChanged(nextSession.claims.sub);
      setSession(nextSession);
      return nextSession;
    }

    const response = await fetch(AUTH_ENDPOINT_REGISTER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      const msg = `Registrazione fallita (HTTP ${response.status}).`;
      setAuthError(msg);
      throw new Error(msg);
    }
    const nextSession = (await response.json()) as AuthSession;
    await purgeIfSubjectChanged(nextSession.claims.sub);
    setSession(nextSession);
    return nextSession;
  }, [useLocalSimulation, purgeIfSubjectChanged]);

  const logout = useCallback(async (): Promise<void> => {
    setAuthError(null);
    if (!useLocalSimulation && session?.accessToken) {
      try {
        await fetch(AUTH_ENDPOINT_LOGOUT, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.accessToken}` }
        });
      } catch {
        // Logout locale garantito anche in assenza di rete
      }
    }
    setSession(null);
    lastSubjectRef.current = null;
    await athleteScopedStorage.purgeSessionStorage();
  }, [useLocalSimulation, session]);

  const refreshSession = useCallback(async (): Promise<AuthSession | null> => {
    if (!session) {
      return null;
    }
    setIsRefreshing(true);
    setAuthError(null);
    try {
      if (useLocalSimulation) {
        const refreshed = buildSimulatedAuthSession({
          email: session.claims.email,
          displayName: session.claims.displayName,
          tier: session.claims.tier,
          role: session.claims.role,
          hasClinicalLicense: session.claims.hasClinicalLicense,
          tenantId: session.claims.tenantId
        });
        setSession(refreshed);
        return refreshed;
      }

      const response = await fetch(AUTH_ENDPOINT_REFRESH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken })
      });
      if (response.status === HTTP_STATUS_UNAUTHORIZED || !response.ok) {
        await logout();
        setAuthError('Sessione scaduta: effettuare nuovamente il login.');
        return null;
      }
      const refreshed = (await response.json()) as AuthSession;
      setSession(refreshed);
      return refreshed;
    } finally {
      setIsRefreshing(false);
    }
  }, [session, useLocalSimulation, logout]);

  const getValidAccessToken = useCallback(async (): Promise<string | undefined> => {
    if (!session) {
      return undefined;
    }
    if (!isJwtClaimsExpired(session.claims)) {
      return session.accessToken;
    }
    const refreshed = await refreshSession();
    return refreshed?.accessToken;
  }, [session, refreshSession]);

  const value = useMemo<AuthContextValue>(() => {
    const claims = session?.claims ?? null;
    return {
      session,
      claims,
      isAuthenticated: session !== null,
      isRefreshing,
      authError,
      isTokenExpired: isJwtClaimsExpired(claims),
      login,
      register,
      refreshSession,
      logout,
      getValidAccessToken
    };
  }, [session, isRefreshing, authError, login, register, refreshSession, logout, getValidAccessToken]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

/**
 * Restituisce il contesto di autenticazione attivo, lanciando errore se usato fuori da AuthProvider.
 * @returns Valore corrente di AuthContextValue
 */
export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error(AUTH_ERROR_OUTSIDE_PROVIDER);
  }
  return ctx;
}
