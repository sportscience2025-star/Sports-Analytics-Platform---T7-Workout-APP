/**
 * src/features/catalog/filter-bar/FilterBarIcons.tsx
 * Scopo: Icone SVG lineari riutilizzabili per la barra multi-filtro del catalogo esercizi
 *        (zero emoji, conforme a Regola 01).
 * Usato da: src/features/catalog/MultiParamFilterBar.tsx e CatalogFilterDropdown.tsx.
 * Dipende da: React.
 */

import React from 'react';

export interface ChevronSvgIconProps {
  readonly isOpen: boolean;
  readonly color: string;
  readonly addMarginLeft?: boolean;
}

/**
 * Icona SVG lineare di spunta per le opzioni selezionate nei dropdown.
 *
 * @returns Elemento SVG geometrico
 */
export const CheckSvgIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#818cf8"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

/**
 * Icona SVG lente di ricerca con dimensione configurabile.
 *
 * @param props - Dimensione quadrata in pixel (default 15)
 * @returns Elemento SVG lente
 */
export const SearchSvgIcon: React.FC<{ readonly size?: number }> = ({ size = 15 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

/**
 * Icona SVG freccia verticale animata per i trigger dei dropdown filtro.
 *
 * @param props - Stato aperto/chiuso, colore e margine sinistro opzionale
 * @returns Elemento SVG chevron
 */
export const ChevronSvgIcon: React.FC<ChevronSvgIconProps> = ({
  isOpen,
  color,
  addMarginLeft = false,
}) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{
      transform: isOpen ? 'rotate(180deg)' : addMarginLeft ? 'rotate(0deg)' : 'none',
      transition: 'transform 0.15s ease',
      flexShrink: 0,
      ...(addMarginLeft ? { marginLeft: '0.5rem' } : {}),
      color,
    }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

/**
 * Icona SVG di chiusura ("X") per il pulsante di azzeramento filtri.
 *
 * @returns Elemento SVG lineare
 */
export const ResetCloseSvgIcon: React.FC = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

/**
 * Icona SVG "+" per il pulsante di creazione nuovo esercizio.
 *
 * @returns Elemento SVG lineare
 */
export const PlusSvgIcon: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);
