/**
 * src/components/layout/context-selector/TeamOptionListbox.tsx
 * Scopo: Renderizza le opzioni squadra all'interno del listbox WAI-ARIA del selettore globale,
 *        con nome, codice club e conteggio atleti in rosa.
 * Usato da: src/components/layout/ContextSelectorDropdown.tsx.
 * Dipende da: React, src/types/index.ts, context-selector-utils.ts.
 */

import React from 'react';
import type { Team } from '../../../types';
import {
  ITEM_ACTIVE_BG,
  ITEM_SELECTED_BG,
  ITEM_TRANSITION_MS,
  SELECTED_BORDER_WIDTH_PX,
} from './context-selector-utils';

export interface TeamOptionListboxProps {
  readonly baseId: string;
  readonly teams: readonly Team[];
  readonly isTeamMode: boolean;
  readonly selectedTeam: Team | null;
  readonly activeIndex: number;
  readonly getFocusStyle: (elementId: string) => React.CSSProperties;
  readonly onSelectTeam: (teamId: string) => void;
  readonly onOptionFocus: (elementId: string, event: React.FocusEvent<HTMLButtonElement>) => void;
  readonly onOptionBlur: (elementId: string) => void;
}

/**
 * Elenco delle opzioni `role="option"` per la scheda Squadre del selettore di contesto.
 *
 * @param props - Squadre filtrate, stato attivo/selezionato e callback di selezione
 * @returns Voci squadra oppure stato vuoto esplicativo
 */
export const TeamOptionListbox: React.FC<TeamOptionListboxProps> = ({
  baseId,
  teams,
  isTeamMode,
  selectedTeam,
  activeIndex,
  getFocusStyle,
  onSelectTeam,
  onOptionFocus,
  onOptionBlur,
}) => {
  if (teams.length === 0) {
    return (
      <div style={{ padding: '1rem', textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>
        Nessuna squadra trovata
      </div>
    );
  }

  return (
    <>
      {teams.map((team, index) => {
        const isSelected = isTeamMode && selectedTeam?.id === team.id;
        const isKeyboardActive = activeIndex === index;
        const optionId = `${baseId}-option-teams-${index}`;

        return (
          <button
            key={team.id}
            id={optionId}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => onSelectTeam(team.id)}
            onFocus={(e) => onOptionFocus(optionId, e)}
            onBlur={() => onOptionBlur(optionId)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              padding: '0.6rem 0.75rem',
              backgroundColor: isSelected
                ? ITEM_SELECTED_BG
                : isKeyboardActive
                ? ITEM_ACTIVE_BG
                : 'transparent',
              border: 'none',
              borderLeft: isSelected
                ? `${SELECTED_BORDER_WIDTH_PX}px solid #38bdf8`
                : `${SELECTED_BORDER_WIDTH_PX}px solid transparent`,
              color: '#f1f5f9',
              textAlign: 'left',
              cursor: 'pointer',
              transition: `background-color ${ITEM_TRANSITION_MS}ms ease`,
              ...getFocusStyle(optionId),
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: isSelected ? 600 : 400 }}>
                {team.name}
              </span>
              <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                Codice: {team.clubCode}
              </span>
            </div>
            <span style={{ fontSize: '0.75rem', color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
              {team.rosterAthleteIds.length} atleti
            </span>
          </button>
        );
      })}
    </>
  );
};
