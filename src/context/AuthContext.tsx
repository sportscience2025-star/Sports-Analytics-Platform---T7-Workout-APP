/**
 * src/context/AuthContext.tsx
 * Provider di autenticazione JWT e gestione sessione sicura per T7 Workout Platform (TASK-010B).
 * Gestisce ciclo di vita accessToken (TTL 900s), silent refresh su 401 Unauthorized,
 * flussi BFF (/api/v1/auth/*) con fallback locale in sviluppo e purge completo della sessione al logout.
 * Conforme a ADR-01 (Thin Client), ADR-02 (3 Silos), GDPR Art. 9, Regola 01 e Regola 02.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DataSiloPartition,
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  SILO3_RESEARCH,
  TIER_LEVEL_CONSUMER,
  TierLevel,
  UserRole
} from '../types/tier';
import { athleteScopedStorage } from '../services/storage/athlete-scoped-storage';
import {
  canHoldClinicalLicense,
  isValidRole,
  isValidTier,
  resolveDataSilo,
  resolveDefaultSimulatorEnabled
} from '../utils/rbac-policy';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE AUTH & JWT (REGOLA 02)
// ============================================================================

export const JWT_ACCESS_TOKEN_TTL_SECONDS = 900;
export const JWT_ACCESS_TOKEN_TTL_MS = JWT_ACCESS_TOKEN_TTL_SECONDS * 1000;
export const AUTH_ENDPOINT_LOGIN = '/api/v1/auth/login';
export const AUTH_ENDPOINT_REGISTER = '/api/v1/auth/register';
export const AUTH_ENDPOINT_REFRESH = '/api/v1/auth/refresh';
export const AUTH_ENDPOINT_LOGOUT = '/api/v1/auth/logout';
export const AUTH_ENDPOINT_CLUB_INVITE = '/api/v1/auth/club-invite';
export const HTTP_STATUS_UNAUTHORIZED = 401;

const DEFAULT_TENANT_ID = 'tenant_consumer_default';
const DEFAULT_USER_EMAIL = 'atleta@t7workout.local';
const DEFAULT_DISPLAY_NAME = 'Atleta Demo';
const AUTH_ERROR_OUTSIDE_PROVIDER = 'useAuth deve essere utilizzato dentro un AuthProvider.';
const AUTH_ERROR_INVALID_SESSION = 'Risposta di sessione dal server non valida o incompleta.';
const AUTH_ERROR_SESSION_EXPIRED = 'Sessione scaduta: effettuare nuovamente il login.';
const VALID_SILO_PARTITIONS: readonly DataSiloPartition[] = Object.freeze([
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  SILO3_RESEARCH
]);

const ROLE_SIMULATOR_DISPLAY_NAMES: Readonly<Record<UserRole, string>> = Object.freeze({
  athlete: 'Atleta Demo',
  head_coach: 'Allenatore Capo',
  sc_coach: 'Preparatore Atletico',
  physiotherapist: 'Fisioterapista',
  team_doctor: 'Medico Sociale',
  sports_doctor: 'Medico dello Sport',
  clinical_nutritionist: 'Biologo Nutrizionista',
  dietitian: 'Dietista',
  match_analyst: 'Match Analyst',
  researcher: 'Ricercatore',
  admin: 'Amministratore Club'
});

const ROLE_SIMULATOR_EMAILS: Readonly<Record<UserRole, string>> = Object.freeze({
  athlete: 'atleta@t7workout.local',
  head_coach: 'coach@t7workout.local',
  sc_coach: 'coach@t7workout.local',
  physiotherapist: 'staff.sanitario@t7workout.local',
  team_doctor: 'staff.sanitario@t7workout.local',
  sports_doctor: 'staff.sanitario@t7workout.local',
  clinical_nutritionist: 'staff.sanitario@t7workout.local',
  dietitian: 'staff.sanitario@t7workout.local',
  match_analyst: 'analyst@t7workout.local',
  researcher: 'ricerca@t7workout.local',
  admin: 'admin@t7workout.local'
});

/**
 * Restituisce nome visualizzato ed email coerenti per il simulatore locale in base al ruolo attivo.
 * @param role Ruolo utente attivo
 * @returns Oggetto con email ed etichetta nome coerenti con il ruolo
 */
