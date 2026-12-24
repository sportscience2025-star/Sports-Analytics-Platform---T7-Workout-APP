/**
 * src/features/monetization/TierGatedAdBanner.tsx
 * Slot pubblicitario Tier-gated con divieto assoluto su Piano Club (Zero Ads)
 * e su tutte le viste cliniche, anamnestiche, PAR-Q+, EMR, riabilitazione, nutrizione
 * e Dossier Salute (GDPR Art. 9).
 *
 * Quando `canRenderAdBanner(...)` restituisce `false`, non viene renderizzato alcun
 * elemento DOM né caricato alcuno script esterno.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React from 'react';
import {
  TIER_LEVEL_ELITE,
  type AppModuleId,
  type TierLevel,
} from '../../types/tier';

const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.1)';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';

/**
 * Moduli sui quali è tassativamente vietato mostrare annunci pubblicitari (GDPR Art. 9).
 */
export const CLINICAL_AD_DENY_LIST_MODULES: ReadonlySet<AppModuleId> = new Set<AppModuleId>([
  'onboarding',
  'roster',
  'physio_rehab',
  'nutrition',
  'profile',
  'readiness',
  'rag',
  'research_hub',
]);

/**
 * Prefissi di rotta/hash sui quali è tassativamente vietato mostrare annunci pubblicitari.
 */
export const CLINICAL_AD_DENY_LIST_ROUTES: readonly string[] = Object.freeze([
  '#programmazione-anamnestica',
  '#macrociclo',
  '#riabilitazione',
  '#physio',
  '#nutrizione',
  '#nutrition',
  '#roster',
  '#atleti',
  '#profilo',
  '#profile',
  '#readiness',
  '#pvt-b',
  '#onboarding',
  '#parq',
  '#ricerca',
  '#research',
]);

export interface AdBannerPolicyInput {
  /** Piano di abbonamento attivo. */
  readonly tier: TierLevel;
  /** Modulo applicativo attualmente attivo. */
  readonly activeModule: AppModuleId;
  /** Hash URL corrente opzionale (usato per bloccare sub-route anamnestiche/cliniche). */
  readonly currentHash?: string;
  /** Flag esplicito se il contenuto visualizzato contiene dati sanitari o PAR-Q+. */
  readonly isClinicalContext?: boolean;
}

/**
 * Determina in modo deterministico se è consentito renderizzare uno slot pubblicitario.
 * Restituisce sempre `false` su Piano Club (Zero Ads) e su qualsiasi contesto clinico/nutrizione/PAR-Q+.
 * @param input Contesto piano, modulo, rotta e sensibilità clinica
 * @returns `true` solo su piani Base/Professionista in contesti non clinici
 */
export function canRenderAdBanner(input: AdBannerPolicyInput): boolean {
  if (input.tier === TIER_LEVEL_ELITE) {
    return false;
  }
  if (input.isClinicalContext === true) {
    return false;
  }
  if (CLINICAL_AD_DENY_LIST_MODULES.has(input.activeModule)) {
    return false;
  }
  if (input.currentHash) {
    const normalizedHash = input.currentHash.split('?')[0].trim().toLowerCase();
    for (const forbiddenPrefix of CLINICAL_AD_DENY_LIST_ROUTES) {
      if (normalizedHash.startsWith(forbiddenPrefix)) {
        return false;
      }
    }
  }
  return true;
}

export interface TierGatedAdBannerProps extends AdBannerPolicyInput {
  /** Callback opzionale invocata quando l'utente sceglie di passare al Piano Club senza pubblicità. */
  readonly onUpgradeClick?: () => void;
}

/**
 * Banner pubblicitario contestuale non clinico. Restituisce `null` su Piano Club
 * e su ogni vista o rotta coperta dalla deny-list sanitaria GDPR Art. 9.
 */
export const TierGatedAdBanner: React.FC<TierGatedAdBannerProps> = ({
  tier,
  activeModule,
  currentHash,
  isClinicalContext = false,
  onUpgradeClick,
}) => {
  const safeHash =
    currentHash !== undefined
      ? currentHash
      : typeof window !== 'undefined'
        ? window.location.hash
        : '';

  if (
    !canRenderAdBanner({
      tier,
      activeModule,
      currentHash: safeHash,
      isClinicalContext,
    })
  ) {
    return null;
  }

  return (
    <aside
      aria-label="Contenuto sponsorizzato"
      style={{
        backgroundColor: CARD_BG,
        border: `1px solid ${CARD_BORDER}`,
        borderRadius: '14px',
        padding: '1rem 1.25rem',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '0.75rem',
      }}
    >
      <div style={{ flex: '1 1 280px' }}>
        <div
          style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            color: TEXT_SECONDARY,
            letterSpacing: '0.03em',
          }}
        >
          Contenuto sponsorizzato non clinico
        </div>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: TEXT_PRIMARY }}>
          Scopri gli accessori da allenamento certificati oppure passa al Piano Club per un’esperienza
          completamente priva di pubblicità.
        </p>
      </div>

      {onUpgradeClick && (
        <button
          type="button"
          onClick={onUpgradeClick}
          style={{
            minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
            padding: '0.5rem 1rem',
            borderRadius: '10px',
            border: `1px solid ${COLOR_ACCENT}`,
            backgroundColor: 'rgba(94, 106, 210, 0.2)',
            color: TEXT_PRIMARY,
            fontSize: '0.8125rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Rimuovi annunci (Piano Club)
        </button>
      )}
    </aside>
  );
};
