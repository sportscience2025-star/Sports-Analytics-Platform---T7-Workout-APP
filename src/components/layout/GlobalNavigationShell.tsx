/**
 * src/components/layout/GlobalNavigationShell.tsx
 * Container master della Global Navigation Shell (Apple Dark Cockpit Layout).
 * Integra GlobalHeader fisso, SidebarNav Desktop, BottomNav Mobile e TierUpgradeModal
 * con compensazione responsive del layout principale e zero Layout Shift (CLS).
 * Conforme a Regola 01 (zero emoji, strict TS) e Regola 02 (costanti in MAIUSCOLO).
 */

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { AppModuleId, TierLevel } from '../../types';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useFavorites } from '../../hooks/useFavorites';
import { GlobalHeader, HEADER_HEIGHT_PX, SAFE_AREA_TOP_CSS } from './GlobalHeader';
import {
  SidebarNav,
  SIDEBAR_COLLAPSED_WIDTH_PX,
  SIDEBAR_COLLAPSE_TRANSITION_MS
} from './SidebarNav';
import { BottomNav } from './BottomNav';
import { TierUpgradeModal } from './TierUpgradeModal';
import { GlobalCommandPalette } from './GlobalCommandPalette';
import { CanonicalModuleItem, SIDEBAR_WIDTH_PX } from './navigation-config';
import { readStorageSafe, writeStorageSafe } from '../../utils/storage-safe';

export const SHELL_BG_COLOR = '#090B0E';
export const SHELL_TEXT_COLOR = '#F3F5F7';
export const SHELL_FONT_FAMILY = "'Inter', system-ui, -apple-system, sans-serif";
export const HEADER_HEIGHT_CSS_VAR = '--t7-header-height';
export const SHELL_MAIN_PADDING_TOP_CSS = `var(${HEADER_HEIGHT_CSS_VAR}, calc(${HEADER_HEIGHT_PX}px + ${SAFE_AREA_TOP_CSS}))`;
export const DEFAULT_ACTIVE_MODULE: AppModuleId = 'cockpit';
export const SHELL_MAIN_CLASS = 't7-shell-main';
export const SHELL_MAIN_NAV_CLASS = 't7-shell-main t7-shell-main--with-nav';
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 't7_sidebar_collapsed_v1';
const COMMAND_PALETTE_SHORTCUT_KEY = 'k';
const STORAGE_BOOL_TRUE = 'true';
const STORAGE_BOOL_FALSE = 'false';

export interface GlobalNavigationShellProps {
  /** Contenuto applicativo renderizzato nell'area principale. */
  children?: React.ReactNode;
  /** Callback opzionale per il pulsante profilo nella GlobalHeader. */
  onProfileClick?: () => void;
  /** Stato opzionale del menu profilo per l'attributo `aria-expanded`. */
  isProfileMenuOpen?: boolean;
  /** Abilita SidebarNav desktop e BottomNav mobile adattive (default: true). */
  showNavigation?: boolean;
  /** Modulo attivo in modalita controllata. */
  activeModule?: AppModuleId;
  /** Modulo iniziale in modalita non controllata (default: 'cockpit'). */
  defaultModule?: AppModuleId;
  /** Callback invocata al cambio di modulo consentito. */
  onModuleChange?: (moduleId: AppModuleId) => void;
  /** Override opzionale del contatore preferiti (altrimenti derivato da `useFavorites`). */
  favoritesCount?: number;
  /** Override opzionale del contatore alert atleti (altrimenti derivato dal roster attivo). */
  alertCount?: number;
  /** Callback produzione invocata quando un modulo richiede upgrade con simulatore disattivo. */
  onRequestUpgrade?: (requiredTier: TierLevel, moduleId: AppModuleId) => void;
}

/**
 * Shell principale di navigazione dell'applicazione PWA con header fisso, barre multi-tier e gating modale.
 * @param props Proprieta della shell, controllo navigazione e override opzionali dei contatori
 * @returns Contenitore pagina full-height privo di layout shift e conforme a Tier RBAC
 */
