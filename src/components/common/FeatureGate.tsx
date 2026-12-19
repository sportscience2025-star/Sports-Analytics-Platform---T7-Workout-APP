/**
 * src/components/common/FeatureGate.tsx
 * Componente riutilizzabile di Feature Gating multi-tier (Tier 1/2/3 e RBAC).
 * Protegge moduli applicativi, permessi booleani/numerici e soglie di abbonamento,
 * mostrando una card Dark Cockpit ad alto contrasto (zero emoji, CTA >= 44px) con apertura
 * della TierUpgradeModal o delega a callback `onUpgradeClick`.
 * Conforme ad ADR-01, ADR-02, Regola 01 (zero emoji, strict TS) e Regola 02 (costanti in MAIUSCOLO).
 */

import React, { useState, useCallback, useMemo } from 'react';
import {
  AppModuleId,
  TierFeaturePermissions,
  TierLevel,
  UserRole,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_PRO,
  TIER_LEVEL_ELITE,
  TIER_PERMISSIONS_MATRIX,
  MAX_ATHLETES_TIER1
} from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  MIN_TOUCH_TARGET_PX,
  SURFACE_CARD_BG,
  SURFACE_BORDER_SUBTLE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle
} from './ui-state-utils';
import { TIER_STYLES } from '../layout/TierBadgeSwitcher';
import { TierUpgradeModal } from '../layout/TierUpgradeModal';
import {
  CanonicalModuleItem,
  LockNavIcon,
  getCanonicalModuleById
} from '../layout/navigation-config';

export const FEATURE_GATE_CLASS_NAME = 't7-feature-gate-lock';
export const FEATURE_GATE_MAX_WIDTH_PX = 560;
export const FEATURE_GATE_RADIUS_PX = 16;
export const FEATURE_GATE_BUTTON_MIN_HEIGHT_PX = MIN_TOUCH_TARGET_PX;
export const DEFAULT_GATE_TITLE = 'Funzionalità riservata a un piano superiore';
export const DEFAULT_GATE_DESCRIPTION =
  'Aggiorna il livello di abbonamento per sbloccare questo modulo e i relativi strumenti avanzati.';
export const ROLE_RESTRICTED_TITLE = 'Accesso riservato allo staff abilitato';
export const ROLE_RESTRICTED_DESCRIPTION =
  'Accesso riservato allo staff tecnico o sanitario abilitato.';
export const RETURN_TO_DASHBOARD_LABEL = 'Torna alla Dashboard';

const TIER_RANK: Readonly<Record<TierLevel, number>> = Object.freeze({
  tier1: 1,
  tier2: 2,
  tier3: 3
});

const TIER3_ONLY_FEATURES: ReadonlySet<keyof TierFeaturePermissions> = new Set([
  'canAccessMultiStaffBunker',
  'canAccessResearchWarehouse',
  'hasCustomBranding'
]);

export interface FeatureGateProps {
  /** Identificativo opzionale del modulo applicativo da verificare con `isModuleAllowed`. */
  moduleId?: AppModuleId;
  /** Livello minimo di abbonamento richiesto (`tier1`, `tier2`, `tier3`). */
  requiredTier?: TierLevel;
  /** Chiave di permesso in `TierFeaturePermissions` da verificare sul profilo RBAC attivo. */
  featureKey?: keyof TierFeaturePermissions;
  /** Lista opzionale di ruoli RBAC esplicitamente bloccati (es. `athlete` e `researcher` per Silo 2 Club Bunker). */
  blockedRoles?: readonly UserRole[];
  /** Titolo personalizzato della card di blocco Dark Cockpit. */
  title?: string;
  /** Descrizione personalizzata della card di blocco Dark Cockpit. */
  description?: string;
  /** Callback esterna opzionale invocata al click sulla CTA di upgrade. */
  onUpgradeClick?: (requiredTier: TierLevel) => void;
  /** Callback opzionale invocata dal pulsante "Torna alla Dashboard" quando il blocco dipende dal ruolo. */
  onReturnToDashboard?: () => void;
  /** Contenuto alternativo renderizzato quando l'accesso e negato (sostituisce la lock card). */
  fallback?: React.ReactNode;
  /** Contenuto protetto renderizzato solo quando tutti i criteri di accesso risultano soddisfatti. */
  children: React.ReactNode;
}

