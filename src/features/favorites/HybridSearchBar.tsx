/**
 * src/features/favorites/HybridSearchBar.tsx
 * Barra di ricerca intelligente ibrida (lessicale e semantica lato server) per i Preferiti del Club.
 * Il filtro "Referti sanitari" compare esclusivamente per ruoli dello staff sanitario abilitato.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React from 'react';
import type { EnterpriseFavoriteDomain } from '../../services/api/enterprise-favorites-client';

const MIN_TOUCH_TARGET_PX = 44;

interface DomainFilterOption {
  readonly id: EnterpriseFavoriteDomain | 'all';
  readonly label: string;
}

const BASE_DOMAIN_FILTERS: readonly DomainFilterOption[] = Object.freeze([
  { id: 'all', label: 'Tutti i contenuti' },
  { id: 'video_4k', label: 'Video 4K' },
  { id: 'seasonal_program', label: 'Programmi' },
  { id: 'data_analysis_readiness', label: 'Data Analisi' },
  { id: 'scientific_source', label: 'Fonti' },
  { id: 'staff_rag_doc', label: 'Documenti RAG' },
]);

const CLINICAL_DOMAIN_FILTER: DomainFilterOption = {
  id: 'clinical_report',
  label: 'Referti sanitari',
};

export interface HybridSearchBarProps {
  /** Testo di ricerca corrente. */
  readonly query: string;
  /** Dominio filtrato corrente. */
  readonly selectedDomain: EnterpriseFavoriteDomain | 'all';
  /** True se il ruolo appartiene allo staff sanitario abilitato. */
  readonly isClinicalRole: boolean;
  /** Stato di ricerca attiva lato server. */
  readonly isSearching: boolean;
  /** Handler variazione testo ricerca. */
  readonly onQueryChange: (next: string) => void;
  /** Handler cambio dominio. */
  readonly onDomainChange: (domain: EnterpriseFavoriteDomain | 'all') => void;
  /** Handler invio ricerca ibrida. */
  readonly onSubmitSearch: () => void;
  /** Handler ripristino filtri. */
  readonly onReset: () => void;
}

/**
 * Barra di ricerca intelligente e filtri di dominio per i Preferiti Enterprise del Club.
 */
export const HybridSearchBar: React.FC<HybridSearchBarProps> = ({
  query,
  selectedDomain,
  isClinicalRole,
  isSearching,
  onQueryChange,
  onDomainChange,
  onSubmitSearch,
  onReset,
}) => {
  const domainFilters = isClinicalRole
    ? [...BASE_DOMAIN_FILTERS, CLINICAL_DOMAIN_FILTER]
    : BASE_DOMAIN_FILTERS;

  const hasFilters = query.trim().length > 0 || selectedDomain !== 'all';

  return (
    <section
      aria-label="Ricerca intelligente nei preferiti del club"
      style={{
        background: '#111827',
        border: '1px solid #1f293d',
        borderRadius: '0.75rem',
        padding: '0.9rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.7rem',
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmitSearch();
        }}
        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}
      >
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Cerca per parola chiave o richiesta naturale (es. prevenzione ischiocrurali)..."
          aria-label="Cerca nei preferiti del club"
          style={{
            flex: '1 1 240px',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.85rem',
            borderRadius: '0.5rem',
            border: '1px solid #334155',
            background: '#080c16',
            color: '#f1f5f9',
            fontSize: '0.84rem',
            boxSizing: 'border-box',
          }}
        />
        <button
          type="submit"
          disabled={isSearching}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 1.05rem',
            borderRadius: '0.5rem',
            border: '1px solid rgba(56, 189, 248, 0.55)',
            background: 'rgba(56, 189, 248, 0.16)',
            color: '#e0f2fe',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: isSearching ? 'wait' : 'pointer',
            boxSizing: 'border-box',
          }}
        >
          {isSearching ? 'Ricerca...' : 'Cerca'}
        </button>
        {hasFilters && (
          <button
            type="button"
            onClick={onReset}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '0.5rem',
              border: '1px solid #334155',
              background: 'transparent',
              color: '#cbd5e1',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Reimposta
          </button>
        )}
      </form>

      <div role="group" aria-label="Filtra per categoria" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
        {domainFilters.map((filter) => {
          const active = selectedDomain === filter.id;
          return (
            <button
              key={filter.id}
              type="button"
              aria-pressed={active}
              onClick={() => onDomainChange(filter.id)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.35rem 0.8rem',
                borderRadius: '999px',
                border: active
                  ? '1px solid rgba(56, 189, 248, 0.6)'
                  : '1px solid rgba(148, 163, 184, 0.28)',
                background: active ? 'rgba(56, 189, 248, 0.18)' : 'rgba(15, 23, 42, 0.65)',
                color: active ? '#e0f2fe' : '#cbd5e1',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              {filter.label}
            </button>
          );
        })}
      </div>
    </section>
  );
};
