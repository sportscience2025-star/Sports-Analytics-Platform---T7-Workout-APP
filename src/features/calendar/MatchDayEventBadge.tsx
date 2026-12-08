/**
 * src/features/calendar/MatchDayEventBadge.tsx
 * Badge categorizzato per il modulo Calendario & Pianificazione Stagionale (TASK-016):
 * distingue visivamente Partite Ufficiali (Match), Allenamenti (MD-4, MD-3, MD-1),
 * Finestre Test Atletici (PVT/VBT/Lattato) e Scarico/Riposo (MD+1, MD+2).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React from 'react';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  SURFACE_BORDER_SUBTLE,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
} from '../../components/common/ui-state-utils';

export type CalendarEventCategory = 'match' | 'training' | 'test' | 'recovery';

export type MatchDayCode =
  | 'MD'
  | 'MD-4'
  | 'MD-3'
  | 'MD-2'
  | 'MD-1'
  | 'MD+1'
  | 'MD+2'
  | 'CUSTOM';

export interface CalendarCategoryVisualMeta {
  readonly label: string;
  readonly textColor: string;
  readonly bgColor: string;
  readonly borderColor: string;
}

export const CALENDAR_CATEGORY_META: Readonly<
  Record<CalendarEventCategory, CalendarCategoryVisualMeta>
> = Object.freeze({
  match: Object.freeze({
    label: 'Match Ufficiale',
    textColor: ERROR_TEXT_SAFE,
    bgColor: ERROR_SURFACE_BG,
    borderColor: ERROR_BORDER_COLOR,
  }),
  training: Object.freeze({
    label: 'Allenamento',
    textColor: TEXT_PRIMARY_CONTRAST,
    bgColor: 'rgba(94, 106, 210, 0.22)',
    borderColor: ACCENT_INDIGO,
  }),
  test: Object.freeze({
    label: 'Test PVT / VBT',
    textColor: ACCENT_CYAN,
    bgColor: 'rgba(56, 189, 248, 0.14)',
    borderColor: 'rgba(56, 189, 248, 0.42)',
  }),
  recovery: Object.freeze({
    label: 'Scarico / Riposo',
    textColor: WARNING_TEXT_SAFE,
    bgColor: WARNING_SURFACE_BG,
    borderColor: WARNING_BORDER_COLOR,
  }),
});

export const MATCH_DAY_CODES: readonly MatchDayCode[] = Object.freeze([
  'MD',
  'MD-4',
  'MD-3',
  'MD-2',
  'MD-1',
  'MD+1',
  'MD+2',
  'CUSTOM',
]);

export interface MatchDayEventBadgeProps {
  readonly category: CalendarEventCategory;
  readonly matchDayCode?: MatchDayCode | string;
}

/**
 * Pillola categorizzata Dark Cockpit per eventi di calendario stagionale e Match Day.
 */
export const MatchDayEventBadge: React.FC<MatchDayEventBadgeProps> = ({
  category,
  matchDayCode,
}) => {
  const meta = CALENDAR_CATEGORY_META[category] ?? {
    label: 'Evento',
    textColor: TEXT_PRIMARY_CONTRAST,
    bgColor: SURFACE_SUBTLE_BG,
    borderColor: SURFACE_BORDER_SUBTLE,
  };
  const tagText =
    matchDayCode && matchDayCode !== 'CUSTOM' ? `[${matchDayCode}] ` : '';

  return (
    <span
      data-calendar-category={category}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0.2rem 0.55rem',
        borderRadius: '999px',
        backgroundColor: meta.bgColor,
        border: `1px solid ${meta.borderColor}`,
        color: meta.textColor,
        fontSize: '0.72rem',
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {tagText}
      {meta.label}
    </span>
  );
};
