/**
 * src/components/layout/GlobalHeader.tsx
 * Testata fissa superiore Dark Cockpit ispirata al design industriale Apple.
 * ZONA 3 Schema 5: Brand, TierBadgeSwitcher, ContextSelectorDropdown a 2 click, BleStatusPill
 * e pulsante profilo accessibile (>= 44x44px) con popover informativo di sessione in sola lettura.
 * Conforme a Regola 01 (zero emoji spontanee, solo SVG) e Regola 02 (costanti in MAIUSCOLO).
 */

import React, { useState, useCallback, useId } from 'react';
import { ContextSelectorDropdown } from './ContextSelectorDropdown';
import { TierBadgeSwitcher, TIER_STYLES } from './TierBadgeSwitcher';
import { BleStatusPill } from './BleStatusPill';
import { formatUserRoleLabel, formatDataSiloLabel } from './navigation-config';
import { resolveSimulatedUserProfile } from '../../context/AuthContext';
import { useTier } from '../../hooks/useTier';
import { useOptionalAuth } from '../../hooks/useAuth';
import { useDismissiblePopover, isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';

export const HEADER_HEIGHT_PX = 64;
export const Z_INDEX_HEADER = 50;
export const Z_INDEX_PROFILE_POPOVER = 60;
export const HEADER_BLUR_PX = 20;
export const LOGO_BADGE_SIZE_PX = 32;
export const LOGO_BADGE_RADIUS_PX = 8;
export const PROFILE_BUTTON_SIZE_PX = 44;
export const PROFILE_ICON_SIZE_PX = 18;
export const PROFILE_POPOVER_WIDTH_PX = 250;
export const PROFILE_POPOVER_OFFSET_PX = 8;
export const PROFILE_TRANSITION_MS = 150;
export const SAFE_AREA_TOP_CSS = 'env(safe-area-inset-top, 0px)';
export const HEADER_GLASS_BG = 'rgba(9, 11, 14, 0.94)';
export const PROFILE_POPOVER_BG = '#1E2430';
export const PROFILE_BUTTON_BG = '#171B23';
export const HEADER_FOCUS_OUTLINE = '2px solid #38bdf8';
export const HEADER_FOCUS_SHADOW = '0 0 0 3px rgba(56, 189, 248, 0.35)';
export const PROFILE_BUTTON_LABEL = 'Menu profilo e impostazioni utente';
export const SEARCH_TRIGGER_LABEL = 'Cerca';
export const SEARCH_TRIGGER_ARIA_LABEL = 'Apri cerca rapida';
export const HEADER_SEARCH_ICON_SIZE_PX = 16;
export const SEARCH_SHORTCUT_MAC_HINT = 'Cmd+K';
export const SEARCH_SHORTCUT_DEFAULT_HINT = 'Ctrl+K';
export const AUTH_REQUIRED_NOTICE = 'Accesso richiesto per le funzioni avanzate.';

const ONBOARDING_SHORTCUTS = Object.freeze([
  { tier: 'tier1', hash: '#onboarding', label: 'Configura profilo Atleta' },
  { tier: 'tier2', hash: '#onboarding-pro', label: 'Configura area Preparatore' },
  { tier: 'tier3', hash: '#onboarding-enterprise', label: 'Configura area Club' }
] as const);

export interface GlobalHeaderProps {
  /** Callback opzionale invocata al click sul marchio per tornare alla Dashboard. */
  onNavigateDashboard?: () => void;
  /** Callback opzionale invocata per aprire la palette di ricerca rapida (Cmd/Ctrl+K). */
  onOpenCommandPalette?: () => void;
  /** Callback opzionale invocata al click sul pulsante profilo utente. */
  onProfileClick?: () => void;
  /** Stato opzionale di apertura del menu profilo associato per `aria-expanded`. */
  isProfileMenuOpen?: boolean;
  /** Stato opzionale iniziale del popover di sessione (default false; utile nei test SSR). */
  defaultSessionPopoverOpen?: boolean;
  /** Ref opzionale inoltrato all'elemento `<header>` per la misura dinamica via ResizeObserver. */
  headerRef?: React.RefObject<HTMLElement>;
}

/**
 * Rileva in modo SSR-safe se il sistema operativo utilizza la scorciatoia Cmd+K (macOS/iOS).
 * @returns Etichetta della scorciatoia (`Cmd+K` o `Ctrl+K`)
 */
function resolveSearchShortcutHint(): string {
  if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)) {
    return SEARCH_SHORTCUT_MAC_HINT;
  }
  return SEARCH_SHORTCUT_DEFAULT_HINT;
}

/**
 * Barra fissa superiore della Global Navigation Shell con supporto safe-area e wrap mobile.
 * @param props Proprieta della testata (`onProfileClick`, `isProfileMenuOpen`, `defaultSessionPopoverOpen`, `headerRef`)
 * @returns Elemento `<header>` fisso ad alto contrasto con selettore di contesto e stato hardware
 */
