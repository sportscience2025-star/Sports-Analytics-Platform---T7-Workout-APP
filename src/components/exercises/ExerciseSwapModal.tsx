/**
 * src/components/exercises/ExerciseSwapModal.tsx
 * Modale interattivo per la sostituzione (Swap) di un esercizio nel programma.
 * Permette al preparatore atletico di trovare alternative biomeccanicamente affini.
 * Rispetta la Regola 01 (Zero emoji) e Regola R1 (Zero any, TypeScript strict).
 */

import React, { useState, useMemo } from 'react';
import type { Exercise } from '../../types/exercise';
import { getAllExercises } from '../../data/exercises/index';
import { useModalDialog } from '../../hooks/useModalDialog';

export interface ExerciseSwapModalProps {
  targetExerciseName: string;
  targetPrimaryMuscle?: string;
  excludedExerciseIds?: ReadonlySet<string> | readonly string[];
  isOpen: boolean;
  onClose: () => void;
  onSelectReplacement: (replacement: Exercise) => void;
}

const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;
const MIN_TOUCH_TARGET_PX = 44;

/**
 * Modale interattivo per la sostituzione (Swap) di un esercizio nella scheda.
 * Implementa WAI-ARIA Dialog con focus trap, Escape e layout mobile senza overflow.
 * @param props Nome esercizio target, muscolo primario, stato apertura e callback
 * @returns Dialog accessibile o null quando chiuso
 */
