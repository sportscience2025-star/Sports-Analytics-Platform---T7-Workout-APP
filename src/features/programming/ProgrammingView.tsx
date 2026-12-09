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

import React, { useState, useCallback, useEffect } from 'react';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { WorkoutWizardView } from '../../components/wizard/WorkoutWizardView';
import {
  PrebuiltProgramsCatalog,
  resolvePresetForDailyWorkout,
  type PrebuiltProgramPreset,
} from './PrebuiltProgramsCatalog';
import { WorkoutPlayerView } from './WorkoutPlayerView';

export type ProgrammingWorkspaceMode = 'catalog' | 'player' | 'wizard';

export interface ProgrammingViewProps {
  /** Modalita di ingresso iniziale (es. `player` quando lanciato da Control Room o `#workout-player`). */
  readonly initialMode?: ProgrammingWorkspaceMode;
  /** Identificativo opzionale della sessione giornaliera avviata dalla Control Room. */
  readonly initialWorkoutId?: string | null;
  /** Callback invocata quando l utente esce dal player aperto in ingresso diretto. */
  readonly onExitDirectPlayer?: () => void;
}

/**
 * Componente principale del modulo Programmazione & Workout Player.
 *
 * @param props Modalita iniziale, eventuale ID scheda Control Room e callback uscita player
 * @returns Vista integrata Tier-aware (Catalogo/Player Tier 1 vs +Wizard Tier 2/3)
 */
export const ProgrammingView: React.FC<ProgrammingViewProps> = ({
  initialMode,
  initialWorkoutId,
  onExitDirectPlayer,
}) => {
  const { isTier1, tier, dataSilo } = useTier();

  const initialResolution = resolvePresetForDailyWorkout(initialWorkoutId);

  const [mode, setMode] = useState<ProgrammingWorkspaceMode>(() => {
    if (initialMode === 'player') {
      return 'player';
    }
    if (initialMode === 'wizard' && !isTier1) {
      return 'wizard';
    }
    return isTier1 ? 'catalog' : 'wizard';
  });

  const [selectedPreset, setSelectedPreset] = useState<PrebuiltProgramPreset | null>(
    () => (initialMode === 'player' ? initialResolution.preset : null)
  );
  const [playerTitleOverride, setPlayerTitleOverride] = useState<string | undefined>(
    () => (initialMode === 'player' ? initialResolution.titleOverride : undefined)
  );
  const [isFreeWorkout, setIsFreeWorkout] = useState<boolean>(
    () => initialMode === 'player' && initialResolution.preset === null
  );
  const [focusedTab, setFocusedTab] = useState<string | null>(null);

  // Sincronizza ingressi diretti esterni (es. #workout-player o Avvia Sessione da Control Room)
  useEffect(() => {
    if (initialMode !== 'player') {
      return;
    }
    const resolved = resolvePresetForDailyWorkout(initialWorkoutId);
    setSelectedPreset(resolved.preset);
    setPlayerTitleOverride(resolved.titleOverride);
    setIsFreeWorkout(resolved.preset === null);
    setMode('player');
  }, [initialMode, initialWorkoutId]);

  // Protegge il confine Tier 1 impedendo la vista Wizard avanzata
  useEffect(() => {
    if (isTier1 && mode === 'wizard') {
      setMode('catalog');
    }
  }, [isTier1, mode]);

  const handleStartProgram = useCallback((preset: PrebuiltProgramPreset): void => {
    setSelectedPreset(preset);
    setPlayerTitleOverride(undefined);
    setIsFreeWorkout(false);
    setMode('player');
    if (typeof window !== 'undefined' && window.location.hash !== '#workout-player') {
      window.history.replaceState(null, '', '#workout-player');
    }
  }, []);

  const handleStartFreeWorkout = useCallback((): void => {
    setSelectedPreset(null);
    setPlayerTitleOverride(undefined);
    setIsFreeWorkout(true);
    setMode('player');
    if (typeof window !== 'undefined' && window.location.hash !== '#workout-player') {
      window.history.replaceState(null, '', '#workout-player');
    }
  }, []);

  const handleExitPlayer = useCallback((): void => {
    setMode('catalog');
    if (typeof window !== 'undefined' && window.location.hash === '#workout-player') {
      window.history.replaceState(null, '', '#programmazione');
    }
    onExitDirectPlayer?.();
  }, [onExitDirectPlayer]);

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
          aria-label="Modalita Programmazione"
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
              Generatore Macrocicli
            </button>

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

      {mode === 'player' ? (
        <WorkoutPlayerView
          key={`${selectedPreset?.id ?? 'free'}::${playerTitleOverride ?? 'default'}`}
          initialProgram={selectedPreset}
          titleOverride={playerTitleOverride}
          isFreeWorkout={isFreeWorkout}
          onExitPlayer={handleExitPlayer}
        />
      ) : mode === 'catalog' || isTier1 ? (
        <PrebuiltProgramsCatalog
          onStartProgram={handleStartProgram}
          onStartFreeWorkout={handleStartFreeWorkout}
          tier={tier}
          siloPartition={dataSilo}
        />
      ) : (
        <WorkoutWizardView />
      )}
    </div>
  );
};

export default ProgrammingView;