export interface FeatureGateEvaluationInput {
  readonly currentTier: TierLevel;
  readonly role?: UserRole;
  readonly permissions: TierFeaturePermissions;
  readonly isModuleAllowed: (moduleId: AppModuleId) => boolean;
  readonly moduleId?: AppModuleId;
  readonly requiredTier?: TierLevel;
  readonly featureKey?: keyof TierFeaturePermissions;
  readonly blockedRoles?: readonly UserRole[];
}

/**
 * Verifica se il Tier attivo raggiunge o supera la soglia di abbonamento richiesta.
 * @param currentTier Livello Tier corrente dell'utente
 * @param requiredTier Livello Tier minimo richiesto
 * @returns true se `currentTier >= requiredTier`
 */
export function isTierAtLeast(currentTier: TierLevel, requiredTier: TierLevel): boolean {
  return TIER_RANK[currentTier] >= TIER_RANK[requiredTier];
}

/**
 * Valuta una chiave generica di `TierFeaturePermissions` restituendo un esito booleano deterministico.
 * @param permissions Oggetto permessi effettivi `(tier, role)`
 * @param featureKey Chiave di `TierFeaturePermissions` da controllare
 * @returns true se il permesso e abilitato
 */
export function hasFeaturePermission(
  permissions: TierFeaturePermissions,
  featureKey: keyof TierFeaturePermissions
): boolean {
  const value = permissions[featureKey];
  if (typeof value === 'boolean') {
    return value;
  }
  if (featureKey === 'maxAthletes' && typeof value === 'number') {
    return value > MAX_ATHLETES_TIER1;
  }
  if (featureKey === 'allowedModules' && Array.isArray(value)) {
    return value.length > 0;
  }
  return Boolean(value);
}

/**
 * Valuta congiuntamente tutti i criteri di accesso configurati sul FeatureGate (`moduleId`, `requiredTier`, `featureKey`, `blockedRoles`).
 * @param input Stato Tier/permessi corrente e vincoli dichiarati sul gate
 * @returns true solo se ogni vincolo specificato risulta soddisfatto
 */
export function evaluateFeatureGateAccess(input: FeatureGateEvaluationInput): boolean {
  const {
    currentTier,
    role,
    permissions,
    isModuleAllowed,
    moduleId,
    requiredTier,
    featureKey,
    blockedRoles
  } = input;

  if (blockedRoles !== undefined && role !== undefined && blockedRoles.includes(role)) {
    return false;
  }
  if (requiredTier !== undefined && !isTierAtLeast(currentTier, requiredTier)) {
    return false;
  }
  if (moduleId !== undefined && !isModuleAllowed(moduleId)) {
    return false;
  }
  if (featureKey !== undefined && !hasFeaturePermission(permissions, featureKey)) {
    return false;
  }
  return true;
}

/**
 * Determina il livello Tier minimo da mostrare nella card di blocco e nella CTA di upgrade.
 * @param moduleId Identificativo modulo opzionale
 * @param requiredTier Livello Tier esplicito opzionale
 * @param featureKey Chiave permesso opzionale
 * @returns TierLevel target richiesto per lo sblocco
 */
