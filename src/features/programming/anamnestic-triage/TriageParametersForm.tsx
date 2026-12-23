/**
 * src/features/programming/anamnestic-triage/TriageParametersForm.tsx
 * Scopo: Modulo step 1 per anamnesi pregressa, parametri del macrociclo (4-24 settimane) e scelta del modello DUP/BLOCK.
 * Usato da: AnamnesticTriageWizard.tsx.
 * Dipende da: React, ../../../services/api/contracts, ../../../services/api/anamnestic-periodization-client, ui-state-utils, ./triageConstants.
 */

import React from 'react';
import type { Tier2PeriodizationModel } from '../../../services/api/contracts';
import {
  MAX_TIER2_MACROCYCLE_WEEKS,
  MIN_TIER2_MACROCYCLE_WEEKS,
} from '../../../services/api/anamnestic-periodization-client';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import {
  GOAL_OPTIONS,
  LEVEL_OPTIONS,
  MAX_DAYS_PER_WEEK,
  MIN_DAYS_PER_WEEK,
  MODEL_OPTIONS,
  PATIENT_TYPE_OPTIONS,
  WIZARD_RADIUS_PX,
} from './triageConstants';

export interface TriageParametersFormProps {
  /** Note anamnestiche e storia infortuni. */
  readonly injuryHistoryNotes: string;
  /** Tipologia soggetto. */
  readonly patientType: 'Atleta' | 'Clinico' | 'Clinico_Anziano';
  /** Livello prestativo. */
  readonly level: 'Principiante' | 'Intermedio' | 'Avanzato';
  /** Obiettivo primario. */
  readonly goal: 'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione';
  /** Disciplina sportiva. */
  readonly sport: string;
  /** Durata macrociclo in settimane. */
  readonly durationWeeks: number;
  /** Frequenza settimanale in giorni. */
  readonly daysPerWeek: number;
  /** Modello di periodizzazione scelto. */
  readonly model: Tier2PeriodizationModel;
  /** ID del controllo focalizzato da tastiera. */
  readonly focusedControlId: string | null;
  /** Aggiorna note anamnestiche. */
  readonly onInjuryNotesChange: (value: string) => void;
  /** Aggiorna tipologia soggetto. */
  readonly onPatientTypeChange: (value: 'Atleta' | 'Clinico' | 'Clinico_Anziano') => void;
  /** Aggiorna livello prestativo. */
  readonly onLevelChange: (value: 'Principiante' | 'Intermedio' | 'Avanzato') => void;
  /** Aggiorna obiettivo primario. */
  readonly onGoalChange: (
    value: 'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione'
  ) => void;
  /** Aggiorna sport o disciplina. */
  readonly onSportChange: (value: string) => void;
  /** Aggiorna durata macrociclo. */
  readonly onDurationWeeksChange: (weeks: number) => void;
  /** Aggiorna frequenza settimanale. */
  readonly onDaysPerWeekChange: (days: number) => void;
  /** Aggiorna modello di periodizzazione. */
  readonly onModelChange: (model: Tier2PeriodizationModel) => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza lo step 1 del wizard anamnestico: storia clinica, parametri del piano e modello DUP/BLOCK.
 *
 * @param props - Valori correnti del form e callback di aggiornamento
 * @returns Card JSX del modulo parametri
 */
export const TriageParametersForm: React.FC<TriageParametersFormProps> = ({
  injuryHistoryNotes,
  patientType,
  level,
  goal,
  sport,
  durationWeeks,
  daysPerWeek,
  model,
  focusedControlId,
  onInjuryNotesChange,
  onPatientTypeChange,
  onLevelChange,
  onGoalChange,
  onSportChange,
  onDurationWeeksChange,
  onDaysPerWeekChange,
  onModelChange,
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
        gap: '1rem',
      }}
    >
      <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
        1. Anamnesi Pregressa & Architettura Macrociclo (4-24 Settimane)
      </h3>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
        Storia clinica e infortuni pregressi (GDPR Art. 9)
        <textarea
          rows={3}
          value={injuryHistoryNotes}
          onChange={(e) => onInjuryNotesChange(e.target.value)}
          placeholder="Es. Pregressa ricostruzione LCA dx (2024), lombalgia ricorrente in flessione sotto carico..."
          style={{
            width: '100%',
            padding: '0.65rem 0.8rem',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_DARK_BG,
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.84rem',
            boxSizing: 'border-box',
            resize: 'vertical',
          }}
        />
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: '0.8rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Profilo Soggetto
          <select
            value={patientType}
            onChange={(e) => onPatientTypeChange(e.target.value as 'Atleta' | 'Clinico' | 'Clinico_Anziano')}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.7rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          >
            {PATIENT_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Livello Prestativo
          <select
            value={level}
            onChange={(e) => onLevelChange(e.target.value as 'Principiante' | 'Intermedio' | 'Avanzato')}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.7rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          >
            {LEVEL_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Obiettivo Primario
          <select
            value={goal}
            onChange={(e) =>
              onGoalChange(e.target.value as 'Forza' | 'Ipertrofia' | 'Potenza' | 'Resistenza' | 'Definizione')
            }
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.7rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          >
            {GOAL_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Sport / Disciplina
          <input
            type="text"
            value={sport}
            onChange={(e) => onSportChange(e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.7rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Durata Macrociclo ({MIN_TIER2_MACROCYCLE_WEEKS}-{MAX_TIER2_MACROCYCLE_WEEKS} sett.)
          <input
            type="number"
            min={MIN_TIER2_MACROCYCLE_WEEKS}
            max={MAX_TIER2_MACROCYCLE_WEEKS}
            value={durationWeeks}
            onChange={(e) => {
              const parsed = parseInt(e.target.value, 10);
              if (Number.isFinite(parsed)) {
                onDurationWeeksChange(
                  Math.min(MAX_TIER2_MACROCYCLE_WEEKS, Math.max(MIN_TIER2_MACROCYCLE_WEEKS, parsed))
                );
              }
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.7rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
          Frequenza Settimanale ({MIN_DAYS_PER_WEEK}-{MAX_DAYS_PER_WEEK} gg/sett.)
          <input
            type="number"
            min={MIN_DAYS_PER_WEEK}
            max={MAX_DAYS_PER_WEEK}
            value={daysPerWeek}
            onChange={(e) => {
              const parsed = parseInt(e.target.value, 10);
              if (Number.isFinite(parsed)) {
                onDaysPerWeekChange(Math.min(MAX_DAYS_PER_WEEK, Math.max(MIN_DAYS_PER_WEEK, parsed)));
              }
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.7rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
            }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
        <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST, fontWeight: 700 }}>
          Modello Periodizzazione
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '0.65rem' }}>
          {MODEL_OPTIONS.map((opt) => {
            const selected = model === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onModelChange(opt.value)}
                onFocus={(e) => onControlFocus(`model-${opt.value}`, e)}
                onBlur={onControlBlur}
                aria-pressed={selected}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.75rem 0.9rem',
                  borderRadius: '12px',
                  border: `1px solid ${selected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: selected ? 'rgba(56, 189, 248, 0.12)' : SURFACE_DARK_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.2rem',
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedControlId === `model-${opt.value}`),
                }}
              >
                <span style={{ fontSize: '0.86rem', fontWeight: 800 }}>{opt.label}</span>
                <span style={{ fontSize: '0.74rem', color: TEXT_SECONDARY_CONTRAST }}>{opt.description}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
