/**
 * src/features/programming/prebuilt/PrebuiltProgramCard.tsx
 * Scopo: Card della singola scheda pre-confezionata con anteprima esercizi, spiegazione statica e pulsanti avvio/PDF.
 * Usato da: PrebuiltProgramsCatalog.tsx.
 * Dipende da: React, ../../../utils/number-format, ui-state-utils, ./prebuiltTypes.
 */

import React from 'react';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../../components/common/ui-state-utils';
import { formatNumericValue, NARROW_NO_BREAK_SPACE } from '../../../utils/number-format';
import { BookmarkToggleBtn } from '../../favorites/BookmarkToggleBtn';
import type { PrebuiltProgramPreset } from './prebuiltTypes';

export interface PrebuiltProgramCardProps {
  /** Scheda pre-confezionata da visualizzare. */
  readonly program: PrebuiltProgramPreset;
  /** True se il PDF di questa scheda è in fase di generazione. */
  readonly isExporting: boolean;
  /** ID del controllo attualmente focalizzato da tastiera. */
  readonly focusedId: string | null;
  /** True se la scheda è salvata nei preferiti lineari. */
  readonly isFavorite?: boolean;
  /** Callback opzionale per salvare/rimuovere la scheda nei preferiti. */
  readonly onToggleFavorite?: (programId: string) => void;
  /** Callback avvio sessione nel Workout Player. */
  readonly onStart: (program: PrebuiltProgramPreset) => void;
  /** Callback esportazione PDF statico Read-Only. */
  readonly onExportPdf: (program: PrebuiltProgramPreset) => void;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Renderizza la card di una scheda pre-confezionata offline con razionale statico e azioni principali.
 *
 * @param props - Preset scheda, stato export e callback utente
 * @returns Elemento `<article>` JSX
 */
export const PrebuiltProgramCard: React.FC<PrebuiltProgramCardProps> = ({
  program,
  isExporting,
  focusedId,
  isFavorite = false,
  onToggleFavorite,
  onStart,
  onExportPdf,
  onControlFocus,
  onControlBlur,
}) => {
  const safeTitle = sanitizeDisplayText(program.title, 'Scheda Standard T7');

  return (
    <article
      style={{
        padding: '1.15rem',
        borderRadius: '12px',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '0.85rem',
        boxSizing: 'border-box',
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              color: ACCENT_CYAN,
            }}
          >
            {program.category} • {program.levelLabel}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <span
              style={{
                fontSize: '0.74rem',
                color: TEXT_SECONDARY_CONTRAST,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {program.frequencyPerWeek}x/sett •{' '}
              {formatNumericValue(program.estimatedDurationMin, 0)}
              {NARROW_NO_BREAK_SPACE}min
            </span>
            {onToggleFavorite && (
              <BookmarkToggleBtn
                isSaved={isFavorite}
                itemLabel={safeTitle}
                itemType="program"
                compact
                onToggle={() => onToggleFavorite(program.id)}
              />
            )}
          </div>
        </div>

        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: TEXT_PRIMARY_CONTRAST }}>
          {safeTitle}
        </h3>

        <p style={{ margin: 0, fontSize: '0.83rem', color: TEXT_SECONDARY_CONTRAST }}>
          {program.summary}
        </p>

        <div
          style={{
            padding: '0.65rem 0.8rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_SUBTLE_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            fontSize: '0.78rem',
            color: TEXT_PRIMARY_CONTRAST,
            lineHeight: 1.45,
          }}
        >
          <strong style={{ color: ACCENT_CYAN, display: 'block', marginBottom: '0.2rem' }}>
            Spiegazione Didattica Statica (Offline)
          </strong>
          {program.staticRationale}
        </div>

        <ul
          style={{
            margin: 0,
            paddingLeft: '1.1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.25rem',
            fontSize: '0.8rem',
            color: TEXT_SECONDARY_CONTRAST,
          }}
        >
          {program.exercises.map((ex) => (
            <li key={`${program.id}-${ex.exerciseId}`}>
              <strong style={{ color: TEXT_PRIMARY_CONTRAST }}>{ex.exerciseName}</strong> —{' '}
              {ex.sets} x {ex.repsOrDuration} (rec. {ex.restSec}
              {NARROW_NO_BREAK_SPACE}s)
            </li>
          ))}
        </ul>
      </div>

      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => onStart(program)}
          onFocus={(e) => onControlFocus(`start-${program.id}`, e)}
          onBlur={onControlBlur}
          style={{
            flex: 1,
            minWidth: '140px',
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.55rem 0.9rem',
            borderRadius: '10px',
            border: '1px solid rgba(94, 106, 210, 0.7)',
            backgroundColor: ACCENT_INDIGO,
            color: '#FFFFFF',
            fontSize: '0.84rem',
            fontWeight: 700,
            cursor: 'pointer',
            ...getCommonFocusStyle(focusedId === `start-${program.id}`),
          }}
        >
          Avvia Sessione
        </button>

        <button
          type="button"
          disabled={isExporting}
          onClick={() => onExportPdf(program)}
          onFocus={(e) => onControlFocus(`pdf-${program.id}`, e)}
          onBlur={onControlBlur}
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0.55rem 0.9rem',
            borderRadius: '10px',
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor: SURFACE_SUBTLE_BG,
            color: TEXT_PRIMARY_CONTRAST,
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: isExporting ? 'wait' : 'pointer',
            ...getCommonFocusStyle(focusedId === `pdf-${program.id}`),
          }}
        >
          {isExporting ? 'Generazione...' : 'PDF Read-Only'}
        </button>
      </div>
    </article>
  );
};
