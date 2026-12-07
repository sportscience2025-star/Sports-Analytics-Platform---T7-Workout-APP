/**
 * src/hooks/useAuth.ts
 * Hook ergonomico per accedere allo stato di autenticazione JWT, ai claim utente e alle azioni login/logout.
 * Conforme a Regola 01 (strict TS, zero emoji) e Regola 02 (JSDoc).
 */

import { useContext } from 'react';
import { AuthContext, AuthContextValue, useAuthContext } from '../context/AuthContext';

/**
 * Restituisce lo stato di autenticazione JWT e le azioni di sessione (richiede AuthProvider).
 * @returns AuthContextValue corrente
 */
export function useAuth(): AuthContextValue {
  return useAuthContext();
}

/**
 * Variante opzionale non bloccante usata da provider o test che possono girare senza AuthProvider montato.
 * @returns AuthContextValue se presente, altrimenti null
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
