/**
 * src/features/sources/SourcesFilterBar.tsx
 * Barra di ricerca full-text e filtri multi-criterio per la Libreria Fonti Scientifiche (TASK-030 — FLOW-5A #05).
 * Supporta ricerca per titolo/autore/rivista/PMID/DOI/anno (< 50 ms su 322 paper) e filtri combinati
 * per patologia, distretto muscolare, categoria di allenamento, sport, anno e area tematica.
 *
 * Conforme ad ADR-01 (Thin Client), Regola 01 (zero emoji, strict TS) e Regola 02 (costanti in MAIUSCOLO).
 */

import React from 'react';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import type { ScientificSourceRecord } from '../../types/sources';

export const ALL_FILTER_OPTION = 'Tutti' as const;
export const ALL_FEM_FILTER_OPTION = 'Tutte' as const;

export interface SourcesFilterState {
  readonly query: string;
  readonly area: string;
  readonly pathology: string;
  readonly muscleTarget: string;
  readonly trainingCategory: string;
  readonly sport: string;
  readonly year: string;
}

export interface SourcesFilterOptions {
  readonly areas: readonly string[];
  readonly pathologies: readonly string[];
  readonly muscleTargets: readonly string[];
  readonly trainingCategories: readonly string[];
  readonly sports: readonly string[];
  readonly years: readonly number[];
}

export const DEFAULT_SOURCES_FILTER_STATE: SourcesFilterState = Object.freeze({
  query: '',
  area: ALL_FILTER_OPTION,
  pathology: ALL_FEM_FILTER_OPTION,
  muscleTarget: ALL_FILTER_OPTION,
  trainingCategory: ALL_FEM_FILTER_OPTION,
  sport: ALL_FILTER_OPTION,
  year: ALL_FILTER_OPTION,
});

export interface SourcesFilterBarProps {
  readonly filterState: SourcesFilterState;
  readonly options: SourcesFilterOptions;
  readonly totalCount: number;
  readonly filteredCount: number;
  readonly onChange: (nextState: SourcesFilterState) => void;
  readonly onReset: () => void;
}

export interface DeduplicatedFilterOption {
  readonly value: string;
  readonly label: string;
}

const PATHOLOGY_LABELS_IT: Readonly<Record<string, string>> = Object.freeze({
  achilles_tendinopathy: 'Tendinopatia Achillea',
  achilles_tendonitis: 'Tendinite Achillea',
  adductor_tendinopathy: 'Tendinopatia Adduttori',
  ankle_instability: 'Instabilità Caviglia',
  ankle_sprain: 'Distorsione Caviglia',
  back_pain: 'Lombalgia',
  groin_pain: 'Dolore Inguinale',
  hamstring_strain: 'Lesione Ischiocrurali',
  hernia_disk: 'Ernia Discale',
  knee_generic: 'Ginocchio (generico)',
  knee_sprain: 'Distorsione Ginocchio',
  lca: 'Lesione LCA',
  lesione_lca: 'Lesione LCA',
  lesione_muscolare: 'Lesione Muscolare',
  low_back_pain: 'Lombalgia',
  lumbar_pain: 'Dolore Lombare',
  muscle_strain: 'Lesione Muscolare',
  patellar_tendinopathy: 'Tendinopatia Rotulea',
  patellar_tendonitis: 'Tendinite Rotulea',
  patellofemoral: 'Sindrome Femoro-Rotulea',
  post_op_lca: 'Post-operatorio LCA',
  pubalgia: 'Pubalgia',
  rotator_cuff: 'Cuffia dei Rotatori',
  scapular_dyskinesis: 'Discinesia Scapolare',
  sensitive_back: 'Schiena Sensibile',
  shoulder_impingement: 'Conflitto Sub-acromiale',
  shoulder_instability: 'Instabilità Spalla',
  spinal_stenosis: 'Stenosi Spinale',
  spine_generic: 'Colonna (generico)',
  spondylolysis: 'Spondilolisi',
  tendinopathy: 'Tendinopatia',
  tendinopatia: 'Tendinopatia',
  tendinopatia_rotulea: 'Tendinopatia Rotulea',
  tendon_generic: 'Tendine (generico)',
  thigh_strain: 'Lesione Coscia',
});

