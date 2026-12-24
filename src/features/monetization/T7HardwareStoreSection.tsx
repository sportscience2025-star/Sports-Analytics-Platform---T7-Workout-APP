/**
 * src/features/monetization/T7HardwareStoreSection.tsx
 * Vetrina dello Store Ufficiale T7 per l'acquisto dell'hardware wearable proprietario (TASK-041).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React from 'react';
import {
  T7_HARDWARE_PRODUCTS,
  type T7StoreProduct,
} from '../../services/api/monetization-client';

const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';

export interface T7HardwareStoreSectionProps {
  /** Lista opzionale prodotti (default: catalogo ufficiale T7). */
  readonly products?: readonly T7StoreProduct[];
  /** Callback opzionale invocata al click sull'acquisto di un prodotto. */
  readonly onSelectProduct?: (product: T7StoreProduct) => void;
}

/**
 * Renderizza la vetrina prodotti ufficiali dell'hardware wearable T7.
 */
export const T7HardwareStoreSection: React.FC<T7HardwareStoreSectionProps> = ({
  products = T7_HARDWARE_PRODUCTS,
  onSelectProduct,
}) => (
  <section
    aria-labelledby="t7-store-heading"
    style={{
      backgroundColor: CARD_BG,
      border: `1px solid ${CARD_BORDER}`,
      borderRadius: '16px',
      padding: '1.25rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '1rem',
    }}
  >
    <div>
      <h2 id="t7-store-heading" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}>
        Store ufficiale T7
      </h2>
      <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
        Dispositivi certificati con verifica crittografica e integrazione immediata nell’app.
      </p>
    </div>

    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
        gap: '0.875rem',
      }}
    >
      {products.map((product) => (
        <article
          key={product.productId}
          style={{
            backgroundColor: SUBTLE_SURFACE,
            border: `1px solid ${CARD_BORDER}`,
            borderRadius: '14px',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>{product.categoryLabel}</span>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: TEXT_PRIMARY }}>
              {product.name}
            </h3>
            <p style={{ margin: 0, fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
              {product.specLabel}
            </p>
            <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>
              Compatibile con: {product.compatibilityLabel}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
            <strong style={{ fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY, fontVariantNumeric: 'tabular-nums' }}>
              €{product.priceEur.toLocaleString('it-IT')}
            </strong>
            <button
              type="button"
              disabled={!product.available}
              onClick={() => onSelectProduct?.(product)}
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                borderRadius: '10px',
                border: `1px solid ${COLOR_ACCENT}`,
                backgroundColor: 'rgba(94, 106, 210, 0.2)',
                color: TEXT_PRIMARY,
                fontSize: '0.8125rem',
                fontWeight: 600,
                cursor: product.available ? 'pointer' : 'not-allowed',
              }}
            >
              {product.available ? 'Acquista sullo Store T7' : 'Momentaneamente esaurito'}
            </button>
          </div>
        </article>
      ))}
    </div>
  </section>
);
