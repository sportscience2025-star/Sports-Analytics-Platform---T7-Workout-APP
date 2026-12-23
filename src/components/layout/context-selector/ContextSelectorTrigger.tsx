/**
 * src/components/layout/context-selector/ContextSelectorTrigger.tsx
 * Scopo: Pulsante trigger permanente del selettore globale di contesto Atleta/Squadra,
 *        con indicatore cromatico di disponibilita, badge blocco piano Base e chevron SVG.
 * Usato da: src/components/layout/ContextSelectorDropdown.tsx.
 * Dipende da: React, src/types/index.ts, navigation-config.tsx (LockNavIcon),
 *             context-selector-utils.ts.
 */

import React from 'react';
import type { Athlete, Team } from '../../../types';
import { LockNavIcon } from '../navigation-config';
import {
  BORDER_RADIUS_PILL_PX,
  BORDER_RADIUS_TRIGGER_PX,
  CHEVRON_ICON_SIZE_PX,
  SINGLE_ATHLETE_LOCK_TOOLTIP,
  STATUS_DOT_SIZE_PX,
  TRANSITION_DURATION_MS,
  TRIGGER_BG_CLOSED,
  TRIGGER_BG_OPEN,
  TRIGGER_BLUR_PX,
  TRIGGER_MIN_HEIGHT_PX,
} from './context-selector-utils';

export interface ContextSelectorTriggerProps {
  readonly triggerRef: React.RefObject<HTMLButtonElement>;
  readonly popoverId: string;
  readonly isSingleAthleteLocked: boolean;
  readonly isPopoverVisible: boolean;
  readonly isTeamMode: boolean;
  readonly selectedTeam: Team | null;
  readonly selectedAthlete: Athlete | null;
  readonly currentStatusColor: string;
  readonly focusStyle: React.CSSProperties;
  readonly onClick: () => void;
  readonly onFocus: (event: React.FocusEvent<HTMLButtonElement>) => void;
  readonly onBlur: () => void;
}

/**
 * Trigger accessibile del popover selettore globale di contesto Atleta/Squadra.
 *
 * @param props - Stato del contesto attivo, lock singolo atleta e handler di interazione
 * @returns Pulsante HTML conforme WAI-ARIA con area tattile >= 44px
 */
export const ContextSelectorTrigger: React.FC<ContextSelectorTriggerProps> = ({
  triggerRef,
  popoverId,
  isSingleAthleteLocked,
  isPopoverVisible,
  isTeamMode,
  selectedTeam,
  selectedAthlete,
  currentStatusColor,
  focusStyle,
  onClick,
  onFocus,
  onBlur,
}) => {
  const fullLabel =
    isTeamMode && !isSingleAthleteLocked
      ? selectedTeam?.name || 'Tutte le Squadre'
      : selectedAthlete
      ? `${selectedAthlete.name} ${selectedAthlete.surname}`
      : 'Seleziona Atleta';

  return (
    <button
      ref={triggerRef}
      type="button"
      onClick={onClick}
      onFocus={onFocus}
      onBlur={onBlur}
      aria-haspopup={isSingleAthleteLocked ? undefined : 'dialog'}
      aria-expanded={isSingleAthleteLocked ? undefined : isPopoverVisible}
      aria-controls={isPopoverVisible ? popoverId : undefined}
      aria-disabled={isSingleAthleteLocked ? 'true' : undefined}
      title={
        isSingleAthleteLocked
          ? `${fullLabel} — ${SINGLE_ATHLETE_LOCK_TOOLTIP}`
          : fullLabel
      }
      aria-label={
        isSingleAthleteLocked
          ? 'Profilo atleta singolo nel Piano Base'
          : 'Selettore globale contesto atleta o squadra'
      }
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.6rem',
        minHeight: `${TRIGGER_MIN_HEIGHT_PX}px`,
        maxWidth: '100%',
        padding: '0.45rem 0.85rem',
        backgroundColor: isPopoverVisible ? TRIGGER_BG_OPEN : TRIGGER_BG_CLOSED,
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: `${BORDER_RADIUS_TRIGGER_PX}px`,
        color: '#f8fafc',
        cursor: isSingleAthleteLocked ? 'default' : 'pointer',
        opacity: isSingleAthleteLocked ? 0.92 : 1,
        backdropFilter: `blur(${TRIGGER_BLUR_PX}px)`,
        WebkitBackdropFilter: `blur(${TRIGGER_BLUR_PX}px)`,
        transition: `all ${TRANSITION_DURATION_MS}ms ease-in-out`,
        ...focusStyle,
      }}
    >
      {/* Indicatore visivo disponibilita sportiva */}
      <span
        style={{
          width: `${STATUS_DOT_SIZE_PX}px`,
          height: `${STATUS_DOT_SIZE_PX}px`,
          flexShrink: 0,
          borderRadius: '50%',
          backgroundColor: isTeamMode ? '#38bdf8' : currentStatusColor,
          boxShadow: `0 0 8px ${isTeamMode ? '#38bdf8' : currentStatusColor}`,
        }}
      />

      {/* Etichetta contesto attivo */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          textAlign: 'left',
          minWidth: 0,
        }}
      >
        <span
          style={{
            fontSize: '0.70rem',
            textTransform: 'uppercase',
            color: '#94a3b8',
            letterSpacing: '0.05em',
          }}
        >
          {isSingleAthleteLocked
            ? 'Profilo Personale'
            : isTeamMode
            ? 'Squadra Attiva'
            : 'Atleta Attivo'}
        </span>
        <span
          style={{
            fontSize: '0.875rem',
            fontWeight: 600,
            color: '#f1f5f9',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '180px',
          }}
        >
          {fullLabel}
        </span>
      </div>

      {/* Badge Blocco Tier 1 oppure Icona Chevron SVG */}
      {isSingleAthleteLocked ? (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
            marginLeft: '0.2rem',
            padding: '0.15rem 0.45rem',
            borderRadius: `${BORDER_RADIUS_PILL_PX}px`,
            backgroundColor: 'rgba(148, 163, 184, 0.14)',
            border: '1px solid rgba(148, 163, 184, 0.28)',
            color: '#cbd5e1',
            fontSize: '0.65rem',
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          <LockNavIcon />
          <span>Solo Atleta</span>
        </span>
      ) : (
        <svg
          width={CHEVRON_ICON_SIZE_PX}
          height={CHEVRON_ICON_SIZE_PX}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{
            marginLeft: '0.25rem',
            flexShrink: 0,
            transform: isPopoverVisible ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: `transform ${TRANSITION_DURATION_MS}ms ease`,
          }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      )}
    </button>
  );
};
