/**
 * src/features/programming/AnnualSeasonPlanner.tsx
 * Pianificatore stagionale virtualizzato fino a 52 settimane (MAX_SEASON_WEEKS = 52) per Tier 3 Elite Club:
 * - Paginazione a finestra trimestrale (13 settimane per blocco) + filtro macro-fase per prevenire DOM bloat
 * - Evidenziazione visiva settimane standard (1 gara), congestionate (2 o 3 gare) e scarico (Deload)
 * - Selezione della settimana attiva per sincronizzazione immediata con il microciclo MD-X
 * - Collegamento diretto a `#calendario` (SeasonCalendarView).
 *
 * Conforme ad ADR-01, Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useMemo, useState, useCallback } from 'react';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  CONGESTED_THREE_MATCH_WEEK,
  CONGESTED_TWO_MATCH_WEEK,
  DEFAULT_SEASON_WEEKS,
  MAX_SEASON_WEEKS,
  buildVirtual52WeekSeason,
  type SeasonMacroPhase,
  type SeasonWeekPlan,
} from '../../services/api/team-microcycle-client';

// ============================================================================
// COSTANTI DI FINESTRATURA VIRTUALE E STILE DARK COCKPIT (REGOLA 02)
// ============================================================================

export const SEASON_QUARTER_WINDOW_SIZE = 13;
const PLANNER_RADIUS_PX = 16;
const STANDARD_MATCH_BADGE_BG = 'rgba(16, 185, 129, 0.14)';
const STANDARD_MATCH_BADGE_BORDER = 'rgba(16, 185, 129, 0.38)';
const STANDARD_MATCH_BADGE_TEXT = '#34D399';
const DELOAD_BADGE_BG = 'rgba(56, 189, 248, 0.14)';
const DELOAD_BADGE_BORDER = 'rgba(56, 189, 248, 0.42)';
const CALENDAR_MODULE_HASH = '#calendario';

const MACRO_PHASE_LABELS: Readonly<Record<SeasonMacroPhase, string>> = Object.freeze({
  pre_season: 'Pre-Season',
  in_season_standard: 'In-Season Standard',
  in_season_congested: 'In-Season Congestionata',
  international_break: 'Sosta Nazionali',
  tapering_finals: 'Tapering & Finali',
});

type PhaseFilterValue = 'all' | SeasonMacroPhase;

const QUARTER_BLOCKS: ReadonlyArray<{
  readonly id: number;
  readonly label: string;
  readonly startWeek: number;
  readonly endWeek: number;
}> = Object.freeze([
  { id: 0, label: 'Blocco Q1 (Sett. 1-13)', startWeek: 1, endWeek: 13 },
  { id: 1, label: 'Blocco Q2 (Sett. 14-26)', startWeek: 14, endWeek: 26 },
  { id: 2, label: 'Blocco Q3 (Sett. 27-39)', startWeek: 27, endWeek: 39 },
  { id: 3, label: 'Blocco Q4 (Sett. 40-52)', startWeek: 40, endWeek: 52 },
]);

export interface AnnualSeasonPlannerProps {
  /** Numero totale di settimane configurato per la stagione (1..52). */
  readonly totalWeeks?: number;
  /** Numero della settimana attualmente selezionata per il microciclo MD-X. */
  readonly selectedWeekNumber: number;
  /** Elenco settimane personalizzate opzionale; se omesso usa `buildVirtual52WeekSeason`. */
  readonly weeks?: readonly SeasonWeekPlan[];
  /** Callback invocata alla selezione di una settimana (propaga congestione al microciclo MD-X). */
  readonly onSelectWeek: (week: SeasonWeekPlan) => void;
  /** Callback opzionale per aggiornare la lunghezza della stagione (42 vs 52 settimane). */
  readonly onChangeTotalWeeks?: (nextTotalWeeks: number) => void;
}

/**
 * Restituisce i token visivi ad alto contrasto in base alla congestione gare della settimana.
 *
 * @param week - Piano settimanale stagionale
 * @returns Oggetto con label, colore testo, sfondo e bordo
 */
