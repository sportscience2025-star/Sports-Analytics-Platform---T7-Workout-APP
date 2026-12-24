/**
 * src/App.tsx
 * Scopo: Contenitore principale dell'applicazione React per T7 Workout Platform.
 *        Monta i Provider globali (AuthProvider, AuthBoundApiProvider, TierProvider,
 *        AthleteProvider con lock singolo atleta, BleProvider), la GlobalNavigationShell
 *        unificata e le viste caricate in lazy loading con controllo accessi per piano.
 * Usato da: src/main.tsx, suite di test in tests/*.test.ts (re-export helper di routing).
 * Dipende da: src/routing/*, src/context/*, src/hooks/*, src/components/*, src/features/*.
 */

import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { AppModuleId, TierLevel } from './types';
import { AuthProvider, TierProvider, AthleteProvider, BleProvider } from './context';
import { useTier } from './hooks/useTier';
import { useAthleteContext } from './hooks/useAthleteContext';
import { useFavorites } from './hooks/useFavorites';
import { isAuthorizedForTeamAlerts } from './features/home/home-mock-data';
import {
  GlobalNavigationShell, TierUpgradeModal, DEFAULT_ACTIVE_MODULE, CanonicalModuleItem, getCanonicalModuleById
} from './components/layout';
import { LoadingSkeleton, FeatureGate } from './components/common';
import {
  AuthBoundApiProvider, BUNKER_BLOCKED_ROLES, CALENDAR_MODULE_ID, CATALOG_MODULE_ID, CONSUMER_ONBOARDING_HASH,
  DASHBOARD_LEGACY_HASH, INBOX_MODULE_ID, INBOX_REQUIRED_TIER, NUTRITION_MODULE_ID, PROGRAMMING_MODULE_ID,
  RAG_MODULE_ID, RAG_REQUIRED_TIER, READINESS_MODULE_ID, PHYSIO_REHAB_MODULE_ID, RESEARCH_HUB_MODULE_ID, PROFILE_MODULE_ID, DEVICES_MODULE_ID, SUBSCRIPTIONS_MODULE_ID, ROSTER_MODULE_ID, ROSTER_REQUIRED_TIER,
  SECONDARY_UPGRADE_TARGETS, SUSPENSE_SKELETON_ROWS,
  buildWorkoutPlayerHash, getCurrentWindowHash, getInitialCandidateModule, getOnboardingFlagPatch,
  getUpgradeTargetForModule, isAnamnesticProgrammingHash, isConsumerOnboardingHash,
  isEliteCollabCatalogHash, isEliteVideoCatalogHash, isEnterpriseOnboardingHash,
  isProOnboardingHash, isProVideoCatalogHash, isTeamMicrocycleHash,
  parseHashRouteFlags, pushBrowserHash, readInitialHashRouteFlags, resolveTargetModuleFromHash,
  stripHashQuery, syncBrowserHash, type HashRouteFlags
} from './routing';

export {
  isConsumerOnboardingHash, isProOnboardingHash, isEnterpriseOnboardingHash, isRosterHash,
  isCommunicationsHash, extractExerciseIdFromHash, extractWorkoutTitleFromHash, isEliteCollabCatalogHash,
  isAnamnesticProgrammingHash, isTeamMicrocycleHash, isReadinessHash, isProVideoCatalogHash,
  isEliteVideoCatalogHash, isWorkoutPlayerHash, isCalendarHash
} from './routing';

type ExtendedProgrammingViewProps = React.ComponentProps<
  typeof import('./features/programming/ProgrammingView').ProgrammingView
> & {
  readonly initialTitleOverride?: string;
  readonly returnModule?: AppModuleId;
};

const LazyControlRoomView = lazy(() => import('./features/home/ControlRoomView').then((m) => ({ default: m.ControlRoomView })));
const LazyCatalogView = lazy(() => import('./features/catalog/CatalogView').then((m) => ({ default: m.CatalogView })));
const LazyProgrammingView = lazy((): Promise<{ default: React.ComponentType<ExtendedProgrammingViewProps> }> =>
  import('./features/programming/ProgrammingView').then((m) => ({ default: m.ProgrammingView })));
