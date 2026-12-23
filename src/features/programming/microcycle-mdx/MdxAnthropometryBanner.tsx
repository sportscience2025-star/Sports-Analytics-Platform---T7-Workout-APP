/**
 * src/features/programming/microcycle-mdx/MdxAnthropometryBanner.tsx
 * Scopo: Riepilogo antropometria e telemetria dell'atleta attivo con link rapidi a #analisi, #roster e #readiness.
 * Usato da: TeamMicrocycleMDXView.tsx.
 * Dipende da: React, ../../../types/athlete, ui-state-utils, ./mdxConstants.
 */

import React from 'react';
import type { Athlete } from '../../../types/athlete';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../../components/common/ui-state-utils';
import {
  HASH_ANALYSIS,
  HASH_ROSTER,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  formatSafeMetric,
} from './mdxConstants';

export interface MdxAnthropometryBannerProps {
  /** Nome visualizzato in sicurezza per l'atleta attivo. */
  readonly activeAthleteSafeName: string;
  /** Profilo atleta selezionato (se presente). */
  readonly selectedAthlete: Athlete | null | undefined;
  /** Descrizione leggibile del ruolo tattico o doppio ruolo. */
  readonly dualRoleText: string;
  /** ID del controllo attualmente focalizzato da tastiera. */
  readonly focusedId: string | null;
  /** Handler focus tastiera. */
  readonly onControlFocus: (id: string, event: React.FocusEvent<HTMLElement>) => void;
  /** Handler blur tastiera. */
  readonly onControlBlur: () => void;
}

/**
 * Mostra la fascia compatta di antropometria e telemetria con collegamenti ai moduli correlati.
 *
 * @param props - Atleta attivo, ruolo formattato e handler focus
 * @returns Sezione JSX informativa con link di navigazione
 */
export const MdxAnthropometryBanner: React.FC<MdxAnthropometryBannerProps> = ({
  activeAthleteSafeName,
  selectedAthlete,
  dualRoleText,
  focusedId,
  onControlFocus,
  onControlBlur,
}) => {
  return (
    <section
      aria-label="Antropometria e Telemetria Atleta"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        padding: '0.85rem',
        borderRadius: '14px',
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Antropometria & Telemetria — {activeAthleteSafeName}
          </h3>
          <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            Ruolo: {dualRoleText} | Altezza: {formatSafeMetric(selectedAthlete?.heightCm, 'cm')} | Massa: {formatSafeMetric(selectedAthlete?.currentWeightKg, 'kg')}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <a
            href={HASH_ANALYSIS}
            onFocus={(e) => onControlFocus('link-analisi', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${INFO_BORDER_COLOR}`,
              backgroundColor: INFO_SURFACE_BG,
              color: ACCENT_CYAN,
              fontSize: '0.8rem',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              boxSizing: 'border-box',
              ...getCommonFocusStyle(focusedId === 'link-analisi'),
            }}
          >
            Data Analysis
          </a>

          <a
            href={HASH_ROSTER}
            onFocus={(e) => onControlFocus('link-roster', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              boxSizing: 'border-box',
              ...getCommonFocusStyle(focusedId === 'link-roster'),
            }}
          >
            Roster & EMR (#roster)
          </a>

          <a
            href="#readiness"
            onFocus={(e) => onControlFocus('link-readiness', e)}
            onBlur={onControlBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${INFO_BORDER_COLOR}`,
              backgroundColor: INFO_SURFACE_BG,
              color: ACCENT_CYAN,
              fontSize: '0.8rem',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              boxSizing: 'border-box',
              ...getCommonFocusStyle(focusedId === 'link-readiness'),
            }}
          >
            Readiness &amp; Rischio Infortuni
          </a>
        </div>
      </div>
    </section>
  );
};
