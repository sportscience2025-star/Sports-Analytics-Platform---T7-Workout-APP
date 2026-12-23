/**
 * src/components/wizard/ExerciseContextMenu.tsx
 * Menu contestuale ad ancoraggio rapido (...) per la gestione dei singoli esercizi nella scheda:
 * 1. Modifica rapida parametri (serie, reps, carico, recupero, tempo, RPE, note).
 * 2. Sostituzione esercizio con pannello AI / Catalogo (Swap).
 * 3. Eliminazione esercizio con attivazione automatica del rollback (Undo Toast 5s).
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee.
 * - Regola 02: Modularità e assenza di numeri magici.
 * - Regola R1: Zero any, TypeScript strict.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { FormattedExercise } from '../../types/program';
import { useModalDialog, shouldCloseDialogOnKey } from '../../hooks/useModalDialog';

interface ExerciseContextMenuProps {
  exercise: FormattedExercise;
  onEdit: (updated: Partial<FormattedExercise>) => void;
  onSwap: () => void;
  onDelete: () => void;
}

const DEFAULT_REST_SEC = 90;
const DEFAULT_RPE = 8.0;
const DEFAULT_SETS = 3;
const DEFAULT_REPS = 8;
const DEFAULT_LOAD_PCT_1RM = 75;
const DEFAULT_TEMPO = '2-0-1-0';
const MIN_TOUCH_TARGET_PX = 44;
const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;

/**
 * Menu contestuale per la card esercizio con finestra modale di modifica rapida.
 * Garantisce conformita WAI-ARIA per menu e dialog di modifica e tap target >= 44x44px.
 * @param props Esercizio corrente e callback di modifica, swap o eliminazione
 * @returns Controllo menu contestuale e modale WAI-ARIA di modifica
 */