const LazyAnalysisView = lazy(() => import('./features/analysis/AnalysisView').then((m) => ({ default: m.AnalysisView })));
const LazySourcesView = lazy(() => import('./features/sources/SourcesView').then((m) => ({ default: m.SourcesView })));
const LazyRagView = lazy(() => import('./features/rag/RagView').then((m) => ({ default: m.RagView })));
const LazyFavoritesView = lazy(() => import('./features/favorites/FavoritesView').then((m) => ({ default: m.FavoritesView })));
const LazyConsumerOnboardingModal = lazy(() => import('./features/onboarding/ConsumerOnboardingModal').then((m) => ({ default: m.ConsumerOnboardingModal })));
const LazyProOnboardingModal = lazy(() => import('./features/onboarding/ProOnboardingModal').then((m) => ({ default: m.ProOnboardingModal })));
const LazyEnterpriseOnboardingModal = lazy(() => import('./features/onboarding/EnterpriseOnboardingModal').then((m) => ({ default: m.EnterpriseOnboardingModal })));
const LazyRosterListView = lazy(() => import('./features/roster/RosterListView').then((m) => ({ default: m.RosterListView })));
const LazyPrivateStaffChatView = lazy(() => import('./features/communications/PrivateStaffChatView').then((m) => ({ default: m.PrivateStaffChatView })));
const LazySeasonCalendarView = lazy(() => import('./features/calendar/SeasonCalendarView').then((m) => ({ default: m.SeasonCalendarView })));
const LazyReadinessDashboardView = lazy(() => import('./features/readiness/ReadinessDashboardView').then((m) => ({ default: m.ReadinessDashboardView })));
const LazyPhysioRehabView = lazy(() => import('./features/physio/PhysioRehabView').then((m) => ({ default: m.PhysioRehabView })));
const LazyResearchHubView = lazy(() => import('./features/research/ResearchHubView').then((m) => ({ default: m.ResearchHubView })));
const LazyUserProfileView = lazy(() => import('./features/profile/UserProfileView').then((m) => ({ default: m.UserProfileView })));
const LazyDeviceManagerView = lazy(() => import('./features/devices/DeviceManagerView').then((m) => ({ default: m.DeviceManagerView })));
const LazySubscriptionsPanelView = lazy(() => import('./features/monetization/SubscriptionsPanelView').then((m) => ({ default: m.SubscriptionsPanelView })));
const LazyFloatingAiChatbotFab = lazy(() => import('./features/chatbot/FloatingAiChatbotFab').then((m) => ({ default: m.FloatingAiChatbotFab })));
const LazyNutritionView = lazy(() => import('./features/nutrition/NutritionView').then((m) => ({ default: m.NutritionView })));
const LazyProVideoUploader = lazy(() => import('./features/catalog/ProVideoUploader').then((m) => ({ default: m.ProVideoUploader })));
const LazyEliteVideoFeaSuiteView = lazy(() => import('./features/catalog/EliteVideoFeaSuiteView').then((m) => ({ default: m.EliteVideoFeaSuiteView })));

const CLEARED_DIRECT_VIEW_FLAGS: Partial<HashRouteFlags> = Object.freeze({
  isProVideoCatalogOpen: false,
  isEliteVideoCatalogOpen: false,
  isEliteCollabCatalogOpen: false,
  isWorkoutPlayerDirect: false,
  isAnamnesticProgrammingDirect: false,
  isTeamMicrocycleDirect: false,
  selectedWorkoutId: undefined,
  returnModule: undefined,
  selectedPaperId: undefined,
  selectedDateIso: undefined
});

