/**
 * src/features/programming/WorkoutRestTimer.tsx
 * Cronometro inter-serie resiliente al blocco schermo iOS Safari PWA:
 * utilizza timestamp epoch assoluto (`targetEndEpochMs - Date.now()`), Web Worker dedicato
 * con fallback automatico `setInterval`, risincronizzazione su `visibilitychange` e
 * sblocco Web Audio API su gesto esplicito dell'utente per l'allarme sonoro a fine recupero.
 *
 * Conforme a:
 * - ADR-04 / FLOW-3A: Resilienza iOS background timer e zero drift.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 03: Grandezze temporali SI (`s`, `MM:SS`), zero NaN.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  getCommonFocusStyle,
} from '../../components/common/ui-state-utils';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { clampToRange, sanitizeNumeric } from '../../utils/metrology-guard';
import { NARROW_NO_BREAK_SPACE } from '../../utils/number-format';

// ============================================================================
// COSTANTI TIMER & AUDIO WEB API (REGOLA 02)
// ============================================================================

export const DEFAULT_REST_DURATION_SEC = 90;
export const MIN_REST_DURATION_SEC = 10;
export const MAX_REST_DURATION_SEC = 600;
export const REST_ADJUST_STEP_SEC = 15;
export const TIMER_TICK_INTERVAL_MS = 250;
export const MS_PER_SECOND = 1000;
export const SECONDS_PER_MINUTE_CLOCK = 60;
export const DEFAULT_REST_PRESETS_SEC: readonly number[] = Object.freeze([30, 60, 90, 120, 180]);

const BEEP_FREQUENCY_HZ = 880;
const BEEP_SECOND_FREQUENCY_HZ = 1174.66;
const BEEP_DURATION_SEC = 0.14;
const BEEP_GAIN_PEAK = 0.18;

const TIMER_WORKER_SOURCE = `
  let intervalId = null;
  self.onmessage = function(e) {
    if (e.data === 'start') {
      if (intervalId !== null) clearInterval(intervalId);
      intervalId = setInterval(function() { self.postMessage('tick'); }, ${TIMER_TICK_INTERVAL_MS});
    } else if (e.data === 'stop') {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    }
  };
`;

// ============================================================================
// FUNZIONI PURE DI CALCOLO EPOCH-BASED (ZERO DRIFT & ZERO NAN)
// ============================================================================

/**
 * Calcola i millisecondi residui confrontando `targetEndEpochMs` con l'orologio di sistema `nowMs`.
 * Previene qualsiasi deriva o congelamento del timer durante il background / screen lock iOS.
 *
 * @param targetEndEpochMs Timestamp assoluto target di fine recupero (ms) o `null`
 * @param nowMs Timestamp corrente in millisecondi (default `Date.now()`)
 * @returns Millisecondi rimanenti garantiti >= 0 e finiti
 */
export function computeRemainingTimerMs(
  targetEndEpochMs: number | null,
  nowMs: number = Date.now()
): number {
  if (targetEndEpochMs === null || !Number.isFinite(targetEndEpochMs)) {
    return 0;
  }
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  return Math.max(0, Math.round(targetEndEpochMs - safeNow));
}

/**
 * Formatta un intervallo residuo in millisecondi nella notazione cronometro `MM:SS`.
 *
 * @param remainingMs Millisecondi residui
 * @returns Stringa formattata `MM:SS` (mai `NaN`)
 */
export function formatTimerClock(remainingMs: number): string {
  const safeMs = Math.max(0, sanitizeNumeric(remainingMs, 0));
  const totalSeconds = Math.ceil(safeMs / MS_PER_SECOND);
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE_CLOCK);
  const seconds = totalSeconds % SECONDS_PER_MINUTE_CLOCK;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Crea un AudioContext browser-safe gestendo prefissi legacy WebKit per iOS Safari.
 *
 * @returns Istanza `AudioContext` oppure `null` in ambienti headless/non supportati
 */
function createBrowserAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Ctor = window.AudioContext ?? win.webkitAudioContext;
  if (typeof Ctor !== 'function') {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

// ============================================================================
// COMPONENTE WORKOUT REST TIMER
// ============================================================================

export interface WorkoutRestTimerProps {
  /** Durata iniziale di default in secondi. */
  readonly initialDurationSec?: number;
  /** Segnale incrementale esterno per avviare immediatamente il recupero con una durata specifica. */
  readonly triggerStartSignal?: { readonly id: number; readonly durationSec: number } | null;
  /** Callback opzionale al completamento del countdown. */
  readonly onTimerComplete?: () => void;
}

/**
 * Cronometro recuperi inter-serie con precisione al millisecondo via epoch diff e Web Worker,
 * allarme sonoro Web Audio sbloccato su gesture iOS e barra di avanzamento accessibile.
 *
 * @param props Durata iniziale, segnale esterno di avvio e callback fine recupero
 * @returns Widget Dark Cockpit con controlli touch >= 44px
 */
export const WorkoutRestTimer: React.FC<WorkoutRestTimerProps> = ({
  initialDurationSec = DEFAULT_REST_DURATION_SEC,
  triggerStartSignal = null,
  onTimerComplete,
}) => {
  const safeInitialSec = clampToRange(
    Math.round(sanitizeNumeric(initialDurationSec, DEFAULT_REST_DURATION_SEC)),
    MIN_REST_DURATION_SEC,
    MAX_REST_DURATION_SEC
  );

  const [durationSec, setDurationSec] = useState<number>(safeInitialSec);
  const [remainingMs, setRemainingMs] = useState<number>(safeInitialSec * MS_PER_SECOND);
  const [targetEndEpochMs, setTargetEndEpochMs] = useState<number | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [completedNotice, setCompletedNotice] = useState<boolean>(false);
  const [focusedBtn, setFocusedBtn] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const targetEndEpochMsRef = useRef<number | null>(targetEndEpochMs);
  targetEndEpochMsRef.current = targetEndEpochMs;
  const onTimerCompleteRef = useRef(onTimerComplete);
  onTimerCompleteRef.current = onTimerComplete;
  const lastTriggerIdRef = useRef<number | null>(null);

  // Rilascia l'AudioContext allo smontaggio per evitare leak delle risorse audio del browser
  useEffect(() => {
    return () => {
      const ctx = audioCtxRef.current;
      if (ctx) {
        void ctx.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  /** Sblocca l'AudioContext sincrono dentro una user gesture iOS Safari. */
  const unlockAudioOnGesture = useCallback((): void => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = createBrowserAudioContext();
    }
    const ctx = audioCtxRef.current;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }, []);

  /** Riproduce un doppio segnale acustico discreto al termine del recupero. */
  const playCompletionBeep = useCallback((): void => {
    const ctx = audioCtxRef.current;
    if (!ctx) {
      return;
    }
    try {
      const startAt = ctx.currentTime;
      const playTone = (freq: number, offsetSec: number): void => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startAt + offsetSec);
        gain.gain.setValueAtTime(BEEP_GAIN_PEAK, startAt + offsetSec);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          startAt + offsetSec + BEEP_DURATION_SEC
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt + offsetSec);
        osc.stop(startAt + offsetSec + BEEP_DURATION_SEC);
      };
      playTone(BEEP_FREQUENCY_HZ, 0);
      playTone(BEEP_SECOND_FREQUENCY_HZ, 0.18);
    } catch {
      // Ignora errori AudioContext in ambienti non interattivi
    }
  }, []);

  /** Avvia o riavvia il countdown per una durata specifica in secondi. */
  const startTimerWithDuration = useCallback(
    (nextSeconds: number): void => {
      unlockAudioOnGesture();
      const clampedSec = clampToRange(
        Math.round(sanitizeNumeric(nextSeconds, DEFAULT_REST_DURATION_SEC)),
        MIN_REST_DURATION_SEC,
        MAX_REST_DURATION_SEC
      );
      const nextRemainingMs = clampedSec * MS_PER_SECOND;
      const nextTargetEpochMs = Date.now() + nextRemainingMs;
      targetEndEpochMsRef.current = nextTargetEpochMs;
      setDurationSec(clampedSec);
      setRemainingMs(nextRemainingMs);
      setTargetEndEpochMs(nextTargetEpochMs);
      setCompletedNotice(false);
      setIsRunning(true);
    },
    [unlockAudioOnGesture]
  );

  // Reazione a trigger esterno (es. utente spunta una serie nel Workout Player)
  useEffect(() => {
    if (!triggerStartSignal || triggerStartSignal.id === lastTriggerIdRef.current) {
      return;
    }
    lastTriggerIdRef.current = triggerStartSignal.id;
    startTimerWithDuration(triggerStartSignal.durationSec);
  }, [triggerStartSignal, startTimerWithDuration]);

  // Motore Web Worker + fallback setInterval + visibilitychange resync (legge il target da ref senza ricreare il Worker)
  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const syncClock = (): void => {
      const currentTargetEpochMs = targetEndEpochMsRef.current;
      if (currentTargetEpochMs === null) {
        return;
      }
      const nextRemaining = computeRemainingTimerMs(currentTargetEpochMs, Date.now());
      setRemainingMs(nextRemaining);
      if (nextRemaining <= 0) {
        targetEndEpochMsRef.current = null;
        setIsRunning(false);
        setTargetEndEpochMs(null);
        setCompletedNotice(true);
        playCompletionBeep();
        onTimerCompleteRef.current?.();
      }
    };

    syncClock();

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;

    if (
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const blob = new Blob([TIMER_WORKER_SOURCE], { type: 'application/javascript' });
        workerUrl = URL.createObjectURL(blob);
        worker = new Worker(workerUrl);
        worker.onmessage = () => {
          syncClock();
        };
        worker.postMessage('start');
      } catch {
        worker = null;
      }
    }

    if (!worker) {
      fallbackInterval = setInterval(syncClock, TIMER_TICK_INTERVAL_MS);
    }

    const handleVisibilityChange = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        syncClock();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (worker) {
        worker.postMessage('stop');
        worker.terminate();
      }
      if (workerUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(workerUrl);
      }
      if (fallbackInterval !== null) {
        clearInterval(fallbackInterval);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [isRunning, playCompletionBeep]);

  const handleTogglePlayPause = useCallback((): void => {
    unlockAudioOnGesture();
    if (isRunning) {
      const snapped = computeRemainingTimerMs(targetEndEpochMsRef.current, Date.now());
      targetEndEpochMsRef.current = null;
      setRemainingMs(snapped);
      setTargetEndEpochMs(null);
      setIsRunning(false);
      return;
    }

    const baseRemaining =
      remainingMs > 0 ? remainingMs : durationSec * MS_PER_SECOND;
    const nextTargetEpochMs = Date.now() + baseRemaining;
    targetEndEpochMsRef.current = nextTargetEpochMs;
    setRemainingMs(baseRemaining);
    setTargetEndEpochMs(nextTargetEpochMs);
    setCompletedNotice(false);
    setIsRunning(true);
  }, [isRunning, remainingMs, durationSec, unlockAudioOnGesture]);

  const handleReset = useCallback((): void => {
    targetEndEpochMsRef.current = null;
    setIsRunning(false);
    setTargetEndEpochMs(null);
    setCompletedNotice(false);
    setRemainingMs(durationSec * MS_PER_SECOND);
  }, [durationSec]);

  const handleAdjustSeconds = useCallback(
    (deltaSec: number): void => {
      unlockAudioOnGesture();
      const activeTarget = targetEndEpochMsRef.current;
      if (isRunning && activeTarget !== null) {
        const currentRem = computeRemainingTimerMs(activeTarget, Date.now());
        const nextRem = clampToRange(
          currentRem + deltaSec * MS_PER_SECOND,
          MIN_REST_DURATION_SEC * MS_PER_SECOND,
          MAX_REST_DURATION_SEC * MS_PER_SECOND
        );
        const nextTargetEpochMs = Date.now() + nextRem;
        targetEndEpochMsRef.current = nextTargetEpochMs;
        setRemainingMs(nextRem);
        setTargetEndEpochMs(nextTargetEpochMs);
        return;
      }

      const nextDuration = clampToRange(
        durationSec + deltaSec,
        MIN_REST_DURATION_SEC,
        MAX_REST_DURATION_SEC
      );
      setDurationSec(nextDuration);
      setRemainingMs(nextDuration * MS_PER_SECOND);
      setCompletedNotice(false);
    },
    [isRunning, durationSec, unlockAudioOnGesture]
  );

  const handleFocus = useCallback((id: string, event: React.FocusEvent<HTMLButtonElement>): void => {
    if (isKeyboardFocusTarget(event.currentTarget)) {
      setFocusedBtn(id);
    }
  }, []);

  const handleBlur = useCallback((): void => {
    setFocusedBtn(null);
  }, []);

  const totalMs = Math.max(MS_PER_SECOND, durationSec * MS_PER_SECOND);
  const progressPct = clampToRange(
    Math.round(((totalMs - remainingMs) / totalMs) * 100),
    0,
    100
  );

  return (
    <section
      aria-label="Timer Recupero Inter-Serie"
      style={{
        padding: '1rem',
        borderRadius: '14px',
        backgroundColor: SURFACE_CARD_BG,
        border: completedNotice
          ? '1px solid rgba(52, 211, 153, 0.7)'
          : `1px solid ${SURFACE_BORDER_SUBTLE}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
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
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              color: ACCENT_CYAN,
            }}
          >
            Recupero Inter-Serie (Epoch Safe)
          </span>
          <div
            role="timer"
            aria-live="off"
            style={{
              fontSize: '2rem',
              fontWeight: 800,
              color: completedNotice ? '#34d399' : TEXT_PRIMARY_CONTRAST,
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1.1,
            }}
          >
            {formatTimerClock(remainingMs)}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handleAdjustSeconds(-REST_ADJUST_STEP_SEC)}
            onFocus={(e) => handleFocus('timer-minus', e)}
            onBlur={handleBlur}
            aria-label={`Riduci recupero di ${REST_ADJUST_STEP_SEC} secondi`}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              minWidth: '56px',
              padding: '0.45rem 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'timer-minus'),
            }}
          >
            -{REST_ADJUST_STEP_SEC}{NARROW_NO_BREAK_SPACE}s
          </button>

          <button
            type="button"
            onClick={() => handleAdjustSeconds(REST_ADJUST_STEP_SEC)}
            onFocus={(e) => handleFocus('timer-plus', e)}
            onBlur={handleBlur}
            aria-label={`Aumenta recupero di ${REST_ADJUST_STEP_SEC} secondi`}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              minWidth: '56px',
              padding: '0.45rem 0.75rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'timer-plus'),
            }}
          >
            +{REST_ADJUST_STEP_SEC}{NARROW_NO_BREAK_SPACE}s
          </button>

          <button
            type="button"
            onClick={handleTogglePlayPause}
            onFocus={(e) => handleFocus('timer-toggle', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 1rem',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.5)',
              backgroundColor: isRunning
                ? 'rgba(240, 180, 41, 0.16)'
                : 'rgba(56, 189, 248, 0.18)',
              color: isRunning ? '#F0B429' : ACCENT_CYAN,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'timer-toggle'),
            }}
          >
            {isRunning ? 'Pausa' : 'Avvia Timer'}
          </button>

          <button
            type="button"
            onClick={handleReset}
            onFocus={(e) => handleFocus('timer-reset', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.8rem',
              borderRadius: '8px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_DARK_BG,
              color: TEXT_SECONDARY_CONTRAST,
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedBtn === 'timer-reset'),
            }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Barra di Avanzamento Recupero */}
      <div
        aria-hidden="true"
        style={{
          height: '6px',
          width: '100%',
          borderRadius: '999px',
          backgroundColor: SURFACE_DARK_BG,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPct}%`,
            backgroundColor: completedNotice ? '#34d399' : ACCENT_CYAN,
            transition: 'width 200ms linear',
          }}
        />
      </div>

      {/* Preset Rapidi Recupero */}
      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>Preset:</span>
        {DEFAULT_REST_PRESETS_SEC.map((presetSec) => {
          const isCurrent = durationSec === presetSec;
          return (
            <button
              key={presetSec}
              type="button"
              aria-pressed={isCurrent}
              onClick={() => startTimerWithDuration(presetSec)}
              onFocus={(e) => handleFocus(`preset-${presetSec}`, e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.3rem 0.7rem',
                borderRadius: '8px',
                border: isCurrent
                  ? '1px solid rgba(56, 189, 248, 0.6)'
                  : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: isCurrent ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
                color: isCurrent ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                ...getCommonFocusStyle(focusedBtn === `preset-${presetSec}`),
              }}
            >
              {presetSec}{NARROW_NO_BREAK_SPACE}s
            </button>
          );
        })}
      </div>

      {completedNotice && (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: '0.55rem 0.8rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            color: '#6ee7b7',
            fontSize: '0.82rem',
            fontWeight: 700,
          }}
        >
          Recupero completato: pronto per la serie successiva.
        </div>
      )}
    </section>
  );
};

export default WorkoutRestTimer;