export function resolveSimulatedUserProfile(role: UserRole): {
  readonly email: string;
  readonly displayName: string;
} {
  return {
    email: ROLE_SIMULATOR_EMAILS[role] ?? DEFAULT_USER_EMAIL,
    displayName: ROLE_SIMULATOR_DISPLAY_NAMES[role] ?? DEFAULT_DISPLAY_NAME
  };
}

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
  readonly displayName?: string;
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
 * Alias del modulo foglia `resolveDataSilo` per evitare duplicazione (F-08).
 */
export const resolveSiloFromClaims = resolveDataSilo;

/**
 * Type guard runtime per verificare la validita strutturale di una risposta JSON AuthSession dal BFF (F-09).
 *
 * @param value - Payload sconosciuto deserializzato da JSON
 * @returns true se il payload rispetta integralmente il contratto AuthSession e JwtClaims
 */
export function isValidAuthSession(value: unknown): value is AuthSession {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.accessToken !== 'string' || candidate.accessToken.trim().length === 0) {
    return false;
  }
  if (candidate.refreshToken !== undefined && typeof candidate.refreshToken !== 'string') {
    return false;
  }
  const rawClaims = candidate.claims;
  if (typeof rawClaims !== 'object' || rawClaims === null || Array.isArray(rawClaims)) {
    return false;
  }
  const claims = rawClaims as Record<string, unknown>;
  return (
    typeof claims.sub === 'string' &&
    claims.sub.trim().length > 0 &&
    typeof claims.email === 'string' &&
    claims.email.trim().length > 0 &&
    typeof claims.displayName === 'string' &&
    isValidTier(claims.tier) &&
    isValidRole(claims.role) &&
    typeof claims.hasClinicalLicense === 'boolean' &&
    typeof claims.tenantId === 'string' &&
    typeof claims.siloPartition === 'string' &&
    VALID_SILO_PARTITIONS.includes(claims.siloPartition as DataSiloPartition) &&
    typeof claims.issuedAtMs === 'number' &&
    Number.isFinite(claims.issuedAtMs) &&
    typeof claims.expiresAtMs === 'number' &&
    Number.isFinite(claims.expiresAtMs)
  );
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
  const [expiryTick, setExpiryTick] = useState<number>(0);
  const lastSubjectRef = useRef<string | null>(initialSession?.claims.sub ?? null);
  const inFlightRefreshRef = useRef<Promise<AuthSession | null> | null>(null);

  // Aggiorna automaticamente lo stato `isTokenExpired` quando viene raggiunta la scadenza del token
  useEffect(() => {
    const expiresAtMs = session?.claims.expiresAtMs;
    if (expiresAtMs === undefined || !Number.isFinite(expiresAtMs)) {
      return;
    }
    const remainingMs = expiresAtMs - Date.now();
    if (remainingMs <= 0) {
      return;
    }
    const timerId = setTimeout(() => {
      setExpiryTick((prev) => prev + 1);
    }, remainingMs);
    return () => {
      clearTimeout(timerId);
    };
  }, [session?.claims.expiresAtMs]);

  /**
   * Svuota IndexedDB e cache di sessione quando cambia il soggetto autenticato (`sub`) tra due login/refresh.
   *
   * @param nextSub - Identificativo `sub` della nuova sessione (o `null` al logout)
   */
  const purgeIfSubjectChanged = useCallback(async (nextSub: string | null): Promise<void> => {
    if (lastSubjectRef.current && lastSubjectRef.current !== nextSub) {
      await athleteScopedStorage.purgeSessionStorage();
    }
    lastSubjectRef.current = nextSub;
  }, []);

  /**
   * Esegue il login utente: in modalita dev usa sessione simulata, in produzione invia al BFF
   * esclusivamente email e password (stripping di tutti i campi di privilegio client-side, F-04).
   *
   * @param credentials - Credenziali di accesso utente
   * @returns Nuova AuthSession validata
   */
  const login = useCallback(async (credentials: LoginCredentials): Promise<AuthSession> => {
    setAuthError(null);
    const tier = credentials.requestedTier ?? TIER_LEVEL_CONSUMER;
    const role = credentials.requestedRole ?? 'athlete';
    const roleProfile = resolveSimulatedUserProfile(role);
    const email = credentials.email.trim() || roleProfile.email;
    const displayName = credentials.displayName?.trim() || roleProfile.displayName;
    const hasClinicalLicense = Boolean(credentials.hasClinicalLicense);

    if (useLocalSimulation) {
      const nextSession = buildSimulatedAuthSession({
        email,
        displayName,
        tier,
        role,
        hasClinicalLicense,
        tenantId: credentials.tenantId
      });
      await purgeIfSubjectChanged(nextSession.claims.sub);
      setSession(nextSession);
      return nextSession;
    }

    const prodLoginPayload = {
      email,
      ...(credentials.password !== undefined ? { password: credentials.password } : {})
    };

    const response = await fetch(AUTH_ENDPOINT_LOGIN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prodLoginPayload)
    });
    if (!response.ok) {
      const msg = `Autenticazione fallita (HTTP ${response.status}).`;
      setAuthError(msg);
      throw new Error(msg);
    }
    const rawSession: unknown = await response.json();
    if (!isValidAuthSession(rawSession)) {
      setAuthError(AUTH_ERROR_INVALID_SESSION);
      throw new Error(AUTH_ERROR_INVALID_SESSION);
    }
    await purgeIfSubjectChanged(rawSession.claims.sub);
    setSession(rawSession);
    return rawSession;
  }, [useLocalSimulation, purgeIfSubjectChanged]);

  /**
   * Registra un nuovo account: in produzione trasmette al BFF solo email, displayName e companyCode
   * rimuovendo `tier` e `role` client-side (F-04) e validando la risposta con `isValidAuthSession` (F-09).
   *
   * @param payload - Dati anagrafici e codice azienda opzionale
   * @returns Nuova AuthSession validata
   */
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

    const trimmedCompanyCode = payload.companyCode?.trim();
    const prodRegisterPayload = {
      email: payload.email.trim(),
      displayName: payload.displayName.trim(),
      ...(trimmedCompanyCode ? { companyCode: trimmedCompanyCode } : {})
    };

    const response = await fetch(AUTH_ENDPOINT_REGISTER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prodRegisterPayload)
    });
    if (!response.ok) {
      const msg = `Registrazione fallita (HTTP ${response.status}).`;
      setAuthError(msg);
      throw new Error(msg);
    }
    const rawSession: unknown = await response.json();
    if (!isValidAuthSession(rawSession)) {
      setAuthError(AUTH_ERROR_INVALID_SESSION);
      throw new Error(AUTH_ERROR_INVALID_SESSION);
    }
    await purgeIfSubjectChanged(rawSession.claims.sub);
    setSession(rawSession);
    return rawSession;
  }, [useLocalSimulation, purgeIfSubjectChanged]);

  /**
   * Termina la sessione corrente notificando il BFF (in produzione) e svuotando integralmente
   * tutti i 4 store IndexedDB + cache in-memory per conformita GDPR Art. 9.
   */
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

  /**
   * Rinnova la sessione JWT con lock single-flight (`inFlightRefreshRef`) per deduplicare
   * refresh concorrenti su 401/scadenza (F-05) e validazione runtime del payload BFF (F-09).
   *
   * @returns Sessione rinnovata oppure `null` in caso di sessione assente o revocata (auto-logout)
   */
  const refreshSession = useCallback(async (): Promise<AuthSession | null> => {
    if (!session) {
      return null;
    }
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const refreshPromise = (async (): Promise<AuthSession | null> => {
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
          await purgeIfSubjectChanged(refreshed.claims.sub);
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
          setAuthError(AUTH_ERROR_SESSION_EXPIRED);
          return null;
        }
        const rawRefreshed: unknown = await response.json();
        if (!isValidAuthSession(rawRefreshed)) {
          await logout();
          setAuthError(AUTH_ERROR_INVALID_SESSION);
          return null;
        }
        await purgeIfSubjectChanged(rawRefreshed.claims.sub);
        setSession(rawRefreshed);
        return rawRefreshed;
      } finally {
        setIsRefreshing(false);
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = refreshPromise;
    return refreshPromise;
  }, [session, useLocalSimulation, logout, purgeIfSubjectChanged]);

  /**
   * Restituisce un accessToken JWT valido effettuando un silent refresh se i claim risultano scaduti.
   *
   * @returns Token Bearer valido oppure `undefined` se non autenticato
   */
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
  }, [session, isRefreshing, authError, expiryTick, login, register, refreshSession, logout, getValidAccessToken]);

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
