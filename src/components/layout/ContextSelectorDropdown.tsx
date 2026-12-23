/**
 * src/components/layout/ContextSelectorDropdown.tsx
 * Scopo: Facade del selettore permanente globale di contesto Atleta/Squadra
 *        con ricerca istantanea multi-squadra e navigazione WAI-ARIA completa.
 * Usato da: src/components/layout/index.ts, src/components/layout/GlobalHeader.tsx,
 *           tests/layout-shell.test.ts.
 * Dipende da: React, useAthleteContext, useTier, useDismissiblePopover, context-selector/.
 */

import React, { useState, useMemo, useCallback, useId } from 'react';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { useDismissiblePopover, isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import type { Team } from '../../types';
import {
  AthleteOptionListbox,
  ContextSelectorTrigger,
  TeamOptionListbox,
} from './context-selector';
import * as CS from './context-selector/context-selector-utils';

export * from './context-selector/context-selector-utils';

/**
 * Selettore permanente di contesto Atleta/Squadra con switch atomico in <= 2 click tra team diversi.
 *
 * @param props Proprieta opzionali del selettore (es. `defaultOpen` per collaudo statico)
 * @returns Componente React accessibile del selettore globale
 */
export const ContextSelectorDropdown: React.FC<CS.ContextSelectorDropdownProps> = ({
  defaultOpen = false,
  enforceSingleAthlete,
}) => {
  const { isTier1 } = useTier();
  const {
    selectedTeam,
    selectedAthlete,
    teams,
    allAthletes,
    isAthleteMode,
    isTeamMode,
    selectAthleteAndMode,
    selectTeamAndMode,
  } = useAthleteContext();

  const isSingleAthleteLocked = enforceSingleAthlete ?? isTier1;
  const hasTeams = teams.length > 0;

  const [activeTab, setActiveTab] = useState<CS.ContextSelectorTab>('athletes');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeIndex, setActiveIndex] = useState<number>(CS.UNSET_INDEX);
  const [focusedElementId, setFocusedElementId] = useState<string | null>(null);

  const effectiveTab: CS.ContextSelectorTab = hasTeams ? activeTab : 'athletes';
  const baseId = useId();
  const popoverId = `${baseId}-popover`;
  const listboxId = `${baseId}-listbox`;

  /** Ripristina ricerca e indice attivo alla chiusura del popover. */
  const handlePopoverClose = useCallback((): void => {
    setSearchQuery('');
    setActiveIndex(CS.UNSET_INDEX);
    setFocusedElementId(null);
  }, []);

  const { isOpen, toggle, close, containerRef, triggerRef } = useDismissiblePopover({
    initialOpen: defaultOpen && !isSingleAthleteLocked,
    onClose: handlePopoverClose,
  });

  const isPopoverVisible = isOpen && !isSingleAthleteLocked;

  /** Apre o chiude il popover solo se il selettore multi-atleta non e bloccato. */
  const handleTriggerClick = useCallback((): void => {
    if (!isSingleAthleteLocked) {
      toggle();
    }
  }, [isSingleAthleteLocked, toggle]);

  const teamByIdMap = useMemo(() => {
    const map = new Map<string, Team>();
    for (const team of teams) {
      map.set(team.id, team);
    }
    return map;
  }, [teams]);

  const orderedAthletes = useMemo(
    () => CS.orderAthletesByActiveTeam(allAthletes, selectedTeam),
    [allAthletes, selectedTeam]
  );

  const filteredAthletes = useMemo(
    () => CS.filterAthletesByQuery(orderedAthletes, searchQuery, teamByIdMap),
    [orderedAthletes, searchQuery, teamByIdMap]
  );

  const filteredTeams = useMemo(
    () => CS.filterTeamsByQuery(teams, searchQuery),
    [teams, searchQuery]
  );

  const currentItemCount = effectiveTab === 'athletes' ? filteredAthletes.length : filteredTeams.length;

  /** Cambia scheda azzerando query di ricerca e selezione tastiera. */
  const handleTabChange = useCallback((nextTab: CS.ContextSelectorTab): void => {
    setActiveTab(nextTab);
    setSearchQuery('');
    setActiveIndex(CS.UNSET_INDEX);
  }, []);

  /** Seleziona un atleta in un click e chiude il popover. */
  const handleSelectAthlete = useCallback(
    (athleteId: string): void => {
      selectAthleteAndMode(athleteId);
      close(true);
    },
    [selectAthleteAndMode, close]
  );

  /** Seleziona una squadra in un click e chiude il popover. */
  const handleSelectTeam = useCallback(
    (teamId: string): void => {
      selectTeamAndMode(teamId);
      close(true);
    },
    [selectTeamAndMode, close]
  );

  /** Aggiorna il testo di ricerca riposizionando il cursore tastiera sul primo risultato. */
  const handleSearchChange = useCallback((event: React.ChangeEvent<HTMLInputElement>): void => {
    const nextValue = event.target.value;
    setSearchQuery(nextValue);
    setActiveIndex(nextValue.trim().length > 0 ? 0 : CS.UNSET_INDEX);
  }, []);

  /** Gestisce la navigazione `ArrowUp`, `ArrowDown` e conferma `Enter` dentro il popover. */
  const handlePopoverKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (currentItemCount === 0) return;
      if (event.key === CS.ARROW_DOWN_KEY) {
        event.preventDefault();
        setActiveIndex((prev) => (prev < 0 ? 0 : (prev + 1) % currentItemCount));
      } else if (event.key === CS.ARROW_UP_KEY) {
        event.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? currentItemCount - 1 : prev - 1));
      } else if (event.key === CS.ENTER_KEY) {
        const targetEl = event.target instanceof HTMLElement ? event.target : null;
        if (targetEl?.getAttribute('role') === CS.ROLE_TAB || activeIndex < 0 || activeIndex >= currentItemCount) return;
        event.preventDefault();
        if (effectiveTab === 'athletes' && filteredAthletes[activeIndex]) {
          handleSelectAthlete(filteredAthletes[activeIndex].id);
        } else if (effectiveTab === 'teams' && filteredTeams[activeIndex]) {
          handleSelectTeam(filteredTeams[activeIndex].id);
        }
      }
    },
    [currentItemCount, activeIndex, effectiveTab, filteredAthletes, filteredTeams, handleSelectAthlete, handleSelectTeam]
  );

  const getFocusStyle = useCallback(
    (elementId: string): React.CSSProperties =>
      focusedElementId === elementId
        ? { outline: CS.FOCUS_RING_OUTLINE, outlineOffset: '2px', boxShadow: CS.FOCUS_RING_SHADOW }
        : {},
    [focusedElementId]
  );

  const handleControlFocus = useCallback((elementId: string, event: React.FocusEvent<HTMLElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) setFocusedElementId(elementId);
  }, []);

  const handleControlBlur = useCallback((elementId: string): void => {
    setFocusedElementId((prev) => (prev === elementId ? null : prev));
  }, []);

  const currentStatusColor = selectedAthlete
    ? CS.AVAILABILITY_COLORS[selectedAthlete.availabilityStatus]
    : CS.AVAILABILITY_COLORS.fit;

  const activeOptionId =
    activeIndex >= 0 && activeIndex < currentItemCount
      ? `${baseId}-option-${effectiveTab}-${activeIndex}`
      : undefined;

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
      <ContextSelectorTrigger
        triggerRef={triggerRef}
        popoverId={popoverId}
        isSingleAthleteLocked={isSingleAthleteLocked}
        isPopoverVisible={isPopoverVisible}
        isTeamMode={isTeamMode}
        selectedTeam={selectedTeam}
        selectedAthlete={selectedAthlete}
        currentStatusColor={currentStatusColor}
        focusStyle={getFocusStyle('trigger')}
        onClick={handleTriggerClick}
        onFocus={(e) => handleControlFocus('trigger', e)}
        onBlur={() => handleControlBlur('trigger')}
      />

      {isPopoverVisible && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Selettore contesto atleta o squadra"
          onKeyDown={handlePopoverKeyDown}
          style={{ position: 'absolute', top: `calc(100% + ${CS.POPOVER_OFFSET_PX}px)`, left: 0, width: `min(${CS.DROPDOWN_WIDTH_PX}px, calc(100vw - ${CS.POPOVER_VIEWPORT_MARGIN_PX}px))`, maxWidth: `calc(100vw - ${CS.POPOVER_VIEWPORT_MARGIN_PX}px)`, backgroundColor: CS.POPOVER_GLASS_BG, border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: `${CS.BORDER_RADIUS_POPOVER_PX}px`, boxShadow: '0 16px 36px rgba(0, 0, 0, 0.78)', zIndex: CS.Z_INDEX_DROPDOWN, overflow: 'hidden', backdropFilter: `blur(${CS.POPOVER_BLUR_PX}px)`, WebkitBackdropFilter: `blur(${CS.POPOVER_BLUR_PX}px)` }}
        >
          {hasTeams && (
            <div role="tablist" aria-label="Modalità contesto" style={{ display: 'flex', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', padding: '0.35rem', gap: '0.25rem' }}>
              {(['athletes', 'teams'] as const).map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === tabKey}
                  onClick={() => handleTabChange(tabKey)}
                  onFocus={(e) => handleControlFocus(`tab-${tabKey}`, e)}
                  onBlur={() => handleControlBlur(`tab-${tabKey}`)}
                  style={{ flex: 1, minHeight: `${CS.CONTROL_MIN_HEIGHT_PX}px`, padding: '0.4rem', fontSize: '0.75rem', fontWeight: 600, backgroundColor: effectiveTab === tabKey ? CS.TAB_ACTIVE_BG : 'transparent', color: effectiveTab === tabKey ? '#38bdf8' : '#94a3b8', border: 'none', borderRadius: `${CS.BORDER_RADIUS_ITEM_PX}px`, cursor: 'pointer', ...getFocusStyle(`tab-${tabKey}`) }}
                >
                  {tabKey === 'athletes' ? `Atleti (${allAthletes.length})` : `Squadre (${teams.length})`}
                </button>
              ))}
            </div>
          )}

          <div style={{ padding: '0.5rem 0.65rem', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <svg width={CS.SEARCH_ICON_SIZE_PX} height={CS.SEARCH_ICON_SIZE_PX} viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" aria-hidden="true" style={{ position: 'absolute', left: `${CS.SEARCH_ICON_LEFT_PX}px`, pointerEvents: 'none' }}>
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                onFocus={(e) => handleControlFocus('search-input', e)}
                onBlur={() => handleControlBlur('search-input')}
                aria-label={effectiveTab === 'athletes' ? 'Cerca atleta per nome o ruolo' : 'Cerca squadra'}
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                placeholder={effectiveTab === 'athletes' ? 'Cerca per nome o ruolo...' : 'Cerca squadra...'}
                style={{ width: '100%', minHeight: `${CS.CONTROL_MIN_HEIGHT_PX}px`, boxSizing: 'border-box', padding: '0.4rem 0.5rem 0.4rem 2rem', fontSize: '0.8rem', backgroundColor: CS.SEARCH_INPUT_BG, border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: `${CS.BORDER_RADIUS_ITEM_PX}px`, color: '#f8fafc', ...getFocusStyle('search-input') }}
              />
            </div>
          </div>

          <div id={listboxId} role="listbox" aria-label={effectiveTab === 'athletes' ? 'Elenco atleti' : 'Elenco squadre'} style={{ maxHeight: `${CS.LIST_MAX_HEIGHT_PX}px`, overflowY: 'auto', padding: '0.25rem 0' }}>
            {effectiveTab === 'athletes' ? (
              <AthleteOptionListbox
                baseId={baseId}
                athletes={filteredAthletes}
                isAthleteMode={isAthleteMode}
                selectedAthlete={selectedAthlete}
                selectedTeam={selectedTeam}
                teamsCount={teams.length}
                teamByIdMap={teamByIdMap}
                activeIndex={activeIndex}
                getFocusStyle={getFocusStyle}
                onSelectAthlete={handleSelectAthlete}
                onOptionFocus={handleControlFocus}
                onOptionBlur={handleControlBlur}
              />
            ) : (
              <TeamOptionListbox
                baseId={baseId}
                teams={filteredTeams}
                isTeamMode={isTeamMode}
                selectedTeam={selectedTeam}
                activeIndex={activeIndex}
                getFocusStyle={getFocusStyle}
                onSelectTeam={handleSelectTeam}
                onOptionFocus={handleControlFocus}
                onOptionBlur={handleControlBlur}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ContextSelectorDropdown;
