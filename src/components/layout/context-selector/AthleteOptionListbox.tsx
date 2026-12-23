/**
 * src/components/layout/context-selector/AthleteOptionListbox.tsx
 * Scopo: Renderizza le opzioni atleta all'interno del listbox WAI-ARIA del selettore globale,
 *        includendo badge codice club cross-team, sottotitolo localizzato e stato disponibilita.
 * Usato da: src/components/layout/ContextSelectorDropdown.tsx.
 * Dipende da: React, src/types/index.ts, context-selector-utils.ts.
 */

import React from 'react';
import type { Athlete, Team } from '../../../types';
import {
  AVAILABILITY_COLORS,
  AVAILABILITY_LABELS,
  BORDER_RADIUS_PILL_PX,
  CROSS_TEAM_BADGE_BG,
  ITEM_ACTIVE_BG,
  ITEM_SELECTED_BG,
  ITEM_TRANSITION_MS,
  OPTION_DOT_SIZE_PX,
  SELECTED_BORDER_WIDTH_PX,
  formatAthleteSubtitle,
} from './context-selector-utils';

export interface AthleteOptionListboxProps {
  readonly baseId: string;
  readonly athletes: readonly Athlete[];
  readonly isAthleteMode: boolean;
  readonly selectedAthlete: Athlete | null;
  readonly selectedTeam: Team | null;
  readonly teamsCount: number;
  readonly teamByIdMap: ReadonlyMap<string, Team>;
  readonly activeIndex: number;
  readonly getFocusStyle: (elementId: string) => React.CSSProperties;
  readonly onSelectAthlete: (athleteId: string) => void;
  readonly onOptionFocus: (elementId: string, event: React.FocusEvent<HTMLButtonElement>) => void;
  readonly onOptionBlur: (elementId: string) => void;
}

/**
 * Elenco delle opzioni `role="option"` per la scheda Atleti del selettore di contesto.
 *
 * @param props - Atleti filtrati, stato attivo/selezionato, mappa club e callback di selezione
 * @returns Voci atleta oppure stato vuoto esplicativo
 */
export const AthleteOptionListbox: React.FC<AthleteOptionListboxProps> = ({
  baseId,
  athletes,
  isAthleteMode,
  selectedAthlete,
  selectedTeam,
  teamsCount,
  teamByIdMap,
  activeIndex,
  getFocusStyle,
  onSelectAthlete,
  onOptionFocus,
  onOptionBlur,
}) => {
  if (athletes.length === 0) {
    return (
      <div style={{ padding: '1rem', textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>
        Nessun atleta trovato
      </div>
    );
  }

  return (
    <>
      {athletes.map((ath, index) => {
        const isSelected = isAthleteMode && selectedAthlete?.id === ath.id;
        const isKeyboardActive = activeIndex === index;
        const statusColor = AVAILABILITY_COLORS[ath.availabilityStatus];
        const statusLabel = AVAILABILITY_LABELS[ath.availabilityStatus];
        const athleteTeam = ath.teamId ? teamByIdMap.get(ath.teamId) : undefined;
        const isCrossTeam = Boolean(athleteTeam && athleteTeam.id !== selectedTeam?.id);
        const optionId = `${baseId}-option-athletes-${index}`;

        return (
          <button
            key={ath.id}
            id={optionId}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => onSelectAthlete(ath.id)}
            onFocus={(e) => onOptionFocus(optionId, e)}
            onBlur={() => onOptionBlur(optionId)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              width: '100%',
              padding: '0.5rem 0.75rem',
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
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: isSelected ? 600 : 400 }}>
                  {ath.name} {ath.surname}
                </span>
                {athleteTeam && (isCrossTeam || teamsCount > 1) && (
                  <span
                    style={{
                      fontSize: '0.62rem',
                      fontWeight: 600,
                      padding: '0.1rem 0.35rem',
                      borderRadius: `${BORDER_RADIUS_PILL_PX}px`,
                      backgroundColor: CROSS_TEAM_BADGE_BG,
                      color: '#cbd5e1',
                    }}
                  >
                    {athleteTeam.clubCode}
                  </span>
                )}
              </div>
              <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                {formatAthleteSubtitle(ath)}
              </span>
            </div>

            {/* Pillola stato disponibilita */}
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                flexShrink: 0,
                fontSize: '0.68rem',
                padding: '0.15rem 0.45rem',
                borderRadius: `${BORDER_RADIUS_PILL_PX}px`,
                backgroundColor: `${statusColor}22`,
                color: statusColor,
                border: `1px solid ${statusColor}44`,
              }}
            >
              <span
                style={{
                  width: `${OPTION_DOT_SIZE_PX}px`,
                  height: `${OPTION_DOT_SIZE_PX}px`,
                  borderRadius: '50%',
                  backgroundColor: statusColor,
                }}
              />
              {statusLabel}
            </span>
          </button>
        );
      })}
    </>
  );
};
