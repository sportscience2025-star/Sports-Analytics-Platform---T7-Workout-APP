/**
 * src/App.tsx
 * Contenitore principale dell'applicazione React per T7 Workout Platform.
 * Monta i Provider globali (TierProvider, AthleteProvider con lock Tier 1, BleProvider)
 * e la GlobalNavigationShell unificata (`SidebarNav` desktop + `BottomNav` mobile)
 * con Single Source of Truth in `navigation-config.tsx`, code-splitting `React.lazy`,
 * Control Room Cockpit come landing predefinita e Feature Gating rigoroso anche sui deep-link URL.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee.
 * - Regola 02: Costanti MAIUSCOLE, docstring JSDoc su ogni funzione e componente.
 * - Regola R1: Zero any, tipizzazione TypeScript strict.
 * - Regola R3: Architettura Feature-Driven.
 */

import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { AppModuleId, TierLevel, UserRole } from './types';
import { AuthProvider, TierProvider, AthleteProvider, BleProvider } from './context';
import { useAuth } from './hooks/useAuth';
import { useTier } from './hooks/useTier';
import { useAthleteContext } from './hooks/useAthleteContext';
import { useFavorites } from './hooks/useFavorites';
import { isAuthorizedForTeamAlerts } from './features/home/home-mock-data';
import { createEngineClient, SyncDrainWorker } from './services/api/api-client';
import { EngineApiProvider } from './services/api/useEngineApi';
import {
  clearApiAuthCallbacks,
  registerApiAuthCallbacks,
  type ApiAuthCallbacks
} from './services/api/auth-context-registry';
import {
  GlobalNavigationShell,
  TierUpgradeModal,
  DEFAULT_ACTIVE_MODULE,
  CanonicalModuleItem,
  getCanonicalModuleById,
  resolveModuleFromHash
} from './components/layout';
import { LoadingSkeleton, FeatureGate, EmptyState } from './components/common';

const NUTRITION_MODULE_ID: AppModuleId = 'nutrition';
const RAG_MODULE_ID: AppModuleId = 'rag';
const PROGRAMMING_MODULE_ID: AppModuleId = 'programming';
const ROSTER_MODULE_ID: AppModuleId = 'roster';
const INBOX_MODULE_ID: AppModuleId = 'inbox';
const CALENDAR_MODULE_ID: AppModuleId = 'calendar';
const READINESS_MODULE_ID: AppModuleId = 'readiness';
const RAG_REQUIRED_TIER: TierLevel = 'tier3';
const ROSTER_REQUIRED_TIER: TierLevel = 'tier2';
const INBOX_REQUIRED_TIER: TierLevel = 'tier2';
const ROSTER_HASH = '#roster';
const COMMUNICATIONS_HASH = '#comunicazioni';
const CALENDAR_HASH = '#calendario';
const READINESS_HASH = '#readiness';
const SUSPENSE_SKELETON_ROWS = 4;
const BUNKER_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);

const SECONDARY_UPGRADE_TARGETS: Readonly<Record<string, CanonicalModuleItem>> = Object.freeze({
  roster: {
    id: 'roster',
    label: 'Atleti e cartella clinica',
    shortLabel: 'Atleti',
    hash: ROSTER_HASH,
    description: 'Gestione squadra, disponibilità atleti e cartella clinica riservata.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Gestione squadra fino a 50 atleti per preparatori (illimitati nel Piano Club)',
      'Cartella clinica riservata GDPR Art. 9 e registro infortuni',
      'Stato di disponibilità e storico per atleta'
    ])
  },
  inbox: {
    id: 'inbox',
    label: 'Chat e notifiche',
    shortLabel: 'Chat',
    hash: COMMUNICATIONS_HASH,
    description: 'Chat privata 1:1 cifrata, approvazioni e comunicazioni di staff.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Chat cifrata 1:1 tra preparatore e atleta con archivio protetto',
      'Workflow di approvazione condivisa e notifiche prioritarie',
      'Canali staff multidisciplinari inclusi nel Piano Club'
    ])
  },
  catalog_pro_video: {
    id: 'catalog',
    label: 'Studio Video Pro 1080p & AI Coach',
    shortLabel: 'Video Pro',
    hash: '#catalog-pro-video',
    description: 'Caricamento video 1080p, taglio fotogramma per fotogramma e correzioni AI.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Caricamento e taglio video preciso fino a 1080p Full HD',
      'Analisi tecnica AI ancorata alle 322 fonti scientifiche',
      'Condivisione privata 1:1 con singolo atleta'
    ])
  },
  catalog_elite_4k: {
    id: 'catalog',
    label: 'Suite Video Multi-Camera 4K & FEA',
    shortLabel: 'Video 4K',
    hash: '#catalog-elite-4k',
    description: 'Player multi-camera 4K, mappe di stress muscolare FEA (N/MPa) e archivio protetto.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Riproduzione sincronizzata multi-camera fino a 4K con filigrana di sicurezza',
      'Visualizzatore 3D passivo delle mappe di stress muscolare FEA (N / MPa)',
      'Doppia firma congiunta (Medico e Preparatore Capo) nell’area club protetta'
    ])
  },
  catalog_elite_collab: {
    id: 'catalog',
    label: 'Annotazioni video e gruppi staff',
    shortLabel: 'Staff video',
    hash: '#catalog-elite-collab',
    description: 'Gruppi di lavoro per reparto, caricamento multiplo fino a 30 atleti e annotazioni video.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Gruppi di lavoro club per reparto con condivisione controllata',
      'Caricamento simultaneo fino a 30 atleti con consenso GDPR Art. 9',
      'Annotazioni video non distruttive sincronizzate sulla timeline'
    ])
  },
  programming_anamnestic: {
    id: 'programming',
    label: 'Valutazione Clinica 119 & Macrociclo 4-24 Settimane',
    shortLabel: 'Macrocicli',
    hash: '#programmazione-anamnestica',
    description: 'Valutazione su 119 condizioni cliniche, tutela professionale Art. 348 c.p. ed esportazione in 4 formati.',
    requiredTier: 'tier2',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Valutazione su 119 condizioni cliniche (escluso, adattato, disponibile) con tutela Art. 348 c.p.',
      'Periodizzazione DUP / Blocchi 4-24 settimane con scarico automatico -40%',
      'Esportazione sbloccata in 4 formati: PDF, Excel (.xlsx), Word (.docx) e Note'
    ])
  },
  programming_mdx: {
    id: 'programming',
    label: 'Piano squadra e stagione',
    shortLabel: 'Piano squadra',
    hash: '#microciclo-mdx',
    description: 'Gestione titolari e riserve (60 min), settimane con più gare, clonazione stile e protocolli di rientro.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Modello settimanale per settimane ordinarie e con più gare (soglia 60 min)',
      'Pianificatore stagionale fino a 52 settimane con scarico programmato',
      'Clonazione stile del preparatore e protocolli di rientro in 6 fasi con firma clinica'
    ])
  },
  readiness: {
    id: 'readiness',
    label: 'Readiness e rischio infortuni',
    shortLabel: 'Readiness',
    hash: READINESS_HASH,
    description: 'Test PVT-B, 4 domini indipendenti, controllo baseline individuale e modulazione carichi.',
    requiredTier: 'tier3',
    isMobilePrimary: false,
    upgradeBenefits: Object.freeze([
      'Test attentivo PVT-B da 3 minuti con verifica validità della finestra',
      'Monitoraggio separato su 4 domini e avvisi preventivi di sovraccarico'
    ])
  }
});