const CLEARED_CATALOG_VIDEO_FLAGS: Partial<HashRouteFlags> = Object.freeze({
  isProVideoCatalogOpen: false,
  isEliteVideoCatalogOpen: false,
  isEliteCollabCatalogOpen: false
});

const CLEARED_PROGRAMMING_SUBMODE_FLAGS: Partial<HashRouteFlags> = Object.freeze({
  isAnamnesticProgrammingDirect: false,
  isTeamMicrocycleDirect: false
});

/**
 * Workspace interno connesso ad AthleteContext, BleContext e TierContext.
 * Gestisce routing hash canonico, deep-link gating con TierUpgradeModal e lazy loading delle viste.
 * @returns GlobalNavigationShell completa con vista attiva protetta da Suspense e FeatureGate
 */
const T7WorkspaceShell: React.FC = () => {
  const { tier, role, isModuleAllowed } = useTier();
  const { unacknowledgedAlertCount } = useAthleteContext();
  const { favoritesCount } = useFavorites();

  const [activeModule, setActiveModule] = useState<AppModuleId>(() => {
    const candidate = getInitialCandidateModule();
    return isModuleAllowed(candidate) ? candidate : DEFAULT_ACTIVE_MODULE;
  });
  const [lockedDeepLinkModule, setLockedDeepLinkModule] = useState<CanonicalModuleItem | null>(() => {
    const candidate = getInitialCandidateModule();
    return !isModuleAllowed(candidate) ? getUpgradeTargetForModule(candidate) : null;
  });
  const [routeFlags, setRouteFlags] = useState<HashRouteFlags>(readInitialHashRouteFlags);
  const [pendingWorkoutId, setPendingWorkoutId] = useState<string | null>(
    () => readInitialHashRouteFlags().selectedWorkoutId ?? null
  );

  // Evita che l'evento hashchange accodato subito dopo replaceState richiuda TierUpgradeModal.
  const suppressSameModuleModalCloseRef = useRef<boolean>(false);

  const updateRouteFlags = useCallback((patch: Partial<HashRouteFlags>): void => {
    setRouteFlags((prev) => ({ ...prev, ...patch }));
  }, []);

  const alertCount = isAuthorizedForTeamAlerts(tier, role) ? unacknowledgedAlertCount : 0;

  /**
   * Naviga verso un modulo canonico verificando rigorosamente il Feature Gating del piano attivo.
   * @param moduleId Identificativo del modulo di destinazione
   */
  const handleSelectModule = useCallback(
    (moduleId: AppModuleId): void => {
      if (moduleId === 'onboarding') {
        updateRouteFlags({ isConsumerOnboardingOpen: true });
        pushBrowserHash(CONSUMER_ONBOARDING_HASH);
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
      updateRouteFlags({ ...CLEARED_DIRECT_VIEW_FLAGS, selectedWorkoutTitle: undefined });
      setPendingWorkoutId(null);
      setActiveModule(moduleId);
      syncBrowserHash(moduleId, false);
    },
    [isModuleAllowed, updateRouteFlags]
  );

  /** Chiude la modale di avvio rapido utente individuale e ripristina la Dashboard se attiva sull'hash dedicato. */
  const handleCloseConsumerOnboarding = useCallback((): void => {
    updateRouteFlags({ isConsumerOnboardingOpen: false });
    if (isConsumerOnboardingHash(getCurrentWindowHash())) {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }
  }, [updateRouteFlags]);

  /** Chiude la modale di configurazione preparatore e ripristina la Dashboard se attiva sull'hash dedicato. */
  const handleCloseProOnboarding = useCallback((): void => {
    updateRouteFlags({ isProOnboardingOpen: false });
    if (isProOnboardingHash(getCurrentWindowHash())) {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }
  }, [updateRouteFlags]);

  /** Chiude la modale di attivazione club e ripristina la Dashboard se attiva sull'hash dedicato. */
  const handleCloseEnterpriseOnboarding = useCallback((): void => {
    updateRouteFlags({ isEnterpriseOnboardingOpen: false });
    if (isEnterpriseOnboardingHash(getCurrentWindowHash())) {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }
  }, [updateRouteFlags]);

  /** Chiude lo studio video avanzato e ripristina il catalogo esercizi standard (#catalog). */
  const handleCloseProVideoCatalog = useCallback((): void => {
    updateRouteFlags({ ...CLEARED_CATALOG_VIDEO_FLAGS, selectedCatalogExerciseId: undefined });
    syncBrowserHash(CATALOG_MODULE_ID, true);
  }, [updateRouteFlags]);

  /**
   * Avvia una sessione di allenamento dalla Dashboard aprendo il Workout Player in Programmazione.
   * @param workoutId Identificativo della scheda giornaliera selezionata
   */
  const handleStartSession = useCallback(
    (workoutId: string): void => {
      const cleanWorkoutId = workoutId.trim();
      setLockedDeepLinkModule(null);
      setPendingWorkoutId(cleanWorkoutId || null);
      updateRouteFlags({
        ...CLEARED_PROGRAMMING_SUBMODE_FLAGS,
        isWorkoutPlayerDirect: true,
        selectedWorkoutId: cleanWorkoutId || undefined,
        selectedWorkoutTitle: undefined,
        returnModule: 'cockpit'
      });
      setActiveModule(PROGRAMMING_MODULE_ID);
      pushBrowserHash(
        buildWorkoutPlayerHash({
          workoutId: cleanWorkoutId || undefined,
          from: 'cockpit'
        })
      );
    },
    [updateRouteFlags]
  );

  /**
   * Naviga verso un modulo di origine oppure ripristina Programmazione all'uscita dal Workout Player.
   */
  const handleExitDirectPlayer = useCallback((): void => {
    const origin = routeFlags.returnModule;
    updateRouteFlags({
      ...CLEARED_PROGRAMMING_SUBMODE_FLAGS,
      isWorkoutPlayerDirect: false,
      selectedWorkoutId: undefined,
      selectedWorkoutTitle: undefined,
      returnModule: undefined
    });
    setPendingWorkoutId(null);
    if (origin && origin !== PROGRAMMING_MODULE_ID && isModuleAllowed(origin)) {
      setActiveModule(origin);
      syncBrowserHash(origin, true);
      return;
    }
    syncBrowserHash(PROGRAMMING_MODULE_ID, true);
  }, [isModuleAllowed, routeFlags.returnModule, updateRouteFlags]);

  /**
   * Avvia il Workout Player da una vista secondaria (es. Calendario) preservando `from`, `workoutId` e `title` nella cronologia.
   * @param params Parametri della sessione da aprire nel Player
   */
  const handleLaunchWorkoutFromModule = useCallback(
    (params: {
      readonly workoutId?: string;
      readonly title?: string;
      readonly from: 'calendar' | 'cockpit' | 'programming' | 'catalog';
    }): void => {
      const cleanWorkoutId = params.workoutId?.trim() || undefined;
      const cleanTitle = params.title?.trim() || undefined;
      const originModule: AppModuleId =
        params.from === 'calendar'
          ? CALENDAR_MODULE_ID
          : params.from === 'catalog'
            ? CATALOG_MODULE_ID
            : params.from === 'programming'
              ? PROGRAMMING_MODULE_ID
              : 'cockpit';
      setLockedDeepLinkModule(null);
      setPendingWorkoutId(cleanWorkoutId ?? null);
      updateRouteFlags({
        ...CLEARED_PROGRAMMING_SUBMODE_FLAGS,
        isWorkoutPlayerDirect: true,
        selectedWorkoutId: cleanWorkoutId,
        selectedWorkoutTitle: cleanTitle,
        returnModule: originModule
      });
      setActiveModule(PROGRAMMING_MODULE_ID);
      pushBrowserHash(
        buildWorkoutPlayerHash({
          workoutId: cleanWorkoutId,
          title: cleanTitle,
          from: params.from
        })
      );
    },
    [updateRouteFlags]
  );

  /** Apre la modale di upgrade per il modulo AI Studio & RAG su richiesta del FeatureGate interno. */
  const handleOpenRagUpgradeModal = useCallback((): void => {
    const ragItem = getCanonicalModuleById(RAG_MODULE_ID) ?? null;
    if (ragItem) {
      setLockedDeepLinkModule(ragItem);
    }
  }, []);

  /** Chiude la modale di upgrade aperta da un deep-link protetto. */
  const handleCloseDeepLinkModal = useCallback((): void => {
    suppressSameModuleModalCloseRef.current = false;
    setLockedDeepLinkModule(null);
  }, []);

  /**
   * Completa la navigazione verso il modulo appena sbloccato dallo switch simulato di piano.
   * @param _upgradedTier Nuovo livello di piano attivato
   * @param unlockedModuleId Modulo precedentemente bloccato ora accessibile
   */
  const handleDeepLinkUpgradeSuccess = useCallback(
    (_upgradedTier: TierLevel, unlockedModuleId: AppModuleId): void => {
      const targetHash = lockedDeepLinkModule?.hash;
      suppressSameModuleModalCloseRef.current = false;
      setLockedDeepLinkModule(null);
      setActiveModule(unlockedModuleId);
      if (targetHash && typeof window !== 'undefined') {
        updateRouteFlags({
          isProVideoCatalogOpen: isProVideoCatalogHash(targetHash),
          isEliteVideoCatalogOpen: isEliteVideoCatalogHash(targetHash),
          isEliteCollabCatalogOpen: isEliteCollabCatalogHash(targetHash),
          isAnamnesticProgrammingDirect: isAnamnesticProgrammingHash(targetHash),
          isTeamMicrocycleDirect: isTeamMicrocycleHash(targetHash)
        });
        pushBrowserHash(targetHash);
        return;
      }
      syncBrowserHash(unlockedModuleId, false);
    },
    [lockedDeepLinkModule, updateRouteFlags]
  );

  // Protezione downgrade runtime: se il piano cambia e blocca il modulo o la sub-route corrente, rientra nel perimetro consentito.
  useEffect(() => {
    if (!isModuleAllowed(activeModule)) {
      setActiveModule(DEFAULT_ACTIVE_MODULE);
      updateRouteFlags({ ...CLEARED_CATALOG_VIDEO_FLAGS, ...CLEARED_PROGRAMMING_SUBMODE_FLAGS });
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
      return;
    }
    const { isProVideoCatalogOpen, isEliteVideoCatalogOpen, isEliteCollabCatalogOpen, isAnamnesticProgrammingDirect, isTeamMicrocycleDirect } = routeFlags;
    if (tier === 'tier1') {
      if (isProVideoCatalogOpen || isEliteVideoCatalogOpen || isEliteCollabCatalogOpen) {
        updateRouteFlags(CLEARED_CATALOG_VIDEO_FLAGS);
        syncBrowserHash(CATALOG_MODULE_ID, true);
      }
      if (isAnamnesticProgrammingDirect || isTeamMicrocycleDirect) {
        updateRouteFlags(CLEARED_PROGRAMMING_SUBMODE_FLAGS);
        syncBrowserHash(PROGRAMMING_MODULE_ID, true);
      }
    } else if (tier === 'tier2') {
      if (isEliteVideoCatalogOpen || isEliteCollabCatalogOpen) {
        updateRouteFlags({ isEliteVideoCatalogOpen: false, isEliteCollabCatalogOpen: false });
        syncBrowserHash(CATALOG_MODULE_ID, true);
      }
      if (isTeamMicrocycleDirect) {
        updateRouteFlags({ isTeamMicrocycleDirect: false });
        syncBrowserHash(PROGRAMMING_MODULE_ID, true);
      }
    }
    if (lockedDeepLinkModule && getCurrentWindowHash() === lockedDeepLinkModule.hash) {
      syncBrowserHash(activeModule, true);
    }
  }, [activeModule, isModuleAllowed, lockedDeepLinkModule, tier, routeFlags, updateRouteFlags]);

  // Ascolto eventi History API (hashchange e popstate) con enforcement rigoroso del Feature Gating.
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    if (stripHashQuery(window.location.hash) === DASHBOARD_LEGACY_HASH) {
      syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
    }

    /** Risolve l'hash URL corrente e verifica il permesso del piano prima di cambiare vista. */
    const handleHashNavigation = (): void => {
      const currentHash = window.location.hash;
      const onboardingPatch = getOnboardingFlagPatch(currentHash);
      if (onboardingPatch) {
        setLockedDeepLinkModule(null);
        updateRouteFlags(onboardingPatch);
        return;
      }
      const parsedFlags = parseHashRouteFlags(currentHash);
      setRouteFlags(parsedFlags);
      setPendingWorkoutId(parsedFlags.isWorkoutPlayerDirect ? (parsedFlags.selectedWorkoutId ?? null) : null);
      const resolved = resolveTargetModuleFromHash(currentHash);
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
      if (suppressSameModuleModalCloseRef.current && (resolved === activeModule || resolved === DEFAULT_ACTIVE_MODULE)) {
        suppressSameModuleModalCloseRef.current = false;
        setActiveModule(resolved);
        return;
      }
      suppressSameModuleModalCloseRef.current = false;
      setLockedDeepLinkModule(null);
      setActiveModule(resolved);
      if (resolved === DEFAULT_ACTIVE_MODULE && stripHashQuery(currentHash) === DASHBOARD_LEGACY_HASH) {
        syncBrowserHash(DEFAULT_ACTIVE_MODULE, true);
      }
    };

    window.addEventListener('hashchange', handleHashNavigation);
    window.addEventListener('popstate', handleHashNavigation);
    return () => {
      window.removeEventListener('hashchange', handleHashNavigation);
      window.removeEventListener('popstate', handleHashNavigation);
    };
  }, [activeModule, isModuleAllowed, updateRouteFlags]);

  const effectiveModule: AppModuleId = isModuleAllowed(activeModule) ? activeModule : DEFAULT_ACTIVE_MODULE;
  const returnToDashboard = (): void => handleSelectModule(DEFAULT_ACTIVE_MODULE);

  /**
   * Avvolge una vista riservata nel `FeatureGate` con i vincoli di ruolo e piano condivisi.
   * @param moduleId Identificativo del modulo protetto
   * @param requiredTier Livello di piano richiesto
   * @param onUpgradeClick Callback di apertura della modale upgrade
   * @param content Contenuto React protetto
   * @returns Nodo avvolto in `FeatureGate`
   */
  const renderGated = (
    moduleId: AppModuleId,
    requiredTier: TierLevel,
    onUpgradeClick: () => void,
    content: React.ReactNode
  ): React.ReactElement => (
    <FeatureGate
      moduleId={moduleId}
      requiredTier={requiredTier}
      blockedRoles={BUNKER_BLOCKED_ROLES}
      onReturnToDashboard={returnToDashboard}
      onUpgradeClick={onUpgradeClick}
    >
      {content}
    </FeatureGate>
  );

  return (
    <GlobalNavigationShell
      showNavigation={true}
      activeModule={effectiveModule}
      onModuleChange={handleSelectModule}
      onProfileClick={() => handleSelectModule(PROFILE_MODULE_ID)}
      favoritesCount={favoritesCount}
      alertCount={alertCount}
    >
      <div className="app-container" id="app-container" style={{ width: '100%', boxSizing: 'border-box', flex: 1 }}>
        <Suspense
          fallback={
            <div style={{ maxWidth: '1280px', margin: '1.25rem auto', padding: '0 1.25rem', boxSizing: 'border-box' }}>
              <LoadingSkeleton variant="card" rows={SUSPENSE_SKELETON_ROWS} label="Caricamento modulo in corso..." />
            </div>
          }
        >
          {effectiveModule === 'cockpit' && (
            <LazyControlRoomView onNavigateModule={handleSelectModule} onStartSession={handleStartSession} />
          )}
          {effectiveModule === CATALOG_MODULE_ID &&
            (routeFlags.isEliteVideoCatalogOpen || routeFlags.isEliteCollabCatalogOpen ? (
              renderGated(
                CATALOG_MODULE_ID,
                RAG_REQUIRED_TIER,
                () => setLockedDeepLinkModule(routeFlags.isEliteCollabCatalogOpen ? SECONDARY_UPGRADE_TARGETS.catalog_elite_collab : SECONDARY_UPGRADE_TARGETS.catalog_elite_4k),
                <LazyEliteVideoFeaSuiteView
                  initialExerciseId={routeFlags.selectedCatalogExerciseId}
                  initialSection={routeFlags.isEliteCollabCatalogOpen ? 'telestrator' : 'player_fea'}
                  onClose={handleCloseProVideoCatalog}
                />
              )
            ) : routeFlags.isProVideoCatalogOpen ? (
              renderGated(
                CATALOG_MODULE_ID,
                ROSTER_REQUIRED_TIER,
                () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.catalog_pro_video),
                <LazyProVideoUploader initialExerciseId={routeFlags.selectedCatalogExerciseId} onClose={handleCloseProVideoCatalog} />
              )
            ) : (
              <LazyCatalogView />
            ))}
          {effectiveModule === PROGRAMMING_MODULE_ID &&
            (routeFlags.isTeamMicrocycleDirect ? (
              renderGated(
                PROGRAMMING_MODULE_ID,
                RAG_REQUIRED_TIER,
                () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.programming_mdx),
                <LazyProgrammingView initialMode="mdx_team" initialWorkoutId={pendingWorkoutId} onExitDirectPlayer={handleExitDirectPlayer} />
              )
            ) : routeFlags.isAnamnesticProgrammingDirect ? (
              renderGated(
                PROGRAMMING_MODULE_ID,
                ROSTER_REQUIRED_TIER,
                () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.programming_anamnestic),
                <LazyProgrammingView initialMode="anamnestic" initialWorkoutId={pendingWorkoutId} onExitDirectPlayer={handleExitDirectPlayer} />
              )
            ) : (
              <LazyProgrammingView
                initialMode={routeFlags.isWorkoutPlayerDirect ? 'player' : undefined}
                initialWorkoutId={pendingWorkoutId ?? routeFlags.selectedWorkoutId ?? null}
                initialTitleOverride={routeFlags.isWorkoutPlayerDirect ? routeFlags.selectedWorkoutTitle : undefined}
                returnModule={routeFlags.isWorkoutPlayerDirect ? routeFlags.returnModule : undefined}
                onExitDirectPlayer={handleExitDirectPlayer}
              />
            ))}
          {effectiveModule === 'analysis' && <LazyAnalysisView />}
          {effectiveModule === 'sources' && <LazySourcesView />}
          {effectiveModule === RAG_MODULE_ID && renderGated(RAG_MODULE_ID, RAG_REQUIRED_TIER, handleOpenRagUpgradeModal, <LazyRagView />)}
          {effectiveModule === 'favorites' && <LazyFavoritesView />}
          {effectiveModule === ROSTER_MODULE_ID && renderGated(ROSTER_MODULE_ID, ROSTER_REQUIRED_TIER, () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.roster), <LazyRosterListView />)}
          {effectiveModule === INBOX_MODULE_ID && renderGated(INBOX_MODULE_ID, INBOX_REQUIRED_TIER, () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.inbox), <LazyPrivateStaffChatView />)}
          {effectiveModule === CALENDAR_MODULE_ID && (
            <LazySeasonCalendarView
              initialDateIso={routeFlags.selectedDateIso}
              onLaunchWorkout={(workoutId, title) =>
                handleLaunchWorkoutFromModule({ workoutId, title, from: 'calendar' })
              }
              onNavigateModule={handleSelectModule}
            />
          )}
          {effectiveModule === READINESS_MODULE_ID && renderGated(READINESS_MODULE_ID, RAG_REQUIRED_TIER, () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.readiness), <LazyReadinessDashboardView />)}
          {effectiveModule === PHYSIO_REHAB_MODULE_ID && renderGated(PHYSIO_REHAB_MODULE_ID, ROSTER_REQUIRED_TIER, () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.physio_rehab), <LazyPhysioRehabView />)}
          {effectiveModule === RESEARCH_HUB_MODULE_ID && (
            <FeatureGate
              moduleId={RESEARCH_HUB_MODULE_ID}
              requiredTier={RAG_REQUIRED_TIER}
              featureKey="canAccessResearchWarehouse"
              title="Research Hub riservato ai ricercatori accreditati"
              description="Questo spazio è accessibile esclusivamente con profilo ricercatore accreditato e consenso attivo sui dataset."
              onReturnToDashboard={returnToDashboard}
              onUpgradeClick={() => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.research_hub)}
            >
              <LazyResearchHubView />
            </FeatureGate>
          )}
          {effectiveModule === NUTRITION_MODULE_ID && <LazyNutritionView />}
          {effectiveModule === PROFILE_MODULE_ID && <LazyUserProfileView onNavigateModule={handleSelectModule} />}
          {effectiveModule === DEVICES_MODULE_ID && renderGated(DEVICES_MODULE_ID, ROSTER_REQUIRED_TIER, () => setLockedDeepLinkModule(SECONDARY_UPGRADE_TARGETS.devices), <LazyDeviceManagerView onNavigateModule={handleSelectModule} />)}
          {effectiveModule === SUBSCRIPTIONS_MODULE_ID && <LazySubscriptionsPanelView />}
        </Suspense>
      </div>

      <TierUpgradeModal
        isOpen={lockedDeepLinkModule !== null}
        targetModule={lockedDeepLinkModule}
        onClose={handleCloseDeepLinkModal}
        onUpgradeSuccess={handleDeepLinkUpgradeSuccess}
      />
      <Suspense fallback={null}>
        <LazyConsumerOnboardingModal isOpen={routeFlags.isConsumerOnboardingOpen} onClose={handleCloseConsumerOnboarding} onComplete={handleCloseConsumerOnboarding} />
      </Suspense>
      <Suspense fallback={null}>
        <LazyProOnboardingModal isOpen={routeFlags.isProOnboardingOpen} onClose={handleCloseProOnboarding} onComplete={handleCloseProOnboarding} />
      </Suspense>
      <Suspense fallback={null}>
        <LazyEnterpriseOnboardingModal isOpen={routeFlags.isEnterpriseOnboardingOpen} onClose={handleCloseEnterpriseOnboarding} onComplete={handleCloseEnterpriseOnboarding} />
      </Suspense>
      {tier === RAG_REQUIRED_TIER && (
        <Suspense fallback={null}>
          <LazyFloatingAiChatbotFab activeModule={effectiveModule} />
        </Suspense>
      )}
    </GlobalNavigationShell>
  );
};

/**
 * Shell applicativa connessa a TierContext che istanzia AthleteProvider e BleProvider.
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
 * Componente radice dell'applicazione T7 Workout PWA con AuthProvider, EngineApiProvider e TierProvider globali.
 * @returns Albero Provider globale che incapsula la shell applicativa T7AppShell
 */
export const App: React.FC = () => (
  <AuthProvider>
    <AuthBoundApiProvider>
      <TierProvider>
        <T7AppShell />
      </TierProvider>
    </AuthBoundApiProvider>
  </AuthProvider>
);

export default App;
