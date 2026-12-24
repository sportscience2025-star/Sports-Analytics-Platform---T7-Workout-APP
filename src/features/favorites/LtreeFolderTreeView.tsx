/**
 * src/features/favorites/LtreeFolderTreeView.tsx
 * Navigatore ad albero gerarchico multi-livello basato sui nodi restituiti dal server.
 * Include modale WAI-ARIA `useModalDialog` per creare nuove cartelle o sottocartelle.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useCallback, useRef } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  MAX_LTREE_LABEL_LENGTH,
  type LtreeFolderNode,
} from '../../services/api/enterprise-favorites-client';
import { SENSITIVITY_CLINICAL } from '../../types/tier';

const MIN_TOUCH_TARGET_PX = 44;
const INDENT_STEP_PX = 14;
const MODAL_Z_INDEX = 9998;

export interface LtreeFolderTreeViewProps {
  /** Nodi dell'albero gerarchico già filtrati a monte dal server. */
  readonly nodes: readonly LtreeFolderNode[];
  /** Percorso attualmente selezionato (`null` = tutte le cartelle). */
  readonly selectedPath: string | null;
  /** Se l'utente può creare cartelle o sottocartelle. */
  readonly canCreateFolders: boolean;
  /** Callback selezione ramo cartella. */
  readonly onSelectPath: (path: string | null) => void;
  /** Callback creazione cartella radice o sottocartella. */
  readonly onCreateSubfolder: (parentPath: string | null, label: string) => Promise<void> | void;
}

/**
 * Navigatore ad albero gerarchico multi-livello per i Preferiti del Club.
 */
export const LtreeFolderTreeView: React.FC<LtreeFolderTreeViewProps> = ({
  nodes,
  selectedPath,
  canCreateFolders,
  onSelectPath,
  onCreateSubfolder,
}) => {
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [labelDraft, setLabelDraft] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleCloseModal = useCallback((): void => {
    setIsModalOpen(false);
    setLabelDraft('');
    setErrorMessage(null);
  }, []);

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen: isModalOpen,
    onClose: handleCloseModal,
    initialFocusRef: inputRef,
  });

  const handleSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const cleaned = labelDraft.trim();
      if (!cleaned) {
        setErrorMessage('Inserisci un nome valido per la cartella.');
        return;
      }
      setIsSubmitting(true);
      setErrorMessage(null);
      try {
        await onCreateSubfolder(selectedPath, cleaned);
        handleCloseModal();
      } catch (error: unknown) {
        setErrorMessage(
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : 'Impossibile creare la cartella.'
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [handleCloseModal, labelDraft, onCreateSubfolder, selectedPath]
  );

  const selectedNode = selectedPath
    ? nodes.find((n) => n.path === selectedPath) ?? null
    : null;

  return (
    <aside
      aria-label="Albero delle cartelle del club"
      style={{
        background: '#111827',
        border: '1px solid #1f293d',
        borderRadius: '0.75rem',
        padding: '0.9rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: '#f1f5f9' }}>
          Cartelle
        </h3>
        {canCreateFolders && (
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.35rem 0.75rem',
              borderRadius: '0.45rem',
              border: '1px solid rgba(99, 102, 241, 0.5)',
              background: 'rgba(99, 102, 241, 0.16)',
              color: '#e0e7ff',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            {selectedPath ? 'Nuova sottocartella' : 'Nuova cartella'}
          </button>
        )}
      </div>

      <button
        type="button"
        aria-pressed={selectedPath === null}
        onClick={() => onSelectPath(null)}
        style={{
          minHeight: `${MIN_TOUCH_TARGET_PX}px`,
          width: '100%',
          textAlign: 'left',
          padding: '0.4rem 0.75rem',
          borderRadius: '0.45rem',
          border:
            selectedPath === null
              ? '1px solid rgba(56, 189, 248, 0.6)'
              : '1px solid transparent',
          background:
            selectedPath === null ? 'rgba(56, 189, 248, 0.16)' : 'rgba(15, 23, 42, 0.55)',
          color: selectedPath === null ? '#e0f2fe' : '#cbd5e1',
          fontSize: '0.8rem',
          fontWeight: 600,
          cursor: 'pointer',
          boxSizing: 'border-box',
        }}
      >
        Tutte le cartelle
      </button>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
        {nodes.map((node) => {
          const depth = Math.max(0, node.path.split('.').length - 1);
          const isSelected = selectedPath === node.path;
          const isClinical = node.sensitivityClass === SENSITIVITY_CLINICAL;
          return (
            <button
              key={node.nodeId}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectPath(node.path)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                width: '100%',
                textAlign: 'left',
                padding: `0.35rem 0.7rem 0.35rem ${0.75 * 16 + depth * INDENT_STEP_PX}px`,
                borderRadius: '0.45rem',
                border: isSelected
                  ? '1px solid rgba(56, 189, 248, 0.6)'
                  : '1px solid transparent',
                background: isSelected
                  ? 'rgba(56, 189, 248, 0.16)'
                  : 'transparent',
                color: isSelected ? '#e0f2fe' : '#cbd5e1',
                fontSize: '0.8rem',
                fontWeight: isSelected ? 700 : 500,
                cursor: 'pointer',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.4rem',
                boxSizing: 'border-box',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {node.label}
                {isClinical ? ' (Sanitaria)' : ''}
              </span>
              <span style={{ fontSize: '0.72rem', color: '#94a3b8', flexShrink: 0 }}>
                {node.itemCount}
              </span>
            </button>
          );
        })}
      </div>

      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(8, 12, 22, 0.84)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            zIndex: MODAL_Z_INDEX,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            boxSizing: 'border-box',
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) handleCloseModal();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            tabIndex={-1}
            style={{
              background: '#111827',
              border: '1px solid #334155',
              borderRadius: '0.75rem',
              width: '100%',
              maxWidth: '420px',
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              boxSizing: 'border-box',
            }}
          >
            <div>
              <h4 id={titleId} style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f8fafc' }}>
                {selectedNode ? `Nuova sottocartella in "${selectedNode.label}"` : 'Crea cartella'}
              </h4>
              <p id={descriptionId} style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                Organizzazione gerarchica multi-livello per stagione, reparto o obiettivo operativo.
              </p>
            </div>

            <form
              onSubmit={(event) => {
                void handleSubmit(event);
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
                <span>Nome cartella</span>
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={MAX_LTREE_LABEL_LENGTH}
                  value={labelDraft}
                  onChange={(e) => setLabelDraft(e.target.value)}
                  placeholder="Es. Analisi avversari"
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #334155',
                    background: '#080c16',
                    color: '#f1f5f9',
                    fontSize: '0.86rem',
                    boxSizing: 'border-box',
                  }}
                />
              </label>

              {errorMessage && (
                <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
                  {errorMessage}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.9rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #334155',
                    background: 'transparent',
                    color: '#cbd5e1',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 1rem',
                    borderRadius: '0.5rem',
                    border: '1px solid rgba(99, 102, 241, 0.6)',
                    background: 'rgba(99, 102, 241, 0.25)',
                    color: '#e0e7ff',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: isSubmitting ? 'wait' : 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  {isSubmitting ? 'Creazione...' : 'Salva cartella'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
};