/**
 * Risolve il descrittore `CanonicalModuleItem` per la `TierUpgradeModal`,
 * includendo i moduli secondari non elencati in `CANONICAL_MODULES`.
 * @param moduleId Identificativo del modulo bloccato
 * @returns Descrittore per modale upgrade oppure `null`
 */
function getUpgradeTargetForModule(moduleId: AppModuleId): CanonicalModuleItem | null {
  return getCanonicalModuleById(moduleId) ?? SECONDARY_UPGRADE_TARGETS[moduleId] ?? null;
}

const LazyControlRoomView = lazy(() =>
  import('./features/home/ControlRoomView').then((module) => ({
    default: module.ControlRoomView
  }))
);

const LazyCatalogView = lazy(() =>
  import('./features/catalog/CatalogView').then((module) => ({
    default: module.CatalogView
  }))
);

type ExtendedProgrammingViewProps = React.ComponentProps<
  typeof import('./features/programming/ProgrammingView').ProgrammingView
> & {
  readonly initialTitleOverride?: string;
};

const LazyProgrammingView = lazy(
  (): Promise<{ default: React.ComponentType<ExtendedProgrammingViewProps> }> =>
    import('./features/programming/ProgrammingView').then((module) => ({
      default: module.ProgrammingView
    }))
);

const LazyAnalysisView = lazy(() =>
  import('./features/analysis/AnalysisView').then((module) => ({
    default: module.AnalysisView
  }))
);

const LazySourcesView = lazy(() =>
  import('./features/sources/SourcesView').then((module) => ({
    default: module.SourcesView
  }))
);

const LazyRagView = lazy(() =>
  import('./features/rag/RagView').then((module) => ({
    default: module.RagView
  }))
);

const LazyFavoritesView = lazy(() =>
  import('./features/favorites/FavoritesView').then((module) => ({
    default: module.FavoritesView
  }))
);

const LazyConsumerOnboardingModal = lazy(() =>
  import('./features/onboarding/ConsumerOnboardingModal').then((module) => ({
    default: module.ConsumerOnboardingModal
  }))
);

