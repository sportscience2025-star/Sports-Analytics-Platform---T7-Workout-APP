/**
 * src/utils/domain-labels.ts
 *
 * Scopo:
 * Centralizza le mappe canoniche e gli helper puri di etichettatura in italiano leggibile (Regola 11)
 * per `UserRole`, `TierLevel`, `DataSiloPartition` e `AthleticAvailabilityStatus`, riutilizzando
 * `src/features/roster/role-labels.ts` senza duplicare le traduzioni esistenti.
 *
 * Usato da:
 * - Componenti UI, selettori di contesto, profili, abbonamenti e viste di dominio.
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/types/athlete.ts`
 * - `src/features/roster/role-labels.ts`
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji), Regola 02 e Regola 11.
 */

import type { AthleticAvailabilityStatus } from '../types/athlete';
import type { DataSiloPartition, TierLevel, UserRole } from '../types/tier';
import {
  formatAvailabilityStatusLabel,
  formatTacticalRoleLabel,
  formatUserRoleLabel,
} from '../features/roster/role-labels';

const DEFAULT_TIER_LABEL = 'Piano Base';
const DEFAULT_SILO_LABEL = 'Spazio Personale';

/** Elenco canonico dei ruoli utente supportati dalla piattaforma */
const ALL_USER_ROLES: readonly UserRole[] = Object.freeze([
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

/** Elenco canonico degli stati di disponibilità atletica */
const ALL_AVAILABILITY_STATUSES: readonly AthleticAvailabilityStatus[] = Object.freeze([
  'fit',
  'caution',
  'rehab',
  'injured',
]);

/**
 * Costruisce una mappa immutabile derivando ogni etichetta dal formattatore canonico di dominio
 * per garantire una singola sorgente di verità senza duplicazioni di testo.
 *
 * @param keys - Elenco esaustivo delle chiavi del tipo unione
 * @param formatter - Funzione pura che converte ciascuna chiave in etichetta italiana
 * @returns Record immutabile chiave -> etichetta italiana
 */
function buildLabelMap<TKey extends string>(
  keys: readonly TKey[],
  formatter: (key: TKey) => string
): Readonly<Record<TKey, string>> {
  const entries = keys.map((key) => [key, formatter(key)] as const);
  return Object.freeze(Object.fromEntries(entries) as Record<TKey, string>);
}

/** Mappa canonica italiana dei ruoli applicativi derivata da `role-labels.ts` */
export const USER_ROLE_LABELS: Readonly<Record<UserRole, string>> = buildLabelMap(
  ALL_USER_ROLES,
  formatUserRoleLabel
);

/** Mappa canonica italiana degli stati di disponibilità atletica derivata da `role-labels.ts` */
export const AVAILABILITY_STATUS_LABELS: Readonly<Record<AthleticAvailabilityStatus, string>> =
  buildLabelMap(ALL_AVAILABILITY_STATUSES, formatAvailabilityStatusLabel);

/** Mappa canonica italiana dei livelli di abbonamento (Regola 11: zero codici `tier1/2/3` in UI) */
export const TIER_LEVEL_LABELS: Readonly<Record<TierLevel, string>> = Object.freeze({
  tier1: 'Piano Base',
  tier2: 'Piano Professionista',
  tier3: 'Piano Club',
});

/** Mappa canonica italiana degli ambienti di isolamento dati (Regola 11: zero termini tecnici interni) */
export const DATA_SILO_LABELS: Readonly<Record<DataSiloPartition, string>> = Object.freeze({
  silo1_consumer: 'Spazio Personale',
  silo1_pro: 'Spazio Professionista',
  silo2_club_bunker: 'Spazio Riservato Club',
  silo3_research: 'Archivio Ricerca Anonimizzato',
});

export {
  formatAvailabilityStatusLabel,
  formatTacticalRoleLabel,
  formatUserRoleLabel,
};

/**
 * Converte un codice livello di abbonamento (`TierLevel` o stringa) nella corrispondente etichetta italiana.
 *
 * @param tier - Codice piano abbonamento (`tier1`, `tier2`, `tier3` o stringa generica)
 * @returns Etichetta italiana leggibile priva di codici interni
 */
export function formatTierLevelLabel(tier: TierLevel | string): string {
  return (TIER_LEVEL_LABELS as Readonly<Record<string, string>>)[tier] ?? DEFAULT_TIER_LABEL;
}

/**
 * Converte un identificativo di isolamento dati (`DataSiloPartition` o stringa) in un'etichetta italiana chiara.
 *
 * @param siloPartition - Codice partizione dati (`silo1_consumer`, `silo1_pro`, `silo2_club_bunker`, `silo3_research`)
 * @returns Etichetta italiana leggibile conforme alla Regola 11
 */
export function formatDataSiloLabel(siloPartition: DataSiloPartition | string): string {
  return (DATA_SILO_LABELS as Readonly<Record<string, string>>)[siloPartition] ?? DEFAULT_SILO_LABEL;
}