const SPORT_LABELS_IT: Readonly<Record<string, string>> = Object.freeze({
  basketball: 'Pallacanestro',
  endurance: 'Resistenza',
  generic: 'Generico',
});

/**
 * Converte identificatori in `snake_case` o `kebab-case` (es. `hamstring_strain`)
 * in etichette leggibili Title Case per i menu a discesa dei filtri.
 *
 * @param raw Valore tassonomico grezzo
 * @returns Stringa formattata in Title Case
 */
export function formatTaxonomyLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  if (!trimmed.includes('_') && trimmed !== trimmed.toLowerCase()) {
    return trimmed;
  }
  const cleaned = trimmed.replace(/[_-]+/g, ' ');
  return cleaned
    .split(/\s+/)
    .map((part) => (part.length > 0 ? `${part.charAt(0).toUpperCase()}${part.slice(1)}` : ''))
    .join(' ');
}

/**
 * Risolve l'etichetta italiana canonica per una voce di filtro, usando una mappa dedicata
 * con fallback sicuro su `formatTaxonomyLabel`.
 *
 * @param raw Chiave grezza proveniente dai dati sorgente
 * @param labelMap Mappa chiave minuscola -> etichetta italiana canonica
 * @returns Etichetta localizzata leggibile
 */
export function resolveCanonicalTaxonomyLabel(
  raw: string,
  labelMap: Readonly<Record<string, string>>
): string {
  const key = raw.trim().toLowerCase();
  return labelMap[key] ?? formatTaxonomyLabel(raw);
}

/**
 * Deduplica le opzioni di un menu a discesa in base all'etichetta italiana visibile,
 * mantenendo il valore canonico selezionato ordinato alfabeticamente in italiano.
 *
 * @param values Elenco dei valori grezzi estratti dal catalogo
 * @param labelMap Mappa di localizzazione italiana
 * @returns Opzioni deduplicate `{ value, label }` pronte per `<select>`
 */
export function buildDeduplicatedFilterOptions(
  values: readonly string[],
  labelMap: Readonly<Record<string, string>>
): DeduplicatedFilterOption[] {
  const seenLabels = new Map<string, DeduplicatedFilterOption>();
  for (const raw of values) {
    const label = resolveCanonicalTaxonomyLabel(raw, labelMap);
    const labelKey = label.toLowerCase();
    if (!seenLabels.has(labelKey)) {
      seenLabels.set(labelKey, { value: raw, label });
    }
  }
  return Array.from(seenLabels.values()).sort((a, b) => a.label.localeCompare(b.label, 'it'));
}

/**
 * Verifica se un tag grezzo corrisponde al filtro selezionato considerando eventuali alias
 * che condividono la stessa etichetta italiana canonica (es. `Basketball` e `Pallacanestro`).
 *
 * @param tag Valore del tag sul singolo record scientifico
 * @param selectedVal Valore selezionato nel filtro
 * @param labelMap Mappa di localizzazione italiana
 * @returns `true` se il tag coincide direttamente o tramite etichetta canonica condivisa
 */
function matchesCanonicalTaxonomy(
  tag: string,
  selectedVal: string,
  labelMap: Readonly<Record<string, string>>
): boolean {
  if (tag === selectedVal) {
    return true;
  }
  const tagLabel = resolveCanonicalTaxonomyLabel(tag, labelMap).toLowerCase();
  const selectedLabel = resolveCanonicalTaxonomyLabel(selectedVal, labelMap).toLowerCase();
  return tagLabel === selectedLabel;
}

/**
 * Estrae in un singolo passaggio tutte le opzioni disponibili dai record scientifici visibili.
 *
 * @param sources Elenco delle fonti scientifiche nello scope Tier corrente
 * @returns Opzioni ordinate per area, patologia, muscolo, categoria, sport e anno
 */
