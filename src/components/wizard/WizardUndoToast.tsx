/**
 * src/components/wizard/WizardUndoToast.tsx
 * Scopo: Toast fisso temporaneo per annullare l'ultima rimozione di un esercizio dal programma.
 * Usato da: WorkoutWizardView.tsx.
 * Dipende da: React, ./wizardConstants.
 */

import React from 'react';
import type { DeletedItem } from './wizardConstants';

export interface WizardUndoToastProps {
  /** Elemento rimosso da mostrare nel toast; null per nascondere. */
  readonly deletedItem: DeletedItem | null;
  /** Callback per ripristinare l'esercizio rimosso nella posizione originale. */
  readonly onUndo: () => void;
}

/**
 * Mostra il toast di annullamento eliminazione esercizio con pulsante di ripristino immediato.
 *
 * @param props - Esercizio rimosso e callback di rollback
 * @returns Toast JSX oppure null se nessun esercizio è in attesa di ripristino
 */
export const WizardUndoToast: React.FC<WizardUndoToastProps> = ({
  deletedItem,
  onUndo,
}) => {
  if (!deletedItem) {
    return null;
  }

  return (
    <div
      className="undo-toast"
      role="status"
      style={{
        position: 'fixed',
        bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))',
        left: '16px',
        right: '16px',
        maxWidth: '420px',
        background: '#1e293b',
        border: '1px solid rgba(255, 255, 255, 0.15)',
        borderRadius: '10px',
        padding: '0.75rem 1.25rem',
        display: 'flex',
        alignItems: 'center',
        gap: '1rem',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
        zIndex: 1200,
      }}
    >
      <span style={{ fontSize: '0.88rem', color: '#f8fafc' }}>
        Esercizio &ldquo;{deletedItem.exercise.name}&rdquo; rimosso.
      </span>
      <button
        type="button"
        onClick={onUndo}
        style={{
          background: '#10b981',
          color: '#ffffff',
          border: 'none',
          borderRadius: '6px',
          padding: '0.4rem 0.8rem',
          fontWeight: 700,
          cursor: 'pointer',
          fontSize: '0.825rem',
        }}
      >
        Annulla
      </button>
    </div>
  );
};
