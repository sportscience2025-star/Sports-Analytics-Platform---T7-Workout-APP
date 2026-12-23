/**
 * src/routing/hashRouter.ts
 * Scopo: Costanti dei moduli applicativi, helper puri di risoluzione hash-to-module,
 *        estrazione parametri query deep-link e sincronizzazione SSR-safe con History API.
 * Usato da: src/App.tsx, src/routing/upgradeTargets.ts, src/routing/index.ts.
 * Dipende da: src/types/index.ts, src/components/layout/index.ts.
 */

import type { AppModuleId, TierLevel, UserRole } from '../types';
import {
  DEFAULT_ACTIVE_MODULE,
  getCanonicalModuleById,
  resolveModuleFromHash
} from '../components/layout';

export const NUTRITION_MODULE_ID: AppModuleId = 'nutrition';
export const RAG_MODULE_ID: AppModuleId = 'rag';
export const PROGRAMMING_MODULE_ID: AppModuleId = 'programming';
export const CATALOG_MODULE_ID: AppModuleId = 'catalog';
export const ROSTER_MODULE_ID: AppModuleId = 'roster';
export const INBOX_MODULE_ID: AppModuleId = 'inbox';
export const CALENDAR_MODULE_ID: AppModuleId = 'calendar';
export const READINESS_MODULE_ID: AppModuleId = 'readiness';

export const RAG_REQUIRED_TIER: TierLevel = 'tier3';
export const ROSTER_REQUIRED_TIER: TierLevel = 'tier2';
export const INBOX_REQUIRED_TIER: TierLevel = 'tier2';

export const CONSUMER_ONBOARDING_HASH = '#onboarding';
export const ROSTER_HASH = '#roster';
export const COMMUNICATIONS_HASH = '#comunicazioni';
export const CALENDAR_HASH = '#calendario';
export const READINESS_HASH = '#readiness';
export const WORKOUT_PLAYER_HASH = '#workout-player';
export const DASHBOARD_LEGACY_HASH = '#cockpit';

export const SUSPENSE_SKELETON_ROWS = 4;
export const BUNKER_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);

const CONSUMER_ONBOARDING_HASHES: ReadonlySet<string> = new Set([
  CONSUMER_ONBOARDING_HASH,
  '#onboarding-consumer'
]);

const PRO_ONBOARDING_HASHES: ReadonlySet<string> = new Set([
  '#onboarding-pro',
  '#pro-onboarding'
]);

const ENTERPRISE_ONBOARDING_HASHES: ReadonlySet<string> = new Set([
  '#onboarding-enterprise',
  '#bunker-onboarding'
]);

const COMMUNICATIONS_HASHES: ReadonlySet<string> = new Set([
  COMMUNICATIONS_HASH,
  '#inbox'
]);

const PRO_VIDEO_CATALOG_HASHES: ReadonlySet<string> = new Set([
  '#catalog-pro-video',
  '#pro-video-uploader'
]);

const ELITE_VIDEO_CATALOG_HASHES: ReadonlySet<string> = new Set([
  '#catalog-elite-4k',
  '#elite-video-fea'
]);

const ELITE_COLLAB_CATALOG_HASHES: ReadonlySet<string> = new Set([
  '#catalog-elite-collab',
  '#elite-collab'
]);

const ANAMNESTIC_PROGRAMMING_HASHES: ReadonlySet<string> = new Set([
  '#programmazione-anamnestica',
  '#macrociclo'
]);

const TEAM_MICROCYCLE_HASHES: ReadonlySet<string> = new Set([
  '#microciclo-mdx',
  '#stagione-52w'
]);

const READINESS_HASHES: ReadonlySet<string> = new Set([
  READINESS_HASH,
  '#pvt-b'
]);

const CALENDAR_HASHES: ReadonlySet<string> = new Set([
  CALENDAR_HASH,
  '#calendar'
]);

const WORKOUT_PLAYER_HASHES: ReadonlySet<string> = new Set([
  WORKOUT_PLAYER_HASH,
  '#player'
]);