export const GlobalNavigationShell: React.FC<GlobalNavigationShellProps> = ({
  children,
  onProfileClick,
  isProfileMenuOpen,
  showNavigation = true,
  activeModule,
  defaultModule = DEFAULT_ACTIVE_MODULE,
  onModuleChange,
  favoritesCount,
  alertCount,
  onRequestUpgrade
}) => {
  const { isModuleAllowed } = useTier();
  const { unacknowledgedAlertCount } = useAthleteContext();
  const { favoritesCount: storedFavoritesCount } = useFavorites();

  const [internalActiveModule, setInternalActiveModule] = useState<AppModuleId>(defaultModule);
  const [lockedModalModule, setLockedModalModule] = useState<CanonicalModuleItem | null>(null);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(
    () => readStorageSafe(SIDEBAR_COLLAPSED_STORAGE_KEY) === STORAGE_BOOL_TRUE
  );
  const shellRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  const sidebarWidthPx = isSidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH_PX : SIDEBAR_WIDTH_PX;

  // Scorciatoia globale Cmd/Ctrl+K per aprire o chiudere la palette di ricerca rapida.
  useEffect(() => {
    if (!showNavigation || typeof document === 'undefined') {
      return;
    }
    const handleGlobalKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === COMMAND_PALETTE_SHORTCUT_KEY) {
        event.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      document.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [showNavigation]);

  // Sincronizza dinamicamente --t7-header-height con l'altezza reale della GlobalHeader (wrap mobile a 2 righe)
  useEffect(() => {
    const headerEl = headerRef.current;
    const shellEl = shellRef.current;
    if (!headerEl || !shellEl || typeof window === 'undefined') {
      return;
    }

    const syncHeaderHeight = (): void => {
      const measuredHeight = Math.ceil(headerEl.getBoundingClientRect().height);
      if (measuredHeight > 0) {
        shellEl.style.setProperty(HEADER_HEIGHT_CSS_VAR, `${measuredHeight}px`);
      }
    };

    syncHeaderHeight();

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      // Differisce la scrittura CSS al prossimo frame per evitare loop di notifiche ResizeObserver su mobile
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncHeaderHeight();
      });
    });
    observer.observe(headerEl);

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      observer.disconnect();
    };
  }, []);

  const rawActiveModule = activeModule !== undefined ? activeModule : internalActiveModule;
  const isCandidateAllowed = isModuleAllowed(rawActiveModule);
  const effectiveActiveModule: AppModuleId = isCandidateAllowed
    ? rawActiveModule
    : DEFAULT_ACTIVE_MODULE;

  // Allinea lo stato interno non controllato in caso di downgrade runtime del Tier
  useEffect(() => {
    if (activeModule === undefined && !isCandidateAllowed && internalActiveModule !== DEFAULT_ACTIVE_MODULE) {
      setInternalActiveModule(DEFAULT_ACTIVE_MODULE);
    }
  }, [activeModule, isCandidateAllowed, internalActiveModule]);

  const effectiveFavoritesCount = favoritesCount !== undefined
    ? favoritesCount
    : storedFavoritesCount;

  const effectiveAlertCount = useMemo<number>(() => {
    if (alertCount !== undefined) {
      return alertCount;
    }
    return unacknowledgedAlertCount;
  }, [alertCount, unacknowledgedAlertCount]);

  /**
   * Aggiorna il modulo attivo (in modalita non controllata) e notifica l'eventuale listener esterno.
   * @param moduleId Modulo canonico selezionato e gia verificato come consentito
   */
  const handleSelectModule = useCallback((moduleId: AppModuleId): void => {
    if (!isModuleAllowed(moduleId)) {
      return;
    }
    if (activeModule === undefined) {
      setInternalActiveModule(moduleId);
    }
    onModuleChange?.(moduleId);
  }, [activeModule, isModuleAllowed, onModuleChange]);

  /**
   * Apre la modale esplicativa di upgrade quando l'utente interagisce con un modulo bloccato.
   * @param moduleItem Configurazione del modulo bloccato nel Tier corrente
   */
  const handleLockedModuleClick = useCallback((moduleItem: CanonicalModuleItem): void => {
    setLockedModalModule(moduleItem);
  }, []);

  /**
   * Chiude la modale di upgrade azzerando il modulo target.
   */
  const handleCloseUpgradeModal = useCallback((): void => {
    setLockedModalModule(null);
  }, []);

  /**
   * Completa la navigazione verso il modulo appena sbloccato dallo switch simulato di Tier.
   * @param _upgradedTier Nuovo Tier attivato dal simulatore
   * @param unlockedModuleId Modulo precedentemente bloccato ora accessibile
   */
  const handleUpgradeSuccess = useCallback((_upgradedTier: TierLevel, unlockedModuleId: AppModuleId): void => {
    if (activeModule === undefined) {
      setInternalActiveModule(unlockedModuleId);
    }
    onModuleChange?.(unlockedModuleId);
  }, [activeModule, onModuleChange]);

  /**
   * Apre la palette di ricerca rapida globale (Cmd/Ctrl+K).
   */
  const handleOpenCommandPalette = useCallback((): void => {
    setIsCommandPaletteOpen(true);
  }, []);

  /**
   * Chiude la palette di ricerca rapida globale.
   */
  const handleCloseCommandPalette = useCallback((): void => {
    setIsCommandPaletteOpen(false);
  }, []);

  /**
   * Espande o comprime la barra laterale desktop persistendo la preferenza in localStorage.
   */
  const handleToggleSidebarCollapse = useCallback((): void => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      writeStorageSafe(
        SIDEBAR_COLLAPSED_STORAGE_KEY,
        next ? STORAGE_BOOL_TRUE : STORAGE_BOOL_FALSE
      );
      return next;
    });
  }, []);

  // Regole responsive per larghezza sidebar desktop e compattazione pulsante ricerca su 390px mobile.
  const dynamicShellCss = `@media (min-width: 1024px) { .t7-shell-main.t7-shell-main--with-nav { padding-left: ${sidebarWidthPx}px; transition: padding-left ${SIDEBAR_COLLAPSE_TRANSITION_MS}ms ease; } } @media (max-width: 640px) { .t7-header-search-btn { width: 44px; padding: 0 !important; gap: 0 !important; } .t7-header-search-label, .t7-header-search-kbd { display: none !important; } }`;

  return (
    <div
      ref={shellRef}
      style={{
        minHeight: '100vh',
        backgroundColor: SHELL_BG_COLOR,
        color: SHELL_TEXT_COLOR,
        display: 'flex',
        flexDirection: 'column',
        fontFamily: SHELL_FONT_FAMILY
      }}
    >
      <style>{dynamicShellCss}</style>

      {/* Testata Fissa Superiore */}
      <GlobalHeader
        headerRef={headerRef}
        onNavigateDashboard={() => handleSelectModule(DEFAULT_ACTIVE_MODULE)}
        onOpenCommandPalette={showNavigation ? handleOpenCommandPalette : undefined}
        onProfileClick={onProfileClick}
        isProfileMenuOpen={isProfileMenuOpen}
      />

      {/* Barra Laterale Desktop (>= 1024px) */}
      {showNavigation && (
        <SidebarNav
          activeModule={effectiveActiveModule}
          onSelectModule={handleSelectModule}
          onLockedModuleClick={handleLockedModuleClick}
          alertCount={effectiveAlertCount}
          favoritesCount={effectiveFavoritesCount}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebarCollapse}
        />
      )}

      {/* Contenitore Principale con compensazione responsive rigida (Zero Layout Shift) */}
      <main
        className={showNavigation ? SHELL_MAIN_NAV_CLASS : SHELL_MAIN_CLASS}
        style={{
          flex: 1,
          paddingTop: SHELL_MAIN_PADDING_TOP_CSS,
          minWidth: 0,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box'
        }}
      >
        {children}
      </main>

      {/* Barra Inferiore Mobile (< 1024px) */}
      {showNavigation && (
        <BottomNav
          activeModule={effectiveActiveModule}
          onSelectModule={handleSelectModule}
          onLockedModuleClick={handleLockedModuleClick}
          alertCount={effectiveAlertCount}
          favoritesCount={effectiveFavoritesCount}
        />
      )}

      {/* Palette di Ricerca Rapida Globale (Cmd/Ctrl+K) */}
      {showNavigation && (
        <GlobalCommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={handleCloseCommandPalette}
          onSelectModule={handleSelectModule}
        />
      )}

      {/* Modale Upgrade per Moduli Bloccati */}
      {showNavigation && (
        <TierUpgradeModal
          isOpen={lockedModalModule !== null}
          targetModule={lockedModalModule}
          onClose={handleCloseUpgradeModal}
          onUpgradeSuccess={handleUpgradeSuccess}
          onRequestUpgrade={onRequestUpgrade}
        />
      )}
    </div>
  );
};

export default GlobalNavigationShell;