function resolveWeekCongestionVisuals(week: SeasonWeekPlan): {
  readonly badgeLabel: string;
  readonly textColor: string;
  readonly bgColor: string;
  readonly borderColor: string;
} {
  if (week.matchCount >= CONGESTED_THREE_MATCH_WEEK) {
    return {
      badgeLabel: `${CONGESTED_THREE_MATCH_WEEK} Gare (Alta Congestione)`,
      textColor: ERROR_TEXT_SAFE,
      bgColor: ERROR_SURFACE_BG,
      borderColor: ERROR_BORDER_COLOR,
    };
  }
  if (week.matchCount === CONGESTED_TWO_MATCH_WEEK) {
    return {
      badgeLabel: `${CONGESTED_TWO_MATCH_WEEK} Gare (Congestionata)`,
      textColor: WARNING_TEXT_SAFE,
      bgColor: WARNING_SURFACE_BG,
      borderColor: WARNING_BORDER_COLOR,
    };
  }
  if (week.matchCount === 0) {
    return {
      badgeLabel: '0 Gare (Finestra Recupero / Sosta)',
      textColor: ACCENT_CYAN,
      bgColor: DELOAD_BADGE_BG,
      borderColor: DELOAD_BADGE_BORDER,
    };
  }
  return {
    badgeLabel: '1 Gara (Standard)',
    textColor: STANDARD_MATCH_BADGE_TEXT,
    bgColor: STANDARD_MATCH_BADGE_BG,
    borderColor: STANDARD_MATCH_BADGE_BORDER,
  };
}

/**
 * Pianificatore annuale virtualizzato fino a 52 settimane con finestra trimestrale (13 settimane),
 * evidenziazione settimane congestionate / di scarico e link diretto a `#calendario`.
 *
 * @param props - Configurazione durata stagione, settimana attiva e callback di selezione
 * @returns Sezione Dark Cockpit accessibile senza bloat DOM
 */