export function resolveRequiredTierForGate(
  moduleId?: AppModuleId,
  requiredTier?: TierLevel,
  featureKey?: keyof TierFeaturePermissions
): TierLevel {
  if (requiredTier !== undefined) {
    return requiredTier;
  }
  if (moduleId !== undefined) {
    const canonical = getCanonicalModuleById(moduleId);
    if (canonical) {
      return canonical.requiredTier;
    }
    if (TIER_PERMISSIONS_MATRIX.tier1.allowedModules.includes(moduleId)) {
      return TIER_LEVEL_CONSUMER;
    }
    if (TIER_PERMISSIONS_MATRIX.tier2.allowedModules.includes(moduleId)) {
      return TIER_LEVEL_PRO;
    }
    return TIER_LEVEL_ELITE;
  }
  if (featureKey !== undefined) {
    return TIER3_ONLY_FEATURES.has(featureKey) ? TIER_LEVEL_ELITE : TIER_LEVEL_PRO;
  }
  return TIER_LEVEL_PRO;
}

/**
 * Componente dichiarativo di Feature Gating per sezioni, viste e azioni protette da abbonamento/RBAC.
 * @param props Vincoli di accesso (`moduleId`, `requiredTier`, `featureKey`), testi, fallback e `children`
 * @returns I figli se autorizzati, altrimenti `fallback` oppure la Dark Cockpit lock card con upgrade CTA
 */