export function extractSourceFilterOptions(
  sources: readonly ScientificSourceRecord[]
): SourcesFilterOptions {
  const areaSet = new Set<string>();
  const pathologySet = new Set<string>();
  const muscleSet = new Set<string>();
  const categorySet = new Set<string>();
  const sportSet = new Set<string>();
  const yearSet = new Set<number>();

  for (const src of sources) {
    if (src.area && src.area.trim().length > 0) {
      areaSet.add(src.area.trim());
    }
    if (Number.isFinite(src.year)) {
      yearSet.add(src.year);
    }
    if (src.trainingCategory && src.trainingCategory.trim().length > 0) {
      categorySet.add(src.trainingCategory.trim());
    }
    if (src.muscleTargets) {
      for (const muscle of src.muscleTargets) {
        if (muscle && muscle.trim().length > 0) {
          muscleSet.add(muscle.trim());
        }
      }
    }
    if (src.rules?.injuries) {
      for (const injury of src.rules.injuries) {
        if (injury && injury.trim().length > 0) {
          pathologySet.add(injury.trim());
        }
      }
    }
    if (src.rules?.sports) {
      for (const sport of src.rules.sports) {
        if (sport && sport.trim().length > 0) {
          sportSet.add(sport.trim());
        }
      }
    }
  }

  return {
    areas: Array.from(areaSet).sort((a, b) => a.localeCompare(b)),
    pathologies: Array.from(pathologySet).sort((a, b) => a.localeCompare(b)),
    muscleTargets: Array.from(muscleSet).sort((a, b) => a.localeCompare(b)),
    trainingCategories: Array.from(categorySet).sort((a, b) => a.localeCompare(b)),
    sports: Array.from(sportSet).sort((a, b) => a.localeCompare(b)),
    years: Array.from(yearSet).sort((a, b) => b - a),
  };
}

/**
 * Filtra in un singolo passaggio lineare (`O(N)`) le fonti scientifiche in base ai criteri selezionati.
 * Progettata per mantenere latenza inferiore a 50 ms su tutte le 322 pubblicazioni.
 *
 * @param sources Elenco delle fonti scientifiche nello scope attivo
 * @param state Stato dei filtri correnti
 * @returns Array filtrato delle pubblicazioni corrispondenti
 */
