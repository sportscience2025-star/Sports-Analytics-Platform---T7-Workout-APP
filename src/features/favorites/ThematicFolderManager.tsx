/**
 * src/features/favorites/ThematicFolderManager.tsx
 * Gestore delle cartelle tematiche personali a singolo livello (Piano Pro).
 * Utilizza `useModalDialog` per la creazione accessibile (WAI-ARIA Dialog, focus trap, Escape).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useCallback, useRef } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  MAX_FOLDER_NAME_LENGTH,
  type ProFavoriteFolder,
} from '../../services/api/pro-favorites-client';

const MIN_TOUCH_TARGET_PX = 44;
const MODAL_Z_INDEX = 9998;

export interface ThematicFolderManagerProps {
  /** Elenco delle cartelle tematiche personali a singolo livello. */
  readonly folders: readonly ProFavoriteFolder[];
  /** Cartella selezionata (`null` = tutte, `'unfiled'` = senza cartella). */
  readonly selectedFolderId: string | null | 'unfiled';
  /** Mappa del numero di puntatori per `folderId` (e chiave `'unfiled'`). */
  readonly pointerCountsByFolder: Readonly<Record<string, number>>;
  /** Totale generale dei puntatori Pro. */
  readonly totalPointersCount: number;
  /** Callback cambio filtro cartella. */
  readonly onSelectFolder: (folderId: string | null | 'unfiled') => void;
  /** Callback creazione nuova cartella a singolo livello. */
  readonly onCreateFolder: (name: string) => Promise<void> | void;
  /** Callback eliminazione cartella (sposta i puntatori in "Senza cartella"). */
  readonly onDeleteFolder: (folderId: string) => Promise<void> | void;
}

/**
 * Barra orizzontale e modale accessibile per organizzare i preferiti Pro in cartelle tematiche.
 */
export const ThematicFolderManager: React.FC<ThematicFolderManagerProps> = ({
  folders,
  selectedFolderId,
  pointerCountsByFolder,
  totalPointersCount,
  onSelectFolder,
  onCreateFolder,
  onDeleteFolder,
}) => {
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [folderName, setFolderName] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleCloseModal = useCallback((): void => {
    setIsModalOpen(false);
    setFolderName('');
    setErrorMessage(null);
  }, []);

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen: isModalOpen,
    onClose: handleCloseModal,
    initialFocusRef: inputRef,
  });

  const handleCreateSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      const cleaned = folderName.trim();
      if (!cleaned) {
        setErrorMessage('Inserisci un nome valido per la cartella.');
        return;
      }
      if (cleaned.length > MAX_FOLDER_NAME_LENGTH) {
        setErrorMessage(`Il nome non può superare ${MAX_FOLDER_NAME_LENGTH} caratteri.`);
        return;
      }

      setIsSubmitting(true);
      setErrorMessage(null);
      try {
        await onCreateFolder(cleaned);
        handleCloseModal();
      } catch (error: unknown) {
        setErrorMessage(
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : 'Impossibile creare la cartella in questo momento.'
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [folderName, handleCloseModal, onCreateFolder]
  );

  const chipStyle = (active: boolean): React.CSSProperties => ({
    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
    padding: '0.4rem 0.9rem',
    borderRadius: '0.5rem',
    border: active ? '1px solid rgba(56, 189, 248, 0.65)' : '1px solid rgba(148, 163, 184, 0.3)',
    background: active ? 'rgba(56, 189, 248, 0.18)' : 'rgba(15, 23, 42, 0.72)',
    color: active ? '#e0f2fe' : '#cbd5e1',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.45rem',
    boxSizing: 'border-box',
  });

  return (
    <section
      aria-label="Cartelle tematiche personali"
      style={{
        background: 'var(--bg-surface, #111827)',
        border: '1px solid var(--border, #1f293d)',
        borderRadius: '0.75rem',
        padding: '0.9rem 1rem',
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
          gap: '0.6rem',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#f1f5f9' }}>
            Cartelle tematiche
          </h3>
          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            Organizzazione personale a singolo livello
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.45rem 0.95rem',
            borderRadius: '0.5rem',
            border: '1px solid rgba(99, 102, 241, 0.55)',
            background: 'rgba(99, 102, 241, 0.18)',
            color: '#e0e7ff',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: 'pointer',
            boxSizing: 'border-box',
          }}
        >
          Nuova cartella
        </button>
      </div>

      <div role="group" aria-label="Seleziona cartella tematica" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <button
          type="button"
          aria-pressed={selectedFolderId === null}
          onClick={() => onSelectFolder(null)}
          style={chipStyle(selectedFolderId === null)}
        >
          <span>Tutte</span>
          <span style={{ opacity: 0.78 }}>({totalPointersCount})</span>
        </button>

        <button
          type="button"
          aria-pressed={selectedFolderId === 'unfiled'}
          onClick={() => onSelectFolder('unfiled')}
          style={chipStyle(selectedFolderId === 'unfiled')}
        >
          <span>Senza cartella</span>
          <span style={{ opacity: 0.78 }}>({pointerCountsByFolder.unfiled ?? 0})</span>
        </button>

        {folders.map((folder) => {
          const active = selectedFolderId === folder.folderId;
          const count = pointerCountsByFolder[folder.folderId] ?? 0;
          return (
            <div key={folder.folderId} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelectFolder(folder.folderId)}
                style={chipStyle(active)}
              >
                <span>{folder.name}</span>
                <span style={{ opacity: 0.78 }}>({count})</span>
              </button>
              <button
                type="button"
                aria-label={`Elimina cartella ${folder.name}`}
                title={`Elimina cartella "${folder.name}" (i contenuti restano in Senza cartella)`}
                onClick={() => {
                  void onDeleteFolder(folder.folderId);
                }}
                style={{
                  minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  background: 'transparent',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxSizing: 'border-box',
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>

      {/* Modale creazione cartella (WAI-ARIA Dialog) */}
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
              gap: '0.9rem',
              boxSizing: 'border-box',
            }}
          >
            <div>
              <h4 id={titleId} style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f8fafc' }}>
                Crea cartella tematica
              </h4>
              <p id={descriptionId} style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                Cartella personale a singolo livello per raggruppare esercizi, modelli di programma e fonti scientifiche.
              </p>
            </div>

            <form onSubmit={(e) => { void handleCreateSubmit(e); }} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
                <span>Nome cartella</span>
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={MAX_FOLDER_NAME_LENGTH}
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="Es. Protocolli Ipertrofia"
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

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.95rem',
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
                    padding: '0.45rem 1.05rem',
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
                  {isSubmitting ? 'Creazione...' : 'Crea cartella'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