const CONSUMER_ONBOARDING_HASHES: ReadonlySet<string> = new Set([
  '#onboarding',
  '#onboarding-consumer'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL richiede l'apertura del wizard Consumer Onboarding (FLOW-1A).
 * @param hash Hash URL corrente (es. `#onboarding` o `#onboarding-consumer`)
 * @returns true se il wizard Consumer Onboarding deve risultare aperto
 */
export function isConsumerOnboardingHash(hash: string): boolean {
  return CONSUMER_ONBOARDING_HASHES.has(stripHashQuery(hash));
}

const LazyProOnboardingModal = lazy(() =>
  import('./features/onboarding/ProOnboardingModal').then((module) => ({
    default: module.ProOnboardingModal
  }))
);

const PRO_ONBOARDING_HASHES: ReadonlySet<string> = new Set([
  '#onboarding-pro',
  '#pro-onboarding'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL richiede l'apertura del wizard Pro Onboarding (FLOW-1B).
 * @param hash Hash URL corrente (es. `#onboarding-pro` o `#pro-onboarding`)
 * @returns true se il wizard Pro Onboarding deve risultare aperto
 */
export function isProOnboardingHash(hash: string): boolean {
  return PRO_ONBOARDING_HASHES.has(stripHashQuery(hash));
}

const LazyEnterpriseOnboardingModal = lazy(() =>
  import('./features/onboarding/EnterpriseOnboardingModal').then((module) => ({
    default: module.EnterpriseOnboardingModal
  }))
);

const ENTERPRISE_ONBOARDING_HASHES: ReadonlySet<string> = new Set([
  '#onboarding-enterprise',
  '#bunker-onboarding'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL richiede l'apertura del wizard Enterprise Bunker (FLOW-1C).
 * @param hash Hash URL corrente (es. `#onboarding-enterprise` o `#bunker-onboarding`)
 * @returns true se il wizard Enterprise Bunker deve risultare aperto
 */
export function isEnterpriseOnboardingHash(hash: string): boolean {
  return ENTERPRISE_ONBOARDING_HASHES.has(stripHashQuery(hash));
}

const LazyRosterListView = lazy(() =>
  import('./features/roster/RosterListView').then((module) => ({
    default: module.RosterListView
  }))
);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al modulo Gestione Roster (#roster).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#roster`
 */
export function isRosterHash(hash: string): boolean {
  return stripHashQuery(hash) === ROSTER_HASH;
}

const LazyPrivateStaffChatView = lazy(() =>
  import('./features/communications/PrivateStaffChatView').then((module) => ({
    default: module.PrivateStaffChatView
  }))
);

const COMMUNICATIONS_HASHES: ReadonlySet<string> = new Set([
  COMMUNICATIONS_HASH,
  '#inbox'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al modulo Comunicazioni & Inbox (#comunicazioni / #inbox).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#comunicazioni` o `#inbox`
 */
export function isCommunicationsHash(hash: string): boolean {
  return COMMUNICATIONS_HASHES.has(stripHashQuery(hash));
}

const LazySeasonCalendarView = lazy(() =>
  import('./features/calendar/SeasonCalendarView').then((module) => ({
    default: module.SeasonCalendarView
  }))
);

const LazyReadinessDashboardView = lazy(() =>
  import('./features/readiness/ReadinessDashboardView').then((module) => ({
    default: module.ReadinessDashboardView
  }))
);

const LazyProVideoUploader = lazy(() =>
  import('./features/catalog/ProVideoUploader').then((module) => ({
    default: module.ProVideoUploader
  }))
);

const LazyEliteVideoFeaSuiteView = lazy(() =>
  import('./features/catalog/EliteVideoFeaSuiteView').then((module) => ({
    default: module.EliteVideoFeaSuiteView
  }))
);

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

/**
 * Estrae il percorso base di un hash rimuovendo eventuali parametri query (`?exercise=...`).
 * @param hash Hash URL grezzo
 * @returns Hash normalizzato in minuscolo privo di query string
 */
function stripHashQuery(hash: string): string {
  return hash.split('?')[0].trim().toLowerCase();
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
 * Verifica in modo puro e SSR-safe se l'hash URL punta alla sezione Collaborazione & Telestrator Elite (#catalog-elite-collab).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#catalog-elite-collab` o `#elite-collab`
 */
export function isEliteCollabCatalogHash(hash: string): boolean {
  return ELITE_COLLAB_CATALOG_HASHES.has(stripHashQuery(hash));
}

const ANAMNESTIC_PROGRAMMING_HASHES: ReadonlySet<string> = new Set([
  '#programmazione-anamnestica',
  '#macrociclo'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al Triage Anamnestico 119 & Macrocicli (#programmazione-anamnestica).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#programmazione-anamnestica` o `#macrociclo`
 */
export function isAnamnesticProgrammingHash(hash: string): boolean {
  return ANAMNESTIC_PROGRAMMING_HASHES.has(stripHashQuery(hash));
}

const TEAM_MICROCYCLE_HASHES: ReadonlySet<string> = new Set([
  '#microciclo-mdx',
  '#stagione-52w'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al Microciclo MD-X & Stagione 52w (#microciclo-mdx).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#microciclo-mdx` o `#stagione-52w`
 */
export function isTeamMicrocycleHash(hash: string): boolean {
  return TEAM_MICROCYCLE_HASHES.has(stripHashQuery(hash));
}

const READINESS_HASHES: ReadonlySet<string> = new Set([
  '#readiness',
  '#pvt-b'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta alla Readiness Section (#readiness o #pvt-b).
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
 * Verifica in modo puro e SSR-safe se l'hash URL punta alla Suite Elite 4K & FEA (#catalog-elite-4k).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#catalog-elite-4k` o `#elite-video-fea`
 */
export function isEliteVideoCatalogHash(hash: string): boolean {
  return ELITE_VIDEO_CATALOG_HASHES.has(stripHashQuery(hash));
}

const CALENDAR_HASHES: ReadonlySet<string> = new Set([
  CALENDAR_HASH,
  '#calendar'
]);

const WORKOUT_PLAYER_HASHES: ReadonlySet<string> = new Set([
  '#workout-player',
  '#player'
]);

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta direttamente al Workout Player offline (#workout-player).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#workout-player` o `#player`
 */
export function isWorkoutPlayerHash(hash: string): boolean {
  return WORKOUT_PLAYER_HASHES.has(stripHashQuery(hash));
}

/**
 * Verifica in modo puro e SSR-safe se l'hash URL punta al modulo Calendario & Pianificazione (#calendario).
 * @param hash Hash URL corrente
 * @returns true se l'hash corrisponde a `#calendario` o `#calendar`
 */
export function isCalendarHash(hash: string): boolean {
  return CALENDAR_HASHES.has(stripHashQuery(hash));
}

/**
 * Determina in modo SSR-safe il modulo candidato iniziale leggendo `window.location.hash`.
 * @returns Identificativo AppModuleId risolto dall'hash oppure DEFAULT_ACTIVE_MODULE ('cockpit')
 */
function getInitialCandidateModule(): AppModuleId {
  if (typeof window !== 'undefined' && window.location.hash) {
    if (isRosterHash(window.location.hash)) {
      return ROSTER_MODULE_ID;
    }
    if (isCommunicationsHash(window.location.hash)) {
      return INBOX_MODULE_ID;
    }
    if (isCalendarHash(window.location.hash)) {
      return CALENDAR_MODULE_ID;
    }
    if (isReadinessHash(window.location.hash)) {
      return READINESS_MODULE_ID;
    }
    if (
      isWorkoutPlayerHash(window.location.hash) ||
      isAnamnesticProgrammingHash(window.location.hash) ||
      isTeamMicrocycleHash(window.location.hash)
    ) {
      return PROGRAMMING_MODULE_ID;
    }
    if (
      isProVideoCatalogHash(window.location.hash) ||
      isEliteVideoCatalogHash(window.location.hash) ||
      isEliteCollabCatalogHash(window.location.hash)
    ) {
      return 'catalog';
    }
    return resolveModuleFromHash(window.location.hash);
  }
  return DEFAULT_ACTIVE_MODULE;
}

/**
 * Aggiorna l'hash URL nel browser tramite History API senza provocare reload di pagina.
 * @param moduleId Modulo canonico di destinazione
 * @param replace Se true usa `replaceState`, altrimenti `pushState`
 */
function syncBrowserHash(moduleId: AppModuleId, replace: boolean = false): void {
  if (typeof window === 'undefined') {
    return;
  }
  const canonical = getCanonicalModuleById(moduleId);
  const targetHash =
    canonical?.hash ??
    (moduleId === ROSTER_MODULE_ID
      ? ROSTER_HASH
      : moduleId === INBOX_MODULE_ID
      ? COMMUNICATIONS_HASH
      : moduleId === CALENDAR_MODULE_ID
      ? CALENDAR_HASH
      : moduleId === READINESS_MODULE_ID
      ? READINESS_HASH
      : undefined);
  if (!targetHash || window.location.hash === targetHash) {
    return;
  }
  if (replace) {
    window.history.replaceState(null, '', targetHash);
  } else {
    window.history.pushState(null, '', targetHash);
  }
}

interface NutritionWorkspacePlaceholderProps {
  /** Flag normativo Art. 348 c.p. per abilitazione prescrizioni dietetiche grammate. */
  readonly canPrescribeDiet: boolean;
  /** Handler per tornare alla Dashboard. */
  readonly onReturnToDashboard: () => void;
}

/**
 * Vista informativa per il modulo Diario Nutrizione & Stile di Vita conforme ad Art. 348 c.p.
 * @param props Stato abilitazione clinica nutrizionale e callback di navigazione rapida
 * @returns Card strutturata senza emoji
 */
const NutritionWorkspacePlaceholder: React.FC<NutritionWorkspacePlaceholderProps> = ({
  canPrescribeDiet,
  onReturnToDashboard
}) => {
  return (
    <div style={{ width: '100%', maxWidth: '960px', margin: '1.5rem auto', padding: '0 1rem', boxSizing: 'border-box' }}>
      <EmptyState
        title="Diario Nutrizione & Stile di Vita"
        description={
          canPrescribeDiet
            ? 'Profilo abilitato alla gestione nutrizionale clinica (Art. 348 c.p.). Monitoraggio idratazione, composizione corporea e timing energetico peri-workout attivo.'
            : 'Modalità educazione alimentare e idratazione attiva. La prescrizione di diete grammate richiede ruolo clinico abilitato e licenza attiva (Art. 348 c.p.).'
        }
        checklist={[
          { id: 'nut-hydration', label: 'Monitoraggio idratazione giornaliera e peso corporeo', completed: true },
          { id: 'nut-peri', label: 'Timing energetico peri-workout sincronizzato con la scheda', completed: false }
        ]}
        actionLabel="Torna alla Dashboard"
        onAction={onReturnToDashboard}
      />
    </div>
  );
};

/**
 * Workspace interno connesso ad AthleteContext, BleContext e TierContext.
 * Gestisce routing hash canonico, deep-link gating con TierUpgradeModal e lazy loading delle viste.
 * @returns GlobalNavigationShell completa con vista attiva protetta da Suspense e FeatureGate
 */
const T7WorkspaceShell: React.FC = () => {
  const { tier, role, isModuleAllowed, canPrescribeDiet } = useTier();
  const { unacknowledgedAlertCount } = useAthleteContext();
  const { favoritesCount } = useFavorites();

  const [activeModule, setActiveModule] = useState<AppModuleId>(() => {
    const candidate = getInitialCandidateModule();
    return isModuleAllowed(candidate) ? candidate : DEFAULT_ACTIVE_MODULE;
  });

  const [lockedDeepLinkModule, setLockedDeepLinkModule] = useState<CanonicalModuleItem | null>(() => {
    const candidate = getInitialCandidateModule();
    if (!isModuleAllowed(candidate)) {
      return getUpgradeTargetForModule(candidate);
    }
    return null;
  });

  const [isConsumerOnboardingOpen, setIsConsumerOnboardingOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isConsumerOnboardingHash(window.location.hash);
    }
    return false;
  });

  const [isProOnboardingOpen, setIsProOnboardingOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isProOnboardingHash(window.location.hash);
    }
    return false;
  });

  const [isEnterpriseOnboardingOpen, setIsEnterpriseOnboardingOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isEnterpriseOnboardingHash(window.location.hash);
    }
    return false;
  });

  const [isProVideoCatalogOpen, setIsProVideoCatalogOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isProVideoCatalogHash(window.location.hash);
    }
    return false;
  });

  const [isEliteVideoCatalogOpen, setIsEliteVideoCatalogOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isEliteVideoCatalogHash(window.location.hash);
    }
    return false;
  });

  const [isEliteCollabCatalogOpen, setIsEliteCollabCatalogOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isEliteCollabCatalogHash(window.location.hash);
    }
    return false;
  });

  const [isWorkoutPlayerDirect, setIsWorkoutPlayerDirect] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isWorkoutPlayerHash(window.location.hash);
    }
    return false;
  });

  const [isAnamnesticProgrammingDirect, setIsAnamnesticProgrammingDirect] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isAnamnesticProgrammingHash(window.location.hash);
    }
    return false;
  });

  const [isTeamMicrocycleDirect, setIsTeamMicrocycleDirect] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return isTeamMicrocycleHash(window.location.hash);
    }
    return false;
  });

  const [selectedCatalogExerciseId, setSelectedCatalogExerciseId] = useState<string | undefined>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return extractExerciseIdFromHash(window.location.hash);
    }
    return undefined;
  });

  const [pendingWorkoutId, setPendingWorkoutId] = useState<string | null>(null);
  const [selectedWorkoutTitle, setSelectedWorkoutTitle] = useState<string | undefined>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      return extractWorkoutTitleFromHash(window.location.hash);
    }
    return undefined;
  });

  // Evita che l'evento hashchange accodato subito dopo replaceState richiuda TierUpgradeModal.
  const suppressSameModuleModalCloseRef = useRef<boolean>(false);

  const alertCount = isAuthorizedForTeamAlerts(tier, role) ? unacknowledgedAlertCount : 0;

  /**
   * Naviga verso un modulo canonico verificando rigorosamente il Feature Gating del Tier attivo.
   * Se bloccato apre la TierUpgradeModal invece di esporre viste riservate.
   * @param moduleId Identificativo del modulo di destinazione
   */
  const handleSelectModule = useCallback(
    (moduleId: AppModuleId): void => {
      if (moduleId === 'onboarding') {
        setIsConsumerOnboardingOpen(true);
        if (typeof window !== 'undefined' && window.location.hash !== '#onboarding') {
          window.history.pushState(null, '', '#onboarding');
        }
        return;
      }
      suppressSameModuleModalCloseRef.current = false;
      if (!isModuleAllowed(moduleId)) {
        const lockedItem = getUpgradeTargetForModule(moduleId);
        if (lockedItem) {
          setLockedDeepLinkModule(lockedItem);
        }
        return;
      }
      setLockedDeepLinkModule(null);
      setIsProVideoCatalogOpen(false);
      setIsEliteVideoCatalogOpen(false);
      setIsEliteCollabCatalogOpen(false);
      setIsWorkoutPlayerDirect(false);
      setIsAnamnesticProgrammingDirect(false);
      setIsTeamMicrocycleDirect(false);
      setPendingWorkoutId(null);
      setSelectedWorkoutTitle(undefined);
      setActiveModule(moduleId);
      syncBrowserHash(moduleId, false);
    },
    [isModuleAllowed]
  );

  /**
   * Chiude la modale Consumer Onboarding e normalizza l'hash URL verso il Cockpit se attivo su #onboarding.
   */
  const handleCloseConsumerOnboarding = useCallback((): void => {
    setIsConsumerOnboardingOpen(false);
    if (typeof window !== 'undefined' && isConsumerOnboardingHash(window.location.hash)) {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }
  }, []);

  /**
   * Chiude la modale Pro Onboarding e normalizza l'hash URL verso il Cockpit se attivo su #onboarding-pro.
   */
  const handleCloseProOnboarding = useCallback((): void => {
    setIsProOnboardingOpen(false);
    if (typeof window !== 'undefined' && isProOnboardingHash(window.location.hash)) {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }
  }, []);

  /**
   * Chiude la modale Enterprise Bunker Onboarding e normalizza l'hash URL verso il Cockpit.
   */
  const handleCloseEnterpriseOnboarding = useCallback((): void => {
    setIsEnterpriseOnboardingOpen(false);
    if (typeof window !== 'undefined' && isEnterpriseOnboardingHash(window.location.hash)) {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }
  }, []);

  /**
   * Chiude lo Studio Video Pro 1080p e ripristina il catalogo esercizi standard (#catalog).
   */
  const handleCloseProVideoCatalog = useCallback((): void => {
    setIsProVideoCatalogOpen(false);
    setIsEliteVideoCatalogOpen(false);
    setIsEliteCollabCatalogOpen(false);
    setSelectedCatalogExerciseId(undefined);
    syncBrowserHash('catalog', true);
  }, []);

  /**
   * Avvia una sessione di allenamento dalla Control Room aprendo il Workout Player in Programmazione.
   * @param workoutId Identificativo della scheda giornaliera selezionata
   */
  const handleStartSession = useCallback(
    (workoutId: string): void => {
      setLockedDeepLinkModule(null);
      setPendingWorkoutId(workoutId || null);
      setSelectedWorkoutTitle(undefined);
      setIsAnamnesticProgrammingDirect(false);
      setIsTeamMicrocycleDirect(false);
      setIsWorkoutPlayerDirect(true);
      setActiveModule(PROGRAMMING_MODULE_ID);
      if (typeof window !== 'undefined' && window.location.hash !== '#workout-player') {
        window.history.pushState(null, '', '#workout-player');
      }
    },
    []
  );

  /**
   * Ripristina la navigazione standard del modulo Programmazione all'uscita dal Workout Player o deep-link diretto.
   */
  const handleExitDirectPlayer = useCallback((): void => {
    setIsWorkoutPlayerDirect(false);
    setIsAnamnesticProgrammingDirect(false);
    setIsTeamMicrocycleDirect(false);
    setPendingWorkoutId(null);
    setSelectedWorkoutTitle(undefined);
    syncBrowserHash(PROGRAMMING_MODULE_ID, true);
  }, []);

  /**
   * Apre la TierUpgradeModal per il modulo AI Studio & RAG su richiesta del FeatureGate interno.
   */
  const handleOpenRagUpgradeModal = useCallback((): void => {
    const ragItem = getCanonicalModuleById(RAG_MODULE_ID) ?? null;
    if (ragItem) {
      setLockedDeepLinkModule(ragItem);
    }
  }, []);

  /**
   * Chiude la modale di upgrade aperta da un deep-link protetto.
   */
  const handleCloseDeepLinkModal = useCallback((): void => {
    suppressSameModuleModalCloseRef.current = false;
    setLockedDeepLinkModule(null);
  }, []);

  /**
   * Completa la navigazione verso il modulo appena sbloccato dallo switch simulato di Tier.
   * @param _upgradedTier Nuovo livello Tier attivato
   * @param unlockedModuleId Modulo precedentemente bloccato ora accessibile
   */
  const handleDeepLinkUpgradeSuccess = useCallback(
    (_upgradedTier: TierLevel, unlockedModuleId: AppModuleId): void => {
      const targetHash = lockedDeepLinkModule?.hash;
      suppressSameModuleModalCloseRef.current = false;
      setLockedDeepLinkModule(null);
      setActiveModule(unlockedModuleId);
      if (targetHash && typeof window !== 'undefined') {
        setIsProVideoCatalogOpen(isProVideoCatalogHash(targetHash));
        setIsEliteVideoCatalogOpen(isEliteVideoCatalogHash(targetHash));
        setIsEliteCollabCatalogOpen(isEliteCollabCatalogHash(targetHash));
        setIsAnamnesticProgrammingDirect(isAnamnesticProgrammingHash(targetHash));
        setIsTeamMicrocycleDirect(isTeamMicrocycleHash(targetHash));
        if (window.location.hash !== targetHash) {
          window.history.pushState(null, '', targetHash);
        }
        return;
      }
      syncBrowserHash(unlockedModuleId, false);
    },
    [lockedDeepLinkModule]
  );

  // Protezione downgrade runtime: se il Tier cambia e blocca il modulo o la sub-route corrente, rientra nel perimetro consentito.
  useEffect(() => {
    if (!isModuleAllowed(activeModule)) {
      setActiveModule(DEFAULT_ACTIVE_MODULE);
      setIsProVideoCatalogOpen(false);
      setIsEliteVideoCatalogOpen(false);
      setIsEliteCollabCatalogOpen(false);
      setIsAnamnesticProgrammingDirect(false);
      setIsTeamMicrocycleDirect(false);
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
      return;
    }
    if (tier === 'tier1') {
      if (isProVideoCatalogOpen || isEliteVideoCatalogOpen || isEliteCollabCatalogOpen) {
        setIsProVideoCatalogOpen(false);
        setIsEliteVideoCatalogOpen(false);
        setIsEliteCollabCatalogOpen(false);
        syncBrowserHash('catalog', true);
      }
      if (isAnamnesticProgrammingDirect || isTeamMicrocycleDirect) {
        setIsAnamnesticProgrammingDirect(false);
        setIsTeamMicrocycleDirect(false);
        syncBrowserHash('programming', true);
      }
    } else if (tier === 'tier2') {
      if (isEliteVideoCatalogOpen || isEliteCollabCatalogOpen) {
        setIsEliteVideoCatalogOpen(false);
        setIsEliteCollabCatalogOpen(false);
        syncBrowserHash('catalog', true);
      }
      if (isTeamMicrocycleDirect) {
        setIsTeamMicrocycleDirect(false);
        syncBrowserHash('programming', true);
      }
    }
    if (lockedDeepLinkModule && typeof window !== 'undefined' && window.location.hash === lockedDeepLinkModule.hash) {
      syncBrowserHash(activeModule, true);
    }
  }, [
    activeModule,
    isModuleAllowed,
    lockedDeepLinkModule,
    tier,
    isProVideoCatalogOpen,
    isEliteVideoCatalogOpen,
    isEliteCollabCatalogOpen,
    isAnamnesticProgrammingDirect,
    isTeamMicrocycleDirect
  ]);

  // Ascolto eventi History API (hashchange e popstate) con enforcement rigoroso del Feature Gating
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    if (stripHashQuery(window.location.hash) === '#cockpit') {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }

    /**
     * Risolve l'hash URL corrente e verifica il permesso del Tier prima di cambiare vista.
     */
    const handleHashNavigation = (): void => {
      if (isConsumerOnboardingHash(window.location.hash)) {
        setLockedDeepLinkModule(null);
        setIsProOnboardingOpen(false);
        setIsEnterpriseOnboardingOpen(false);
        setIsConsumerOnboardingOpen(true);
        return;
      }
      if (isProOnboardingHash(window.location.hash)) {
        setLockedDeepLinkModule(null);
        setIsConsumerOnboardingOpen(false);
        setIsEnterpriseOnboardingOpen(false);
        setIsProOnboardingOpen(true);
        return;
      }
      if (isEnterpriseOnboardingHash(window.location.hash)) {
        setLockedDeepLinkModule(null);
        setIsConsumerOnboardingOpen(false);
        setIsProOnboardingOpen(false);
        setIsEnterpriseOnboardingOpen(true);
        return;
      }
      setIsConsumerOnboardingOpen(false);
      setIsProOnboardingOpen(false);
      setIsEnterpriseOnboardingOpen(false);
      setIsProVideoCatalogOpen(isProVideoCatalogHash(window.location.hash));
      setIsEliteVideoCatalogOpen(isEliteVideoCatalogHash(window.location.hash));
      setIsEliteCollabCatalogOpen(isEliteCollabCatalogHash(window.location.hash));
      setSelectedCatalogExerciseId(extractExerciseIdFromHash(window.location.hash));
      setSelectedWorkoutTitle(extractWorkoutTitleFromHash(window.location.hash));
      setIsWorkoutPlayerDirect(isWorkoutPlayerHash(window.location.hash));
      setIsAnamnesticProgrammingDirect(isAnamnesticProgrammingHash(window.location.hash));
      setIsTeamMicrocycleDirect(isTeamMicrocycleHash(window.location.hash));
      const resolved = isRosterHash(window.location.hash)
        ? ROSTER_MODULE_ID
        : isCommunicationsHash(window.location.hash)
        ? INBOX_MODULE_ID
        : isCalendarHash(window.location.hash)
        ? CALENDAR_MODULE_ID
        : isReadinessHash(window.location.hash)
        ? READINESS_MODULE_ID
        : isWorkoutPlayerHash(window.location.hash) ||
          isAnamnesticProgrammingHash(window.location.hash) ||
          isTeamMicrocycleHash(window.location.hash)
        ? PROGRAMMING_MODULE_ID
        : isProVideoCatalogHash(window.location.hash) ||
          isEliteVideoCatalogHash(window.location.hash) ||
          isEliteCollabCatalogHash(window.location.hash)
        ? 'catalog'
        : resolveModuleFromHash(window.location.hash);
      if (!isModuleAllowed(resolved)) {
        suppressSameModuleModalCloseRef.current = true;
        const lockedItem = getUpgradeTargetForModule(resolved);
        if (lockedItem) {
          setLockedDeepLinkModule(lockedItem);
        }
        setActiveModule(DEFAULT_ACTIVE_MODULE);
        syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
        return;
      }
      if (
        suppressSameModuleModalCloseRef.current &&
        (resolved === activeModule || resolved === DEFAULT_ACTIVE_MODULE)
      ) {
        suppressSameModuleModalCloseRef.current = false;
        setActiveModule(resolved);
        return;
      }
      suppressSameModuleModalCloseRef.current = false;
      setLockedDeepLinkModule(null);
      setActiveModule(resolved);
      if (resolved === DEFAULT_ACTIVE_MODULE && stripHashQuery(window.location.hash) === '#cockpit') {
        syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
      }
    };

    window.addEventListener('hashchange', handleHashNavigation);
    window.addEventListener('popstate', handleHashNavigation);
    return () => {
      window.removeEventListener('hashchange', handleHashNavigation);
      window.removeEventListener('popstate', handleHashNavigation);
    };
  }, [activeModule, isModuleAllowed]);

  const effectiveModule: AppModuleId = isModuleAllowed(activeModule)
    ? activeModule
    : DEFAULT_ACTIVE_MODULE;

  return (
    <GlobalNavigationShell
      showNavigation={true}
      activeModule={effectiveModule}
      onModuleChange={handleSelectModule}
      favoritesCount={favoritesCount}
      alertCount={alertCount}
    >
      <div
        className="app-container"
        id="app-container"
        style={{ width: '100%', boxSizing: 'border-box', flex: 1 }}
      >
        <Suspense
          fallback={
            <div style={{ maxWidth: '1280px', margin: '1.25rem auto', padding: '0 1.25rem', boxSizing: 'border-box' }}>
              <LoadingSkeleton
                variant="card"
                rows={SUSPENSE_SKELETON_ROWS}
                label="Caricamento modulo in corso..."
              />
            </div>
          }
        >
          {effectiveModule === 'cockpit' && (
            <LazyControlRoomView
              onNavigateModule={handleSelectModule}
              onStartSession={handleStartSession}
            />
          )}
          {effectiveModule === 'catalog' &&
            (isEliteVideoCatalogOpen || isEliteCollabCatalogOpen ? (
              <FeatureGate
                moduleId="catalog"
                requiredTier={RAG_REQUIRED_TIER}
                blockedRoles={BUNKER_BLOCKED_ROLES}
                onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
                onUpgradeClick={() =>
                  setLockedDeepLinkModule(
                    isEliteCollabCatalogOpen
                      ? SECONDARY_UPGRADE_TARGETS.catalog_elite_collab
                      : SECONDARY_UPGRADE_TARGETS.catalog_elite_4k
                  )
                }
              >
                <LazyEliteVideoFeaSuiteView
                  initialExerciseId={selectedCatalogExerciseId}
                  initialSection={isEliteCollabCatalogOpen ? 'telestrator' : 'player_fea'}
                  onClose={handleCloseProVideoCatalog}
                />
              </FeatureGate>
            ) : isProVideoCatalogOpen ? (
              <FeatureGate
                moduleId="catalog"
                requiredTier={ROSTER_REQUIRED_TIER}
                blockedRoles={BUNKER_BLOCKED_ROLES}
                onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
                onUpgradeClick={() => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.catalog_pro_video)}
              >
                <LazyProVideoUploader
                  initialExerciseId={selectedCatalogExerciseId}
                  onClose={handleCloseProVideoCatalog}
                />
              </FeatureGate>
            ) : (
              <LazyCatalogView />
            ))}
          {effectiveModule === 'programming' &&
            (isTeamMicrocycleDirect ? (
              <FeatureGate
                moduleId="programming"
                requiredTier={RAG_REQUIRED_TIER}
                blockedRoles={BUNKER_BLOCKED_ROLES}
                onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
                onUpgradeClick={() =>
                  setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.programming_mdx)
                }
              >
                <LazyProgrammingView
                  initialMode="mdx_team"
                  initialWorkoutId={pendingWorkoutId}
                  onExitDirectPlayer={handleExitDirectPlayer}
                />
              </FeatureGate>
            ) : isAnamnesticProgrammingDirect ? (
              <FeatureGate
                moduleId="programming"
                requiredTier={ROSTER_REQUIRED_TIER}
                blockedRoles={BUNKER_BLOCKED_ROLES}
                onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
                onUpgradeClick={() =>
                  setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.programming_anamnestic)
                }
              >
                <LazyProgrammingView
                  initialMode="anamnestic"
                  initialWorkoutId={pendingWorkoutId}
                  onExitDirectPlayer={handleExitDirectPlayer}
                />
              </FeatureGate>
            ) : (
              <LazyProgrammingView
                initialMode={isWorkoutPlayerDirect ? 'player' : undefined}
                initialWorkoutId={pendingWorkoutId}
                initialTitleOverride={isWorkoutPlayerDirect ? selectedWorkoutTitle : undefined}
                onExitDirectPlayer={handleExitDirectPlayer}
              />
            ))}
          {effectiveModule === 'analysis' && <LazyAnalysisView />}
          {effectiveModule === 'sources' && <LazySourcesView />}
          {effectiveModule === RAG_MODULE_ID && (
            <FeatureGate
              moduleId={RAG_MODULE_ID}
              requiredTier={RAG_REQUIRED_TIER}
              blockedRoles={BUNKER_BLOCKED_ROLES}
              onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
              onUpgradeClick={handleOpenRagUpgradeModal}
            >
              <LazyRagView />
            </FeatureGate>
          )}
          {effectiveModule === 'favorites' && <LazyFavoritesView />}
          {effectiveModule === ROSTER_MODULE_ID && (
            <FeatureGate
              moduleId={ROSTER_MODULE_ID}
              requiredTier={ROSTER_REQUIRED_TIER}
              blockedRoles={BUNKER_BLOCKED_ROLES}
              onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
              onUpgradeClick={() => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.roster)}
            >
              <LazyRosterListView />
            </FeatureGate>
          )}
          {effectiveModule === INBOX_MODULE_ID && (
            <FeatureGate
              moduleId={INBOX_MODULE_ID}
              requiredTier={INBOX_REQUIRED_TIER}
              blockedRoles={BUNKER_BLOCKED_ROLES}
              onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
              onUpgradeClick={() => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.inbox)}
            >
              <LazyPrivateStaffChatView />
            </FeatureGate>
          )}
          {effectiveModule === CALENDAR_MODULE_ID && <LazySeasonCalendarView />}
          {effectiveModule === READINESS_MODULE_ID && (
            <FeatureGate
              moduleId={READINESS_MODULE_ID}
              requiredTier={RAG_REQUIRED_TIER}
              blockedRoles={BUNKER_BLOCKED_ROLES}
              onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
              onUpgradeClick={() => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.readiness)}
            >
              <LazyReadinessDashboardView />
            </FeatureGate>
          )}
          {effectiveModule === NUTRITION_MODULE_ID && (
            <NutritionWorkspacePlaceholder
              canPrescribeDiet={canPrescribeDiet}
              onReturnToDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
            />
          )}
        </Suspense>
      </div>

      {/* Modale di Upgrade dedicata ai deep-link URL bloccati (es. #rag in Tier 1/2) */}
      <TierUpgradeModal
        isOpen={lockedDeepLinkModule !== null}
        targetModule={lockedDeepLinkModule}
        onClose={handleCloseDeepLinkModal}
        onUpgradeSuccess={handleDeepLinkUpgradeSuccess}
      />

      {/* Modale lazy Consumer Onboarding FLOW-1A (#onboarding / #onboarding-consumer) */}
      <Suspense fallback={null}>
        <LazyConsumerOnboardingModal
          isOpen={isConsumerOnboardingOpen}
          onClose={handleCloseConsumerOnboarding}
          onComplete={handleCloseConsumerOnboarding}
        />
      </Suspense>

      {/* Modale lazy Pro Coach Onboarding FLOW-1B (#onboarding-pro / #pro-onboarding) */}
      <Suspense fallback={null}>
        <LazyProOnboardingModal
          isOpen={isProOnboardingOpen}
          onClose={handleCloseProOnboarding}
          onComplete={handleCloseProOnboarding}
        />
      </Suspense>

      {/* Modale lazy Enterprise Bunker Onboarding FLOW-1C (#onboarding-enterprise / #bunker-onboarding) */}
      <Suspense fallback={null}>
        <LazyEnterpriseOnboardingModal
          isOpen={isEnterpriseOnboardingOpen}
          onClose={handleCloseEnterpriseOnboarding}
          onComplete={handleCloseEnterpriseOnboarding}
        />
      </Suspense>
    </GlobalNavigationShell>
  );
};