export function filterScientificSources(
  sources: readonly ScientificSourceRecord[],
  state: SourcesFilterState
): ScientificSourceRecord[] {
  const q = state.query.trim().toLowerCase();
  const hasAreaFilter = state.area !== ALL_FILTER_OPTION;
  const hasPathologyFilter = state.pathology !== ALL_FEM_FILTER_OPTION;
  const hasMuscleFilter = state.muscleTarget !== ALL_FILTER_OPTION;
  const hasCategoryFilter = state.trainingCategory !== ALL_FEM_FILTER_OPTION;
  const hasSportFilter = state.sport !== ALL_FILTER_OPTION;
  const hasYearFilter = state.year !== ALL_FILTER_OPTION;
  const targetYear = hasYearFilter ? Number.parseInt(state.year, 10) : NaN;

  const result: ScientificSourceRecord[] = [];
  for (const src of sources) {
    if (hasAreaFilter && src.area !== state.area) {
      continue;
    }
    if (hasYearFilter && src.year !== targetYear) {
      continue;
    }
    if (hasCategoryFilter && src.trainingCategory !== state.trainingCategory) {
      continue;
    }
    if (hasMuscleFilter && !(src.muscleTargets?.includes(state.muscleTarget))) {
      continue;
    }
    if (hasPathologyFilter && !(src.rules?.injuries?.some((inj) => matchesCanonicalTaxonomy(inj, state.pathology, PATHOLOGY_LABELS_IT)))) {
      continue;
    }
    if (hasSportFilter && !(src.rules?.sports?.some((sp) => matchesCanonicalTaxonomy(sp, state.sport, SPORT_LABELS_IT)))) {
      continue;
    }

    if (q.length > 0) {
      const inTitle = src.title.toLowerCase().includes(q);
      const inAuthors = src.authors.toLowerCase().includes(q);
      const inJournal = src.journal.toLowerCase().includes(q);
      const inAbstract = src.abstract ? src.abstract.toLowerCase().includes(q) : false;
      const inYear = String(src.year).includes(q);
      const inPmid = src.pmid ? src.pmid.toLowerCase().includes(q) : false;
      const inDoi = src.doi ? src.doi.toLowerCase().includes(q) : false;
      const inCategory = src.trainingCategory ? src.trainingCategory.toLowerCase().includes(q) : false;
      const inMuscles = src.muscleTargets
        ? src.muscleTargets.some((m) => m.toLowerCase().includes(q))
        : false;
      const inInjuries = src.rules?.injuries
        ? src.rules.injuries.some(
            (inj) =>
              inj.toLowerCase().includes(q) ||
              formatTaxonomyLabel(inj).toLowerCase().includes(q) ||
              resolveCanonicalTaxonomyLabel(inj, PATHOLOGY_LABELS_IT).toLowerCase().includes(q)
          )
        : false;
      const inSports = src.rules?.sports
        ? src.rules.sports.some(
            (sp) =>
              sp.toLowerCase().includes(q) ||
              resolveCanonicalTaxonomyLabel(sp, SPORT_LABELS_IT).toLowerCase().includes(q)
          )
        : false;

      if (
        !inTitle &&
        !inAuthors &&
        !inJournal &&
        !inAbstract &&
        !inYear &&
        !inPmid &&
        !inDoi &&
        !inCategory &&
        !inMuscles &&
        !inInjuries &&
        !inSports
      ) {
        continue;
      }
    }

    result.push(src);
  }

  return result;
}

/**
 * Conta quanti filtri attivi sono impostati rispetto allo stato predefinito.
 *
 * @param state Stato corrente dei filtri
 * @returns Numero di criteri attivi
 */
export function countActiveSourceFilters(state: SourcesFilterState): number {
  let count = 0;
  if (state.query.trim().length > 0) count += 1;
  if (state.area !== ALL_FILTER_OPTION) count += 1;
  if (state.pathology !== ALL_FEM_FILTER_OPTION) count += 1;
  if (state.muscleTarget !== ALL_FILTER_OPTION) count += 1;
  if (state.trainingCategory !== ALL_FEM_FILTER_OPTION) count += 1;
  if (state.sport !== ALL_FILTER_OPTION) count += 1;
  if (state.year !== ALL_FILTER_OPTION) count += 1;
  return count;
}

/**
 * Barra di ricerca e filtri multi-criterio per `SourcesView` (TASK-030).
 *
 * @param props Stato filtri, opzioni disponibili, contatori e callback aggiornamento/reset
 * @returns Toolbar Dark Cockpit accessibile (>= 44px touch targets, zero emoji)
 */
