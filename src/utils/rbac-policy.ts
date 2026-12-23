/**
 * src/utils/rbac-policy.ts
 * Modulo foglia puro per policy RBAC, validazione Tier/Ruolo, idoneita licenza clinica (Art. 348 c.p.)
 * e risoluzione deterministica delle partizioni Silo (ADR-02).
 * Estratto per eliminare dipendenze circolari tra AuthContext e TierContext (F-08).
 *
 * Conforme a:
 * - ADR-01: Thin Client & RBAC deterministico.
 * - ADR-02: Isolamento 3 Silos Stagni.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo, zero duplicazioni.
 */

import {
  DataSiloPartition,
  LICENSED_CLINICAL_ROLES,
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  SILO3_RESEARCH,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  TierLevel,
  UserRole,
} from '../types/tier';

// ============================================================================
// COSTANTI E TIPI DI POLICY RBAC
// ============================================================================

const ROLE_ATHLETE: UserRole = 'athlete';
const ROLE_RESEARCHER: UserRole = 'researcher';

/** Flag runtime ambiente Vite per distinguere produzione da sviluppo/test */
export interface RuntimeEnvFlags {
  readonly PROD?: boolean;
}

interface TypedImportMeta extends ImportMeta {
  readonly env?: RuntimeEnvFlags;
}

/** Elenco canonico immutabile dei livelli di abbonamento validi */
export const VALID_TIER_LEVELS: readonly TierLevel[] = Object.freeze([
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
  TIER_LEVEL_ELITE,
]);

/** Elenco canonico immutabile dei ruoli RBAC validi */
export const VALID_USER_ROLES: readonly UserRole[] = Object.freeze([
  'athlete',
  'head_coach',
  'sc_coach',
  'physiotherapist',
  'team_doctor',
  'sports_doctor',
  'clinical_nutritionist',
  'dietitian',
  'match_analyst',
  'researcher',
  'admin',
]);

// ============================================================================
// FUNZIONI PURE DI POLICY RBAC & SILO
// ============================================================================

/**
 * Determina in modo sicuro se il simulatore RBAC client-side deve essere abilitato di default.
 * Restituisce `false` nei build di produzione Vite (`import.meta.env.PROD === true`) e `true` in dev/test Node.
 *
 * @param envOverride - Eventuale override dei flag ambiente per collaudo deterministico
 * @returns true in sviluppo e test Node, false nei build di produzione Vite
 */
export function resolveDefaultSimulatorEnabled(envOverride?: RuntimeEnvFlags): boolean {
  if (envOverride !== undefined) {
    return envOverride.PROD !== true;
  }
  const metaEnv = (import.meta as TypedImportMeta).env;
  return metaEnv?.PROD !== true;
}

/**
 * Type guard runtime per verificare la validita di un livello Tier.
 *
 * @param value - Valore sconosciuto da esaminare
 * @returns true se il valore e un TierLevel valido
 */
export function isValidTier(value: unknown): value is TierLevel {
  if (typeof value !== 'string') {
    return false;
  }
  return VALID_TIER_LEVELS.includes(value as TierLevel);
}

/**
 * Type guard runtime per verificare la validita di un ruolo RBAC utente.
 *
 * @param value - Valore sconosciuto da esaminare
 * @returns true se il valore e un UserRole valido
 */
export function isValidRole(value: unknown): value is UserRole {
  if (typeof value !== 'string') {
    return false;
  }
  return VALID_USER_ROLES.includes(value as UserRole);
}

/**
 * Verifica l'idoneita legale a detenere una licenza clinica professionale (medici, fisioterapisti, nutrizionisti, dietisti).
 * La prescrizione nutrizionale resta strettamente vincolata a `canPrescribeNutrition` / `NUTRITION_PRESCRIPTION_ROLES` (Art. 348 c.p.).
 *
 * @param tier - Livello di abbonamento attivo
 * @param role - Ruolo RBAC dell'utente
 * @returns true solo per Tier >= 2 e professioni sanitarie abilitate in `LICENSED_CLINICAL_ROLES`
 */
export function canHoldClinicalLicense(tier: TierLevel, role: UserRole): boolean {
  if (tier === TIER_LEVEL_CONSUMER) {
    return false;
  }
  return LICENSED_CLINICAL_ROLES.includes(role);
}

/**
 * Risolve la partizione del Silo dati multi-tenant in base a Tier e Ruolo.
 * Conforme ad ADR-02 (3 Silos Stagni):
 * - Tier 1 -> silo1_consumer
 * - Tier 2 -> silo1_pro
 * - Tier 3 staff -> silo2_club_bunker
 * - Tier 3 researcher -> silo3_research
 * - Tier 3 athlete -> silo1_consumer
 *
 * @param tier - Livello di abbonamento attivo
 * @param role - Ruolo RBAC dell'utente
 * @returns Partizione isolata di appartenenza (Silo 1 Consumer/Pro, Silo 2 o Silo 3)
 */
export function resolveDataSilo(tier: TierLevel, role: UserRole): DataSiloPartition {
  if (tier === TIER_LEVEL_ELITE) {
    if (role === ROLE_RESEARCHER) {
      return SILO3_RESEARCH;
    }
    if (role !== ROLE_ATHLETE) {
      return SILO2_CLUB_BUNKER;
    }
    return SILO1_CONSUMER;
  }
  if (tier === TIER_LEVEL_PRO) {
    return SILO1_PRO;
  }
  return SILO1_CONSUMER;
}