export const AnnualSeasonPlanner: React.FC<AnnualSeasonPlannerProps> = ({
  totalWeeks = MAX_SEASON_WEEKS,
  selectedWeekNumber,
  weeks,
  onSelectWeek,
  onChangeTotalWeeks,
}) => {
  const [activeQuarterIndex, setActiveQuarterIndex] = useState<number>(() => {
    const safeWeek = Math.max(1, Math.min(MAX_SEASON_WEEKS, Math.floor(selectedWeekNumber || 1)));
    return Math.min(QUARTER_BLOCKS.length - 1, Math.floor((safeWeek - 1) / SEASON_QUARTER_WINDOW_SIZE));
  });
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilterValue>('all');
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const seasonWeeks = useMemo<readonly SeasonWeekPlan[]>(
    () => weeks ?? buildVirtual52WeekSeason(totalWeeks),
    [weeks, totalWeeks]
  );

  const seasonSummary = useMemo(() => {
    let congestedTwoCount = 0;
    let congestedThreeCount = 0;
    let deloadCount = 0;
    for (const week of seasonWeeks) {
      if (week.matchCount === CONGESTED_TWO_MATCH_WEEK) {
        congestedTwoCount += 1;
      } else if (week.matchCount >= CONGESTED_THREE_MATCH_WEEK) {
        congestedThreeCount += 1;
      }
      if (week.isDeloadWeek) {
        deloadCount += 1;
      }
    }
    return {
      total: seasonWeeks.length,
      congestedTwoCount,
      congestedThreeCount,
      deloadCount,
    };
  }, [seasonWeeks]);

  const visibleWeeks = useMemo<readonly SeasonWeekPlan[]>(() => {
    const activeQuarter = QUARTER_BLOCKS[activeQuarterIndex] ?? QUARTER_BLOCKS[0];
    if (phaseFilter !== 'all') {
      return seasonWeeks
        .filter((week) => week.phase === phaseFilter)
        .slice(0, SEASON_QUARTER_WINDOW_SIZE);
    }
    return seasonWeeks.filter(
      (week) =>
        week.weekNumber >= activeQuarter.startWeek &&
        week.weekNumber <= activeQuarter.endWeek
    );
  }, [seasonWeeks, activeQuarterIndex, phaseFilter]);

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  return (
    <section
      aria-label="Pianificatore Stagionale Virtualizzato 52 Settimane"
      data-season-planner="52-weeks"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        padding: '1.25rem',
        borderRadius: `${PLANNER_RADIUS_PX}px`,
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione con KPI stagionali e link diretto a #calendario */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <h3
            style={{
              margin: 0,
              fontSize: '1.05rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            Stagione Virtualizzata ({seasonSummary.total} / {MAX_SEASON_WEEKS} Settimane)
          </h3>
          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              color: TEXT_SECONDARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            Finestra virtualizzata da {SEASON_QUARTER_WINDOW_SIZE} settimane per trimestre. Seleziona una settimana per caricare il relativo microciclo MD-X.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {typeof onChangeTotalWeeks === 'function' && (
            <>
              <button
                type="button"
                aria-pressed={seasonSummary.total === DEFAULT_SEASON_WEEKS}
                onClick={() => onChangeTotalWeeks(DEFAULT_SEASON_WEEKS)}
                onFocus={(e) => handleFocus('horizon-42', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '10px',
                  border: `1px solid ${
                    seasonSummary.total === DEFAULT_SEASON_WEEKS
                      ? ACCENT_INDIGO
                      : SURFACE_BORDER_SUBTLE
                  }`,
                  backgroundColor:
                    seasonSummary.total === DEFAULT_SEASON_WEEKS
                      ? 'rgba(94, 106, 210, 0.2)'
                      : SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === 'horizon-42'),
                }}
              >
                Campionato Standard ({DEFAULT_SEASON_WEEKS} sett.)
              </button>
              <button
                type="button"
                aria-pressed={seasonSummary.total === MAX_SEASON_WEEKS}
                onClick={() => onChangeTotalWeeks(MAX_SEASON_WEEKS)}
                onFocus={(e) => handleFocus('horizon-52', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '10px',
                  border: `1px solid ${
                    seasonSummary.total === MAX_SEASON_WEEKS
                      ? ACCENT_INDIGO
                      : SURFACE_BORDER_SUBTLE
                  }`,
                  backgroundColor:
                    seasonSummary.total === MAX_SEASON_WEEKS
                      ? 'rgba(94, 106, 210, 0.2)'
                      : SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === 'horizon-52'),
                }}
              >
                Coppe & Playoff ({MAX_SEASON_WEEKS} sett.)
              </button>
            </>
          )}

          <a
            href={CALENDAR_MODULE_HASH}
            onFocus={(e) => handleFocus('link-calendar', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.9rem',
              borderRadius: '10px',
              border: `1px solid ${DELOAD_BADGE_BORDER}`,
              backgroundColor: DELOAD_BADGE_BG,
              color: ACCENT_CYAN,
              fontSize: '0.8rem',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              boxSizing: 'border-box',
              ...getCommonFocusStyle(focusedId === 'link-calendar'),
            }}
          >
            Apri Calendario Stagionale (#calendario)
          </a>
        </div>
      </div>

      {/* Riepilogo statistico veloce */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))',
          gap: '0.6rem',
        }}
      >
        <div
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ fontSize: '0.7rem', color: TEXT_MUTED_SAFE, fontWeight: 700 }}>
            SETTIMANE TOTALI
          </div>
          <div style={{ fontSize: '1.15rem', color: TEXT_PRIMARY_CONTRAST, fontWeight: 800 }}>
            {seasonSummary.total}
          </div>
        </div>

        <div
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: WARNING_SURFACE_BG,
            border: `1px solid ${WARNING_BORDER_COLOR}`,
          }}
        >
          <div style={{ fontSize: '0.7rem', color: WARNING_TEXT_SAFE, fontWeight: 700 }}>
            CONGESTIONATE ({CONGESTED_TWO_MATCH_WEEK} GARE)
          </div>
          <div style={{ fontSize: '1.15rem', color: TEXT_PRIMARY_CONTRAST, fontWeight: 800 }}>
            {seasonSummary.congestedTwoCount}
          </div>
        </div>

        <div
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: ERROR_SURFACE_BG,
            border: `1px solid ${ERROR_BORDER_COLOR}`,
          }}
        >
          <div style={{ fontSize: '0.7rem', color: ERROR_TEXT_SAFE, fontWeight: 700 }}>
            ULTRA-CONGESTIONATE ({CONGESTED_THREE_MATCH_WEEK} GARE)
          </div>
          <div style={{ fontSize: '1.15rem', color: TEXT_PRIMARY_CONTRAST, fontWeight: 800 }}>
            {seasonSummary.congestedThreeCount}
          </div>
        </div>

        <div
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: DELOAD_BADGE_BG,
            border: `1px solid ${DELOAD_BADGE_BORDER}`,
          }}
        >
          <div style={{ fontSize: '0.7rem', color: ACCENT_CYAN, fontWeight: 700 }}>
            SETTIMANE DI SCARICO
          </div>
          <div style={{ fontSize: '1.15rem', color: TEXT_PRIMARY_CONTRAST, fontWeight: 800 }}>
            {seasonSummary.deloadCount}
          </div>
        </div>
      </div>

      {/* Controlli paginazione trimestrale e filtro macro-fase */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.6rem',
        }}
      >
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          {QUARTER_BLOCKS.map((block) => {
            const isAvailable = block.startWeek <= seasonSummary.total;
            if (!isAvailable) {
              return null;
            }
            const isSelected = phaseFilter === 'all' && activeQuarterIndex === block.id;
            return (
              <button
                key={block.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setPhaseFilter('all');
                  setActiveQuarterIndex(block.id);
                }}
                onFocus={(e) => handleFocus(`quarter-${block.id}`, e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '10px',
                  border: `1px solid ${isSelected ? ACCENT_CYAN : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: isSelected ? DELOAD_BADGE_BG : SURFACE_SUBTLE_BG,
                  color: isSelected ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === `quarter-${block.id}`),
                }}
              >
                {block.label}
              </button>
            );
          })}
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.78rem',
            color: TEXT_SECONDARY_CONTRAST,
            fontWeight: 600,
          }}
        >
          <span>Filtro Macro-Fase:</span>
          <select
            aria-label="Filtra settimane per macro-fase stagionale"
            value={phaseFilter}
            onChange={(e) => setPhaseFilter(e.target.value as PhaseFilterValue)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.4rem 0.75rem',
              borderRadius: '10px',
              backgroundColor: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            <option value="all">Tutte (Finestra Trimestrale)</option>
            <option value="pre_season">{MACRO_PHASE_LABELS.pre_season}</option>
            <option value="in_season_standard">{MACRO_PHASE_LABELS.in_season_standard}</option>
            <option value="in_season_congested">{MACRO_PHASE_LABELS.in_season_congested}</option>
            <option value="international_break">{MACRO_PHASE_LABELS.international_break}</option>
            <option value="tapering_finals">{MACRO_PHASE_LABELS.tapering_finals}</option>
          </select>
        </label>
      </div>

      {/* Griglia virtualizzata delle sole settimane nella finestra attiva (<= 13 card DOM) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))',
          gap: '0.75rem',
        }}
      >
        {visibleWeeks.map((week) => {
          const isSelected = week.weekNumber === selectedWeekNumber;
          const visuals = resolveWeekCongestionVisuals(week);
          const safeNotes = sanitizeDisplayText(week.notes, 'Programmazione settimanale attiva.');
          return (
            <button
              key={week.weekNumber}
              type="button"
              data-week-number={week.weekNumber}
              data-congestion-mode={week.congestionMode}
              onClick={() => onSelectWeek(week)}
              onFocus={(e) => handleFocus(`week-${week.weekNumber}`, e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: '0.45rem',
                padding: '0.85rem',
                borderRadius: '12px',
                textAlign: 'left',
                backgroundColor: isSelected ? 'rgba(94, 106, 210, 0.16)' : SURFACE_DARK_BG,
                border: `1px solid ${isSelected ? ACCENT_INDIGO : visuals.borderColor}`,
                cursor: 'pointer',
                boxSizing: 'border-box',
                ...getCommonFocusStyle(focusedId === `week-${week.weekNumber}`),
              }}
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <span
                  style={{
                    fontSize: '0.9rem',
                    fontWeight: 800,
                    color: TEXT_PRIMARY_CONTRAST,
                  }}
                >
                  Settimana {week.weekNumber}
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: ACCENT_CYAN,
                  }}
                >
                  Carico {week.targetWeeklyLoadPct}%
                </span>
              </div>

              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: TEXT_SECONDARY_CONTRAST,
                }}
              >
                {MACRO_PHASE_LABELS[week.phase]}
              </span>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '0.16rem 0.5rem',
                    borderRadius: '999px',
                    backgroundColor: visuals.bgColor,
                    border: `1px solid ${visuals.borderColor}`,
                    color: visuals.textColor,
                  }}
                >
                  {visuals.badgeLabel}
                </span>

                {week.isDeloadWeek && (
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      padding: '0.16rem 0.5rem',
                      borderRadius: '999px',
                      backgroundColor: DELOAD_BADGE_BG,
                      border: `1px solid ${DELOAD_BADGE_BORDER}`,
                      color: ACCENT_CYAN,
                    }}
                  >
                    Scarico
                  </span>
                )}
              </div>

              <span
                style={{
                  fontSize: '0.74rem',
                  color: TEXT_MUTED_SAFE,
                  lineHeight: 1.4,
                }}
              >
                {safeNotes}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
