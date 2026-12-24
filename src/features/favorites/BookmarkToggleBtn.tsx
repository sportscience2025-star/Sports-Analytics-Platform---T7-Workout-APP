/**
 * src/features/favorites/BookmarkToggleBtn.tsx
 * Pulsante segnalibro accessibile (`44×44 px` minimo) per salvare o rimuovere
 * un esercizio 3D o una scheda pre-confezionata dalla lista lineare Preferiti.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React from 'react';

const MIN_TOUCH_TARGET_PX = 44;

export interface BookmarkToggleBtnProps {
  /** True se la risorsa è attualmente salvata nei preferiti. */
  readonly isSaved: boolean;
  /** Etichetta umana leggibile usata per `aria-label` e `title` (es. nome esercizio o scheda). */
  readonly itemLabel: string;
  /** Tipo di elemento referenziato per il testo descrittivo. */
  readonly itemType?: 'exercise' | 'program';
  /** Variante compatta solo icona. */
  readonly compact?: boolean;
  /** Handler invocato al tocco/click (esegue `stopPropagation`). */
  readonly onToggle: () => void;
}

/**
 * Pulsante segnalibro riutilizzabile con stato `aria-pressed` e icona SVG lineare.
 *
 * @param props - Stato salvataggio, etichetta accessibile e callback toggle
 * @returns Controllo `<button>` conforme a WAI-ARIA e touch target minimo `44×44 px`
 */
export const BookmarkToggleBtn: React.FC<BookmarkToggleBtnProps> = ({
  isSaved,
  itemLabel,
  itemType = 'program',
  compact = false,
  onToggle,
}) => {
  const safeLabel = itemLabel.trim() || (itemType === 'program' ? 'scheda' : 'esercizio');
  const actionLabel = isSaved
    ? `Rimuovi "${safeLabel}" dai preferiti`
    : `Salva "${safeLabel}" nei preferiti`;

  return (
    <button
      type="button"
      aria-pressed={isSaved}
      aria-label={actionLabel}
      title={actionLabel}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      style={{
        minWidth: `${MIN_TOUCH_TARGET_PX}px`,
        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
        padding: compact ? '0' : '0.45rem 0.8rem',
        borderRadius: '0.5rem',
        border: isSaved
          ? '1px solid rgba(239, 68, 68, 0.55)'
          : '1px solid rgba(148, 163, 184, 0.35)',
        background: isSaved ? 'rgba(239, 68, 68, 0.16)' : 'rgba(15, 23, 42, 0.72)',
        color: isSaved ? '#fca5a5' : '#cbd5e1',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.4rem',
        fontSize: '0.78rem',
        fontWeight: 600,
        cursor: 'pointer',
        boxSizing: 'border-box',
        flexShrink: 0,
      }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill={isSaved ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
      </svg>
      {!compact && <span>{isSaved ? 'Salvato' : 'Salva'}</span>}
    </button>
  );
};
