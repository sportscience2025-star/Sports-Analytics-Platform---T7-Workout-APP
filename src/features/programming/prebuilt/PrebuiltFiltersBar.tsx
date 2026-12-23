/**
 * src/features/programming/prebuilt/PrebuiltFiltersBar.tsx
 * Scopo: Intestazione del catalogo pre-confezionato, banner opzionale Piano Base e barra ricerca/filtri per sport e categoria.
 * Usato da: ../PrebuiltProgramsCatalog.tsx.
 * Dipende da: React, ui-state-utils, ./prebuiltTypes.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import type { TierLevel } from '../../../types/tier';
import {
  PREBUILT_CATEGORIES,
  TIER1_GATING_NOTICE,
  type PrebuiltProgramCategory,
} from './prebuiltTypes';

export interface PrebuiltFiltersBarProps {
  /** Piano attivo per mostrare il banner informativo Piano Base. */
  readonly tier: TierLevel;
  /** Testo di ricerca corrente. */
  readonly searchInput: string;
  /** Sport attualmente selezionato. */
  readonly selectedSport: string;
  /** Elenco ordinato degli sport disponibili. */
  readonly availableSports: readonly string[];
  /** Categoria attiva o 'Tutte'. */
  readonly selectedCategory: PrebuiltProgramCategory | 'Tutte';
  /** ID del controllo attualmente focalizzato da tastiera. */
  readonly focusedId: string | null;
  /** Callback avvio Workout Libero. */
  readonly onStartFreeWorkout: () => void;
  /** Callback variazione testo di ricerca. */
  readonly onSearchChange: (value: string) => void;
  /** Callback selezione sport. */
  readonly onSportChange: (sport: string) => void;
  /** Callback selezione categoria. */
  readonly onCategoryChange: (category: PrebuiltProgramCategory | 'Tutte') => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza testata con CTA Workout Libero, nota Piano Base (se tier1) e controlli filtro del catalogo.
 *
 * @param props - Stato dei filtri, piano attivo e callback utente
 * @returns Intestazione, nota opzionale e barra filtri JSX
 */
export const PrebuiltFiltersBar: React.FC<PrebuiltFiltersBarProps> = ({
  tier,
  searchInput,
  selectedSport,
  availableSports,
  selectedCategory,
  focusedId,
  onStartFreeWorkout,
  onSearchChange,
  onSportChange,
  onCategoryChange,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <>
      <header
        style={{
          padding: '1.25rem',
          borderRadius: '16px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxWidth: '680px' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: ACCENT_CYAN,
            }}
          >
            Catalogo Offline-First • Schede Standardizzate
          </span>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
            Programmazione Base &amp; Workout Player
          </h2>
          <p style={{ margin: 0, fontSize: '0.86rem', color: TEXT_SECONDARY_CONTRAST }}>
            Scegli una scheda pre-confezionata con razionale didattico statico oppure avvia un
            allenamento libero in palestra con timer di recupero e tracciamento PR live.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartFreeWorkout}
          onFocus={(e) => onControlFocus('free-workout-cta', e)}
          onBlur={onControlBlur}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.65rem 1.2rem',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            backgroundColor: ACCENT_INDIGO,
            color: '#FFFFFF',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            ...getCommonFocusStyle(focusedId === 'free-workout-cta'),
          }}
        >
          Avvia Workout Libero
        </button>
      </header>

      {tier === 'tier1' && (
        <div
          role="note"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            backgroundColor: WARNING_SURFACE_BG,
            border: `1px solid ${WARNING_BORDER_COLOR}`,
            color: WARNING_TEXT_SAFE,
            fontSize: '0.82rem',
            fontWeight: 600,
          }}
        >
          {TIER1_GATING_NOTICE}
        </div>
      )}

      <div
        style={{
          padding: '1rem',
          borderRadius: '14px',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label htmlFor="t7-prebuilt-search" style={{ fontSize: '0.76rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}>
              Cerca scheda o esercizio
            </label>
            <input
              id="t7-prebuilt-search"
              type="search"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Es. ipertrofia, panca, plank, forza..."
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.88rem',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label htmlFor="t7-prebuilt-sport" style={{ fontSize: '0.76rem', fontWeight: 700, color: TEXT_SECONDARY_CONTRAST }}>
              Disciplina / Sport
            </label>
            <select
              id="t7-prebuilt-sport"
              value={selectedSport}
              onChange={(e) => onSportChange(e.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.75rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.88rem',
                boxSizing: 'border-box',
              }}
            >
              {availableSports.map((sportOption) => (
                <option key={sportOption} value={sportOption}>
                  {sportOption}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div role="group" aria-label="Filtra per categoria scheda" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {PREBUILT_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={isActive}
                onClick={() => onCategoryChange(category)}
                onFocus={(e) => onControlFocus(`cat-${category}`, e)}
                onBlur={onControlBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.4rem 0.85rem',
                  borderRadius: '999px',
                  border: isActive ? '1px solid rgba(56, 189, 248, 0.7)' : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: isActive ? 'rgba(56, 189, 248, 0.16)' : SURFACE_SUBTLE_BG,
                  color: isActive ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === `cat-${category}`),
                }}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
