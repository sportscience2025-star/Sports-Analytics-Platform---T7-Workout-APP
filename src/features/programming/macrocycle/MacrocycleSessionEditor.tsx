/**
 * src/features/programming/macrocycle/MacrocycleSessionEditor.tsx
 * Scopo: Selettore fasi e giorni della seduta attiva con editor manuale inline vincolato al pool sicuro.
 * Usato da: MacrocyclePeriodizationView.tsx.
 * Dipende da: React, ../../../types/program, ../../../services/api/anamnestic-periodization-client, ui-state-utils, ./macrocycleConstants.
 */

import React from 'react';
import type { PhaseBlueprint, WorkoutSession } from '../../../types/program';
import {
  DELOAD_VOLUME_REDUCTION_PCT,
  isDeloadPhase,
} from '../../../services/api/anamnestic-periodization-client';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import { formatExerciseCategoryLabel } from '../../../components/wizard/wizardConstants';
import {
  DELOAD_BADGE_BG,
  MACROCYCLE_VIEW_RADIUS_PX,
  MAX_LOAD_KG,
  MAX_SETS_ALLOWED,
  MIN_LOAD_KG,
  MIN_SETS_ALLOWED,
  type SafePoolOption,
} from './macrocycleConstants';

export interface MacrocycleSessionEditorProps {
  /** Elenco di tutte le fasi del macrociclo. */
  readonly phases: readonly PhaseBlueprint[];
  /** Fase attualmente selezionata. */
  readonly activePhase: PhaseBlueprint;
  /** Indice della seduta selezionata dentro la fase attiva. */
  readonly selectedSessionIndex: number;
  /** Seduta attiva corrente. */
  readonly activeSession: WorkoutSession | undefined;
  /** Pool sicuro filtrato di esercizi disponibili/adattati. */
  readonly safePoolOptions: readonly SafePoolOption[];
  /** Eventuale errore di sostituzione esercizio. */
  readonly substitutionError: string | null;
  /** Bozze testuali temporanee per i campi ripetizioni. */
  readonly repsDrafts: Readonly<Record<string, string>>;
  /** ID del controllo con focus da tastiera. */
  readonly focusedControlId: string | null;
  /** Callback selezione fase. */
  readonly onSelectPhase: (phaseIndex: number) => void;
  /** Callback selezione seduta. */
  readonly onSelectSession: (sessionIndex: number) => void;
  /** Callback sostituzione esercizio dal pool sicuro. */
  readonly onSubstituteExercise: (exerciseIndex: number, candidateId: string) => void;
  /** Callback modifica serie. */
  readonly onEditSets: (exerciseIndex: number, rawValue: string) => void;
  /** Callback variazione bozza ripetizioni. */
  readonly onRepsDraftChange: (draftKey: string, exerciseIndex: number, rawValue: string) => void;
  /** Callback blur campo ripetizioni. */
  readonly onRepsBlur: (
    draftKey: string,
    exerciseIndex: number,
    fallbackReps: string | number
  ) => void;
  /** Callback modifica carico manuale in kg. */
  readonly onEditLoadKg: (exerciseIndex: number, rawValue: string) => void;
  /** Callback modifica note tecniche/cliniche. */
  readonly onEditNotes: (exerciseIndex: number, nextNotes: string) => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza le tab delle fasi, il riepilogo della fase attiva, i tab giorno e l'editor inline degli esercizi.
 *
 * @param props - Fasi, seduta attiva, pool sicuro e handler di modifica inline
 * @returns Pannello JSX interattivo della seduta
 */
export const MacrocycleSessionEditor: React.FC<MacrocycleSessionEditorProps> = ({
  phases,
  activePhase,
  selectedSessionIndex,
  activeSession,
  safePoolOptions,
  substitutionError,
  repsDrafts,
  focusedControlId,
  onSelectPhase,
  onSelectSession,
  onSubstituteExercise,
  onEditSets,
  onRepsDraftChange,
  onRepsBlur,
  onEditLoadKg,
  onEditNotes,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <div
      style={{
        padding: '1.25rem',
        borderRadius: `${MACROCYCLE_VIEW_RADIUS_PX}px`,
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {phases.map((phase) => {
          const selected = phase.phaseIndex === activePhase.phaseIndex;
          const deload = isDeloadPhase(phase);
          return (
            <button
              key={`phase-tab-${phase.phaseIndex}`}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectPhase(phase.phaseIndex)}
              onFocus={(e) => onControlFocus(`phase-tab-${phase.phaseIndex}`, e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.9rem',
                borderRadius: '10px',
                border: `1px solid ${
                  selected
                    ? ACCENT_CYAN
                    : deload
                      ? WARNING_BORDER_COLOR
                      : SURFACE_BORDER_SUBTLE
                }`,
                backgroundColor: selected ? DELOAD_BADGE_BG : SURFACE_SUBTLE_BG,
                color: deload ? WARNING_TEXT_SAFE : TEXT_PRIMARY_CONTRAST,
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedControlId === `phase-tab-${phase.phaseIndex}`),
              }}
            >
              {phase.name} ({phase.durationWeeks}w)
            </button>
          );
        })}
      </div>

      <div
        style={{
          padding: '0.85rem 1rem',
          borderRadius: '12px',
          backgroundColor: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
        }}
      >
        <div style={{ fontSize: '0.92rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
          {activePhase.name}{' '}
          {isDeloadPhase(activePhase) ? `— SCARICO -${DELOAD_VOLUME_REDUCTION_PCT}% VOLUME` : ''}
        </div>
        <div style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
          Intensità: {activePhase.intensityPctRange[0]}-{activePhase.intensityPctRange[1]}% 1RM
          | Volume: {activePhase.volumeTier} | RPE Cap: {activePhase.rpeCap}
          {typeof activePhase.kneeRomLimitDeg === 'number'
            ? ` | Vincolo ROM Ginocchio: ${activePhase.kneeRomLimitDeg}°`
            : ''}
        </div>
        <div style={{ fontSize: '0.8rem', color: TEXT_MUTED_SAFE }}>
          {activePhase.weeklyFocus}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {activePhase.sessions.map((session, sIdx) => {
          const isSelected = sIdx === selectedSessionIndex;
          return (
            <button
              key={`session-tab-${activePhase.phaseIndex}-${sIdx}`}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectSession(sIdx)}
              onFocus={(e) => onControlFocus(`session-tab-${sIdx}`, e)}
              onBlur={onControlBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '10px',
                border: `1px solid ${isSelected ? ACCENT_INDIGO : SURFACE_BORDER_SUBTLE}`,
                backgroundColor: isSelected ? 'rgba(94, 106, 210, 0.2)' : SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedControlId === `session-tab-${sIdx}`),
              }}
            >
              {session.dayName}
            </button>
          );
        })}
      </div>

      {substitutionError && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
            color: ERROR_TEXT_SAFE,
            fontSize: '0.82rem',
            fontWeight: 600,
          }}
        >
          {substitutionError}
        </div>
      )}

      {activeSession && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: ACCENT_CYAN }}>
            {activeSession.dayName} — {activeSession.focus} (~{activeSession.estimatedDurationMin}{' '}
            min)
          </div>

          {activeSession.exercises.length === 0 ? (
            <div
              role="alert"
              style={{
                padding: '1rem',
                borderRadius: '12px',
                backgroundColor: WARNING_SURFACE_BG,
                border: `1px solid ${WARNING_BORDER_COLOR}`,
                color: WARNING_TEXT_SAFE,
                fontSize: '0.84rem',
              }}
            >
              Nessun esercizio idoneo disponibile nel pool sicuro rispetto alle esclusioni
              cliniche attive. Richiesta supervisione diretta dello staff sanitario.
            </div>
          ) : (
            activeSession.exercises.map((ex, exIdx) => {
              const draftKey = `${activePhase.phaseIndex}-${selectedSessionIndex}-${exIdx}`;
              return (
                <div
                  key={`${activePhase.phaseIndex}-${selectedSessionIndex}-${ex.id}-${exIdx}`}
                  style={{
                    padding: '0.95rem',
                    borderRadius: '12px',
                    backgroundColor: SURFACE_DARK_BG,
                    border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                    }}
                  >
                    <span style={{ fontSize: '0.92rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
                      {exIdx + 1}. {ex.name}
                    </span>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '0.2rem 0.55rem',
                        borderRadius: '999px',
                        backgroundColor: SURFACE_SUBTLE_BG,
                        color: TEXT_SECONDARY_CONTRAST,
                      }}
                    >
                      {formatExerciseCategoryLabel(ex.category)} | RPE {ex.rpe} | Rec {ex.restSec}s | Tempo {ex.tempo}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
                      gap: '0.65rem',
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                        fontSize: '0.74rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        gridColumn: '1 / -1',
                        minWidth: 0,
                      }}
                    >
                      Sostituisci da Pool Sicuro (Idoneo / Adattato)
                      <select
                        value={safePoolOptions.some((o) => o.exercise.id === ex.id) ? ex.id : ''}
                        onChange={(e) => onSubstituteExercise(exIdx, e.target.value)}
                        style={{
                          width: '100%',
                          minWidth: 0,
                          boxSizing: 'border-box',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0.45rem 0.65rem',
                          borderRadius: '8px',
                          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                          backgroundColor: SURFACE_CARD_BG,
                          color: TEXT_PRIMARY_CONTRAST,
                          fontSize: '0.82rem',
                        }}
                      >
                        {!safePoolOptions.some((o) => o.exercise.id === ex.id) && (
                          <option value="">{ex.name} (Corrente)</option>
                        )}
                        {safePoolOptions.map((option) => (
                          <option key={option.exercise.id} value={option.exercise.id}>
                            [{option.status === 'ADAPTED' ? 'Adattato' : 'Idoneo'}]{' '}
                            {option.exercise.name} ({option.exercise.primaryMuscle})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                        fontSize: '0.74rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        minWidth: 0,
                      }}
                    >
                      Serie
                      <input
                        type="number"
                        min={MIN_SETS_ALLOWED}
                        max={MAX_SETS_ALLOWED}
                        value={ex.sets}
                        onChange={(e) => onEditSets(exIdx, e.target.value)}
                        style={{
                          width: '100%',
                          minWidth: 0,
                          boxSizing: 'border-box',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0.45rem 0.65rem',
                          borderRadius: '8px',
                          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                          backgroundColor: SURFACE_CARD_BG,
                          color: TEXT_PRIMARY_CONTRAST,
                          fontSize: '0.85rem',
                        }}
                      />
                    </label>

                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                        fontSize: '0.74rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        minWidth: 0,
                      }}
                    >
                      Ripetizioni / Durata
                      <input
                        type="text"
                        value={repsDrafts[draftKey] ?? String(ex.reps)}
                        onChange={(e) => onRepsDraftChange(draftKey, exIdx, e.target.value)}
                        onBlur={() => onRepsBlur(draftKey, exIdx, ex.reps)}
                        style={{
                          width: '100%',
                          minWidth: 0,
                          boxSizing: 'border-box',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0.45rem 0.65rem',
                          borderRadius: '8px',
                          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                          backgroundColor: SURFACE_CARD_BG,
                          color: TEXT_PRIMARY_CONTRAST,
                          fontSize: '0.85rem',
                        }}
                      />
                    </label>

                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                        fontSize: '0.74rem',
                        color: TEXT_SECONDARY_CONTRAST,
                        minWidth: 0,
                      }}
                    >
                      Carico Manuale (kg)
                      <input
                        type="number"
                        min={MIN_LOAD_KG}
                        max={MAX_LOAD_KG}
                        step="0.5"
                        placeholder={
                          typeof ex.loadPct1RM === 'number' ? `${ex.loadPct1RM}% 1RM` : 'kg'
                        }
                        value={ex.loadKg ?? ''}
                        onChange={(e) => onEditLoadKg(exIdx, e.target.value)}
                        style={{
                          width: '100%',
                          minWidth: 0,
                          boxSizing: 'border-box',
                          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                          padding: '0.45rem 0.65rem',
                          borderRadius: '8px',
                          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                          backgroundColor: SURFACE_CARD_BG,
                          color: TEXT_PRIMARY_CONTRAST,
                          fontSize: '0.85rem',
                        }}
                      />
                    </label>
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.25rem',
                      fontSize: '0.74rem',
                      color: TEXT_SECONDARY_CONTRAST,
                      minWidth: 0,
                    }}
                  >
                    Note Tecniche & Adattamenti Clinici
                    <input
                      type="text"
                      value={ex.notes ?? ''}
                      onChange={(e) => onEditNotes(exIdx, e.target.value)}
                      style={{
                        width: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0.45rem 0.65rem',
                        borderRadius: '8px',
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        backgroundColor: SURFACE_CARD_BG,
                        color: TEXT_PRIMARY_CONTRAST,
                        fontSize: '0.82rem',
                      }}
                    />
                  </label>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