/**
 * Stato delle sub-route e dei parametri deep-link derivato dall'hash URL corrente.
 */
export interface HashRouteFlags {
  readonly isConsumerOnboardingOpen: boolean;
  readonly isProOnboardingOpen: boolean;
  readonly isEnterpriseOnboardingOpen: boolean;
  readonly isProVideoCatalogOpen: boolean;
  readonly isEliteVideoCatalogOpen: boolean;
  readonly isEliteCollabCatalogOpen: boolean;
  readonly isWorkoutPlayerDirect: boolean;
  readonly isAnamnesticProgrammingDirect: boolean;
  readonly isTeamMicrocycleDirect: boolean;
  readonly selectedCatalogExerciseId: string | undefined;
  readonly selectedWorkoutTitle: string | undefined;
}

/**
 * Estrae il percorso base di un hash rimuovendo eventuali parametri query (`?exercise=...`).
 * @param hash Hash URL grezzo
 * @returns Hash normalizzato in minuscolo privo di query string
 */
export function stripHashQuery(hash: string): string {
  return hash.split('?')[0].trim().toLowerCase();
}

/**
 * Restituisce l'hash URL corrente del browser in modo sicuro anche in ambiente SSR.
 * @returns Valore di `window.location.hash` oppure stringa vuota
 */
export function getCurrentWindowHash(): string {
  return typeof window !== 'undefined' ? window.location.hash : '';
}

/**
 * Estrae l'eventuale parametro `exercise` da un hash URL (es. `#catalog-elite-4k?exercise=cli_03`).
 * @param hash Hash URL corrente
 * @returns ID esercizio sanitizzato oppure `undefined`
 */
export function extractExerciseIdFromHash(hash: string): string | undefined {
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) {
    return undefined;
  }
  const params = new URLSearchParams(hash.slice(queryIndex + 1));
  const rawId = params.get('exercise')?.trim();
  return rawId && rawId.length > 0 ? rawId : undefined;
}

/**
 * Estrae l'eventuale parametro `title` da un hash URL del player (es. `#workout-player?title=Forza%20Upper`).
 * @param hash Hash URL corrente
 * @returns Titolo sessione sanitizzato oppure `undefined`
 */
export function extractWorkoutTitleFromHash(hash: string): string | undefined {
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) {
    return undefined;
  }
  const params = new URLSearchParams(hash.slice(queryIndex + 1));
  const rawTitle = params.get('title')?.trim();
  return rawTitle && rawTitle.length > 0 ? rawTitle : undefined;
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL richiede l'apertura della procedura guidata utente.
 * @param hash Hash URL corrente (es. `#onboarding` o `#onboarding-consumer`)
 * @returns true se la modale deve risultare aperta
 */
