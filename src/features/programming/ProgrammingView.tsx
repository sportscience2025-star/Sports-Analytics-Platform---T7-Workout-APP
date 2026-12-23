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
import {
  PROGRAMMING_MODULE_ID,
  buildWorkoutPlayerHash,
  pushBrowserHash,
  syncBrowserHash,
} from '../../routing';
import type { AppModuleId } from '../../types';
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
import { FREE_WORKOUT_SESSION_KEY, WorkoutPlayerView } from './WorkoutPlayerView';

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
const WORKOUT_ID_SANITIZE_REGEX = /[^a-z0-9]+/gi;

/**
 * Converte una stringa arbitraria (es. titolo o ID seduta) in uno slug sicuro per `workoutId`.
 *
 * @param raw Valore sorgente da normalizzare
 * @param fallback Prefisso di ripiego se la stringa risulta vuota
 * @returns Identificativo pulito utilizzabile in query string e chiavi bozza
 */
function buildCleanWorkoutId(raw: string, fallback: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(WORKOUT_ID_SANITIZE_REGEX, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : fallback;
}

/**
 * Converte una seduta generata dal Macrociclo Anamnestico Tier 2 o dal Wizard in un `PrebuiltProgramPreset`
 * compatibile con `WorkoutPlayerView` per esecuzione live offline/online.
 *
 * @param sessionTitle Titolo della seduta selezionata
 * @param exercises Esercizi formattati e validati
 * @param explicitWorkoutId ID deterministico opzionale per isolare la bozza della sessione
 * @returns Oggetto `PrebuiltProgramPreset` pronto per il player
 */
function convertAnamnesticSessionToPreset(
  sessionTitle: string,
  exercises: readonly FormattedExercise[],
  explicitWorkoutId?: string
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

  const resolvedId = explicitWorkoutId
    ? buildCleanWorkoutId(explicitWorkoutId, `session-${Date.now()}`)
    : buildCleanWorkoutId(sessionTitle, `anamnestic-session-${Date.now()}`);

  return {
    id: resolvedId,
    title: sessionTitle || 'Seduta Macrociclo Anamnestico',
    category: 'Sport',
    sport: 'Preparazione Atletica',
    levelLabel: 'Intermedio',
    frequencyPerWeek: 3,
    estimatedDurationMin: DEFAULT_ANAMNESTIC_DURATION_MIN,
    summary: 'Seduta estratta dalla programmazione attiva e pronta per il tracciamento live.',
    staticRationale: 'Protocollo validato dalla pianificazione strutturata.',
    exercises: mappedExercises,
  };
}

export interface ProgrammingViewProps {
  /** Modalità di ingresso iniziale (es. `player` quando lanciato da Dashboard o `#workout-player`). */
  readonly initialMode?: ProgrammingWorkspaceMode;
  /** Identificativo opzionale della sessione giornaliera avviata dalla Dashboard o Calendario. */
  readonly initialWorkoutId?: string | null;
  /** Titolo esplicito opzionale passato da calendario o deep-link al Player. */
  readonly initialTitleOverride?: string;
  /** Modulo di origine derivato dal parametro query `from` per il pulsante Indietro. */
  readonly returnModule?: AppModuleId;
  /** Callback invocata quando l'utente esce dal player aperto in ingresso diretto. */
  readonly onExitDirectPlayer?: () => void;
}

/**
 * Componente principale del modulo Programmazione & Workout Player.
 *
 * @param props Modalità iniziale, eventuale ID/titolo scheda, modulo di origine e callback uscita player
 * @returns Vista integrata (Catalogo/Player Base vs Scheda Rapida / Programmazione Clinica / Piano Squadra / Readiness)
 */
export const ProgrammingView: React.FC<ProgrammingViewProps> = ({
  initialMode,
  initialWorkoutId,
  initialTitleOverride,
  returnModule,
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
  const [activeSessionKey, setActiveSessionKey] = useState<string>(() => {
    const cleanId = initialWorkoutId?.trim();
    if (cleanId) {
      return cleanId;
    }
    if (initialResolution.preset?.id) {
      return initialResolution.preset.id;
    }
    return FREE_WORKOUT_SESSION_KEY;
  });
  const [playerReturnModule, setPlayerReturnModule] = useState<AppModuleId | undefined>(
    () => (initialMode === 'player' ? returnModule : undefined)
  );
  const [focusedTab, setFocusedTab] = useState<string | null>(null);
  const [savedAnamnesticMacrocycle, setSavedAnamnesticMacrocycle] =
    useState<MacrocycleTier2Response | null>(null);
  const [cardSavedNotice, setCardSavedNotice] = useState<string | null>(null);
  const prevInitialModeRef = useRef<ProgrammingWorkspaceMode | undefined>(initialMode);
  const returnModeAfterPlayerRef = useRef<ProgrammingWorkspaceMode>(isTier1 ? 'catalog' : 'wizard');
  const launchedExternallyRef = useRef<boolean>(initialMode === 'player');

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
    const cleanWorkoutId = initialWorkoutId?.trim();
    launchedExternallyRef.current = true;
    setSelectedPreset(resolved.preset);
    setPlayerTitleOverride(initialTitleOverride ?? resolved.titleOverride);
    setIsFreeWorkout(resolved.preset === null);
    setActiveSessionKey(cleanWorkoutId || resolved.preset?.id || FREE_WORKOUT_SESSION_KEY);
    setPlayerReturnModule(returnModule);
    setMode('player');
  }, [initialMode, initialWorkoutId, initialTitleOverride, returnModule, isTier1, isTier3]);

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

  const handleStartProgram = useCallback(
    (preset: PrebuiltProgramPreset, originModule: AppModuleId = 'catalog'): void => {
      if (mode !== 'player') {
        returnModeAfterPlayerRef.current = mode;
      }
      const nextSessionKey = buildCleanWorkoutId(preset.id, FREE_WORKOUT_SESSION_KEY);
      launchedExternallyRef.current = false;
      setSelectedPreset(preset);
      setPlayerTitleOverride(undefined);
      setIsFreeWorkout(false);
      setActiveSessionKey(nextSessionKey);
      setPlayerReturnModule(originModule);
      setCardSavedNotice(null);
      setMode('player');
      pushBrowserHash(
        buildWorkoutPlayerHash({
          workoutId: nextSessionKey,
          title: preset.title,
          from: originModule,
        })
      );
    },
    [mode]
  );

  const handleStartFreeWorkout = useCallback(
    (originModule: AppModuleId = isTier1 ? 'catalog' : 'programming'): void => {
      if (mode !== 'player') {
        returnModeAfterPlayerRef.current = mode;
      }
      launchedExternallyRef.current = false;
      setSelectedPreset(null);
      setPlayerTitleOverride(undefined);
      setIsFreeWorkout(true);
      setActiveSessionKey(FREE_WORKOUT_SESSION_KEY);
      setPlayerReturnModule(originModule);
      setCardSavedNotice(null);
      setMode('player');
      pushBrowserHash(
        buildWorkoutPlayerHash({
          workoutId: FREE_WORKOUT_SESSION_KEY,
          from: originModule,
        })
      );
    },
    [isTier1, mode]
  );

  const handleExitPlayer = useCallback((): void => {
    const effectiveOrigin = playerReturnModule ?? returnModule;
    if (
      effectiveOrigin &&
      effectiveOrigin !== PROGRAMMING_MODULE_ID &&
      (effectiveOrigin !== 'catalog' || launchedExternallyRef.current)
    ) {
      launchedExternallyRef.current = false;
      onExitDirectPlayer?.();
      return;
    }
    const fallbackMode = isTier1
      ? 'catalog'
      : returnModeAfterPlayerRef.current === 'player'
      ? 'wizard'
      : returnModeAfterPlayerRef.current;
    launchedExternallyRef.current = false;
    setPlayerReturnModule(undefined);
    setMode(fallbackMode);
    syncBrowserHash(PROGRAMMING_MODULE_ID, true);
    onExitDirectPlayer?.();
  }, [isTier1, onExitDirectPlayer, playerReturnModule, returnModule]);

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
    (sessionTitle: string, exercises: readonly FormattedExercise[], sessionId?: string): void => {
      const preset = convertAnamnesticSessionToPreset(sessionTitle, exercises, sessionId);
      handleStartProgram(preset, 'programming');
    },
    [handleStartProgram]
  );

  const handleSelectTabMode = useCallback(
    (nextMode: ProgrammingWorkspaceMode): void => {
      if (nextMode === 'player') {
        handleStartFreeWorkout('programming');
        return;
      }
      setPlayerReturnModule(undefined);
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
              aria-label="Avvia Workout Player (Workout Libero)"
              title="Azione secondaria: avvia un Workout Libero separato dalle schede pianificate"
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
                    : `1px dashed ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: mode === 'player' ? 'rgba(56, 189, 248, 0.14)' : 'transparent',
                color: mode === 'player' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedTab === 'tab-player'),
              }}
            >
              Avvia Workout Player (Libero)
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
          key={`${selectedAthlete?.id ?? 'default'}::${activeSessionKey}::${playerTitleOverride ?? 'default'}`}
          initialProgram={selectedPreset}
          titleOverride={playerTitleOverride}
          isFreeWorkout={isFreeWorkout}
          sessionKey={activeSessionKey}
          returnModule={playerReturnModule ?? returnModule}
          onExitPlayer={handleExitPlayer}
          onCardCompleted={handleCardCompleted}
        />
      ) : mode === 'catalog' || isTier1 ? (
        <PrebuiltProgramsCatalog
          onStartProgram={(preset) => handleStartProgram(preset, 'catalog')}
          onStartFreeWorkout={() => handleStartFreeWorkout('catalog')}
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
          <LazyWorkoutWizardView
            onLaunchSessionInPlayer={(sessionTitle, exercises, sessionId) =>
              handleLaunchAnamnesticSessionInPlayer(sessionTitle, exercises, sessionId)
            }
          />
        </Suspense>
      )}
    </div>
  );
};

export default ProgrammingView;