/**
 * Shell applicativa connessa a TierContext che istanzia AthleteProvider (con lock Tier 1) e BleProvider.
 * @returns Albero Provider di dominio e workspace applicativo unificato
 */
export const T7AppShell: React.FC = () => {
  const { tier, isTier1 } = useTier();

  return (
    <AthleteProvider enforceSingleAthlete={isTier1}>
      <BleProvider allowedTier={tier}>
        <T7WorkspaceShell />
      </BleProvider>
    </AthleteProvider>
  );
};

/**
 * Bridge React che collega AuthContext (JWT Bearer, tenant Club e silent refresh su HTTP 401)
 * all'adapter API esposto tramite EngineApiProvider, registra i callback nel registro globale
 * per i client singleton e avvia il SyncDrainWorker offline-first (F-01 / ADR-01).
 * @param props Figli React da avvolgere nel contesto API autenticato
 * @returns EngineApiProvider configurato con i callback auth piu recenti tramite ref
 */
const AuthBoundApiProvider: React.FC<{ readonly children: React.ReactNode }> = ({ children }) => {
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

/**
 * Componente radice dell'applicazione T7 Workout PWA con AuthProvider, EngineApiProvider e TierProvider globali.
 * @returns Albero Provider globale che incapsula la shell applicativa T7AppShell
 */
export const App: React.FC = () => {
  return (
    <AuthProvider>
      <AuthBoundApiProvider>
        <TierProvider>
          <T7AppShell />
        </TierProvider>
      </AuthBoundApiProvider>
    </AuthProvider>
  );
};

export default App;
