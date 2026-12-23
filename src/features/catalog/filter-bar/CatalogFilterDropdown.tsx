/**
 * src/features/catalog/filter-bar/CatalogFilterDropdown.tsx
 * Scopo: Dropdown listbox accessibile e riutilizzabile per tutti i filtri del catalogo
 *        (modalita piatta per livello/attrezzatura/qualita e modalita raggruppata ricercabile
 *        per i distretti muscolari annidati).
 * Usato da: src/features/catalog/MultiParamFilterBar.tsx.
 * Dipende da: React, ui-state-utils.ts, filter-bar-config.ts, FilterBarIcons.tsx.
 */

import React from 'react';
import {
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../../components/common/ui-state-utils';
import {
  FLAT_DROPDOWN_SHADOW,
  FLAT_DROPDOWN_Z_INDEX,
  GROUPED_DROPDOWN_MAX_HEIGHT_PX,
  GROUPED_DROPDOWN_SHADOW,
  GROUPED_DROPDOWN_WIDTH_PX,
  GROUPED_DROPDOWN_Z_INDEX,
  SELECTED_OPTION_BG,
  SELECTED_OPTION_TEXT,
  SELECTED_TRIGGER_TEXT,
  type CatalogFilterOption,
  type MuscleGroupCategory,
} from './filter-bar-config';
import { CheckSvgIcon, ChevronSvgIcon, SearchSvgIcon } from './FilterBarIcons';

export interface CatalogFilterDropdownProps {
  readonly dropdownRef: React.RefObject<HTMLDivElement>;
  readonly containerStyle: React.CSSProperties;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
  readonly buttonLabel: string;
  readonly buttonAriaLabel: string;
  readonly buttonTitle: string;
  readonly listboxAriaLabel: string;
  readonly selectedValue: string;
  readonly onSelect: (value: string) => void;
  /** Opzioni piatte (livello, attrezzatura, qualita). */
  readonly options?: readonly CatalogFilterOption[];
  /** Gruppi annidati con ricerca testuale interna (distretti muscolari). */
  readonly groups?: readonly MuscleGroupCategory[];
  readonly allOptionValue?: string;
  readonly allOptionLabel?: string;
  readonly highlightActiveSelection?: boolean;
  readonly searchQuery?: string;
  readonly onSearchChange?: (query: string) => void;
  readonly searchPlaceholder?: string;
  readonly searchAriaLabel?: string;
  readonly emptySearchMessage?: string;
  readonly maxHeightPx?: number;
}

/**
 * Dropdown listbox personalizzato per i parametri del catalogo esercizi.
 * Unifica i quattro blocchi listbox evitando duplicazioni e preservando ARIA,
 * stili Dark e target tattili >= 44px.
 *
 * @param props - Configurazione del trigger, opzioni piatte o raggruppate e callback di stato
 * @returns Contenitore dropdown con pulsante trigger e listbox condizionale
 */
export const CatalogFilterDropdown: React.FC<CatalogFilterDropdownProps> = ({
  dropdownRef,
  containerStyle,
  isOpen,
  onToggle,
  buttonLabel,
  buttonAriaLabel,
  buttonTitle,
  listboxAriaLabel,
  selectedValue,
  onSelect,
  options,
  groups,
  allOptionValue,
  allOptionLabel,
  highlightActiveSelection = false,
  searchQuery = '',
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  emptySearchMessage,
  maxHeightPx,
}) => {
  const isGroupedMode = groups !== undefined;
  const isValueFiltered =
    highlightActiveSelection && allOptionValue !== undefined && selectedValue !== allOptionValue;

  return (
    <div ref={dropdownRef} style={{ position: 'relative', ...containerStyle }}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={buttonAriaLabel}
        onClick={onToggle}
        title={buttonTitle}
        style={{
          width: '100%',
          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
          background: SURFACE_DARK_BG,
          border: isOpen ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '0.375rem',
          padding: '0.55rem 0.75rem',
          color: isValueFiltered ? SELECTED_TRIGGER_TEXT : TEXT_PRIMARY_CONTRAST,
          fontSize: '0.85rem',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          ...(isGroupedMode
            ? {
                textAlign: 'left',
                fontWeight: isValueFiltered ? 600 : 400,
              }
            : {
                gap: '0.35rem',
              }),
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {buttonLabel}
        </span>
        <ChevronSvgIcon
          isOpen={isOpen}
          color={TEXT_SECONDARY_CONTRAST}
          addMarginLeft={isGroupedMode}
        />
      </button>

      {isOpen && groups !== undefined && (
        <div
          role="listbox"
          aria-label={listboxAriaLabel}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            width: `${GROUPED_DROPDOWN_WIDTH_PX}px`,
            maxWidth: '90vw',
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            boxShadow: GROUPED_DROPDOWN_SHADOW,
            zIndex: GROUPED_DROPDOWN_Z_INDEX,
            display: 'flex',
            flexDirection: 'column',
            maxHeight: `${maxHeightPx ?? GROUPED_DROPDOWN_MAX_HEIGHT_PX}px`,
            overflow: 'hidden',
          }}
        >
          {onSearchChange && (
            <div
              style={{
                padding: '0.5rem',
                borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                background: SURFACE_DARK_BG,
              }}
            >
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  aria-label={searchAriaLabel}
                  autoFocus
                  placeholder={searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  style={{
                    width: '100%',
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    boxSizing: 'border-box',
                    background: SURFACE_SUBTLE_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    borderRadius: '0.25rem',
                    padding: '0.35rem 0.5rem 0.35rem 1.85rem',
                    color: TEXT_PRIMARY_CONTRAST,
                    fontSize: '0.8rem',
                  }}
                />
                <span
                  style={{
                    position: 'absolute',
                    left: '0.5rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: TEXT_SECONDARY_CONTRAST,
                    pointerEvents: 'none',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <SearchSvgIcon size={12} />
                </span>
              </div>
            </div>
          )}

          <div style={{ overflowY: 'auto', padding: '0.35rem 0' }}>
            {allOptionValue !== undefined && allOptionLabel !== undefined && (
              <button
                type="button"
                role="option"
                aria-selected={selectedValue === allOptionValue}
                onClick={() => onSelect(allOptionValue)}
                style={{
                  width: '100%',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  textAlign: 'left',
                  background: selectedValue === allOptionValue ? SELECTED_OPTION_BG : 'transparent',
                  color: selectedValue === allOptionValue ? SELECTED_OPTION_TEXT : TEXT_PRIMARY_CONTRAST,
                  border: 'none',
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.825rem',
                  fontWeight: selectedValue === allOptionValue ? 700 : 500,
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>{allOptionLabel}</span>
                {selectedValue === allOptionValue && <CheckSvgIcon />}
              </button>
            )}

            {groups.map((group) => (
              <div key={group.group} style={{ marginTop: '0.35rem' }}>
                <div
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    color: TEXT_MUTED_SAFE,
                    padding: '0.25rem 0.75rem 0.15rem 0.75rem',
                  }}
                >
                  {group.group}
                </div>
                {group.items.map((item) => {
                  const isSelected = selectedValue === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => onSelect(item)}
                      style={{
                        width: '100%',
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        textAlign: 'left',
                        background: isSelected ? SELECTED_OPTION_BG : 'transparent',
                        color: isSelected ? SELECTED_OPTION_TEXT : TEXT_SECONDARY_CONTRAST,
                        border: 'none',
                        padding: '0.35rem 0.75rem 0.35rem 1.15rem',
                        fontSize: '0.8rem',
                        fontWeight: isSelected ? 700 : 400,
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) e.currentTarget.style.background = SURFACE_SUBTLE_BG;
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <span>{item}</span>
                      {isSelected && <CheckSvgIcon />}
                    </button>
                  );
                })}
              </div>
            ))}

            {groups.length === 0 && emptySearchMessage && (
              <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.75rem', color: TEXT_MUTED_SAFE }}>
                {emptySearchMessage}
              </div>
            )}
          </div>
        </div>
      )}

      {isOpen && groups === undefined && options && (
        <div
          role="listbox"
          aria-label={listboxAriaLabel}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            minWidth: '100%',
            width: 'max-content',
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            boxShadow: FLAT_DROPDOWN_SHADOW,
            zIndex: FLAT_DROPDOWN_Z_INDEX,
            padding: '0.35rem 0',
            ...(maxHeightPx !== undefined ? { maxHeight: `${maxHeightPx}px`, overflowY: 'auto' } : {}),
          }}
        >
          {options.map((opt) => {
            const isSelected = selectedValue === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => onSelect(opt.value)}
                style={{
                  width: '100%',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  textAlign: 'left',
                  background: isSelected ? SELECTED_OPTION_BG : 'transparent',
                  color: isSelected ? SELECTED_OPTION_TEXT : TEXT_PRIMARY_CONTRAST,
                  border: 'none',
                  padding: '0.45rem 0.85rem',
                  fontSize: '0.825rem',
                  fontWeight: isSelected ? 700 : 400,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) e.currentTarget.style.background = SURFACE_SUBTLE_BG;
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) e.currentTarget.style.background = 'transparent';
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <CheckSvgIcon />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
