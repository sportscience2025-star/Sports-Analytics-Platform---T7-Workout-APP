/**
 * src/components/layout/TierBadgeSwitcher.tsx
 * Badge interattivo del livello di abbonamento (Tier 1 Consumer, Tier 2 Pro Coach, Tier 3 Elite Club).
 * Include popover rapido per simulazione Tier, Ruolo RBAC e Licenza Clinica (Art. 348 c.p.) in dev/test,
 * conforme ad ADR-02, ZONA 3 Schema 5, Regola 01 (zero emoji) e Regola 02 (costanti in MAIUSCOLO).
 */

import React, { useState, useCallback, useId } from 'react';
import { useTier } from '../../hooks/useTier';
import {
  ALLOWED_ROLES_BY_TIER,
  canHoldClinicalLicense,
  isValidRole
} from '../../context/TierContext';
import { useDismissiblePopover, isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { TierLevel, UserRole } from '../../types';
import { formatUserRoleLabel, formatDataSiloLabel } from './navigation-config';

export const Z_INDEX_TIER_POPOVER = 60;
export const TIER_POPOVER_WIDTH_PX = 280;
export const TIER_POPOVER_VIEWPORT_MARGIN_PX = 24;
export const TIER_POPOVER_OFFSET_PX = 8;
export const TIER_POPOVER_BLUR_PX = 20;
export const TIER_BADGE_MIN_HEIGHT_PX = 44;
export const TIER_CONTROL_MIN_HEIGHT_PX = 44;
export const TIER_DOT_SIZE_PX = 6;
export const TIER_CHECK_ICON_SIZE_PX = 14;
export const TIER_TRANSITION_MS = 150;
export const TIER_ITEM_TRANSITION_MS = 100;
export const TIER_BORDER_RADIUS_PILL_PX = 999;
export const TIER_BORDER_RADIUS_POPOVER_PX = 12;
export const TIER_BORDER_RADIUS_ITEM_PX = 8;
export const TIER_POPOVER_GLASS_BG = 'rgba(15, 23, 42, 0.98)';
export const TIER_ITEM_IDLE_BG = 'rgba(30, 41, 59, 0.6)';
export const TIER_SELECT_BG = 'rgba(30, 41, 59, 0.85)';
export const TIER_FOCUS_RING_OUTLINE = '2px solid #38bdf8';
export const TIER_FOCUS_RING_SHADOW = '0 0 0 3px rgba(56, 189, 248, 0.35)';

export const TIER_OPTIONS: readonly TierLevel[] = Object.freeze(['tier1', 'tier2', 'tier3']);
export const DEFAULT_ROLE_BY_TIER: Readonly<Record<TierLevel, UserRole>> = Object.freeze({
  tier1: 'athlete',
  tier2: 'sc_coach',
  tier3: 'head_coach'
});

export interface TierStyleConfig {
  label: string;
  sublabel: string;
  borderColor: string;
  textColor: string;
  bgColor: string;
  glowColor: string;
}

export const TIER_STYLES: Readonly<Record<TierLevel, TierStyleConfig>> = Object.freeze({
  tier1: {
    label: 'Piano Base',
    sublabel: 'Atleta',
    borderColor: 'rgba(148, 163, 184, 0.3)',
    textColor: '#94a3b8',
    bgColor: 'rgba(148, 163, 184, 0.1)',
    glowColor: 'rgba(148, 163, 184, 0.15)'
  },
  tier2: {
    label: 'Piano Professionista',
    sublabel: 'Preparatore',
    borderColor: 'rgba(56, 189, 248, 0.4)',
    textColor: '#38bdf8',
    bgColor: 'rgba(56, 189, 248, 0.12)',
    glowColor: 'rgba(56, 189, 248, 0.25)'
  },
  tier3: {
    label: 'Piano Club',
    sublabel: 'Squadra e Staff',
    borderColor: 'rgba(168, 85, 247, 0.45)',
    textColor: '#c084fc',
    bgColor: 'rgba(168, 85, 247, 0.16)',
    glowColor: 'rgba(168, 85, 247, 0.35)'
  }
});

export interface TierBadgeSwitcherProps {
  /** Permette di renderizzare il popover aperto al mount per test statici e snapshot. */
  defaultOpen?: boolean;
}

/**
 * Badge interattivo per visualizzare e simulare il livello di abbonamento, ruolo RBAC e licenza clinica.
 * @param props Proprieta opzionali del componente (es. `defaultOpen`)
 * @returns Pillola trigger e popover accessibile con riepilogo permessi Silo/Bunker
 */
export const TierBadgeSwitcher: React.FC<TierBadgeSwitcherProps> = ({
  defaultOpen = false
}) => {
  const {
    tier,
    role,
    hasClinicalLicense,
    simulatorEnabled,
    permissions,
    dataSilo,
    setTier,
    setRole,
    setHasClinicalLicense
  } = useTier();

  const [focusedElementId, setFocusedElementId] = useState<string | null>(null);
  const popoverId = useId();
  const roleSelectId = useId();

  /**
   * Azzera lo stato di evidenziazione focus alla chiusura del popover.
   */
  const handlePopoverClose = useCallback((): void => {
    setFocusedElementId(null);
  }, []);

  const {
    isOpen,
    toggle,
    close,
    containerRef,
    triggerRef
  } = useDismissiblePopover({
    initialOpen: defaultOpen,
    onClose: handlePopoverClose
  });

  /**
   * Applica il livello Tier selezionato nel contesto RBAC, imposta un ruolo predefinito coerente
   * per il piano scelto e chiude il popover.
   * @param targetTier Livello abbonamento scelto dall'utente
   */
  const handleSelectTier = useCallback(
    (targetTier: TierLevel): void => {
      const targetAllowedRoles = ALLOWED_ROLES_BY_TIER[targetTier];
      const nextRole: UserRole =
        targetTier === 'tier1'
          ? DEFAULT_ROLE_BY_TIER.tier1
          : role === 'athlete' || !targetAllowedRoles.includes(role)
            ? DEFAULT_ROLE_BY_TIER[targetTier]
            : role;
      setTier(targetTier);
      setRole(nextRole);
      close(false);
    },
    [role, setTier, setRole, close]
  );

  /**
   * Aggiorna il ruolo RBAC simulato validando il valore selezionato.
   * @param event Evento change della select ruolo
   */
  const handleRoleChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>): void => {
      const candidate = event.target.value;
      if (isValidRole(candidate)) {
        setRole(candidate as UserRole);
      }
    },
    [setRole]
  );

  /**
   * Commuta la licenza clinica simulata per i ruoli sanitari abilitati (Art. 348 c.p.).
   */
  const handleToggleClinicalLicense = useCallback((): void => {
    setHasClinicalLicense(!hasClinicalLicense);
  }, [hasClinicalLicense, setHasClinicalLicense]);

  /**
   * Applica l'anello di focus visibile quando il controllo e raggiunto da tastiera.
   * @param elementId Identificativo logico del controllo
   * @param event Evento focus React
   */
  const handleControlFocus = useCallback(
    (elementId: string, event: React.FocusEvent<HTMLElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedElementId(elementId);
      }
    },
    []
  );

  /**
   * Rimuove lo stato di focus visibile al blur del controllo.
   * @param elementId Identificativo logico del controllo
   */
  const handleControlBlur = useCallback((elementId: string): void => {
    setFocusedElementId((prev) => (prev === elementId ? null : prev));
  }, []);

  /**
   * Calcola gli stili CSS di focus accessibile per il controllo indicato.
   * @param elementId Identificativo logico del controllo
   * @returns Oggetto stile per focus-visible oppure oggetto vuoto
   */
  const getFocusStyle = useCallback(
    (elementId: string): React.CSSProperties => {
      if (focusedElementId !== elementId) {
        return {};
      }
      return {
        outline: TIER_FOCUS_RING_OUTLINE,
        outlineOffset: '2px',
        boxShadow: TIER_FOCUS_RING_SHADOW
      };
    },
    [focusedElementId]
  );

  const activeStyle = TIER_STYLES[tier];
  const allowedRolesForTier = ALLOWED_ROLES_BY_TIER[tier];
  const isClinicalLicenseEligible = canHoldClinicalLicense(tier, role);

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      {/* Badge interattivo */}
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        onFocus={(e) => handleControlFocus('trigger', e)}
        onBlur={() => handleControlBlur('trigger')}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={
          simulatorEnabled
            ? 'Livello piano attivo, premi per cambiare profilo di prova'
            : 'Livello piano attivo, premi per i dettagli del piano'
        }
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem',
          minHeight: `${TIER_BADGE_MIN_HEIGHT_PX}px`,
          padding: '0.3rem 0.75rem',
          backgroundColor: activeStyle.bgColor,
          border: `1px solid ${activeStyle.borderColor}`,
          borderRadius: `${TIER_BORDER_RADIUS_PILL_PX}px`,
          color: activeStyle.textColor,
          cursor: 'pointer',
          fontSize: '0.75rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          boxShadow: `0 0 10px ${activeStyle.glowColor}`,
          transition: `all ${TIER_TRANSITION_MS}ms ease-in-out`,
          whiteSpace: 'nowrap',
          ...getFocusStyle('trigger')
        }}
      >
        <span
          style={{
            width: `${TIER_DOT_SIZE_PX}px`,
            height: `${TIER_DOT_SIZE_PX}px`,
            borderRadius: '50%',
            backgroundColor: activeStyle.textColor
          }}
        />
        <span>{activeStyle.label} • {activeStyle.sublabel.toUpperCase()}</span>
      </button>

      {/* Popover Switcher / Riepilogo Piano e Permessi */}
      {isOpen && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Pannello piano di abbonamento e permessi"
          style={{
            position: 'absolute',
            top: `calc(100% + ${TIER_POPOVER_OFFSET_PX}px)`,
            left: 0,
            width: `min(${TIER_POPOVER_WIDTH_PX}px, calc(100vw - ${TIER_POPOVER_VIEWPORT_MARGIN_PX}px))`,
            maxWidth: `calc(100vw - ${TIER_POPOVER_VIEWPORT_MARGIN_PX}px)`,
            backgroundColor: TIER_POPOVER_GLASS_BG,
            border: '1px solid rgba(255, 255, 255, 0.16)',
            borderRadius: `${TIER_BORDER_RADIUS_POPOVER_PX}px`,
            boxShadow: '0 16px 36px rgba(0, 0, 0, 0.78)',
            padding: '0.8rem',
            zIndex: Z_INDEX_TIER_POPOVER,
            backdropFilter: `blur(${TIER_POPOVER_BLUR_PX}px)`,
            WebkitBackdropFilter: `blur(${TIER_POPOVER_BLUR_PX}px)`
          }}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {simulatorEnabled ? 'Cambio rapido piano e ruolo' : 'Piano Attivo'}
          </div>

          {simulatorEnabled ? (
            <>
              {/* Opzioni di switch Tier per collaudo */}
              {TIER_OPTIONS.map((tKey) => {
                const config = TIER_STYLES[tKey];
                const isCurrent = tier === tKey;
                const controlId = `tier-opt-${tKey}`;

                return (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => handleSelectTier(tKey)}
                    onFocus={(e) => handleControlFocus(controlId, e)}
                    onBlur={() => handleControlBlur(controlId)}
                    aria-pressed={isCurrent}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      minHeight: `${TIER_CONTROL_MIN_HEIGHT_PX}px`,
                      padding: '0.45rem 0.65rem',
                      marginBottom: '0.35rem',
                      backgroundColor: isCurrent ? config.bgColor : TIER_ITEM_IDLE_BG,
                      border: `1px solid ${isCurrent ? config.borderColor : 'transparent'}`,
                      borderRadius: `${TIER_BORDER_RADIUS_ITEM_PX}px`,
                      color: isCurrent ? config.textColor : '#f1f5f9',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: `background-color ${TIER_ITEM_TRANSITION_MS}ms ease`,
                      ...getFocusStyle(controlId)
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>{config.label}</div>
                      <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{config.sublabel}</div>
                    </div>

                    {isCurrent && (
                      <svg
                        width={TIER_CHECK_ICON_SIZE_PX}
                        height={TIER_CHECK_ICON_SIZE_PX}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        aria-hidden="true"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>
                );
              })}

              {/* Selettore Ruolo RBAC filtrato per il Tier corrente */}
              <div style={{ marginTop: '0.6rem', paddingTop: '0.6rem', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                <label
                  htmlFor={roleSelectId}
                  style={{
                    display: 'block',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    color: '#94a3b8',
                    marginBottom: '0.3rem',
                    textTransform: 'uppercase'
                  }}
                >
                  Ruolo attivo (prova)
                </label>
                <select
                  id={roleSelectId}
                  value={role}
                  onChange={handleRoleChange}
                  onFocus={(e) => handleControlFocus('role-select', e)}
                  onBlur={() => handleControlBlur('role-select')}
                  aria-label="Seleziona ruolo attivo"
                  style={{
                    width: '100%',
                    minHeight: `${TIER_CONTROL_MIN_HEIGHT_PX}px`,
                    padding: '0.45rem 0.6rem',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: '#f8fafc',
                    backgroundColor: TIER_SELECT_BG,
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    borderRadius: `${TIER_BORDER_RADIUS_ITEM_PX}px`,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                    ...getFocusStyle('role-select')
                  }}
                >
                  {allowedRolesForTier.map((allowedRole) => (
                    <option key={allowedRole} value={allowedRole} style={{ backgroundColor: '#0f172a', color: '#f8fafc' }}>
                      {formatUserRoleLabel(allowedRole)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Toggle Licenza Clinica (Art. 348 c.p.) quando il ruolo e idoneo */}
              {isClinicalLicenseEligible && (
                <div style={{ marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hasClinicalLicense}
                    onClick={handleToggleClinicalLicense}
                    onFocus={(e) => handleControlFocus('clinical-license-toggle', e)}
                    onBlur={() => handleControlBlur('clinical-license-toggle')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      width: '100%',
                      minHeight: `${TIER_CONTROL_MIN_HEIGHT_PX}px`,
                      padding: '0.45rem 0.65rem',
                      borderRadius: `${TIER_BORDER_RADIUS_ITEM_PX}px`,
                      border: hasClinicalLicense
                        ? '1px solid rgba(16, 185, 129, 0.45)'
                        : '1px solid rgba(255, 255, 255, 0.12)',
                      backgroundColor: hasClinicalLicense
                        ? 'rgba(16, 185, 129, 0.14)'
                        : TIER_ITEM_IDLE_BG,
                      color: '#f1f5f9',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left',
                      ...getFocusStyle('clinical-license-toggle')
                    }}
                  >
                    <span>Licenza Clinica (Art. 348 c.p.)</span>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        color: hasClinicalLicense ? '#10b981' : '#94a3b8'
                      }}
                    >
                      {hasClinicalLicense ? 'ATTIVA' : 'OFF'}
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: '0.8rem', color: '#f1f5f9', marginBottom: '0.4rem' }}>
              <div>
                <strong>{activeStyle.label}</strong> — {activeStyle.sublabel}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                Ruolo: <strong style={{ color: '#e2e8f0' }}>{formatUserRoleLabel(role)}</strong>
              </div>
            </div>
          )}

          {/* Riepilogo dinamico permessi effettivi dal contesto Tier */}
          <div
            style={{
              marginTop: '0.65rem',
              paddingTop: '0.6rem',
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              fontSize: '0.72rem',
              color: '#94a3b8',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.22rem'
            }}
          >
            <div>
              Ruolo attivo: <strong style={{ color: '#f1f5f9' }}>{formatUserRoleLabel(role)}</strong>
            </div>
            <div>
              Max Atleti:{' '}
              <strong style={{ color: '#f1f5f9', fontVariantNumeric: 'tabular-nums' }}>
                {permissions.maxAthletes}
              </strong>
            </div>
            <div>
              Export Excel:{' '}
              <strong style={{ color: permissions.canExportRawExcel ? '#10b981' : '#f43f5e' }}>
                {permissions.canExportRawExcel ? 'Abilitato' : 'Bloccato'}
              </strong>
            </div>
            <div>
              Area Club Protetta:{' '}
              <strong style={{ color: permissions.canAccessMultiStaffBunker ? '#10b981' : '#f43f5e' }}>
                {permissions.canAccessMultiStaffBunker ? 'Attiva' : 'No'}
              </strong>
            </div>
            <div>
              Area dati: <span style={{ color: '#38bdf8' }}>{formatDataSiloLabel(dataSilo)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TierBadgeSwitcher;
