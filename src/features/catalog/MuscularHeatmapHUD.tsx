/**
 * src/features/catalog/MuscularHeatmapHUD.tsx
 * Visualizzatore HUD anatomico della mappa muscolare (Target Primario, Sinergici, Stabilizzatori).
 * Conforme a Regola 01 (zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e WCAG AA.
 */

import React, { useState, useMemo } from 'react';
import type { Exercise } from '../../types/exercise';

export const HEATMAP_PRIMARY_COLOR = '#EF4444';
export const HEATMAP_SYNERGIST_COLOR = '#F0B429';
export const HEATMAP_STABILIZER_COLOR = '#38BDF8';
export const HEATMAP_INACTIVE_COLOR = 'rgba(148, 163, 184, 0.22)';
export const HEATMAP_STROKE_COLOR = 'rgba(148, 163, 184, 0.45)';

export type AnatomicalRegion =
  | 'chest'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'quads'
  | 'back'
  | 'glutes'
  | 'hamstrings'
  | 'calves';

export type HeatmapViewMode = 'anteriore' | 'posteriore';

export interface MuscleGroupClassification {
  readonly primary: AnatomicalRegion[];
  readonly synergists: AnatomicalRegion[];
  readonly stabilizers: AnatomicalRegion[];
  readonly labels: {
    readonly primary: string[];
    readonly synergists: string[];
    readonly stabilizers: string[];
  };
}

export const ANATOMICAL_REGION_LABELS: Readonly<Record<AnatomicalRegion, string>> = Object.freeze({
  chest: 'Pettorali',
  shoulders: 'Spalle & Deltoidi',
  arms: 'Braccia (Bicipiti/Tricipiti)',
  core: 'Core & Tronco',
  quads: 'Quadricipiti & Ginocchio',
  back: 'Dorsali & Schiena',
  glutes: 'Glutei & Anca',
  hamstrings: 'Ischiocrurali',
  calves: 'Polpacci & Caviglia',
});

/**
 * Converte il nome di un muscolo (IT/EN) nei distretti anatomici canonici della silhouette SVG.
 *
 * @param muscleName - Nome del muscolo riportato nei metadati dell'esercizio
 * @returns Elenco di regioni anatomiche corrispondenti
 */
export function mapMuscleNameToRegions(muscleName: string): AnatomicalRegion[] {
  const norm = muscleName.trim().toLowerCase();
  if (!norm) {
    return [];
  }

  const regions: AnatomicalRegion[] = [];
  const pushUnique = (region: AnatomicalRegion): void => {
    if (!regions.includes(region)) {
      regions.push(region);
    }
  };

  if (
    norm.includes('petto') ||
    norm.includes('pettoral') ||
    norm.includes('sternocostal') ||
    norm.includes('clavicolar') ||
    norm.includes('chest')
  ) {
    pushUnique('chest');
  }

  if (
    norm.includes('dorsal') ||
    norm.includes('schiena') ||
    norm.includes('trapez') ||
    norm.includes('romboid') ||
    norm.includes('erettor') ||
    norm.includes('rotondo') ||
    norm.includes('sottospinat') ||
    norm.includes('back')
  ) {
    pushUnique('back');
  }

  if (
    norm.includes('deltoid') ||
    norm.includes('spall') ||
    norm.includes('cuffia') ||
    norm.includes('rotator') ||
    norm.includes('shoulder')
  ) {
    pushUnique('shoulders');
  }

  // Controllo ischiocrurali/bicipite femorale prima dei bicipiti brachiali per evitare falsi positivi.
  if (
    norm.includes('ischiocrur') ||
    norm.includes('bicipite femorale') ||
    norm.includes('semitendinos') ||
    norm.includes('semimembranos') ||
    norm.includes('femorali') ||
    norm.includes('hamstring')
  ) {
    pushUnique('hamstrings');
  } else if (
    norm.includes('bicipit') ||
    norm.includes('tricipit') ||
    norm.includes('brachial') ||
    norm.includes('brachioradial') ||
    norm.includes('avambracc') ||
    norm.includes('forearm')
  ) {
    pushUnique('arms');
  }

  if (
    norm.includes('core') ||
    norm.includes('addom') ||
    norm.includes('obliqu') ||
    norm.includes('trasvers') ||
    norm.includes('lombar') ||
    norm.includes('retto dell') ||
    norm.includes('abdomin')
  ) {
    pushUnique('core');
  }

  if (
    norm.includes('quadricipit') ||
    norm.includes('vasto') ||
    norm.includes('retto femorale') ||
    norm.includes('cosc') ||
    norm.includes('ginocchi') ||
    norm.includes('quad')
  ) {
    pushUnique('quads');
  }

  if (
    norm.includes('glute') ||
    norm.includes('anca') ||
    norm.includes('adduttor') ||
    norm.includes('abduttor') ||
    norm.includes('hip')
  ) {
    pushUnique('glutes');
  }

  if (
    norm.includes('polpacc') ||
    norm.includes('gastrocnemi') ||
    norm.includes('soleo') ||
    norm.includes('tibiale') ||
    norm.includes('cavigl') ||
    norm.includes('calv')
  ) {
    pushUnique('calves');
  }

  return regions;
}