export const GlobalHeader: React.FC<GlobalHeaderProps> = ({
  onNavigateDashboard,
  onOpenCommandPalette,
  onProfileClick,
  isProfileMenuOpen,
  defaultSessionPopoverOpen = false,
  headerRef
}) => {
  const { tier, role, hasClinicalLicense, dataSilo, simulatorEnabled } = useTier();
  const auth = useOptionalAuth();
  const [isBrandFocused, setIsBrandFocused] = useState<boolean>(false);
  const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
  const [isProfileFocused, setIsProfileFocused] = useState<boolean>(false);
  const profilePopoverId = useId();
  const searchShortcutHint = resolveSearchShortcutHint();

  const handleSessionPopoverClose = useCallback((): void => {
    setIsProfileFocused(false);
  }, []);

  const {
    isOpen: isSessionPopoverOpen,
    toggle: toggleSessionPopover,
    close: closeSessionPopover,
    containerRef: profileContainerRef,
    triggerRef: profileTriggerRef
  } = useDismissiblePopover({
    initialOpen: defaultSessionPopoverOpen,
    onClose: handleSessionPopoverClose
  });

  const handleBrandClick = useCallback((): void => {
    if (typeof onNavigateDashboard === 'function') {
      onNavigateDashboard();
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.hash = '#dashboard';
    }
  }, [onNavigateDashboard]);

  const handleBrandFocus = useCallback((event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setIsBrandFocused(true);
    }
  }, []);

  const handleBrandBlur = useCallback((): void => {
    setIsBrandFocused(false);
  }, []);

  const handleOpenOnboarding = useCallback(
    (targetHash: string): void => {
      closeSessionPopover(false);
      if (typeof window !== 'undefined') {
        window.location.hash = targetHash;
      }
    },
    [closeSessionPopover]
  );

  const hasCustomProfileHandler = typeof onProfileClick === 'function';
  const effectiveProfileExpanded =
    isProfileMenuOpen !== undefined
      ? isProfileMenuOpen
      : hasCustomProfileHandler
      ? undefined
      : isSessionPopoverOpen;

  /**
   * Inoltra l'evento di attivazione al callback esterno oppure apre il popover informativo di sessione.
   */
  const handleProfileButtonClick = useCallback((): void => {
    if (hasCustomProfileHandler) {
      onProfileClick();
      return;
    }
    toggleSessionPopover();
  }, [hasCustomProfileHandler, onProfileClick, toggleSessionPopover]);

  /**
   * Attiva l'anello di focus accessibile solo su navigazione da tastiera (`:focus-visible`).
   * @param event Evento focus React del pulsante profilo
   */
  const handleProfileFocus = useCallback((event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setIsProfileFocused(true);
    }
  }, []);

  /**
   * Attiva l'anello di focus accessibile sul pulsante ricerca rapida solo da tastiera.
   * @param event Evento focus React del pulsante ricerca
   */
  const handleSearchFocus = useCallback((event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setIsSearchFocused(true);
    }
  }, []);

  /**
   * Disattiva l'anello di focus al blur del pulsante ricerca rapida.
   */
  const handleSearchBlur = useCallback((): void => {
    setIsSearchFocused(false);
  }, []);

  /**
   * Disattiva l'anello di focus al blur del pulsante profilo.
   */
  const handleProfileBlur = useCallback((): void => {
    setIsProfileFocused(false);
  }, []);

  const tierStyle = TIER_STYLES[tier];
  const simulatedProfile = resolveSimulatedUserProfile(role);

  return (
    <header
      ref={headerRef}
      className="t7-global-header"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        minHeight: `calc(${HEADER_HEIGHT_PX}px + ${SAFE_AREA_TOP_CSS})`,
        backgroundColor: HEADER_GLASS_BG,
        backdropFilter: `blur(${HEADER_BLUR_PX}px)`,
        WebkitBackdropFilter: `blur(${HEADER_BLUR_PX}px)`,
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        zIndex: Z_INDEX_HEADER,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.5rem 0.75rem',
        paddingTop: `calc(0.375rem + ${SAFE_AREA_TOP_CSS})`,
        paddingBottom: '0.375rem',
        paddingLeft: '1rem',
        paddingRight: '1rem',
        maxWidth: '100vw',
        boxSizing: 'border-box'
      }}
    >
      {/* Sezione Sinistra: Brand & Tier Badge */}
      <div className="t7-header-brand-group" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="t7-header-brand-btn"
          onClick={handleBrandClick}
          onFocus={handleBrandFocus}
          onBlur={handleBrandBlur}
          aria-label="Torna alla Dashboard"
          title="Torna alla Dashboard"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            minHeight: `${PROFILE_BUTTON_SIZE_PX}px`,
            padding: '0.25rem 0.45rem',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: 'transparent',
            cursor: 'pointer',
            ...(isBrandFocused
              ? {
                  outline: HEADER_FOCUS_OUTLINE,
                  outlineOffset: '2px',
                  boxShadow: HEADER_FOCUS_SHADOW
                }
              : {})
          }}
        >
          {/* Badge Logo T7 */}
          <span
            style={{
              width: `${LOGO_BADGE_SIZE_PX}px`,
              height: `${LOGO_BADGE_SIZE_PX}px`,
              borderRadius: `${LOGO_BADGE_RADIUS_PX}px`,
              background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '0.9rem',
              color: '#ffffff',
              boxShadow: '0 0 12px rgba(2, 132, 199, 0.4)'
            }}
          >
            T7
          </span>

          <span
            style={{
              fontFamily: "'Outfit', 'Inter', sans-serif",
              fontSize: '0.95rem',
              fontWeight: 700,
              color: '#f8fafc',
              letterSpacing: '0.04em',
              lineHeight: 1.1
            }}
          >
            WORKOUT
          </span>
        </button>

        {/* Switcher Livello Tier */}
        <div className="t7-header-tier-slot" style={{ minWidth: 0, maxWidth: '100%' }}>
          <TierBadgeSwitcher />
        </div>
      </div>

      {/* Sezione Centrale: Selettore Permanente Atleta/Squadra a 2 Click */}
      <div className="t7-header-context-group" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 0, maxWidth: '100%' }}>
        <ContextSelectorDropdown />
      </div>

      {/* Sezione Destra: Ricerca Rapida, Stato Hardware BLE e Azioni Profilo */}
      <div className="t7-header-actions-group" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginLeft: 'auto' }}>
        {typeof onOpenCommandPalette === 'function' && (
          <button
            type="button"
            className="t7-header-search-btn"
            onClick={onOpenCommandPalette}
            onFocus={handleSearchFocus}
            onBlur={handleSearchBlur}
            aria-label={`${SEARCH_TRIGGER_ARIA_LABEL} (${searchShortcutHint})`}
            title={`${SEARCH_TRIGGER_ARIA_LABEL} (${searchShortcutHint})`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              minWidth: `${PROFILE_BUTTON_SIZE_PX}px`,
              minHeight: `${PROFILE_BUTTON_SIZE_PX}px`,
              padding: '0 0.7rem',
              borderRadius: '10px',
              backgroundColor: PROFILE_BUTTON_BG,
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#cbd5e1',
              fontSize: '0.78rem',
              fontWeight: 500,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: `all ${PROFILE_TRANSITION_MS}ms ease-in-out`,
              ...(isSearchFocused
                ? {
                    outline: HEADER_FOCUS_OUTLINE,
                    outlineOffset: '2px',
                    boxShadow: HEADER_FOCUS_SHADOW
                  }
                : {})
            }}
          >
            <svg
              width={HEADER_SEARCH_ICON_SIZE_PX}
              height={HEADER_SEARCH_ICON_SIZE_PX}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span className="t7-header-search-label">{SEARCH_TRIGGER_LABEL}</span>
            <kbd
              className="t7-header-search-kbd"
              style={{
                fontSize: '0.68rem',
                fontWeight: 600,
                padding: '0.12rem 0.38rem',
                borderRadius: '5px',
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#94a3b8',
                fontFamily: 'inherit'
              }}
            >
              {searchShortcutHint}
            </kbd>
          </button>
        )}

        <BleStatusPill />

        {/* Pulsante Menu Profilo / Sessione Utente (>= 44x44px) */}
        <div ref={profileContainerRef} style={{ position: 'relative', display: 'inline-block' }}>
          <button
            ref={profileTriggerRef}
            type="button"
            onClick={handleProfileButtonClick}
            onFocus={handleProfileFocus}
            onBlur={handleProfileBlur}
            title={PROFILE_BUTTON_LABEL}
            aria-label={PROFILE_BUTTON_LABEL}
            aria-haspopup={hasCustomProfileHandler ? undefined : 'dialog'}
            aria-expanded={effectiveProfileExpanded}
            aria-controls={!hasCustomProfileHandler && isSessionPopoverOpen ? profilePopoverId : undefined}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: `${PROFILE_BUTTON_SIZE_PX}px`,
              minHeight: `${PROFILE_BUTTON_SIZE_PX}px`,
              width: `${PROFILE_BUTTON_SIZE_PX}px`,
              height: `${PROFILE_BUTTON_SIZE_PX}px`,
              borderRadius: '999px',
              backgroundColor: PROFILE_BUTTON_BG,
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#cbd5e1',
              cursor: 'pointer',
              transition: `all ${PROFILE_TRANSITION_MS}ms ease-in-out`,
              ...(isProfileFocused
                ? {
                    outline: HEADER_FOCUS_OUTLINE,
                    outlineOffset: '2px',
                    boxShadow: HEADER_FOCUS_SHADOW
                  }
                : {})
            }}
          >
            {/* Icona Utente SVG */}
            <svg
              width={PROFILE_ICON_SIZE_PX}
              height={PROFILE_ICON_SIZE_PX}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </button>

          {!hasCustomProfileHandler && isSessionPopoverOpen && (
            <div
              id={profilePopoverId}
              role="dialog"
              aria-label="Riepilogo sessione utente"
              style={{
                position: 'absolute',
                top: `calc(100% + ${PROFILE_POPOVER_OFFSET_PX}px)`,
                right: 0,
                width: `min(${PROFILE_POPOVER_WIDTH_PX}px, calc(100vw - 24px))`,
                backgroundColor: PROFILE_POPOVER_BG,
                border: '1px solid rgba(255, 255, 255, 0.16)',
                borderRadius: '12px',
                boxShadow: '0 16px 36px rgba(0, 0, 0, 0.78)',
                padding: '0.8rem',
                zIndex: Z_INDEX_PROFILE_POPOVER,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem',
                fontSize: '0.75rem',
                color: '#cbd5e1'
              }}
            >
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.15rem' }}>
                Sessione Attiva
              </div>
              <div>
                Piano: <strong style={{ color: tierStyle.textColor }}>{tierStyle.label} • {tierStyle.sublabel}</strong>
              </div>
              <div>
                Ruolo: <strong style={{ color: '#f8fafc' }}>{formatUserRoleLabel(role)}</strong>
              </div>
              <div>
                Spazio dati: <strong style={{ color: '#38bdf8' }}>{formatDataSiloLabel(dataSilo)}</strong>
              </div>
              <div>
                Stato Auth: <strong style={{ color: auth?.isAuthenticated ? '#34d399' : '#94a3b8' }}>
                  {auth?.isAuthenticated
                    ? `Autenticato (${auth.claims?.displayName} — ${auth.claims?.email})`
                    : 'Sessione locale'}
                </strong>
              </div>
              {auth && (auth.isAuthenticated || simulatorEnabled) && (
                <button
                  type="button"
                  onClick={() => {
                    if (auth.isAuthenticated) {
                      void auth.logout();
                    } else if (simulatorEnabled) {
                      void auth.login({
                        email: simulatedProfile.email,
                        displayName: simulatedProfile.displayName,
                        requestedTier: tier,
                        requestedRole: role,
                        hasClinicalLicense
                      });
                    }
                  }}
                  style={{
                    marginTop: '0.25rem',
                    minHeight: `${PROFILE_BUTTON_SIZE_PX}px`,
                    width: '100%',
                    borderRadius: '8px',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    backgroundColor: auth.isAuthenticated ? 'rgba(244, 63, 94, 0.16)' : 'rgba(56, 189, 248, 0.16)',
                    color: '#f8fafc',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {auth.isAuthenticated ? 'Disconnetti Sessione' : 'Accedi (Simulatore Dev)'}
                </button>
              )}
              {auth && !auth.isAuthenticated && !simulatorEnabled && (
                <div
                  role="status"
                  style={{
                    marginTop: '0.25rem',
                    padding: '0.5rem 0.6rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    backgroundColor: 'rgba(15, 23, 42, 0.55)',
                    color: '#cbd5e1',
                    fontSize: '0.72rem',
                    lineHeight: 1.4
                  }}
                >
                  {AUTH_REQUIRED_NOTICE}
                </div>
              )}
              <div
                style={{
                  marginTop: '0.35rem',
                  paddingTop: '0.5rem',
                  borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem'
                }}
              >
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Configurazione guidata
                </div>
                {ONBOARDING_SHORTCUTS.map((item) => {
                  const isCurrentTier = item.tier === tier;
                  return (
                    <button
                      key={item.hash}
                      type="button"
                      onClick={() => handleOpenOnboarding(item.hash)}
                      style={{
                        minHeight: `${PROFILE_BUTTON_SIZE_PX}px`,
                        width: '100%',
                        padding: '0.4rem 0.65rem',
                        borderRadius: '8px',
                        border: isCurrentTier
                          ? '1px solid rgba(56, 189, 248, 0.45)'
                          : '1px solid rgba(255, 255, 255, 0.1)',
                        backgroundColor: isCurrentTier
                          ? 'rgba(56, 189, 248, 0.14)'
                          : 'rgba(15, 23, 42, 0.5)',
                        color: isCurrentTier ? '#38bdf8' : '#e2e8f0',
                        fontSize: '0.74rem',
                        fontWeight: isCurrentTier ? 700 : 500,
                        textAlign: 'left',
                        cursor: 'pointer'
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default GlobalHeader;