export const SourcesFilterBar: React.FC<SourcesFilterBarProps> = ({
  filterState,
  options,
  totalCount,
  filteredCount,
  onChange,
  onReset,
}) => {
  const activeCount = countActiveSourceFilters(filterState);
  const pathologyOptions = buildDeduplicatedFilterOptions(options.pathologies, PATHOLOGY_LABELS_IT);
  const sportOptions = buildDeduplicatedFilterOptions(options.sports, SPORT_LABELS_IT);

  const updateField = <K extends keyof SourcesFilterState>(
    field: K,
    value: SourcesFilterState[K]
  ): void => {
    onChange({
      ...filterState,
      [field]: value,
    });
  };

  return (
    <section
      aria-label="Ricerca e filtri avanzati fonti scientifiche"
      style={{
        background: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        borderRadius: '0.75rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      {/* Ricerca testuale + stato risultati */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 280px' }}>
          <span
            style={{
              position: 'absolute',
              left: '0.85rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: TEXT_SECONDARY_CONTRAST,
              display: 'flex',
              alignItems: 'center',
              pointerEvents: 'none',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </span>
          <input
            type="text"
            aria-label="Cerca pubblicazioni per autore, titolo, PMID, DOI, patologia, muscolo o anno"
            placeholder="Cerca per autore, titolo, PMID, DOI, patologia, distretto muscolare o anno..."
            value={filterState.query}
            onChange={(e) => updateField('query', e.target.value)}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 0.85rem 0.55rem 2.5rem',
              background: SURFACE_DARK_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '0.5rem',
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.85rem',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            role="status"
            aria-live="polite"
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: TEXT_SECONDARY_CONTRAST,
              background: SURFACE_SUBTLE_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              padding: '0.35rem 0.7rem',
              borderRadius: '999px',
            }}
          >
            {filteredCount} / {totalCount} studi
          </span>

          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '0.5rem',
                border: `1px solid ${ACCENT_CYAN}`,
                background: 'rgba(56, 189, 248, 0.12)',
                color: ACCENT_CYAN,
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Reimposta Filtri ({activeCount})
            </button>
          )}
        </div>
      </div>

      {/* Griglia selettori avanzati: Patologia, Distretto Muscolare, Categoria, Sport, Anno */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '0.65rem',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>
          Patologia / Infortunio
          <select
            aria-label="Filtra per patologia o infortunio"
            value={filterState.pathology}
            onChange={(e) => updateField('pathology', e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.65rem',
              borderRadius: '0.45rem',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
            }}
          >
            <option value={ALL_FEM_FILTER_OPTION}>{ALL_FEM_FILTER_OPTION}</option>
            {pathologyOptions.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>
          Distretto Muscolare
          <select
            aria-label="Filtra per distretto muscolare"
            value={filterState.muscleTarget}
            onChange={(e) => updateField('muscleTarget', e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.65rem',
              borderRadius: '0.45rem',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
            }}
          >
            <option value={ALL_FILTER_OPTION}>{ALL_FILTER_OPTION}</option>
            {options.muscleTargets.map((m) => (
              <option key={m} value={m}>
                {formatTaxonomyLabel(m)}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>
          Categoria Allenamento
          <select
            aria-label="Filtra per categoria di allenamento"
            value={filterState.trainingCategory}
            onChange={(e) => updateField('trainingCategory', e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.65rem',
              borderRadius: '0.45rem',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
            }}
          >
            <option value={ALL_FEM_FILTER_OPTION}>{ALL_FEM_FILTER_OPTION}</option>
            {options.trainingCategories.map((cat) => (
              <option key={cat} value={cat}>
                {formatTaxonomyLabel(cat)}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>
          Sport
          <select
            aria-label="Filtra per disciplina sportiva"
            value={filterState.sport}
            onChange={(e) => updateField('sport', e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.65rem',
              borderRadius: '0.45rem',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
            }}
          >
            <option value={ALL_FILTER_OPTION}>{ALL_FILTER_OPTION}</option>
            {sportOptions.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>
          Anno Pubblicazione
          <select
            aria-label="Filtra per anno di pubblicazione"
            value={filterState.year}
            onChange={(e) => updateField('year', e.target.value)}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.65rem',
              borderRadius: '0.45rem',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              background: SURFACE_DARK_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.8rem',
            }}
          >
            <option value={ALL_FILTER_OPTION}>{ALL_FILTER_OPTION}</option>
            {options.years.map((yr) => (
              <option key={yr} value={String(yr)}>
                {yr}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Chips Area Tematica */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
        {[ALL_FILTER_OPTION, ...options.areas].map((areaName) => {
          const isActive = filterState.area === areaName;
          return (
            <button
              key={areaName}
              type="button"
              aria-pressed={isActive}
              onClick={() => updateField('area', areaName)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.4rem 0.8rem',
                borderRadius: '0.4rem',
                border: isActive ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                background: isActive ? ACCENT_INDIGO : SURFACE_DARK_BG,
                color: isActive ? '#ffffff' : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.8rem',
                fontWeight: isActive ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              {areaName}
            </button>
          );
        })}
      </div>
    </section>
  );
};
