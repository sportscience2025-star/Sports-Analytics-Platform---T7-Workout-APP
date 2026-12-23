/**
 * src/components/layout/SidebarNav.tsx
 * Barra laterale fissa Desktop (>= 1024px) adattiva ai permessi del Tier attivo.
 * Mostra i 7 moduli canonici, indicatori di stato attivo, badge contatori dinamici
 * e lucchetti per moduli bloccati con apertura della modale di upgrade.
 * Conforme a Regola 01 (zero emoji, strict TS) e Regola 02 (costanti in MAIUSCOLO).
 */

import React, { useState, useCallback } from 'react';
import { AppModuleId } from '../../types';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { HEADER_HEIGHT_PX, SAFE_AREA_TOP_CSS } from './GlobalHeader';
import { TIER_STYLES } from './TierBadgeSwitcher';
import {
  CANONICAL_MODULES,
  WORKSPACE_SECONDARY_MODULES,
  CanonicalModuleItem,
  SIDEBAR_WIDTH_PX,
  Z_INDEX_NAV,
  MIN_TOUCH_TARGET_PX,
  NAV_BLUR_PX,
  NAV_TRANSITION_MS,
  NAV_GLASS_BG,
  NAV_BORDER_SUBTLE,
  NAV_ACTIVE_BG,
  NAV_ACTIVE_COLOR,
  NAV_TEXT_PRIMARY,
  NAV_TEXT_SECONDARY,
  NAV_LOCKED_COLOR,
  NAV_ALERT_BG,
  NAV_BADGE_BG,
  ModuleNavIcon,
  LockNavIcon,
  formatBadgeCount,
  getModuleBadgeCount,
  getKeyboardFocusStyle
} from './navigation-config';

export const SIDEBAR_PADDING_Y_PX = 16;
export const SIDEBAR_PADDING_X_PX = 12;
export const SIDEBAR_COLLAPSED_PADDING_X_PX = 10;
export const SIDEBAR_COLLAPSED_WIDTH_PX = 64;
export const SIDEBAR_COLLAPSE_TRANSITION_MS = 200;
export const SIDEBAR_ITEM_RADIUS_PX = 10;
export const SIDEBAR_CLASS_NAME = 't7-sidebar-nav';
export const SIDEBAR_COLLAPSE_ICON_SIZE_PX = 18;
export const SIDEBAR_COLLAPSED_DOT_SIZE_PX = 8;

export interface SidebarNavProps {
  /** Identificativo del modulo canonico attualmente attivo. */
  activeModule: AppModuleId;
  /** Callback invocata alla selezione di un modulo consentito dal Tier attivo. */
  onSelectModule: (moduleId: AppModuleId) => void;
  /** Callback invocata quando l'utente clicca su un modulo bloccato dal Tier gating. */
  onLockedModuleClick: (moduleItem: CanonicalModuleItem) => void;
  /** Conteggio alert sportivi del roster attivo (mostrato su Cockpit). */
  alertCount?: number;
  /** Conteggio esercizi preferiti salvati (mostrato su Preferiti). */
  favoritesCount?: number;
  /** Indica se la barra laterale desktop e compressa alla larghezza icon-only (64px). */
  isCollapsed?: boolean;
  /** Callback opzionale invocata per espandere o comprimere la barra laterale desktop. */
  onToggleCollapse?: () => void;
}

/**
 * Barra laterale adattiva Desktop con feature gating deterministico per Tier 1/2/3.
 * @param props Modulo attivo, gestori di selezione/blocco e contatori dinamici
 * @returns Elemento `<aside>` fisso a sinistra sotto la testata globale
 */