export const ExerciseContextMenu: React.FC<ExerciseContextMenuProps> = ({
  exercise,
  onEdit,
  onSwap,
  onDelete,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);

  // Stato per i campi di modifica
  const [editSets, setEditSets] = useState<number>(exercise.sets || DEFAULT_SETS);
  const [editReps, setEditReps] = useState<string | number>(exercise.reps || DEFAULT_REPS);
  const [editLoadPct, setEditLoadPct] = useState<number>(exercise.loadPct1RM ?? DEFAULT_LOAD_PCT_1RM);
  const [editRest, setEditRest] = useState<number>(exercise.restSec ?? DEFAULT_REST_SEC);
  const [editRpe, setEditRpe] = useState<number>(exercise.rpe || DEFAULT_RPE);
  const [editTempo, setEditTempo] = useState<string>(exercise.tempo || DEFAULT_TEMPO);
  const [editNotes, setEditNotes] = useState<string>(exercise.notes || '');

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const handleCloseEditModal = useCallback((): void => {
    setIsEditModalOpen(false);
  }, []);

  const { dialogRef, titleId } = useModalDialog({
    isOpen: isEditModalOpen,
    onClose: handleCloseEditModal,
  });

  // Chiudi menu cliccando fuori o premendo Escape con ripristino del focus sul trigger
  useEffect(() => {
    if (!isMenuOpen || typeof document === 'undefined') {
      return;
    }

    /**
     * Chiude il menu contestuale quando il puntatore clicca all'esterno.
     * @param event Evento mouse nativo
     */
    const handleOutsideClick = (event: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    /**
     * Chiude il menu contestuale alla pressione di Escape ripristinando il focus sul trigger.
     * @param event Evento tastiera nativo
     */
    const handleMenuEscape = (event: KeyboardEvent): void => {
      if (shouldCloseDialogOnKey(event.key)) {
        event.preventDefault();
        setIsMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleMenuEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleMenuEscape);
    };
  }, [isMenuOpen]);

  // Aggiorna stati locali quando cambia l'esercizio
  useEffect(() => {
    setEditSets(exercise.sets || DEFAULT_SETS);
    setEditReps(exercise.reps || DEFAULT_REPS);
    setEditLoadPct(exercise.loadPct1RM ?? DEFAULT_LOAD_PCT_1RM);
    setEditRest(exercise.restSec ?? DEFAULT_REST_SEC);
    setEditRpe(exercise.rpe || DEFAULT_RPE);
    setEditTempo(exercise.tempo || DEFAULT_TEMPO);
    setEditNotes(exercise.notes || '');
  }, [exercise]);

  /**
   * Applica le modifiche ai parametri prescrittivi dell'esercizio e chiude la modale.
   */
  const handleSaveEdit = useCallback((): void => {
    onEdit({
      sets: editSets,
      reps: editReps,
      loadPct1RM: editLoadPct,
      restSec: editRest,
      rpe: editRpe,
      tempo: editTempo,
      notes: editNotes,
    });
    setIsEditModalOpen(false);
    setIsMenuOpen(false);
  }, [editSets, editReps, editLoadPct, editRest, editRpe, editTempo, editNotes, onEdit]);

  return (
    <div ref={menuRef} style={{ position: 'relative', display: 'inline-block' }}>
      {/* Bottone trigger 3 puntini */}
      <button
        ref={triggerRef}
        type="button"
        className="ex-action-btn"
        aria-label={`Azioni per ${exercise.name}`}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        title="Opzioni esercizio"
        onClick={() => setIsMenuOpen((prev) => !prev)}
        style={{
          background: 'rgba(255, 255, 255, 0.05)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          color: '#94a3b8',
          minWidth: `${MIN_TOUCH_TARGET_PX}px`,
          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
          width: `${MIN_TOUCH_TARGET_PX}px`,
          height: `${MIN_TOUCH_TARGET_PX}px`,
          borderRadius: '6px',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          fontSize: '1.1rem',
          lineHeight: 1,
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>

      {/* Popover Dropdown Menu */}
      {isMenuOpen && (
        <div
          role="menu"
          aria-label={`Menu azioni ${exercise.name}`}
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '0.4rem',
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: '0.5rem',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5)',
            zIndex: 50,
            minWidth: '190px',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMenuOpen(false);
              setIsEditModalOpen(true);
            }}
            style={{
              width: '100%',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.65rem 0.9rem',
              textAlign: 'left',
              background: 'transparent',
              border: 'none',
              borderBottom: '1px solid #334155',
              color: '#f8fafc',
              fontSize: '0.825rem',
              fontWeight: 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            Modifica Specifiche
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMenuOpen(false);
              onSwap();
            }}
            style={{
              width: '100%',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.65rem 0.9rem',
              textAlign: 'left',
              background: 'transparent',
              border: 'none',
              borderBottom: '1px solid #334155',
              color: '#38bdf8',
              fontSize: '0.825rem',
              fontWeight: 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            Sostituisci (Swap)
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMenuOpen(false);
              onDelete();
            }}
            style={{
              width: '100%',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.65rem 0.9rem',
              textAlign: 'left',
              background: 'transparent',
              border: 'none',
              color: '#ef4444',
              fontSize: '0.825rem',
              fontWeight: 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            Elimina Esercizio
          </button>
        </div>
      )}

      {/* Modale Modifica Rapida Specifiche */}
      {isEditModalOpen && (
        <div
          className="edit-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            background: MODAL_BACKDROP_BG,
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
            if (e.target === e.currentTarget) handleCloseEditModal();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="edit-modal-box"
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '12px',
              width: '100%',
              minWidth: 0,
              maxWidth: '460px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.25rem',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <h3
                id={titleId}
                style={{
                  fontSize: '1.15rem',
                  fontWeight: 700,
                  color: '#f8fafc',
                  margin: 0,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                Modifica: {exercise.name}
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Chiudi modale modifica esercizio"
                onClick={handleCloseEditModal}
                style={{
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  color: '#cbd5e1',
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

            <div className="modal-form-grid-2">
              <div style={{ minWidth: 0 }}>
                <label htmlFor="ctx-menu-sets" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                  Serie
                </label>
                <input
                  id="ctx-menu-sets"
                  type="number"
                  min="1"
                  max="10"
                  value={editSets}
                  onChange={(e) => setEditSets(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ minWidth: 0 }}>
                <label htmlFor="ctx-menu-reps" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                  Ripetizioni
                </label>
                <input
                  id="ctx-menu-reps"
                  type="text"
                  value={editReps}
                  onChange={(e) => setEditReps(e.target.value)}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ minWidth: 0 }}>
                <label htmlFor="ctx-menu-load" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                  Carico (% 1RM)
                </label>
                <input
                  id="ctx-menu-load"
                  type="number"
                  min="0"
                  max="120"
                  value={editLoadPct}
                  onChange={(e) => setEditLoadPct(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ minWidth: 0 }}>
                <label htmlFor="ctx-menu-rest" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                  Recupero (s)
                </label>
                <input
                  id="ctx-menu-rest"
                  type="number"
                  min="0"
                  max="600"
                  step="15"
                  value={editRest}
                  onChange={(e) => setEditRest(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ minWidth: 0 }}>
                <label htmlFor="ctx-menu-rpe" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                  RPE
                </label>
                <input
                  id="ctx-menu-rpe"
                  type="number"
                  min="1"
                  max="10"
                  step="0.5"
                  value={editRpe}
                  onChange={(e) => setEditRpe(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ minWidth: 0 }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                  Tempo Sotto Tensione
                </label>
                <input
                  type="text"
                  value={editTempo}
                  onChange={(e) => setEditTempo(e.target.value)}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    background: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '6px',
                    color: '#f8fafc',
                    fontSize: '0.875rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Note Tecniche / Coach
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Prescrizioni di sicurezza, ROM o progressione..."
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.5rem 0.75rem',
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#f8fafc',
                  fontSize: '0.875rem',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={handleCloseEditModal}
                style={{
                  padding: '0.55rem 1rem',
                  minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: 'transparent',
                  border: '1px solid #334155',
                  color: '#94a3b8',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                style={{
                  padding: '0.55rem 1.25rem',
                  minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  background: '#6366f1',
                  border: 'none',
                  color: '#ffffff',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Salva Modifiche
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
