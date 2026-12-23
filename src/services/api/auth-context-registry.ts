/**
 * src/services/api/auth-context-registry.ts
 * Registro leaf leggero e privo di dipendenze circolari per condividere i callback
 * di autenticazione attiva (Bearer JWT, tenant Club Silo 2 e silent refresh 401)
 * tra `AuthBoundApiProvider` e i client API / servizi singleton.
 *
 * Conforme a:
 * - ADR-01: Thin-Client API Boundary.
 * - ADR-02: Propagazione di X-Club-Tenant-ID senza dipendenze React nei servizi.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 */

/** Funzione fornitrice del token JWT Bearer corrente */
export type RegistryAuthTokenProvider = () =>
  | string
  | null
  | undefined
  | Promise<string | null | undefined>;

/** Funzione fornitrice dell'identificativo tenant Club (Silo 2) */
export type RegistryClubTenantIdProvider = () => string | null | undefined;

/** Handler invocato su HTTP 401 Unauthorized per ottenere un nuovo token JWT */
export type RegistryUnauthorizedRefreshHandler = () => Promise<string | null | undefined>;

/** Callback di autenticazione registrabili dal provider React radice */
export interface ApiAuthCallbacks {
  readonly getAuthToken?: RegistryAuthTokenProvider;
  readonly getClubTenantId?: RegistryClubTenantIdProvider;
  readonly onUnauthorized?: RegistryUnauthorizedRefreshHandler;
}

const EMPTY_API_AUTH_CALLBACKS: Readonly<ApiAuthCallbacks> = Object.freeze({});

let registeredApiAuthCallbacks: Readonly<ApiAuthCallbacks> = EMPTY_API_AUTH_CALLBACKS;

/**
 * Registra i callback di autenticazione correnti per i client API e i servizi singleton.
 *
 * @param callbacks - Callback opzionali per token JWT, tenant Club e refresh su HTTP 401
 */
export function registerApiAuthCallbacks(callbacks: ApiAuthCallbacks): void {
  registeredApiAuthCallbacks = Object.freeze({
    getAuthToken: callbacks.getAuthToken,
    getClubTenantId: callbacks.getClubTenantId,
    onUnauthorized: callbacks.onUnauthorized,
  });
}

/**
 * Azzera i callback di autenticazione registrati (es. allo smontaggio del provider o nei test).
 */
export function clearApiAuthCallbacks(): void {
  registeredApiAuthCallbacks = EMPTY_API_AUTH_CALLBACKS;
}

/**
 * Restituisce i callback di autenticazione attualmente registrati in sola lettura.
 *
 * @returns Oggetto immutabile con i callback correnti oppure oggetto vuoto se non registrati
 */
export function getApiAuthCallbacks(): Readonly<ApiAuthCallbacks> {
  return registeredApiAuthCallbacks;
}