export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeModule,
  onSelectModule,
  onLockedModuleClick,
  alertCount = 0,
  favoritesCount = 0,
  isCollapsed = false,
  onToggleCollapse
}) => {
  const { isModuleAllowed } = useTier();
  const [focusedModuleId, setFocusedModuleId] = useState<AppModuleId | null>(null);
  const [isToggleFocused, setIsToggleFocused] = useState<boolean>(false);

  const currentSidebarWidthPx = isCollapsed ? SIDEBAR_COLLAPSED_WIDTH_PX : SIDEBAR_WIDTH_PX;
  const currentPaddingX = isCollapsed ? SIDEBAR_COLLAPSED_PADDING_X_PX : SIDEBAR_PADDING_X_PX;

  /**
   * Instrada il click sul modulo verificando il gating deterministico del Tier corrente.
   * @param item Configurazione del modulo canonico selezionato
   */
  const handleItemClick = useCallback((item: CanonicalModuleItem): void => {
    if (!isModuleAllowed(item.id)) {
      onLockedModuleClick(item);
      return;
    }
    onSelectModule(item.id);
  }, [isModuleAllowed, onLockedModuleClick, onSelectModule]);

  /**
   * Attiva il focus ring visibile esclusivamente su navigazione da tastiera.
   * @param moduleId Identificativo del modulo focalizzato
   * @param event Evento focus React
   */
  const handleItemFocus = useCallback((
    moduleId: AppModuleId,
    event: React.FocusEvent<HTMLButtonElement>
  ): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setFocusedModuleId(moduleId);
    }
  }, []);

  /**
   * Ripulisce lo stato di focus ring al blur del pulsante modulo.
   */
  const handleItemBlur = useCallback((): void => {
    setFocusedModuleId(null);
  }, []);

  /**
   * Attiva il focus ring sul pulsante di compressione sidebar solo da tastiera.
   * @param event Evento focus React
   */
  const handleToggleFocus = useCallback((event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setIsToggleFocused(true);
    }
  }, []);

  /**
   * Rimuove il focus ring dal pulsante di compressione sidebar.
   */
  const handleToggleBlur = useCallback((): void => {
    setIsToggleFocused(false);
  }, []);

  return (
    <aside
      className={SIDEBAR_CLASS_NAME}
      aria-label="Barra laterale moduli T7"
      data-collapsed={isCollapsed ? 'true' : 'false'}
      style={{
        position: 'fixed',
        top: `var(--t7-header-height, calc(${HEADER_HEIGHT_PX}px + ${SAFE_AREA_TOP_CSS}))`,
        bottom: 0,
        left: 0,
        width: `${currentSidebarWidthPx}px`,
        backgroundColor: NAV_GLASS_BG,
        backdropFilter: `blur(${NAV_BLUR_PX}px)`,
        WebkitBackdropFilter: `blur(${NAV_BLUR_PX}px)`,
        borderRight: `1px solid ${NAV_BORDER_SUBTLE}`,
        zIndex: Z_INDEX_NAV,
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: `${SIDEBAR_PADDING_Y_PX}px ${currentPaddingX}px`,
        overflowY: 'auto',
        overflowX: 'hidden',
        transition: `width ${SIDEBAR_COLLAPSE_TRANSITION_MS}ms ease, padding ${SIDEBAR_COLLAPSE_TRANSITION_MS}ms ease`,
        boxSizing: 'border-box'
      }}
    >
      <nav aria-label="Navigazione moduli desktop" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        {!isCollapsed && (
          <div
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: NAV_TEXT_SECONDARY,
              padding: '0.25rem 0.65rem 0.45rem',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            Moduli Piattaforma
          </div>
        )}

        {[...CANONICAL_MODULES, ...WORKSPACE_SECONDARY_MODULES].map((mod, idx) => {
          const allowed = isModuleAllowed(mod.id);
          const isActive = allowed && activeModule === mod.id;
          const badgeCount = getModuleBadgeCount(mod.id, alertCount, favoritesCount);
          const requiredTierStyle = TIER_STYLES[mod.requiredTier];
          const isAlertModule = mod.id === 'cockpit';
          const showSecondaryHeader = idx === CANONICAL_MODULES.length;

          return (
            <React.Fragment key={mod.id}>
              {showSecondaryHeader && (
                isCollapsed ? (
                  <div
                    role="separator"
                    style={{
                      height: '1px',
                      backgroundColor: NAV_BORDER_SUBTLE,
                      margin: '0.4rem 0.25rem'
                    }}
                  />
                ) : (
                  <div
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: NAV_TEXT_SECONDARY,
                      padding: '0.75rem 0.65rem 0.35rem',
                      borderTop: `1px solid ${NAV_BORDER_SUBTLE}`,
                      marginTop: '0.35rem',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                  >
                    Gestione squadra
                  </div>
                )
              )}
              <button
                type="button"
                onClick={() => handleItemClick(mod)}
                onFocus={(e) => handleItemFocus(mod.id, e)}
                onBlur={handleItemBlur}
                aria-current={isActive ? 'page' : undefined}
                aria-label={
                  allowed
                    ? badgeCount > 0 && isAlertModule
                      ? `${mod.label} — ${badgeCount} atleti richiedono verifica carico o clinica`
                      : badgeCount > 0
                      ? `${mod.label} (${badgeCount})`
                      : mod.label
                    : `${mod.label} — Richiede ${requiredTierStyle.label}`
                }
                title={
                  isCollapsed
                    ? !allowed
                      ? `${mod.label} — Richiede ${requiredTierStyle.label}`
                      : badgeCount > 0 && isAlertModule
                      ? `${mod.label} — ${badgeCount} atleti richiedono verifica carico o clinica`
                      : mod.label
                    : badgeCount > 0 && isAlertModule
                    ? `${badgeCount} atleti richiedono verifica carico o clinica`
                    : mod.description
                }
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: isCollapsed ? 'center' : 'space-between',
                  gap: isCollapsed ? 0 : '0.65rem',
                  width: isCollapsed ? `${MIN_TOUCH_TARGET_PX}px` : '100%',
                  minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  margin: isCollapsed ? '0 auto' : 0,
                  padding: isCollapsed ? 0 : '0.55rem 0.7rem',
                  borderRadius: `${SIDEBAR_ITEM_RADIUS_PX}px`,
                  border: isActive
                    ? '1px solid rgba(56, 189, 248, 0.35)'
                    : '1px solid transparent',
                  backgroundColor: isActive ? NAV_ACTIVE_BG : 'transparent',
                  color: !allowed
                    ? NAV_LOCKED_COLOR
                    : isActive
                    ? NAV_ACTIVE_COLOR
                    : NAV_TEXT_PRIMARY,
                  cursor: 'pointer',
                  textAlign: isCollapsed ? 'center' : 'left',
                  transition: `all ${NAV_TRANSITION_MS}ms ease-in-out`,
                  opacity: allowed ? 1 : 0.78,
                  ...getKeyboardFocusStyle(focusedModuleId === mod.id)
                }}
              >
                {isCollapsed ? (
                  <>
                    <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ModuleNavIcon moduleId={mod.id} />
                    </span>
                    {!allowed ? (
                      <span
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          bottom: '4px',
                          right: '4px',
                          display: 'inline-flex',
                          color: requiredTierStyle.textColor
                        }}
                      >
                        <LockNavIcon />
                      </span>
                    ) : badgeCount > 0 ? (
                      <span
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          top: '7px',
                          right: '7px',
                          width: `${SIDEBAR_COLLAPSED_DOT_SIZE_PX}px`,
                          height: `${SIDEBAR_COLLAPSED_DOT_SIZE_PX}px`,
                          borderRadius: '50%',
                          backgroundColor: isAlertModule ? NAV_ALERT_BG : '#38BDF8'
                        }}
                      />
                    ) : null}
                  </>
                ) : (
                  <>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
                      <span style={{ flexShrink: 0, display: 'inline-flex' }}>
                        <ModuleNavIcon moduleId={mod.id} />
                      </span>
                      <span
                        style={{
                          fontSize: '0.825rem',
                          fontWeight: isActive ? 600 : 500,
                          lineHeight: 1.25,
                          color: !allowed ? NAV_TEXT_SECONDARY : isActive ? NAV_TEXT_PRIMARY : NAV_TEXT_PRIMARY,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {mod.shortLabel}
                      </span>
                    </span>

                    {!allowed ? (
                      <span
                        title={`Richiede ${requiredTierStyle.label}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          padding: '0.15rem 0.45rem',
                          borderRadius: '999px',
                          backgroundColor: requiredTierStyle.bgColor,
                          border: `1px solid ${requiredTierStyle.borderColor}`,
                          color: requiredTierStyle.textColor,
                          flexShrink: 0,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <LockNavIcon />
                        <span>{mod.requiredTier === 'tier2' ? 'Pro' : 'Club'}</span>
                      </span>
                    ) : badgeCount > 0 ? (
                      <span
                        aria-hidden="true"
                        title={
                          isAlertModule
                            ? `${badgeCount} atleti richiedono verifica carico o clinica`
                            : undefined
                        }
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minWidth: '22px',
                          height: '20px',
                          padding: '0 0.4rem',
                          borderRadius: '999px',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                          backgroundColor: isAlertModule ? NAV_ALERT_BG : NAV_BADGE_BG,
                          color: isAlertModule ? '#ffffff' : NAV_ACTIVE_COLOR,
                          flexShrink: 0
                        }}
                      >
                        {formatBadgeCount(badgeCount)}
                      </span>
                    ) : null}
                  </>
                )}
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      {typeof onToggleCollapse === 'function' && (
        <div
          style={{
            paddingTop: '0.75rem',
            marginTop: '0.75rem',
            borderTop: `1px solid ${NAV_BORDER_SUBTLE}`,
            display: 'flex',
            justifyContent: isCollapsed ? 'center' : 'flex-start'
          }}
        >
          <button
            type="button"
            onClick={onToggleCollapse}
            onFocus={handleToggleFocus}
            onBlur={handleToggleBlur}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? 'Espandi barra laterale' : 'Comprimi barra laterale'}
            title={isCollapsed ? 'Espandi barra laterale' : 'Comprimi barra laterale'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: isCollapsed ? 'center' : 'flex-start',
              gap: '0.6rem',
              width: isCollapsed ? `${MIN_TOUCH_TARGET_PX}px` : '100%',
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: isCollapsed ? 0 : '0.5rem 0.7rem',
              borderRadius: `${SIDEBAR_ITEM_RADIUS_PX}px`,
              border: `1px solid ${NAV_BORDER_SUBTLE}`,
              backgroundColor: 'rgba(255, 255, 255, 0.03)',
              color: NAV_TEXT_SECONDARY,
              fontSize: '0.8rem',
              fontWeight: 500,
              cursor: 'pointer',
              transition: `all ${NAV_TRANSITION_MS}ms ease-in-out`,
              ...getKeyboardFocusStyle(isToggleFocused)
            }}
          >
            <svg
              width={SIDEBAR_COLLAPSE_ICON_SIZE_PX}
              height={SIDEBAR_COLLAPSE_ICON_SIZE_PX}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{
                flexShrink: 0,
                transform: isCollapsed ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: `transform ${SIDEBAR_COLLAPSE_TRANSITION_MS}ms ease`
              }}
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
            {!isCollapsed && <span>Comprimi barra</span>}
          </button>
        </div>
      )}
    </aside>
  );
};

export default SidebarNav;
