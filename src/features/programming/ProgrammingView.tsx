/**
 * src/features/programming/ProgrammingView.tsx
 * Visualizzatore e orchestratore del modulo Programmazione & Workout Player (Cockpit Dark Theme).
 *
 * - In Tier 1 (Consumer B2C, FLOW-3A #03): espone esclusivamente il catalogo schede pre-confezionate
 *   offline (`PrebuiltProgramsCatalog`) e il `WorkoutPlayerView` (Zero AI / Zero RAG / Zero Data Analisi).
 * - In Tier 2 / Tier 3: consente il passaggio fluido tra la suite Base/Player e `WorkoutWizardView`.
 *
 * Conforme ad ADR-01 (Thin Client), Regola 01 (zero emoji, strict TS) e Regola 02 (costanti in MAIUSCOLO).
 */

import React, { useState, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { LoadingSkeleton } from '../../components/common';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import type { FormattedExercise } from '../../types/program';
import type { MacrocycleTier2Response } from '../../services/api/contracts';
import type { CertifiedT7Card, ShareableT7Summary } from '../home/home-mock-data';
import {
  PrebuiltProgramsCatalog,
  resolvePresetForDailyWorkout,
  type PrebuiltExercisePreset,
  type PrebuiltProgramPreset,
} from './PrebuiltProgramsCatalog';
import { WorkoutPlayerView } from './WorkoutPlayerView';

const LAZY_SUBTAB_SKELETON_ROWS = 4;

const LazyWorkoutWizardView = lazy(() =>
  import('../../components/wizard/WorkoutWizardView').then((module) => ({
    default: module.WorkoutWizardView,
  }))
);

const LazyAnamnesticTriageWizard = lazy(() =>
  import('./AnamnesticTriageWizard').then((module) => ({
    default: module.AnamnesticTriageWizard,
  }))
);

const LazyTeamMicrocycleMDXView = lazy(() =>
  import('./TeamMicrocycleMDXView').then((module) => ({
    default: module.TeamMicrocycleMDXView,
  }))
);

const LazyReadinessDashboardView = lazy(() =>
  import('../readiness').then((module) => ({
    default: module.ReadinessDashboardView,
  }))
);

export type ProgrammingWorkspaceMode =
  | 'catalog'
  | 'player'
  | 'wizard'
  | 'anamnestic'
  | 'mdx_team'
  | 'readiness';

const DEFAULT_ANAMNESTIC_DURATION_MIN = 50;

/**
 * Converte una seduta generata dal Macrociclo Anamnestico Tier 2 in un `PrebuiltProgramPreset`
 * compatibile con `WorkoutPlayerView` per esecuzione live offline/online.
 *
 * @param sessionTitle Titolo della seduta selezionata dal macrociclo
 * @param exercises Esercizi formattati e validati dal triage clinico
 * @returns Oggetto `PrebuiltProgramPreset` pronto per il player
 */
function convertAnamnesticSessionToPreset(
  sessionTitle: string,
  exercises: readonly FormattedExercise[]
): PrebuiltProgramPreset {
  const mappedExercises: PrebuiltExercisePreset[] = exercises.map((ex) => {
    const defaultLoadKg = typeof ex.loadKg === 'number' && Number.isFinite(ex.loadKg) ? ex.loadKg : 0;
    const indicativeLoadLabel =
      defaultLoadKg > 0 ? `${defaultLoadKg} kg` : `RPE ${ex.rpe}`;
    return {
      exerciseId: ex.id,
      exerciseName: ex.name,
      primaryMuscle: ex.exerciseRef?.primaryMuscle ?? 'Generale',
      equipment: ex.exerciseRef?.equipment ?? 'Bilanciere / Manubri',
      sets: ex.sets,
      repsOrDuration: String(ex.reps),
      indicativeLoadLabel,
      defaultLoadKg,
      restSec: ex.restSec,
      technicalNote: ex.notes ?? `Tempo ${ex.tempo} | RPE ${ex.rpe}`,
    };
  });

  return {
    id: `anamnestic_session_${Date.now()}`,
    title: sessionTitle || 'Seduta Macrociclo Anamnestico',
    category: 'Sport',
    sport: 'Preparazione Atletica',
    levelLabel: 'Intermedio',
    frequencyPerWeek: 3,
    estimatedDurationMin: DEFAULT_ANAMNESTIC_DURATION_MIN,
    summary: 'Seduta estratta dal macrociclo periodizzato e validata dal triage clinico 119.',
    staticRationale: 'Protocollo validato dal classificatore ternario anti-esclusioni.',
    exercises: mappedExercises,
  };
}

export interface ProgrammingViewProps {
  /** Modalità di ingresso iniziale (es. `player` quando lanciato da Dashboard o `#workout-player`). */
  readonly initialMode?: ProgrammingWorkspaceMode;
  /** Identificativo opzionale della sessione giornaliera avviata dalla Dashboard. */
  readonly initialWorkoutId?: string | null;
  /** Titolo esplicito opzionale passato da calendario o deep-link al Player. */
  readonly initialTitleOverride?: string;
  /** Callback invocata quando l'utente esce dal player aperto in ingresso diretto. */
  readonly onExitDirectPlayer?: () => void;
}

/**
 * Componente principale del modulo Programmazione & Workout Player.
 *
 * @param props Modalità iniziale, eventuale ID/titolo scheda e callback uscita player
 * @returns Vista integrata (Catalogo/Player Base vs Scheda Rapida / Programmazione Clinica / Piano Squadra / Readiness)
 */
export const ProgrammingView: React.FC<ProgrammingViewProps> = ({
  initialMode,
  initialWorkoutId,
  initialTitleOverride,
  onExitDirectPlayer,
}) => {
  const { selectedAthlete } = useAthleteContext();
  const { isTier1, isTier3, tier, dataSilo } = useTier();

  const initialResolution = resolvePresetForDailyWorkout(initialWorkoutId);

  const [mode, setMode] = useState<ProgrammingWorkspaceMode>(() => {
    if (initialMode === 'player') {
      return 'player';
    }
    if (initialMode === 'mdx_team' && isTier3) {
      return 'mdx_team';
    }
    if (initialMode === 'readiness' && isTier3) {
      return 'readiness';
    }
    if ((initialMode === 'wizard' || initialMode === 'anamnestic') && !isTier1) {
      return initialMode;
    }
    return isTier1 ? 'catalog' : 'wizard';
  });

  const [selectedPreset, setSelectedPreset] = useState<PrebuiltProgramPreset | null>(
    () => (initialMode === 'player' ? initialResolution.preset : null)
  );
  const [playerTitleOverride, setPlayerTitleOverride] = useState<string | undefined>(
    () =>
      initialMode === 'player'
        ? initialTitleOverride ?? initialResolution.titleOverride
        : undefined
  );
  const [isFreeWorkout, setIsFreeWorkout] = useState<boolean>(
    () => initialMode === 'player' && initialResolution.preset === null
  );
  const [focusedTab, setFocusedTab] = useState<string | null>(null);
  const [savedAnamnesticMacrocycle, setSavedAnamnesticMacrocycle] =
    useState<MacrocycleTier2Response | null>(null);
  const [cardSavedNotice, setCardSavedNotice] = useState<string | null>(null);
  const prevInitialModeRef = useRef<ProgrammingWorkspaceMode | undefined>(initialMode);
  const returnModeAfterPlayerRef = useRef<ProgrammingWorkspaceMode>(isTier1 ? 'catalog' : 'wizard');

  // Azzera la notifica di salvataggio locale quando cambia l'atleta attivo
  useEffect(() => {
    setCardSavedNotice(null);
  }, [selectedAthlete?.id]);

  // Sincronizza ingressi diretti esterni e ritorno a initialMode === undefined (es. click "Workout" in Sidebar/BottomNav)
  useEffect(() => {
    const prevInitialMode = prevInitialModeRef.current;
    prevInitialModeRef.current = initialMode;

    if (initialMode === 'mdx_team' && isTier3) {
      setMode('mdx_team');
      return;
    }
    if (initialMode === 'readiness' && isTier3) {
      setMode('readiness');
      return;
    }
    if (initialMode === 'anamnestic' && !isTier1) {
      setMode('anamnestic');
      return;
    }
    if (initialMode === 'wizard' && !isTier1) {
      setMode('wizard');
      return;
    }
    if (initialMode === 'catalog') {
      setMode('catalog');
      return;
    }
    if (initialMode === undefined) {
      if (prevInitialMode !== undefined) {
        setMode(isTier1 ? 'catalog' : 'wizard');
      }
      return;
    }
    if (initialMode !== 'player') {
      return;
    }
    const resolved = resolvePresetForDailyWorkout(initialWorkoutId);
    setSelectedPreset(resolved.preset);
    setPlayerTitleOverride(initialTitleOverride ?? resolved.titleOverride);
    setIsFreeWorkout(resolved.preset === null);
    setMode('player');
  }, [initialMode, initialWorkoutId, initialTitleOverride, isTier1, isTier3]);

  // Protegge il confine Tier 1 e Tier 2 impedendo le viste riservate ai piani superiori
  useEffect(() => {
    if (
      isTier1 &&
      (mode === 'wizard' || mode === 'anamnestic' || mode === 'mdx_team' || mode === 'readiness')
    ) {
      setMode('catalog');
      return;
    }
    if (!isTier3 && (mode === 'mdx_team' || mode === 'readiness')) {
      setMode('wizard');
    }
  }, [isTier1, isTier3, mode]);

  const handleStartProgram = useCallback((preset: PrebuiltProgramPreset): void => {
    if (mode !== 'player') {
      returnModeAfterPlayerRef.current = mode;
    }
    setSelectedPreset(preset);
    setPlayerTitleOverride(undefined);
    setIsFreeWorkout(false);
    setCardSavedNotice(null);
    setMode('player');
    if (typeof window !== 'undefined' && window.location.hash !== '#workout-player') {
      window.history.replaceState(null, '', '#workout-player');
    }
  }, [mode]);

  const handleStartFreeWorkout = useCallback((): void => {
    if (mode !== 'player') {
      returnModeAfterPlayerRef.current = mode;
    }
    setSelectedPreset(null);
    setPlayerTitleOverride(undefined);
    setIsFreeWorkout(true);
    setCardSavedNotice(null);
    setMode('player');
    if (typeof window !== 'undefined' && window.location.hash !== '#workout-player') {
      window.history.replaceState(null, '', '#workout-player');
    }
  }, [mode]);

  const handleExitPlayer = useCallback((): void => {
    const fallbackMode = isTier1
      ? 'catalog'
      : returnModeAfterPlayerRef.current === 'player'
      ? 'wizard'
      : returnModeAfterPlayerRef.current;
    setMode(fallbackMode);
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#workout-player')) {
      window.history.replaceState(null, '', '#programmazione');
    }
    onExitDirectPlayer?.();
  }, [isTier1, onExitDirectPlayer]);

  /**
   * Aggiorna la conferma di salvataggio locale al completamento di una Card Certificata T7,
   * senza dichiarare una pubblicazione remota su Together Social finché il servizio non è collegato.
   *
   * @param card Card Certificata T7 salvata nello storico locale dell'atleta
   * @param sharedSummary Riepilogo sanitizzato opzionale preparato per una condivisione futura
   */
  const handleCardCompleted = useCallback(
    (card: CertifiedT7Card, sharedSummary?: ShareableT7Summary): void => {
      if (sharedSummary) {
        setCardSavedNotice(
          `Sessione "${sharedSummary.workoutTitle}" salvata nello storico locale. Il riepilogo privo di dati clinici è pronto per una condivisione esterna.`
        );
        return;
      }
      setCardSavedNotice(
        `Sessione "${card.sessionTitle}" salvata nello storico locale privato.`
      );
    },
    []
  );

  const handleLaunchAnamnesticSessionInPlayer = useCallback(
    (sessionTitle: string, exercises: readonly FormattedExercise[]): void => {
      const preset = convertAnamnesticSessionToPreset(sessionTitle, exercises);
      handleStartProgram(preset);
    },
    [handleStartProgram]
  );

  const handleSelectTabMode = useCallback(
    (nextMode: ProgrammingWorkspaceMode): void => {
      if (nextMode === 'player') {
        handleStartFreeWorkout();
        return;
      }
      setMode(nextMode);
      onExitDirectPlayer?.();
    },
    [handleStartFreeWorkout, onExitDirectPlayer]
  );

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setFocusedTab(id);
    }
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedTab(null);
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {!isTier1 && (
        <nav
          aria-label="Modalità Programmazione"
          style={{
            maxWidth: '1280px',
            width: '100%',
            margin: '0.75rem auto 0',
            padding: '0 1.25rem',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              gap: '0.5rem',
              padding: '0.45rem',
              borderRadius: '12px',
              backgroundColor: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            }}
          >
            <button
              type="button"
              aria-pressed={mode === 'wizard'}
              onClick={() => handleSelectTabMode('wizard')}
              onFocus={(e) => handleFocus('tab-wizard', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border:
                  mode === 'wizard'
                    ? '1px solid rgba(56, 189, 248, 0.55)'
                    : '1px solid transparent',
                backgroundColor: mode === 'wizard' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                color: mode === 'wizard' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedTab === 'tab-wizard'),
              }}
            >
              Scheda Rapida
            </button>

            <button
              type="button"
              aria-pressed={mode === 'anamnestic'}
              onClick={() => handleSelectTabMode('anamnestic')}
              onFocus={(e) => handleFocus('tab-anamnestic', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border:
                  mode === 'anamnestic'
                    ? '1px solid rgba(56, 189, 248, 0.55)'
                    : '1px solid transparent',
                backgroundColor:
                  mode === 'anamnestic' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                color: mode === 'anamnestic' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedTab === 'tab-anamnestic'),
              }}
            >
              Programmazione Clinica (6 Mesi)
            </button>

            {isTier3 && (
              <button
                type="button"
                aria-pressed={mode === 'mdx_team'}
                onClick={() => handleSelectTabMode('mdx_team')}
                onFocus={(e) => handleFocus('tab-mdx-team', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.9rem',
                  borderRadius: '8px',
                  border:
                    mode === 'mdx_team'
                      ? '1px solid rgba(56, 189, 248, 0.55)'
                      : '1px solid transparent',
                  backgroundColor:
                    mode === 'mdx_team' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                  color: mode === 'mdx_team' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedTab === 'tab-mdx-team'),
                }}
              >
                Piano squadra e stagione
              </button>
            )}

            {isTier3 && (
              <button
                type="button"
                aria-pressed={mode === 'readiness'}
                onClick={() => handleSelectTabMode('readiness')}
                onFocus={(e) => handleFocus('tab-readiness', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.9rem',
                  borderRadius: '8px',
                  border:
                    mode === 'readiness'
                      ? '1px solid rgba(56, 189, 248, 0.55)'
                      : '1px solid transparent',
                  backgroundColor:
                    mode === 'readiness' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                  color: mode === 'readiness' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedTab === 'tab-readiness'),
                }}
              >
                Readiness (6 Pilastri)
              </button>
            )}

            <button
              type="button"
              aria-pressed={mode === 'catalog'}
              onClick={() => handleSelectTabMode('catalog')}
              onFocus={(e) => handleFocus('tab-catalog', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border:
                  mode === 'catalog'
                    ? '1px solid rgba(56, 189, 248, 0.55)'
                    : '1px solid transparent',
                backgroundColor:
                  mode === 'catalog' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                color: mode === 'catalog' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedTab === 'tab-catalog'),
              }}
            >
              Schede Standard &amp; Player
            </button>

            <button
              type="button"
              aria-pressed={mode === 'player'}
              onClick={() => handleSelectTabMode('player')}
              onFocus={(e) => handleFocus('tab-player', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border:
                  mode === 'player'
                    ? '1px solid rgba(56, 189, 248, 0.55)'
                    : '1px solid transparent',
                backgroundColor: mode === 'player' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                color: mode === 'player' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedTab === 'tab-player'),
              }}
            >
              Avvia Workout Player
            </button>
          </div>
        </nav>
      )}

      {cardSavedNotice && (
        <div
          role="status"
          aria-live="polite"
          style={{
            maxWidth: '1280px',
            width: '100%',
            margin: '0 auto',
            padding: '0 1.25rem',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
              flexWrap: 'wrap',
              padding: '0.75rem 1rem',
              borderRadius: '12px',
              backgroundColor: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              color: '#a7f3d0',
              fontSize: '0.84rem',
              fontWeight: 600,
            }}
          >
            <span>{cardSavedNotice}</span>
            <button
              type="button"
              onClick={() => setCardSavedNotice(null)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.35rem 0.85rem',
                borderRadius: '8px',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                backgroundColor: SURFACE_CARD_BG,
                color: '#a7f3d0',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Chiudi
            </button>
          </div>
        </div>
      )}

      {mode === 'player' ? (
        <WorkoutPlayerView
          key={`${selectedAthlete?.id ?? 'default'}::${selectedPreset?.id ?? 'free'}::${playerTitleOverride ?? 'default'}`}
          initialProgram={selectedPreset}
          titleOverride={playerTitleOverride}
          isFreeWorkout={isFreeWorkout}
          onExitPlayer={handleExitPlayer}
          onCardCompleted={handleCardCompleted}
        />
      ) : mode === 'catalog' || isTier1 ? (
        <PrebuiltProgramsCatalog
          onStartProgram={handleStartProgram}
          onStartFreeWorkout={handleStartFreeWorkout}
          tier={tier}
          siloPartition={dataSilo}
        />
      ) : mode === 'anamnestic' ? (
        <Suspense fallback={<LoadingSkeleton rows={LAZY_SUBTAB_SKELETON_ROWS} />}>
          <LazyAnamnesticTriageWizard
            initialMacrocycle={savedAnamnesticMacrocycle}
            onMacrocycleGenerated={setSavedAnamnesticMacrocycle}
            onLaunchSessionInPlayer={handleLaunchAnamnesticSessionInPlayer}
          />
        </Suspense>
      ) : mode === 'mdx_team' && isTier3 ? (
        <Suspense fallback={<LoadingSkeleton rows={LAZY_SUBTAB_SKELETON_ROWS} />}>
          <LazyTeamMicrocycleMDXView
            onLaunchSessionInPlayer={handleLaunchAnamnesticSessionInPlayer}
          />
        </Suspense>
      ) : mode === 'readiness' && isTier3 ? (
        <Suspense fallback={<LoadingSkeleton rows={LAZY_SUBTAB_SKELETON_ROWS} />}>
          <LazyReadinessDashboardView />
        </Suspense>
      ) : (
        <Suspense fallback={<LoadingSkeleton rows={LAZY_SUBTAB_SKELETON_ROWS} />}>
          <LazyWorkoutWizardView />
        </Suspense>
      )}
    </div>
  );
};

export default ProgrammingView;
