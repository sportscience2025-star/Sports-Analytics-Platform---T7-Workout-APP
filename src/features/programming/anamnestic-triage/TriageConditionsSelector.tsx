/**
 * src/features/programming/anamnestic-triage/TriageConditionsSelector.tsx
 * Scopo: Selettore multiplo filtrabile sulle 119 patologie cliniche con ricerca testuale e filtro categoria.
 * Usato da: AnamnesticTriageWizard.tsx.
 * Dipende da: React, ../../../types/clinical, ui-state-utils, ./triageConstants.
 */

import React from 'react';
import type { ClinicalCategory, ClinicalCondition } from '../../../types/clinical';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import { formatRiskLevelLabel } from '../../../components/wizard/wizardConstants';
import { CATEGORY_DISPLAY_LABELS, WIZARD_RADIUS_PX } from './triageConstants';

export interface TriageConditionsSelectorProps {
  /** Numero totale di patologie nel catalogo clinico. */
  readonly totalConditionsCount: number;
  /** Categorie cliniche disponibili per il filtro. */
  readonly availableCategories: readonly ClinicalCategory[];
  /** Elenco filtrato delle condizioni da mostrare. */
  readonly filteredConditions: readonly ClinicalCondition[];
  /** ID delle patologie selezionate. */
  readonly selectedConditionIds: readonly string[];
  /** Categoria attiva o 'ALL'. */
  readonly categoryFilter: ClinicalCategory | 'ALL';
  /** Testo di ricerca corrente. */
  readonly searchQuery: string;
  /** ID del controllo focalizzato da tastiera. */
  readonly focusedControlId: string | null;
  /** Aggiorna il testo di ricerca. */
  readonly onSearchChange: (value: string) => void;
  /** Aggiorna la categoria attiva. */
  readonly onCategoryChange: (category: ClinicalCategory | 'ALL') => void;
  /** Attiva o disattiva una patologia. */
  readonly onToggleCondition: (id: string) => void;
  /** Azzera tutte le selezioni. */
  readonly onClearConditions: () => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza lo step 2 del wizard: selettore multiplo delle 119 patologie cliniche.
 *
 * @param props - Elenco filtrato, selezioni correnti e callback di filtro/selezione
 * @returns Card JSX del selettore multiplo patologie
 */
export const TriageConditionsSelector: React.FC<TriageConditionsSelectorProps> = ({
  totalConditionsCount,
  availableCategories,
  filteredConditions,
  selectedConditionIds,
  categoryFilter,
  searchQuery,
  focusedControlId,
  onSearchChange,
  onCategoryChange,
  onToggleCondition,
  onClearConditions,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <div
      style={{
        padding: '1.25rem',
        borderRadius: `${WIZARD_RADIUS_PX}px`,
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          2. Selettore Multiplo Patologie Cliniche ({selectedConditionIds.length} / {totalConditionsCount} selezionate)
        </h3>

        {selectedConditionIds.length > 0 && (
          <button
            type="button"
            onClick={onClearConditions}
            onFocus={(e) => onControlFocus('clear-conditions', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.85rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_SECONDARY_CONTRAST,
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedControlId === 'clear-conditions'),
            }}
          >
            Azzera Selezioni
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filtra per nome patologia, distretto o esclusione..."
          aria-label="Cerca tra le 119 patologie cliniche"
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 0.75rem',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_DARK_BG,
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.84rem',
          }}
        />

        <select
          value={categoryFilter}
          onChange={(e) => onCategoryChange(e.target.value as ClinicalCategory | 'ALL')}
          aria-label="Filtra per categoria clinica"
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.5rem 0.75rem',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_DARK_BG,
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.84rem',
          }}
        >
          <option value="ALL">Tutte le categorie ({totalConditionsCount})</option>
          {availableCategories.map((cat) => (
            <option key={cat} value={cat}>
              {CATEGORY_DISPLAY_LABELS[cat] ?? cat}
            </option>
          ))}
        </select>
      </div>

      <div
        style={{
          maxHeight: '280px',
          overflowY: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))',
          gap: '0.5rem',
          paddingRight: '0.25rem',
        }}
      >
        {filteredConditions.map((cond) => {
          const isSelected = selectedConditionIds.includes(cond.id);
          const isHighRisk = cond.riskLevel === 'high';
          return (
            <button
              key={cond.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggleCondition(cond.id)}
              onFocus={(e) => onControlFocus(`cond-${cond.id}`, e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.55rem 0.75rem',
                borderRadius: '10px',
                border: `1px solid ${
                  isSelected
                    ? isHighRisk
                      ? ERROR_BORDER_COLOR
                      : ACCENT_CYAN
                    : SURFACE_BORDER_SUBTLE
                }`,
                backgroundColor: isSelected
                  ? isHighRisk
                    ? ERROR_SURFACE_BG
                    : 'rgba(56, 189, 248, 0.12)'
                  : SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.2rem',
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedControlId === `cond-${cond.id}`),
              }}
            >
              <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>{cond.name}</span>
              <span style={{ fontSize: '0.68rem', color: TEXT_MUTED_SAFE }}>
                {CATEGORY_DISPLAY_LABELS[cond.category] ?? cond.category} • Rischio{' '}
                {formatRiskLevelLabel(cond.riskLevel)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