/**
 * Classifica i muscoli di un esercizio nei 3 livelli HUD:
 * Target Primario, Sinergici e Stabilizzatori (disgiunti a livello di regione).
 *
 * @param exercise - Esercizio del catalogo scientifico
 * @returns Classificazione dei distretti anatomici e delle rispettive etichette testuali
 */
export function classifyExerciseMuscleGroups(exercise: Exercise): MuscleGroupClassification {
  const primarySet = new Set<AnatomicalRegion>();
  const synergistSet = new Set<AnatomicalRegion>();
  const stabilizerSet = new Set<AnatomicalRegion>();

  const primaryLabels: string[] = [];
  const synergistLabels: string[] = [];
  const stabilizerLabels: string[] = [];

  if (exercise.primaryMuscle) {
    primaryLabels.push(exercise.primaryMuscle);
    for (const region of mapMuscleNameToRegions(exercise.primaryMuscle)) {
      primarySet.add(region);
    }
  }

  const secondaryList = exercise.secondaryMuscles ?? [];
  for (const muscle of secondaryList) {
    if (!primaryLabels.includes(muscle)) {
      synergistLabels.push(muscle);
    }
    for (const region of mapMuscleNameToRegions(muscle)) {
      if (!primarySet.has(region)) {
        synergistSet.add(region);
      }
    }
  }

  const primaryAndSecondaryLower = new Set(
    [...primaryLabels, ...synergistLabels].map((m) => m.trim().toLowerCase())
  );

  for (const muscle of exercise.muscles ?? []) {
    const norm = muscle.trim().toLowerCase();
    if (!norm || primaryAndSecondaryLower.has(norm)) {
      continue;
    }
    stabilizerLabels.push(muscle);
    for (const region of mapMuscleNameToRegions(muscle)) {
      if (!primarySet.has(region) && !synergistSet.has(region)) {
        stabilizerSet.add(region);
      }
    }
  }

  // Fallback anatomico per esercizi multiarticolari o di stabilita senza stabilizzatori espliciti
  if (
    stabilizerLabels.length === 0 &&
    (exercise.type === 'Multiarticolare' || exercise.quality === 'Stabilità')
  ) {
    if (!primarySet.has('core') && !synergistSet.has('core')) {
      stabilizerSet.add('core');
    }
    stabilizerLabels.push('Core Profondo & Stabilizzatori Posturali');
  }

  return {
    primary: Array.from(primarySet),
    synergists: Array.from(synergistSet),
    stabilizers: Array.from(stabilizerSet),
    labels: {
      primary: primaryLabels,
      synergists: synergistLabels,
      stabilizers: stabilizerLabels,
    },
  };
}

function getRegionFillColor(
  region: AnatomicalRegion,
  classification: MuscleGroupClassification
): string {
  if (classification.primary.includes(region)) {
    return HEATMAP_PRIMARY_COLOR;
  }
  if (classification.synergists.includes(region)) {
    return HEATMAP_SYNERGIST_COLOR;
  }
  if (classification.stabilizers.includes(region)) {
    return HEATMAP_STABILIZER_COLOR;
  }
  return HEATMAP_INACTIVE_COLOR;
}

export interface MuscularHeatmapHUDProps {
  readonly exercise: Exercise;
  readonly viewMode?: HeatmapViewMode;
  readonly onViewModeChange?: (mode: HeatmapViewMode) => void;
}

/**
 * Componente HUD della mappa muscolare con silhouette anatomica SVG biproiettiva
 * (Anteriore / Posteriore) e legenda cromatica ad alto contrasto.
 *
 * @param props - Esercizio selezionato e controllo opzionale vista anteriore/posteriore
 * @returns Pannello HUD accessibile con SVG anatomico e legenda muscolare
 */
