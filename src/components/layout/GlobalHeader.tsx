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
export const PROFILE_POPOVER_NOTE = 'Impostazioni complete profilo in arrivo.';
export const DEV_SIMULATOR_DEFAULT_EMAIL = 'coach@t7workout.local';
export const AUTH_REQUIRED_NOTICE = 'Accesso richiesto per le funzioni avanzate.';

export interface GlobalHeaderProps {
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
 * Barra fissa superiore della Global Navigation Shell con supporto safe-area e wrap mobile.
 * @param props Proprieta della testata (`onProfileClick`, `isProfileMenuOpen`, `defaultSessionPopoverOpen`, `headerRef`)
 * @returns Elemento `<header>` fisso ad alto contrasto con selettore di contesto e stato hardware
 */
export const GlobalHeader: React.FC<GlobalHeaderProps> = ({
  onProfileClick,
  isProfileMenuOpen,
  defaultSessionPopoverOpen = false,
  headerRef
}) => {
  const { tier, role, dataSilo, simulatorEnabled } = useTier();
  const auth = useOptionalAuth();
  const [isProfileFocused, setIsProfileFocused] = useState<boolean>(false);
  const profilePopoverId = useId();

  const handleSessionPopoverClose = useCallback((): void => {
    setIsProfileFocused(false);
  }, []);

  const {
    isOpen: isSessionPopoverOpen,
    toggle: toggleSessionPopover,
    containerRef: profileContainerRef,
    triggerRef: profileTriggerRef
  } = useDismissiblePopover({
    initialOpen: defaultSessionPopoverOpen,
    onClose: handleSessionPopoverClose
  });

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
   * Disattiva l'anello di focus al blur del pulsante profilo.
   */
  const handleProfileBlur = useCallback((): void => {
    setIsProfileFocused(false);
  }, []);

  const tierStyle = TIER_STYLES[tier];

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
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {/* Badge Logo T7 */}
          <div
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
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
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
            <span
              style={{
                fontSize: '0.65rem',
                fontWeight: 600,
                color: '#38bdf8',
                letterSpacing: '0.12em',
                textTransform: 'uppercase'
              }}
            >
              Cockpit
            </span>
          </div>
        </div>

        {/* Switcher Livello Tier */}
        <TierBadgeSwitcher />
      </div>

      {/* Sezione Centrale: Selettore Permanente Atleta/Squadra a 2 Click */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 0, maxWidth: '100%' }}>
        <ContextSelectorDropdown />
      </div>

      {/* Sezione Destra: Stato Hardware BLE e Azioni Profilo */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginLeft: 'auto' }}>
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
                Partizione: <strong style={{ color: '#38bdf8' }}>{formatDataSiloLabel(dataSilo)}</strong>
              </div>
              <div>
                Stato Auth: <strong style={{ color: auth?.isAuthenticated ? '#34d399' : '#94a3b8' }}>
                  {auth?.isAuthenticated ? `Autenticato (${auth.claims?.email})` : 'Sessione locale'}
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
                        email: DEV_SIMULATOR_DEFAULT_EMAIL,
                        requestedTier: tier,
                        requestedRole: role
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
              <div style={{ marginTop: '0.35rem', paddingTop: '0.45rem', borderTop: '1px solid rgba(255, 255, 255, 0.08)', fontSize: '0.7rem', color: '#94a3b8' }}>
                {PROFILE_POPOVER_NOTE}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default GlobalHeader;
