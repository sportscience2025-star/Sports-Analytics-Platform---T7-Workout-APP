/**
 * src/features/favorites/CustomTagFilter.tsx
 * Barra filtri multipli per tag personalizzati nei Preferiti Pro (intersezione deterministica).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React from 'react';

const MIN_TOUCH_TARGET_PX = 44;

export interface CustomTagFilterProps {
  /** Elenco dei tag personalizzati disponibili. */
  readonly availableTags: readonly string[];
  /** Tag attualmente selezionati (filtro in intersezione). */
  readonly selectedTags: readonly string[];
  /** Callback toggle singolo tag. */
  readonly onToggleTag: (tag: string) => void;
  /** Callback azzeramento di tutti i tag attivi. */
  readonly onClearTags: () => void;
}

/**
 * Barra chip per filtrare i preferiti Pro per uno o più tag personalizzati.
 */
export const CustomTagFilter: React.FC<CustomTagFilterProps> = ({
  availableTags,
  selectedTags,
  onToggleTag,
  onClearTags,
}) => {
  if (availableTags.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Filtra per tag personalizzati"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '0.45rem',
      }}
    >
      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94a3b8', marginRight: '0.2rem' }}>
        Tag:
      </span>

      {availableTags.map((tag) => {
        const isSelected = selectedTags.includes(tag);
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onToggleTag(tag)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.35rem 0.8rem',
              borderRadius: '999px',
              border: isSelected
                ? '1px solid rgba(16, 185, 129, 0.6)'
                : '1px solid rgba(148, 163, 184, 0.28)',
              background: isSelected ? 'rgba(16, 185, 129, 0.16)' : 'rgba(15, 23, 42, 0.65)',
              color: isSelected ? '#6ee7b7' : '#cbd5e1',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            #{tag}
          </button>
        );
      })}

      {selectedTags.length > 0 && (
        <button
          type="button"
          onClick={onClearTags}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.35rem 0.8rem',
            borderRadius: '999px',
            border: '1px solid rgba(244, 63, 94, 0.45)',
            background: 'rgba(244, 63, 94, 0.12)',
            color: '#fda4af',
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: 'pointer',
            boxSizing: 'border-box',
          }}
        >
          Azzera tag
        </button>
      )}
    </section>
  );
};
