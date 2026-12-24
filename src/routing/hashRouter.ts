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
export const PHYSIO_REHAB_MODULE_ID: AppModuleId = 'physio_rehab';
export const RESEARCH_HUB_MODULE_ID: AppModuleId = 'research_hub';
export const PROFILE_MODULE_ID: AppModuleId = 'profile';
export const DEVICES_MODULE_ID: AppModuleId = 'devices';
export const SUBSCRIPTIONS_MODULE_ID: AppModuleId = 'subscriptions';

export const RAG_REQUIRED_TIER: TierLevel = 'tier3';
export const ROSTER_REQUIRED_TIER: TierLevel = 'tier2';
export const INBOX_REQUIRED_TIER: TierLevel = 'tier2';

export const CONSUMER_ONBOARDING_HASH = '#onboarding';
export const ROSTER_HASH = '#roster';
export const COMMUNICATIONS_HASH = '#comunicazioni';
export const CALENDAR_HASH = '#calendario';
export const READINESS_HASH = '#readiness';
export const PHYSIO_REHAB_HASH = '#riabilitazione';
export const RESEARCH_HUB_HASH = '#ricerca';
export const PROFILE_HASH = '#profilo';
export const DEVICES_HASH = '#dispositivi';
export const SUBSCRIPTIONS_HASH = '#abbonamenti';
export const WORKOUT_PLAYER_HASH = '#workout-player';
export const DASHBOARD_LEGACY_HASH = '#cockpit';
export const DEFAULT_PLAYER_BACK_LABEL = 'Torna al Catalogo';

const ISO_DATE_PARAM_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const RETURN_ORIGIN_MODULE_MAP: Readonly<Record<string, AppModuleId>> = Object.freeze({
  calendar: CALENDAR_MODULE_ID,
  calendario: CALENDAR_MODULE_ID,
  cockpit: 'cockpit',
  dashboard: 'cockpit',
  home: 'cockpit',
  programming: PROGRAMMING_MODULE_ID,
  programmazione: PROGRAMMING_MODULE_ID,
  wizard: PROGRAMMING_MODULE_ID,
  catalog: CATALOG_MODULE_ID,
  catalogo: CATALOG_MODULE_ID,
  analysis: 'analysis',
  analisi: 'analysis',
  sources: 'sources',
  fonti: 'sources',
  readiness: READINESS_MODULE_ID,
  roster: ROSTER_MODULE_ID,
  riabilitazione: PHYSIO_REHAB_MODULE_ID,
  physio: PHYSIO_REHAB_MODULE_ID,
  physio_rehab: PHYSIO_REHAB_MODULE_ID,
  ricerca: RESEARCH_HUB_MODULE_ID,
  research: RESEARCH_HUB_MODULE_ID,
  research_hub: RESEARCH_HUB_MODULE_ID,
  profilo: PROFILE_MODULE_ID,
  profile: PROFILE_MODULE_ID,
  dispositivi: DEVICES_MODULE_ID,
  devices: DEVICES_MODULE_ID,
  hardware: DEVICES_MODULE_ID,
  sensori: DEVICES_MODULE_ID,
  abbonamenti: SUBSCRIPTIONS_MODULE_ID,
  subscriptions: SUBSCRIPTIONS_MODULE_ID,
  billing: SUBSCRIPTIONS_MODULE_ID,
  store: SUBSCRIPTIONS_MODULE_ID
});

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
  readonly selectedWorkoutId: string | undefined;
  readonly selectedWorkoutTitle: string | undefined;
  readonly returnModule: AppModuleId | undefined;
  readonly selectedPaperId: string | undefined;
  readonly selectedDateIso: string | undefined;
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
 * Estrae in modo sicuro un parametro query opzionale da un hash URL tramite `URLSearchParams`.
 * @param hash Hash URL corrente (es. `#calendario?date=2026-12-23`)
 * @param key Nome del parametro query da leggere
 * @returns Valore sanitizzato oppure `undefined` se assente o vuoto
 */
export function extractHashQueryParam(hash: string, key: string): string | undefined {
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) {
    return undefined;
  }
  const params = new URLSearchParams(hash.slice(queryIndex + 1));
  const rawValue = params.get(key)?.trim();
  return rawValue && rawValue.length > 0 ? rawValue : undefined;
}

/**
 * Estrae l'eventuale parametro `exercise` da un hash URL (es. `#catalog-elite-4k?exercise=cli_03`).
 * @param hash Hash URL corrente
 * @returns ID esercizio sanitizzato oppure `undefined`
 */
export function extractExerciseIdFromHash(hash: string): string | undefined {
  return extractHashQueryParam(hash, 'exercise');
}

/**
 * Estrae l'eventuale parametro `workoutId` da un hash URL del player.
 * @param hash Hash URL corrente
 * @returns ID sessione sanitizzato oppure `undefined`
 */
export function extractWorkoutIdFromHash(hash: string): string | undefined {
  return extractHashQueryParam(hash, 'workoutId');
}

/**
 * Estrae l'eventuale parametro `title` da un hash URL del player (es. `#workout-player?title=Forza%20Upper`).
 * @param hash Hash URL corrente
 * @returns Titolo sessione sanitizzato oppure `undefined`
 */
export function extractWorkoutTitleFromHash(hash: string): string | undefined {
  return extractHashQueryParam(hash, 'title');
}

/**
 * Estrae l'eventuale parametro `from` da un hash URL per risalire al modulo di origine.
 * @param hash Hash URL corrente
 * @returns Valore di origine normalizzato in minuscolo oppure `undefined`
 */
export function extractReturnOriginFromHash(hash: string): string | undefined {
  const raw = extractHashQueryParam(hash, 'from');
  return raw ? raw.toLowerCase() : undefined;
}