export const MuscularHeatmapHUD: React.FC<MuscularHeatmapHUDProps> = ({
  exercise,
  viewMode,
  onViewModeChange,
}) => {
  const [internalView, setInternalView] = useState<HeatmapViewMode>('anteriore');
  const activeView = viewMode ?? internalView;

  const handleSelectView = (next: HeatmapViewMode): void => {
    if (onViewModeChange) {
      onViewModeChange(next);
    } else {
      setInternalView(next);
    }
  };

  const classification = useMemo<MuscleGroupClassification>(
    () => classifyExerciseMuscleGroups(exercise),
    [exercise]
  );

  const fillFor = (region: AnatomicalRegion): string => getRegionFillColor(region, classification);

  return (
    <section
      aria-label="Mappa muscolare HUD"
      style={{
        background: '#0b0e14',
        border: '1px solid #1f293d',
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <h3
            style={{
              margin: 0,
              fontSize: '0.95rem',
              fontWeight: 700,
              color: '#f8fafc',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Mappa Muscolare HUD
          </h3>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
            Distribuzione anatomica tra target primario, muscoli sinergici e stabilizzatori.
          </p>
        </div>

        <div
          role="group"
          aria-label="Vista anatomica mappa muscolare"
          style={{ display: 'inline-flex', gap: '0.4rem' }}
        >
          {(['anteriore', 'posteriore'] as const).map((mode) => {
            const isActive = activeView === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectView(mode)}
                style={{
                  minHeight: '36px',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: isActive ? '1px solid #6366f1' : '1px solid #334155',
                  background: isActive ? 'rgba(99, 102, 241, 0.22)' : '#111827',
                  color: isActive ? '#e0e7ff' : '#94a3b8',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {mode === 'anteriore' ? 'Anteriore' : 'Posteriore'}
              </button>
            );
          })}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
          gap: '1rem',
          alignItems: 'center',
        }}
      >
        {/* Silhouette Anatomica SVG */}
        <div
          style={{
            background: '#080c16',
            border: '1px solid #1e293b',
            borderRadius: '0.5rem',
            padding: '0.75rem',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <svg
            role="img"
            aria-label={`Silhouette anatomica ${activeView} per ${exercise.name}`}
            viewBox="0 0 220 300"
            width="210"
            height="285"
          >
            {/* Testa e Collo */}
            <circle
              cx="110"
              cy="28"
              r="16"
              fill="rgba(148, 163, 184, 0.16)"
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.5"
            />
            <rect
              x="103"
              y="44"
              width="14"
              height="10"
              rx="3"
              fill="rgba(148, 163, 184, 0.16)"
            />

            {/* Spalle / Deltoidi */}
            <ellipse
              cx="70"
              cy="68"
              rx="14"
              ry="11"
              fill={fillFor('shoulders')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="shoulders"
            />
            <ellipse
              cx="150"
              cy="68"
              rx="14"
              ry="11"
              fill={fillFor('shoulders')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="shoulders"
            />

            {/* Tronco Superiore: Pettorali (anteriore) / Dorsali (posteriore) */}
            {activeView === 'anteriore' ? (
              <>
                <rect
                  x="84"
                  y="58"
                  width="24"
                  height="32"
                  rx="6"
                  fill={fillFor('chest')}
                  stroke={HEATMAP_STROKE_COLOR}
                  strokeWidth="1.2"
                  data-region="chest"
                />
                <rect
                  x="112"
                  y="58"
                  width="24"
                  height="32"
                  rx="6"
                  fill={fillFor('chest')}
                  stroke={HEATMAP_STROKE_COLOR}
                  strokeWidth="1.2"
                  data-region="chest"
                />
              </>
            ) : (
              <path
                d="M82 58 L138 58 L132 104 L88 104 Z"
                fill={fillFor('back')}
                stroke={HEATMAP_STROKE_COLOR}
                strokeWidth="1.2"
                data-region="back"
              />
            )}

            {/* Braccia */}
            <rect
              x="54"
              y="82"
              width="16"
              height="58"
              rx="7"
              fill={fillFor('arms')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="arms"
            />
            <rect
              x="150"
              y="82"
              width="16"
              height="58"
              rx="7"
              fill={fillFor('arms')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="arms"
            />

            {/* Core / Fascia Lombare */}
            <rect
              x="88"
              y="94"
              width="44"
              height="44"
              rx="8"
              fill={fillFor('core')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="core"
            />

            {/* Bacino / Glutei */}
            <rect
              x="84"
              y="142"
              width="52"
              height="24"
              rx="8"
              fill={fillFor('glutes')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="glutes"
            />

            {/* Cosce: Quadricipiti (anteriore) / Ischiocrurali (posteriore) */}
            {activeView === 'anteriore' ? (
              <>
                <rect
                  x="84"
                  y="170"
                  width="22"
                  height="56"
                  rx="8"
                  fill={fillFor('quads')}
                  stroke={HEATMAP_STROKE_COLOR}
                  strokeWidth="1.2"
                  data-region="quads"
                />
                <rect
                  x="114"
                  y="170"
                  width="22"
                  height="56"
                  rx="8"
                  fill={fillFor('quads')}
                  stroke={HEATMAP_STROKE_COLOR}
                  strokeWidth="1.2"
                  data-region="quads"
                />
              </>
            ) : (
              <>
                <rect
                  x="84"
                  y="170"
                  width="22"
                  height="56"
                  rx="8"
                  fill={fillFor('hamstrings')}
                  stroke={HEATMAP_STROKE_COLOR}
                  strokeWidth="1.2"
                  data-region="hamstrings"
                />
                <rect
                  x="114"
                  y="170"
                  width="22"
                  height="56"
                  rx="8"
                  fill={fillFor('hamstrings')}
                  stroke={HEATMAP_STROKE_COLOR}
                  strokeWidth="1.2"
                  data-region="hamstrings"
                />
              </>
            )}

            {/* Polpacci */}
            <rect
              x="86"
              y="232"
              width="18"
              height="52"
              rx="7"
              fill={fillFor('calves')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="calves"
            />
            <rect
              x="116"
              y="232"
              width="18"
              height="52"
              rx="7"
              fill={fillFor('calves')}
              stroke={HEATMAP_STROKE_COLOR}
              strokeWidth="1.2"
              data-region="calves"
            />
          </svg>
        </div>

        {/* Legenda & Dettaglio Distretti */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div
            style={{
              background: '#111827',
              border: '1px solid #1f293d',
              borderLeft: `4px solid ${HEATMAP_PRIMARY_COLOR}`,
              borderRadius: '0.5rem',
              padding: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span
                aria-hidden="true"
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  background: HEATMAP_PRIMARY_COLOR,
                  display: 'inline-block',
                }}
              />
              <strong style={{ fontSize: '0.8rem', color: '#f8fafc', textTransform: 'uppercase' }}>
                Target Primario
              </strong>
            </div>
            <div style={{ fontSize: '0.85rem', color: '#e2e8f0' }}>
              {classification.labels.primary.length > 0
                ? classification.labels.primary.join(', ')
                : 'Non specificato'}
            </div>
          </div>

          <div
            style={{
              background: '#111827',
              border: '1px solid #1f293d',
              borderLeft: `4px solid ${HEATMAP_SYNERGIST_COLOR}`,
              borderRadius: '0.5rem',
              padding: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span
                aria-hidden="true"
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  background: HEATMAP_SYNERGIST_COLOR,
                  display: 'inline-block',
                }}
              />
              <strong style={{ fontSize: '0.8rem', color: '#f8fafc', textTransform: 'uppercase' }}>
                Sinergici
              </strong>
            </div>
            <div style={{ fontSize: '0.85rem', color: '#e2e8f0' }}>
              {classification.labels.synergists.length > 0
                ? classification.labels.synergists.join(', ')
                : 'Attivazione isolata prevalente'}
            </div>
          </div>

          <div
            style={{
              background: '#111827',
              border: '1px solid #1f293d',
              borderLeft: `4px solid ${HEATMAP_STABILIZER_COLOR}`,
              borderRadius: '0.5rem',
              padding: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span
                aria-hidden="true"
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  background: HEATMAP_STABILIZER_COLOR,
                  display: 'inline-block',
                }}
              />
              <strong style={{ fontSize: '0.8rem', color: '#f8fafc', textTransform: 'uppercase' }}>
                Stabilizzatori
              </strong>
            </div>
            <div style={{ fontSize: '0.85rem', color: '#e2e8f0' }}>
              {classification.labels.stabilizers.length > 0
                ? classification.labels.stabilizers.join(', ')
                : 'Controllo articolare locale'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