export const ExerciseSwapModal: React.FC<ExerciseSwapModalProps> = ({
  targetExerciseName,
  targetPrimaryMuscle,
  excludedExerciseIds,
  isOpen,
  onClose,
  onSelectReplacement,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterSameMuscleOnly, setFilterSameMuscleOnly] = useState<boolean>(true);

  const allExercisesList = useMemo(() => getAllExercises(), []);
  const normalizedExcludedSet = useMemo<ReadonlySet<string>>(() => {
    if (!excludedExerciseIds) {
      return new Set<string>();
    }
    const items = Array.isArray(excludedExerciseIds)
      ? excludedExerciseIds
      : Array.from(excludedExerciseIds);
    return new Set(items.map((id) => id.trim().toLowerCase()).filter((id) => id.length > 0));
  }, [excludedExerciseIds]);

  const { dialogRef, titleId } = useModalDialog({
    isOpen,
    onClose,
  });

  const alternatives = useMemo(() => {
    let list = allExercisesList;

    // Filtro clinico prioritario: escludi sempre esercizi EXCLUDED dal triage
    if (normalizedExcludedSet.size > 0) {
      list = list.filter((ex) => !normalizedExcludedSet.has(ex.id.trim().toLowerCase()));
    }

    // Se richiesto, filtra prima per lo stesso gruppo muscolare primario
    if (filterSameMuscleOnly && targetPrimaryMuscle) {
      const pmNorm = targetPrimaryMuscle.toLowerCase();
      list = list.filter((ex) =>
        ex.primaryMuscle.toLowerCase().includes(pmNorm) ||
        pmNorm.includes(ex.primaryMuscle.toLowerCase()) ||
        ex.muscles.some((m) => m.toLowerCase().includes(pmNorm))
      );
    }

    // Ricerca testuale
    if (searchQuery.trim().length > 0) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (ex) =>
          ex.name.toLowerCase().includes(q) ||
          ex.primaryMuscle.toLowerCase().includes(q) ||
          ex.equipment.toLowerCase().includes(q)
      );
    }

    // Escludi l'esercizio target stesso se ha lo stesso nome
    return list.filter((ex) => ex.name.toLowerCase() !== targetExerciseName.toLowerCase());
  }, [allExercisesList, normalizedExcludedSet, filterSameMuscleOnly, targetPrimaryMuscle, searchQuery, targetExerciseName]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: MODAL_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        zIndex: MODAL_Z_INDEX,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
        boxSizing: 'border-box',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{
          background: '#0b1329',
          border: '1px solid #1e293b',
          borderRadius: '0.75rem',
          maxWidth: '700px',
          width: '100%',
          minWidth: 0,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {/* Header modale */}
        <div
          style={{
            padding: '1.15rem 1.25rem',
            borderBottom: '1px solid #1e293b',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            background: '#080c16',
          }}
        >
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>
              Sostituzione Esercizio Scheda
            </span>
            <h2
              id={titleId}
              style={{
                fontSize: '1.2rem',
                fontWeight: 700,
                color: '#f8fafc',
                margin: '0.2rem 0 0 0',
                overflowWrap: 'anywhere',
              }}
            >
              Sostituisci: {targetExerciseName}
            </h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="Chiudi finestra sostituzione esercizio"
            onClick={onClose}
            style={{
              background: '#1e293b',
              color: '#cbd5e1',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              width: `${MIN_TOUCH_TARGET_PX}px`,
              height: `${MIN_TOUCH_TARGET_PX}px`,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Toolbar filtri */}
        <div
          style={{
            padding: '1rem 1.25rem',
            borderBottom: '1px solid #1e293b',
            background: '#0f172a',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <input
            type="text"
            aria-label="Cerca esercizio alternativo"
            placeholder="Cerca esercizio alternativo per nome o attrezzo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              minWidth: 0,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: '0.375rem',
              color: '#f8fafc',
              padding: '0.5rem 0.75rem',
              boxSizing: 'border-box',
            }}
          />

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minHeight: `${MIN_TOUCH_TARGET_PX}px`, fontSize: '0.85rem', color: '#cbd5e1', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={filterSameMuscleOnly}
              onChange={(e) => setFilterSameMuscleOnly(e.target.checked)}
              style={{ width: '18px', height: '18px', flexShrink: 0 }}
            />
            <span>Mostra solo alternative con target muscolare affine ({targetPrimaryMuscle || 'Stesso gruppo'})</span>
          </label>

          {normalizedExcludedSet.size > 0 && (
            <div
              role="status"
              data-clinical-swap-filter="active"
              style={{
                padding: '0.55rem 0.75rem',
                borderRadius: '0.375rem',
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#fcd34d',
                fontSize: '0.78rem',
                fontWeight: 600,
              }}
            >
              Tutela clinica attiva: {normalizedExcludedSet.size} esercizi classificati EXCLUDED dal triage sono stati esclusi dalle alternative.
            </div>
          )}
        </div>

        {/* Lista alternative */}
        <div style={{ overflowY: 'auto', padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {alternatives.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
              Nessun esercizio alternativo trovato con i criteri specificati.
            </div>
          ) : (
            alternatives.map((ex) => (
              <div
                key={ex.id}
                style={{
                  background: '#0f172a',
                  border: '1px solid #1e293b',
                  borderRadius: '0.5rem',
                  padding: '0.875rem 1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.2rem' }}>
                    <strong style={{ color: '#f8fafc', fontSize: '0.95rem', overflowWrap: 'anywhere' }}>{ex.name}</strong>
                    <span style={{ fontSize: '0.7rem', padding: '0.15rem 0.4rem', borderRadius: '4px', background: '#334155', color: '#cbd5e1' }}>
                      {ex.equipment}
                    </span>
                    <span style={{ fontSize: '0.7rem', padding: '0.15rem 0.4rem', borderRadius: '4px', background: '#1e293b', color: '#38bdf8' }}>
                      {ex.quality}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8', overflowWrap: 'anywhere' }}>
                    Muscolo target: {ex.primaryMuscle} | Tipo: {ex.type} | Livello: {ex.level}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onSelectReplacement(ex);
                    onClose();
                  }}
                  style={{
                    background: '#10b981',
                    color: '#000000',
                    border: 'none',
                    borderRadius: '0.375rem',
                    padding: '0.45rem 0.85rem',
                    minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Seleziona
                </button>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '0.75rem 1.25rem',
            borderTop: '1px solid #1e293b',
            display: 'flex',
            justifyContent: 'flex-end',
            background: '#080c16',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#334155',
              color: '#f8fafc',
              border: 'none',
              borderRadius: '0.375rem',
              padding: '0.45rem 1rem',
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              cursor: 'pointer',
            }}
          >
            Annulla
          </button>
        </div>
      </div>
    </div>
  );
};