/**
 * Estrae l'eventuale parametro `paper` da un hash URL del modulo Fonti scientifiche.
 * @param hash Hash URL corrente
 * @returns Identificativo paper sanitizzato oppure `undefined`
 */
export function extractPaperParamFromHash(hash: string): string | undefined {
  return extractHashQueryParam(hash, 'paper');
}

/**
 * Estrae e valida l'eventuale parametro `date` (`YYYY-MM-DD`) da un hash URL del Calendario.
 * @param hash Hash URL corrente
 * @returns Data ISO `YYYY-MM-DD` valida oppure `undefined`
 */
export function extractDateParamFromHash(hash: string): string | undefined {
  const raw = extractHashQueryParam(hash, 'date');
  return raw && ISO_DATE_PARAM_REGEX.test(raw) ? raw : undefined;
}

/**
 * Risolve il modulo applicativo di ritorno a partire dal parametro query `from`.
 * @param origin Valore del parametro `from` (es. `calendar`, `cockpit`, `programming`, `catalog`)
 * @returns `AppModuleId` corrispondente oppure `undefined`
 */
export function resolveReturnModuleFromOrigin(origin: string | undefined): AppModuleId | undefined {
  if (!origin) {
    return undefined;
  }
  return RETURN_ORIGIN_MODULE_MAP[origin.trim().toLowerCase()];
}

/**
 * Restituisce l'etichetta contestuale del pulsante Indietro del Workout Player.
 * @param returnModule Modulo di origine derivato da `from`
 * @returns Etichetta in italiano per il pulsante di uscita
 */
export function resolvePlayerBackLabel(returnModule: AppModuleId | undefined): string {
  switch (returnModule) {
    case CALENDAR_MODULE_ID:
      return 'Torna al Calendario';
    case 'cockpit':
      return 'Torna alla Dashboard';
    case PROGRAMMING_MODULE_ID:
      return 'Torna a Programmazione';
    case 'analysis':
      return 'Torna a Data Analisi';
    case CATALOG_MODULE_ID:
    default:
      return DEFAULT_PLAYER_BACK_LABEL;
  }
}

/**
 * Costruisce un hash URL con query string pulita tramite `URLSearchParams`, ignorando valori vuoti.
 * @param baseHash Hash base del modulo (es. `#workout-player` o `calendario`)
 * @param params Dizionario chiave-valore dei parametri query opzionali
 * @returns Hash completo normalizzato con prefisso `#`
 */
export function buildHashUrl(
  baseHash: string,
  params?: Readonly<Record<string, string | undefined | null>>
): string {
  const normalizedBase = baseHash.trim().startsWith('#') ? baseHash.trim() : `#${baseHash.trim()}`;
  if (!params) {
    return normalizedBase;
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed.length > 0) {
      search.set(key, trimmed);
    }
  }
  const queryString = search.toString();
  return queryString.length > 0 ? `${normalizedBase}?${queryString}` : normalizedBase;
}

/**
 * Costruisce in modo deterministico il deep-link hash per il Workout Player.
 * @param params Parametri opzionali `workoutId`, `title` e modulo di origine `from`
 * @returns Hash URL `#workout-player` completo di query string
 */
export function buildWorkoutPlayerHash(params: {
  readonly workoutId?: string | null;
  readonly title?: string | null;
  readonly from?: string | null;
}): string {
  return buildHashUrl(WORKOUT_PLAYER_HASH, {
    workoutId: params.workoutId,
    title: params.title,
    from: params.from
  });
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
 * Verifica in modo puro e SSR-safe se l'hash URL punta al modulo Research Hub (#ricerca / #research / #research_hub).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde al Research Hub
 */
export function isResearchHubHash(hash: string): boolean {
  const base = stripHashQuery(hash);
  return base === RESEARCH_HUB_HASH || base === '#research' || base === '#research_hub';
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al Profilo Personale Utente (#profilo / #profile).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde al modulo profilo
 */
export function isProfileHash(hash: string): boolean {
  const base = stripHashQuery(hash);
  return base === PROFILE_HASH || base === '#profile';
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta all'Hub Dispositivi (#dispositivi / #devices).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde al modulo dispositivi
 */
export function isDevicesHash(hash: string): boolean {
  const base = stripHashQuery(hash);
  return base === DEVICES_HASH || base === '#devices' || base === '#hardware' || base === '#sensori';
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al pannello Abbonamenti & Store T7.
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde al modulo abbonamenti
 */
export function isSubscriptionsHash(hash: string): boolean {
  const base = stripHashQuery(hash);
  return (
    base === SUBSCRIPTIONS_HASH ||
    base === '#subscriptions' ||
    base === '#billing' ||
    base === '#store'
  );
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
      selectedWorkoutId: undefined,
      selectedWorkoutTitle: undefined,
      returnModule: undefined,
      selectedPaperId: undefined,
      selectedDateIso: undefined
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
    selectedWorkoutId: extractWorkoutIdFromHash(hash),
    selectedWorkoutTitle: extractWorkoutTitleFromHash(hash),
    returnModule: resolveReturnModuleFromOrigin(extractReturnOriginFromHash(hash)),
    selectedPaperId: extractPaperParamFromHash(hash),
    selectedDateIso: extractDateParamFromHash(hash)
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
    case PHYSIO_REHAB_MODULE_ID:
      return PHYSIO_REHAB_HASH;
    case RESEARCH_HUB_MODULE_ID:
      return RESEARCH_HUB_HASH;
    case PROFILE_MODULE_ID:
      return PROFILE_HASH;
    case DEVICES_MODULE_ID:
      return DEVICES_HASH;
    case SUBSCRIPTIONS_MODULE_ID:
      return SUBSCRIPTIONS_HASH;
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
