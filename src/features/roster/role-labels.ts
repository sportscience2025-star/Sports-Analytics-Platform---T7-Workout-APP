/**
 * src/features/roster/role-labels.ts
 * Helper puri di formattazione in italiano per ruoli utente, ruoli tattici,
 * stati di disponibilità e date/ore (Regola 11: zero chiavi tecniche o snake_case in UI).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import type { AthleticAvailabilityStatus, TacticalRole } from '../../types/athlete';
import type { UserRole } from '../../types/tier';

const LOCALE_IT = 'it-IT';

const USER_ROLE_LABELS: Readonly<Record<UserRole, string>> = Object.freeze({
  athlete: 'Atleta',
  head_coach: 'Allenatore Capo',
  sc_coach: 'Preparatore Atletico',
  physiotherapist: 'Fisioterapista',
  team_doctor: 'Medico Sociale',
  sports_doctor: 'Medico dello Sport',
  clinical_nutritionist: 'Nutrizionista Clinico',
  dietitian: 'Dietista',
  match_analyst: 'Match Analyst',
  researcher: 'Ricercatore',
  admin: 'Amministratore',
});

const TACTICAL_ROLE_LABELS: Readonly<Record<TacticalRole, string>> = Object.freeze({
  goalkeeper: 'Portiere',
  center_back: 'Difensore Centrale',
  full_back: 'Terzino',
  defensive_midfielder: 'Mediano',
  central_midfielder: 'Centrocampista',
  attacking_midfielder: 'Trequartista',
  winger: 'Ala',
  striker: 'Attaccante',
  generic_athlete: 'Atleta',
});

const AVAILABILITY_STATUS_LABELS: Readonly<Record<AthleticAvailabilityStatus, string>> = Object.freeze({
  fit: 'Disponibile',
  caution: 'Lavoro differenziato',
  rehab: 'Limitazioni ROM',
  injured: 'Indisponibile',
});

const CONTRACT_STATUS_LABELS: Readonly<Record<string, string>> = Object.freeze({
  active: 'Attivo',
  suspended: 'Sospeso',
  trial: 'In prova',
  expired: 'Scaduto',
});

const SQUAD_GROUP_LABELS: Readonly<Record<string, string>> = Object.freeze({
  team_pro_01: 'Prima Squadra',
  team_bunker_01: 'Prima Squadra Club',
  team_elite_01: 'Prima Squadra Elite',
  u19: 'Primavera / U19',
});

/**
 * Converte un identificativo di squadra o gruppo in un'etichetta leggibile in italiano (Regola 11).
 *
 * @param squadGroup - Codice interno squadra/gruppo (es. `team_pro_01`)
 * @returns Nome leggibile privo di snake_case tecnico
 */
export function formatSquadGroupLabel(squadGroup: string): string {
  const normalized = squadGroup.trim().toLowerCase();
  if (!normalized) {
    return 'Prima Squadra';
  }
  const mapped = SQUAD_GROUP_LABELS[normalized];
  if (mapped) {
    return mapped;
  }
  if (/^team_[a-z0-9_]+$/i.test(normalized) || normalized.includes('_')) {
    return 'Prima Squadra';
  }
  return squadGroup;
}

/**
 * Converte un codice ruolo applicativo in un'etichetta italiana leggibile.
 *
 * @param role - Codice ruolo utente (`UserRole` o stringa)
 * @returns Etichetta italiana chiara per l'interfaccia
 */
export function formatUserRoleLabel(role: UserRole | string): string {
  return (USER_ROLE_LABELS as Readonly<Record<string, string>>)[role] ?? 'Staff';
}

/**
 * Converte un codice ruolo tattico in un'etichetta italiana leggibile.
 *
 * @param tacticalRole - Codice ruolo tattico (`TacticalRole` o stringa)
 * @returns Etichetta italiana chiara del ruolo in campo
 */
export function formatTacticalRoleLabel(tacticalRole: TacticalRole | string): string {
  return (TACTICAL_ROLE_LABELS as Readonly<Record<string, string>>)[tacticalRole] ?? 'Atleta';
}

/**
 * Converte uno stato di disponibilità atletica in un'etichetta italiana leggibile.
 *
 * @param status - Stato clinico/sportivo canonico
 * @returns Etichetta italiana leggibile
 */
export function formatAvailabilityStatusLabel(status: AthleticAvailabilityStatus | string): string {
  return (AVAILABILITY_STATUS_LABELS as Readonly<Record<string, string>>)[status] ?? 'Non specificato';
}

/**
 * Converte lo stato contrattuale dell'atleta in un'etichetta italiana leggibile.
 *
 * @param contractStatus - Codice stato contratto
 * @returns Etichetta italiana leggibile
 */
export function formatContractStatusLabel(contractStatus: string): string {
  return CONTRACT_STATUS_LABELS[contractStatus.toLowerCase()] ?? 'Attivo';
}

/**
 * Formatta una stringa data ISO in formato italiano (`gg/mm/aaaa`).
 *
 * @param isoValue - Stringa data o timestamp ISO
 * @returns Data formattata in locale `it-IT` oppure il valore originale se non valido
 */
export function formatItalianDate(isoValue: string): string {
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    return isoValue;
  }
  return parsed.toLocaleDateString(LOCALE_IT, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Formatta un timestamp ISO in data e ora italiana (`gg/mm/aaaa, hh:mm`).
 *
 * @param isoValue - Timestamp ISO UTC/locale
 * @returns Data e ora formattate in locale `it-IT` oppure il valore originale se non valido
 */
export function formatItalianDateTime(isoValue: string): string {
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    return isoValue;
  }
  return parsed.toLocaleString(LOCALE_IT, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
