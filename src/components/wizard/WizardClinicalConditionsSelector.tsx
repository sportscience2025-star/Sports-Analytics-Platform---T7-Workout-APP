/**
 * src/components/wizard/WizardClinicalConditionsSelector.tsx
 * Scopo: Selettore filtrabile delle condizioni cliniche e infortuni con allerta supervisione sanitaria (Art. 348 c.p.).
 * Usato da: WorkoutWizardView.tsx.
 * Dipende da: React, ../../types/clinical, ./wizardConstants.
 */

import React from 'react';
import type { ClinicalCondition } from '../../types/clinical';
import {
  MAX_CONDITIONS_PREVIEW,
  formatClinicalCategoryLabel,
  getRiskBadgeColor,
} from './wizardConstants';

export interface WizardClinicalConditionsSelectorProps {
  /** Elenco filtrato di condizioni cliniche da visualizzare. */
  readonly filteredConditions: readonly ClinicalCondition[];
  /** Categorie disponibili per i filtri a pillola. */
  readonly categories: readonly string[];
  /** ID delle condizioni attualmente selezionate. */
  readonly selectedConditionIds: readonly string[];
  /** Filtro categoria attivo. */
  readonly activeCategoryFilter: string;
  /** Testo di ricerca corrente. */
  readonly conditionSearchText: string;
  /** Esito della guardia normativa per supervisione clinica. */
  readonly clinicalRoleGuard: {
    readonly requiresClinicalSupervision: boolean;
    readonly warningMessage?: string;
  };
  /** Aggiorna il filtro categoria attivo. */
  readonly onCategoryFilterChange: (category: string) => void;
  /** Aggiorna il testo di ricerca delle condizioni. */
  readonly onSearchTextChange: (value: string) => void;
  /** Attiva o disattiva la selezione di una condizione clinica. */
  readonly onToggleCondition: (id: string) => void;
  /** Azzera tutte le condizioni selezionate. */
  readonly onClearConditions: () => void;
}

/**
 * Griglia selezionabile delle condizioni cliniche con filtri per categoria, ricerca testuale e badge di rischio.
 *
 * @param props - Condizioni filtrate, selezioni correnti, guardia normativa e callback utente
 * @returns Sezione JSX per la selezione delle condizioni cliniche
 */
export const WizardClinicalConditionsSelector: React.FC<WizardClinicalConditionsSelectorProps> = ({
  filteredConditions,
  categories,
  selectedConditionIds,
  activeCategoryFilter,
  conditionSearchText,
  clinicalRoleGuard,
  onCategoryFilterChange,
  onSearchTextChange,
  onToggleCondition,
  onClearConditions,
}) => {
  return (
    <section
      style={{
        background: '#0f172a',
        border: '1px solid #1e293b',
        borderRadius: '0.5rem',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>
            Selettore Condizioni Cliniche &amp; Infortuni
          </h3>
          <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
            Seleziona patologie per attivare il motore di tutela clinica e classificazione degli esercizi.
          </span>
        </div>

        {selectedConditionIds.length > 0 && (
          <button
            type="button"
            onClick={onClearConditions}
            style={{
              background: '#334155',
              color: '#f8fafc',
              border: 'none',
              borderRadius: '0.25rem',
              padding: '0.35rem 0.75rem',
              fontSize: '0.75rem',
              cursor: 'pointer',
            }}
          >
            Deseleziona Tutte ({selectedConditionIds.length})
          </button>
        )}
      </div>

      {clinicalRoleGuard.requiresClinicalSupervision && (
        <div
          role="alert"
          data-clinical-role-guard="warning"
          style={{
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            borderRadius: '0.5rem',
            padding: '0.75rem 1rem',
            color: '#fcd34d',
            fontSize: '0.8rem',
            lineHeight: 1.45,
          }}
        >
          <strong>Attenzione — Supervisione Clinica Richiesta (Art. 348 c.p.):</strong>{' '}
          {clinicalRoleGuard.warningMessage ??
            'Le condizioni cliniche selezionate richiedono valutazione e supervisione diretta di un professionista sanitario abilitato.'}
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}>
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', minWidth: 0 }}>
          {['Tutte', ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onCategoryFilterChange(cat)}
              style={{
                minHeight: '44px',
                padding: '0.35rem 0.7rem',
                fontSize: '0.75rem',
                borderRadius: '0.25rem',
                border: 'none',
                background: activeCategoryFilter === cat ? '#6366f1' : '#1e293b',
                color: activeCategoryFilter === cat ? '#ffffff' : '#94a3b8',
                cursor: 'pointer',
              }}
            >
              {formatClinicalCategoryLabel(cat)}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Cerca condizione..."
          value={conditionSearchText}
          onChange={(e) => onSearchTextChange(e.target.value)}
          style={{
            marginLeft: 'auto',
            minHeight: '44px',
            padding: '0.45rem 0.65rem',
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: '0.25rem',
            color: '#f8fafc',
            fontSize: '0.8rem',
            minWidth: 0,
            width: '100%',
            maxWidth: '280px',
            boxSizing: 'border-box',
          }}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
          gap: '0.5rem',
          borderTop: '1px solid #1e293b',
          paddingTop: '0.75rem',
        }}
      >
        {filteredConditions.slice(0, MAX_CONDITIONS_PREVIEW).map((cond) => {
          const isSelected = selectedConditionIds.includes(cond.id);
          const badge = getRiskBadgeColor(cond.riskLevel);
          return (
            <button
              key={cond.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggleCondition(cond.id)}
              style={{
                cursor: 'pointer',
                minHeight: '44px',
                width: '100%',
                textAlign: 'left',
                padding: '0.5rem 0.75rem',
                background: isSelected ? '#1e293b' : '#090d16',
                border: isSelected ? '1px solid #6366f1' : '1px solid #1e293b',
                borderRadius: '0.375rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                transition: 'border-color 0.1s ease',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f8fafc' }}>{cond.name}</span>
                <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                  {formatClinicalCategoryLabel(cond.category)}
                </span>
              </div>
              <span
                style={{
                  fontSize: '0.65rem',
                  padding: '0.15rem 0.35rem',
                  borderRadius: '0.2rem',
                  background: badge.bg,
                  color: badge.text,
                  border: `1px solid ${badge.border}`,
                }}
              >
                {cond.riskLevel === 'high' ? 'ALTO' : cond.riskLevel === 'medium' ? 'MEDIO' : 'BASSO'}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