export const FeatureGate: React.FC<FeatureGateProps> = ({
  moduleId,
  requiredTier,
  featureKey,
  blockedRoles,
  title,
  description,
  onUpgradeClick,
  onReturnToDashboard,
  fallback,
  children
}) => {
  const { tier, role, permissions, isModuleAllowed, simulatorEnabled } = useTier();
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isCtaFocused, setIsCtaFocused] = useState<boolean>(false);

  const hasAccess = evaluateFeatureGateAccess({
    currentTier: tier,
    role,
    permissions,
    isModuleAllowed,
    moduleId,
    requiredTier,
    featureKey,
    blockedRoles
  });

  const resolvedTier = resolveRequiredTierForGate(moduleId, requiredTier, featureKey);
  const isBlockedByRole =
    blockedRoles !== undefined && role !== undefined && blockedRoles.includes(role);
  const isTierSatisfied = isTierAtLeast(tier, resolvedTier);
  const isRoleRestricted = !hasAccess && isTierSatisfied && (isBlockedByRole || featureKey !== undefined);

  const canonicalModule = moduleId ? getCanonicalModuleById(moduleId) : undefined;
  const resolvedTitle = isRoleRestricted
    ? title ?? (canonicalModule ? `${canonicalModule.label} — Accesso riservato` : ROLE_RESTRICTED_TITLE)
    : title ?? (canonicalModule ? `${canonicalModule.label} bloccato` : DEFAULT_GATE_TITLE);
  const resolvedDescription = isRoleRestricted
    ? ROLE_RESTRICTED_DESCRIPTION
    : description ?? (canonicalModule ? canonicalModule.description : DEFAULT_GATE_DESCRIPTION);

  const syntheticTargetModule = useMemo<CanonicalModuleItem>(() => {
    if (canonicalModule) {
      return {
        ...canonicalModule,
        requiredTier: resolvedTier
      };
    }
    return {
      id: moduleId ?? 'rag',
      label: resolvedTitle,
      shortLabel: resolvedTitle,
      hash: '#dashboard',
      description: resolvedDescription,
      requiredTier: resolvedTier,
      isMobilePrimary: false,
      upgradeBenefits: Object.freeze([
        `Sblocco immediato dei privilegi ${TIER_STYLES[resolvedTier].label} (${TIER_STYLES[resolvedTier].sublabel})`,
        'Accesso agli strumenti avanzati e ai flussi dedicati del piano selezionato'
      ])
    };
  }, [canonicalModule, moduleId, resolvedTitle, resolvedDescription, resolvedTier]);

  const handleCtaClick = useCallback((): void => {
    if (isRoleRestricted) {
      if (typeof onReturnToDashboard === 'function') {
        onReturnToDashboard();
        return;
      }
      if (typeof window !== 'undefined') {
        window.location.hash = '#dashboard';
      }
      return;
    }
    if (typeof onUpgradeClick === 'function') {
      onUpgradeClick(resolvedTier);
      return;
    }
    setIsModalOpen(true);
  }, [isRoleRestricted, onReturnToDashboard, onUpgradeClick, resolvedTier]);

  const handleCloseModal = useCallback((): void => {
    setIsModalOpen(false);
  }, []);

  const handleCtaFocus = useCallback((event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setIsCtaFocused(true);
    }
  }, []);

  const handleCtaBlur = useCallback((): void => {
    setIsCtaFocused(false);
  }, []);

  if (hasAccess) {
    return <>{children}</>;
  }

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }

  const tierStyle = TIER_STYLES[resolvedTier];
  const ctaText = isRoleRestricted
    ? RETURN_TO_DASHBOARD_LABEL
    : simulatorEnabled
    ? `Sblocca con ${tierStyle.label}`
    : `Scopri ${tierStyle.label} • ${tierStyle.sublabel}`;

  return (
    <section
      className={FEATURE_GATE_CLASS_NAME}
      role="region"
      aria-label={resolvedTitle}
      data-gated-tier={resolvedTier}
      data-gated-reason={isRoleRestricted ? 'role' : 'tier'}
      style={{
        width: '100%',
        maxWidth: `${FEATURE_GATE_MAX_WIDTH_PX}px`,
        margin: '2rem auto',
        padding: '1.5rem',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${tierStyle.borderColor}`,
        borderRadius: `${FEATURE_GATE_RADIUS_PX}px`,
        boxShadow: `0 16px 36px rgba(0, 0, 0, 0.55), 0 0 24px ${tierStyle.glowColor}`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '0.85rem',
        boxSizing: 'border-box'
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          fontSize: '0.72rem',
          fontWeight: 700,
          letterSpacing: '0.05em',
          padding: '0.25rem 0.65rem',
          borderRadius: '999px',
          backgroundColor: tierStyle.bgColor,
          border: `1px solid ${tierStyle.borderColor}`,
          color: tierStyle.textColor
        }}
      >
        <LockNavIcon />
        <span>
          {isRoleRestricted
            ? 'ACCESSO RISERVATO AL RUOLO ABILITATO'
            : `RICHIEDE ${tierStyle.label} • ${tierStyle.sublabel.toUpperCase()}`}
        </span>
      </span>

      <h2
        style={{
          margin: 0,
          fontSize: '1.15rem',
          fontWeight: 700,
          color: TEXT_PRIMARY_CONTRAST
        }}
      >
        {resolvedTitle}
      </h2>

      <p
        style={{
          margin: 0,
          fontSize: '0.875rem',
          color: TEXT_SECONDARY_CONTRAST,
          lineHeight: 1.55
        }}
      >
        {resolvedDescription}
      </p>

      <div
        style={{
          width: '100%',
          paddingTop: '0.5rem',
          borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          justifyContent: 'flex-end'
        }}
      >
        <button
          type="button"
          onClick={handleCtaClick}
          onFocus={handleCtaFocus}
          onBlur={handleCtaBlur}
          style={{
            minHeight: `${FEATURE_GATE_BUTTON_MIN_HEIGHT_PX}px`,
            padding: '0.55rem 1.15rem',
            borderRadius: '10px',
            border: `1px solid ${tierStyle.borderColor}`,
            backgroundColor: tierStyle.bgColor,
            color: tierStyle.textColor,
            fontSize: '0.85rem',
            fontWeight: 700,
            cursor: 'pointer',
            ...getCommonFocusStyle(isCtaFocused)
          }}
        >
          {ctaText}
        </button>
      </div>

      {!isRoleRestricted && !onUpgradeClick && (
        <TierUpgradeModal
          isOpen={isModalOpen}
          targetModule={syntheticTargetModule}
          onClose={handleCloseModal}
        />
      )}
    </section>
  );
};

export default FeatureGate;