export function isConsumerOnboardingHash(hash: string): boolean {
  return CONSUMER_ONBOARDING_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL richiede l'apertura del wizard Pro Onboarding.
 * @param hash Hash URL corrente (es. `#onboarding-pro` o `#pro-onboarding`)
 * @returns true se il wizard Pro Onboarding deve risultare aperto
 */
export function isProOnboardingHash(hash: string): boolean {
  return PRO_ONBOARDING_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL richiede l'apertura del wizard di attivazione Club.
 * @param hash Hash URL corrente (es. `#onboarding-enterprise` o `#bunker-onboarding`)
 * @returns true se il wizard di attivazione Club deve risultare aperto
 */
export function isEnterpriseOnboardingHash(hash: string): boolean {
  return ENTERPRISE_ONBOARDING_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al modulo Atleti (#roster).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#roster`
 */
export function isRosterHash(hash: string): boolean {
  return stripHashQuery(hash) === ROSTER_HASH;
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al modulo Comunicazioni (#comunicazioni / #inbox).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#comunicazioni` o `#inbox`
 */
export function isCommunicationsHash(hash: string): boolean {
  return COMMUNICATIONS_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta alla sezione Collaborazione e annotazioni video.
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#catalog-elite-collab` o `#elite-collab`
 */
export function isEliteCollabCatalogHash(hash: string): boolean {
  return ELITE_COLLAB_CATALOG_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta alla valutazione clinica e macrocicli.
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#programmazione-anamnestica` o `#macrociclo`
 */
export function isAnamnesticProgrammingHash(hash: string): boolean {
  return ANAMNESTIC_PROGRAMMING_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al piano squadra e stagione.
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#microciclo-mdx` o `#stagione-52w`
 */
export function isTeamMicrocycleHash(hash: string): boolean {
  return TEAM_MICROCYCLE_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta alla sezione Readiness (#readiness o #pvt-b).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#readiness` o `#pvt-b`
 */
export function isReadinessHash(hash: string): boolean {
  return READINESS_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta allo Studio Video Pro 1080p (#catalog-pro-video).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#catalog-pro-video` o `#pro-video-uploader`
 */
export function isProVideoCatalogHash(hash: string): boolean {
  return PRO_VIDEO_CATALOG_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta alla Suite Video 4K & FEA (#catalog-elite-4k).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#catalog-elite-4k` o `#elite-video-fea`
 */
export function isEliteVideoCatalogHash(hash: string): boolean {
  return ELITE_VIDEO_CATALOG_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta direttamente al Workout Player offline (#workout-player).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#workout-player` o `#player`
 */
export function isWorkoutPlayerHash(hash: string): boolean {
  return WORKOUT_PLAYER_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al modulo Calendario (#calendario).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#calendario` o `#calendar`
 */
export function isCalendarHash(hash: string): boolean {
  return CALENDAR_HASHES.has(stripHashQuery(hash));
}

/**
 * Risolve in modo puro un hash URL nel corrispondente `AppModuleId` canonico o secondario.
 * @param hash Hash URL corrente
 * @returns Identificativo `AppModuleId` di destinazione
 */
export function resolveTargetModuleFromHash(hash: string): AppModuleId {
  if (isRosterHash(hash)) {
    return ROSTER_MODULE_ID;
  }
  if (isCommunicationsHash(hash)) {
    return INBOX_MODULE_ID;
  }
  if (isCalendarHash(hash)) {
    return CALENDAR_MODULE_ID;
  }
  if (isReadinessHash(hash)) {
    return READINESS_MODULE_ID;
  }
  if (
    isWorkoutPlayerHash(hash) ||
    isAnamnesticProgrammingHash(hash) ||
    isTeamMicrocycleHash(hash)
  ) {
    return PROGRAMMING_MODULE_ID;
  }
  if (
    isProVideoCatalogHash(hash) ||
    isEliteVideoCatalogHash(hash) ||
    isEliteCollabCatalogHash(hash)
  ) {
    return CATALOG_MODULE_ID;
  }
  return resolveModuleFromHash(hash);
}

/**
 * Determina in modo SSR-safe il modulo candidato iniziale leggendo `window.location.hash`.
 * @returns Identificativo AppModuleId risolto dall'hash oppure DEFAULT_ACTIVE_MODULE
 */
export function getInitialCandidateModule(): AppModuleId {
  const hash = getCurrentWindowHash();
  return hash ? resolveTargetModuleFromHash(hash) : DEFAULT_ACTIVE_MODULE;
}

/**
 * Calcola tutti i flag booleani e i parametri query delle sub-route a partire da un hash URL.
 * @param hash Hash URL da analizzare
 * @returns Oggetto `HashRouteFlags` coerente con lo stato del router
 */
export function parseHashRouteFlags(hash: string): HashRouteFlags {
  if (!hash) {
    return {
      isConsumerOnboardingOpen: false,
      isProOnboardingOpen: false,
      isEnterpriseOnboardingOpen: false,
      isProVideoCatalogOpen: false,
      isEliteVideoCatalogOpen: false,
      isEliteCollabCatalogOpen: false,
      isWorkoutPlayerDirect: false,
      isAnamnesticProgrammingDirect: false,
      isTeamMicrocycleDirect: false,
      selectedCatalogExerciseId: undefined,
      selectedWorkoutTitle: undefined
    };
  }
  return {
    isConsumerOnboardingOpen: isConsumerOnboardingHash(hash),
    isProOnboardingOpen: isProOnboardingHash(hash),
    isEnterpriseOnboardingOpen: isEnterpriseOnboardingHash(hash),
    isProVideoCatalogOpen: isProVideoCatalogHash(hash),
    isEliteVideoCatalogOpen: isEliteVideoCatalogHash(hash),
    isEliteCollabCatalogOpen: isEliteCollabCatalogHash(hash),
    isWorkoutPlayerDirect: isWorkoutPlayerHash(hash),
    isAnamnesticProgrammingDirect: isAnamnesticProgrammingHash(hash),
    isTeamMicrocycleDirect: isTeamMicrocycleHash(hash),
    selectedCatalogExerciseId: extractExerciseIdFromHash(hash),
    selectedWorkoutTitle: extractWorkoutTitleFromHash(hash)
  };
}

/**
 * Legge in modo SSR-safe i flag iniziali delle sub-route dall'hash corrente del browser.
 * @returns Stato iniziale `HashRouteFlags`
 */
export function readInitialHashRouteFlags(): HashRouteFlags {
  return parseHashRouteFlags(getCurrentWindowHash());
}

/**
 * Calcola la patch dei flag modali di attivazione quando l'hash punta a uno dei 3 flussi guidati.
 * @param hash Hash URL corrente
 * @returns Patch booleana dei 3 flag oppure `null` se l'hash non corrisponde a un flusso di avvio
 */
export function getOnboardingFlagPatch(
  hash: string
): Pick<HashRouteFlags, 'isConsumerOnboardingOpen' | 'isProOnboardingOpen' | 'isEnterpriseOnboardingOpen'> | null {
  if (isConsumerOnboardingHash(hash)) {
    return { isConsumerOnboardingOpen: true, isProOnboardingOpen: false, isEnterpriseOnboardingOpen: false };
  }
  if (isProOnboardingHash(hash)) {
    return { isConsumerOnboardingOpen: false, isProOnboardingOpen: true, isEnterpriseOnboardingOpen: false };
  }
  if (isEnterpriseOnboardingHash(hash)) {
    return { isConsumerOnboardingOpen: false, isProOnboardingOpen: false, isEnterpriseOnboardingOpen: true };
  }
  return null;
}

/**
 * Restituisce l'hash canonico associato a un modulo, inclusi i moduli secondari.
 * @param moduleId Modulo applicativo
 * @returns Hash URL corrispondente oppure `undefined`
 */
function resolveHashForModule(moduleId: AppModuleId): string | undefined {
  const canonical = getCanonicalModuleById(moduleId);
  if (canonical?.hash) {
    return canonical.hash;
  }
  switch (moduleId) {
    case ROSTER_MODULE_ID:
      return ROSTER_HASH;
    case INBOX_MODULE_ID:
      return COMMUNICATIONS_HASH;
    case CALENDAR_MODULE_ID:
      return CALENDAR_HASH;
    case READINESS_MODULE_ID:
      return READINESS_HASH;
    default:
      return undefined;
  }
}

/**
 * Aggiorna l'hash URL nel browser tramite History API senza provocare reload di pagina.
 * @param moduleId Modulo canonico di destinazione
 * @param replace Se true usa `replaceState`, altrimenti `pushState`
 */
export function syncBrowserHash(moduleId: AppModuleId, replace: boolean = false): void {
  if (typeof window === 'undefined') {
    return;
  }
  const targetHash = resolveHashForModule(moduleId);
  if (!targetHash || window.location.hash === targetHash) {
    return;
  }
  if (replace) {
    window.history.replaceState(null, '', targetHash);
  } else {
    window.history.pushState(null, '', targetHash);
  }
}

/**
 * Aggiunge un hash specifico alla cronologia del browser se non è già attivo.
 * @param targetHash Hash URL di destinazione (es. `#workout-player`)
 */
export function pushBrowserHash(targetHash: string): void {
  if (typeof window !== 'undefined' && window.location.hash !== targetHash) {
    window.history.pushState(null, '', targetHash);
  }
}
