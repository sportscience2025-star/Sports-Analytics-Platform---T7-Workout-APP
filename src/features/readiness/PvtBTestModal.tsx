/**
 * src/features/readiness/PvtBTestModal.tsx
 * Modale accessibile WAI-ARIA per la somministrazione del test di vigilanza psicomotoria PVT-B (3 minuti).
 * - Selettore contesto: Mattutino a Digiuno vs Pre-Sessione Acuta
 * - Acquisizione stimolo visivo sincronizzata con `requestAnimationFrame` e `pointerdown.timeStamp`
 * - ISI randomizzato nell'intervallo [1000..4000 ms]
 * - Invalidazione automatica su perdita visibilità scheda (`visibilitychange` / `document.hidden`)
 * - Completamento anticipato disponibile per validazione rapida o prove interrotte.
 *
 * Conforme ad ADR-01, Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano corretto con accenti, target >= 44px).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
  type PvtBMetrics,
  type TestingContext,
} from '../../types/readiness';
import {
  PVTB_MAX_ISI_MS,
  PVTB_MIN_ISI_MS,
  computePvtBMetricsFromTrials,
  type PvtBTrialInput,
} from '../../services/api/readiness-client';
import { useModalDialog } from '../../hooks/useModalDialog';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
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
} from '../../components/common/ui-state-utils';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE MODALE PVT-B (REGOLA 02)
// ============================================================================

export const PVTB_MODAL_MAX_WIDTH_PX = 640;
export const PVTB_MODAL_Z_INDEX = 1350;
export const PVTB_MODAL_RADIUS_PX = 16;
export const PVTB_MODAL_BACKDROP_BG = 'rgba(5, 7, 10, 0.84)';
export const PVTB_STIMULUS_AREA_MIN_HEIGHT_PX = 180;
export const PVTB_TIMER_TICK_MS = 250;
export const PVTB_PREMATURE_TAP_RT_MS = 50;
export const PVTB_CLOCK_DRIFT_GUARD_MS = 60000;

type PvtBPhase = 'ready' | 'waiting_isi' | 'stimulus_active' | 'invalidated' | 'completed';

export interface PvtBTestModalProps {
  /** Controlla l'apertura della modale PVT-B. */
  readonly isOpen: boolean;
  /** Contesto iniziale preselezionato (`morning_fasted` o `pre_session_acute`). */
  readonly initialContext?: TestingContext;
  /** Nome leggibile dell'atleta sotto osservazione. */
  readonly athleteName: string;
  /** Callback invocata alla chiusura della modale. */
  readonly onClose: () => void;
  /** Callback invocata al salvataggio dei risultati calcolati. */
  readonly onSubmitMetrics: (
    metrics: PvtBMetrics,
    trials: readonly PvtBTrialInput[],
    wasTabHidden: boolean
  ) => void;
}

/**
 * Calcola un intervallo inter-stimolo (ISI) casuale nell'intervallo [1000..4000 ms].
 *
 * @returns Durata ISI intera in millisecondi
 */
function generateRandomIsiMs(): number {
  const span = PVTB_MAX_ISI_MS - PVTB_MIN_ISI_MS;
  return Math.round(PVTB_MIN_ISI_MS + Math.random() * span);
}

/**
 * Formatta i secondi residui nel formato `MM:SS`.
 *
 * @param totalSeconds - Secondi rimanenti
 * @returns Stringa formattata `MM:SS`
 */
function formatCountdownSec(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  const paddedSec = seconds < 10 ? `0${seconds}` : `${seconds}`;
  return `0${minutes}:${paddedSec}`;
}

/**
 * Modale accessibile WAI-ARIA per la somministrazione del test PVT-B (3 minuti).
 *
 * @param props - Stato apertura, contesto iniziale, nome atleta e callback di chiusura/invio
 * @returns Finestra di dialogo modale accessibile oppure `null` se chiusa
 */
export const PvtBTestModal: React.FC<PvtBTestModalProps> = ({
  isOpen,
  initialContext = 'pre_session_acute',
  athleteName,
  onClose,
  onSubmitMetrics,
}) => {
  const [context, setContext] = useState<TestingContext>(initialContext);
  const [phase, setPhase] = useState<PvtBPhase>('ready');
  const [trials, setTrials] = useState<readonly PvtBTrialInput[]>([]);
  const [wasTabHidden, setWasTabHidden] = useState<boolean>(false);
  const [remainingSec, setRemainingSec] = useState<number>(
    Number(PVTB_STANDARD_TEST_DURATION_SEC)
  );
  const [lastFeedback, setLastFeedback] = useState<string>(
    'Premi Avvia Test e tocca il riquadro appena compare lo stimolo numerico.'
  );
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const isiTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const stimulusShownRafTimestampRef = useRef<number>(0);
  const stimulusShownPerfRef = useRef<number>(0);
  const currentIsiMsRef = useRef<number>(PVTB_MIN_ISI_MS);
  const testStartPerfRef = useRef<number>(0);

  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
  });

  const clearScheduledTimers = useCallback((): void => {
    if (isiTimeoutRef.current !== null) {
      clearTimeout(isiTimeoutRef.current);
      isiTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const resetSession = useCallback((): void => {
    clearScheduledTimers();
    setPhase('ready');
    setTrials([]);
    setWasTabHidden(false);
    setRemainingSec(Number(PVTB_STANDARD_TEST_DURATION_SEC));
    setLastFeedback(
      'Premi Avvia Test e tocca il riquadro appena compare lo stimolo numerico.'
    );
  }, [clearScheduledTimers]);

  useEffect(() => {
    if (isOpen) {
      setContext(initialContext);
      resetSession();
    } else {
      clearScheduledTimers();
    }
    return () => {
      clearScheduledTimers();
    };
  }, [isOpen, initialContext, resetSession, clearScheduledTimers]);

  const scheduleNextStimulus = useCallback((): void => {
    if (isiTimeoutRef.current !== null) {
      clearTimeout(isiTimeoutRef.current);
    }
    const nextIsiMs = generateRandomIsiMs();
    currentIsiMsRef.current = nextIsiMs;
    setPhase('waiting_isi');

    isiTimeoutRef.current = setTimeout(() => {
      isiTimeoutRef.current = null;
      if (typeof requestAnimationFrame === 'function') {
        rafIdRef.current = requestAnimationFrame((rafTimestamp: number) => {
          rafIdRef.current = null;
          stimulusShownRafTimestampRef.current = rafTimestamp;
          stimulusShownPerfRef.current =
            typeof performance !== 'undefined' ? performance.now() : Date.now();
          setPhase('stimulus_active');
        });
      } else {
        const fallbackNow =
          typeof performance !== 'undefined' ? performance.now() : Date.now();
        stimulusShownRafTimestampRef.current = fallbackNow;
        stimulusShownPerfRef.current = fallbackNow;
        setPhase('stimulus_active');
      }
    }, nextIsiMs);
  }, []);

  // Monitoraggio rigoroso visibilità scheda durante il test attivo
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      return;
    }
    const isRunning = phase === 'waiting_isi' || phase === 'stimulus_active';
    if (!isRunning) {
      return;
    }

    const handleVisibilityChange = (): void => {
      if (document.hidden) {
        clearScheduledTimers();
        setWasTabHidden(true);
        setPhase('invalidated');
        setLastFeedback(
          'Prova invalidata automaticamente: la scheda del browser ha perso visibilità durante il test. Ripetere la prova senza cambiare finestra.'
        );
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isOpen, phase, clearScheduledTimers]);

  const startTest = useCallback((): void => {
    clearScheduledTimers();
    setTrials([]);
    setWasTabHidden(false);
    setRemainingSec(Number(PVTB_STANDARD_TEST_DURATION_SEC));
    setLastFeedback('Attendi lo stimolo visivo nel riquadro centrale.');

    testStartPerfRef.current =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    countdownIntervalRef.current = setInterval(() => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsedSec = (now - testStartPerfRef.current) / 1000;
      const nextRemaining = Math.max(
        0,
        Math.ceil(Number(PVTB_STANDARD_TEST_DURATION_SEC) - elapsedSec)
      );
      setRemainingSec(nextRemaining);

      if (nextRemaining <= 0) {
        clearScheduledTimers();
        setPhase('completed');
        setLastFeedback('Durata standard di 3 minuti completata.');
      }
    }, PVTB_TIMER_TICK_MS);

    scheduleNextStimulus();
  }, [clearScheduledTimers, scheduleNextStimulus]);

  const handleStimulusPointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>): void => {
      if (phase === 'waiting_isi') {
        const prematureTrial: PvtBTrialInput = {
          rtMs: PVTB_PREMATURE_TAP_RT_MS,
          isiMs: currentIsiMsRef.current,
          stimulusIndex: trials.length + 1,
        };
        setTrials((prev) => [...prev, prematureTrial]);
        setLastFeedback(
          `Anticipo registrato (< ${Number(PVTB_FALSE_START_THRESHOLD_MS)} ms): attendi la comparsa dello stimolo.`
        );
        scheduleNextStimulus();
        return;
      }

      if (phase !== 'stimulus_active') {
        return;
      }

      const rawPointerDiff = event.timeStamp - stimulusShownRafTimestampRef.current;
      const fallbackNow =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      const fallbackDiff = fallbackNow - stimulusShownPerfRef.current;

      const rtMs =
        Number.isFinite(rawPointerDiff) &&
        rawPointerDiff >= 0 &&
        rawPointerDiff <= PVTB_CLOCK_DRIFT_GUARD_MS
          ? Math.round(rawPointerDiff * 10) / 10
          : Math.max(0, Math.round(fallbackDiff * 10) / 10);

      const newTrial: PvtBTrialInput = {
        rtMs,
        isiMs: currentIsiMsRef.current,
        stimulusIndex: trials.length + 1,
      };
      setTrials((prev) => [...prev, newTrial]);

      if (rtMs < Number(PVTB_FALSE_START_THRESHOLD_MS)) {
        setLastFeedback(`Risposta anticipata (${rtMs.toFixed(0)} ms).`);
      } else if (rtMs > Number(PVTB_LAPSE_THRESHOLD_MS)) {
        setLastFeedback(
          `Tempo registrato: ${rtMs.toFixed(0)} ms (lapsus > ${Number(PVTB_LAPSE_THRESHOLD_MS)} ms).`
        );
      } else {
        setLastFeedback(`Tempo registrato: ${rtMs.toFixed(0)} ms (valido).`);
      }

      scheduleNextStimulus();
    },
    [phase, trials.length, scheduleNextStimulus]
  );

  const isSaveDisabled = trials.length === 0 || phase === 'invalidated' || wasTabHidden;

  const handleCompleteRealTest = useCallback((): void => {
    if (isSaveDisabled) {
      return;
    }
    clearScheduledTimers();
    const computed = computePvtBMetricsFromTrials(
      trials,
      context,
      wasTabHidden
    );
    onSubmitMetrics(computed, trials, wasTabHidden);
    onClose();
  }, [isSaveDisabled, clearScheduledTimers, trials, context, wasTabHidden, onSubmitMetrics, onClose]);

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

  const previewMetrics = useMemo<PvtBMetrics>(
    () => computePvtBMetricsFromTrials(trials, context, wasTabHidden),
    [trials, context, wasTabHidden]
  );

  if (!isOpen) {
    return null;
  }

  const isRunning = phase === 'waiting_isi' || phase === 'stimulus_active';
  const contextLabel =
    context === 'morning_fasted'
      ? 'Mattutino a Digiuno'
      : 'Pre-Sessione Acuta';

  return (
    <div
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: PVTB_MODAL_Z_INDEX,
        backgroundColor: PVTB_MODAL_BACKDROP_BG,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        boxSizing: 'border-box',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
        style={{
          width: '100%',
          maxWidth: `${PVTB_MODAL_MAX_WIDTH_PX}px`,
          maxHeight: '92vh',
          overflowY: 'auto',
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: `${PVTB_MODAL_RADIUS_PX}px`,
          padding: '1.25rem',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.75)',
          color: TEXT_PRIMARY_CONTRAST,
          outline: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        {/* Intestazione modale */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <h2
              id={titleId}
              style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}
            >
              Test Vigilanza Psicomotoria PVT-B (3 min)
            </h2>
            <p
              id={descriptionId}
              style={{
                margin: 0,
                fontSize: '0.84rem',
                color: TEXT_SECONDARY_CONTRAST,
                lineHeight: 1.45,
              }}
            >
              Atleta: {athleteName} · Contesto attivo: {contextLabel}
            </p>
          </div>

          <button
            type="button"
            aria-label="Chiudi test PVT-B"
            onClick={onClose}
            onFocus={(e) => handleFocus('pvtb-close-top', e)}
            onBlur={handleBlur}
            style={{
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_SECONDARY_CONTRAST,
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
              ...getCommonFocusStyle(focusedId === 'pvtb-close-top'),
            }}
          >
            Chiudi
          </button>
        </div>

        {/* Selettore contesto Mattutino vs Pre-Sessione */}
        <div
          role="group"
          aria-label="Selezione contesto somministrazione PVT-B"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.6rem',
          }}
        >
          {(
            [
              {
                id: 'morning_fasted',
                title: 'Mattutino a Digiuno',
                hint: 'Riferimento diurno basale',
              },
              {
                id: 'pre_session_acute',
                title: 'Pre-Sessione Acuta',
                hint: 'Verifica immediata pre-carico',
              },
            ] as const
          ).map((opt) => {
            const isActive = context === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isRunning}
                aria-pressed={isActive}
                onClick={() => setContext(opt.id)}
                onFocus={(e) => handleFocus(`ctx-${opt.id}`, e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.65rem 0.85rem',
                  borderRadius: '12px',
                  border: `1px solid ${isActive ? INFO_BORDER_COLOR : SURFACE_BORDER_SUBTLE}`,
                  backgroundColor: isActive ? INFO_SURFACE_BG : SURFACE_SUBTLE_BG,
                  color: isActive ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
                  textAlign: 'left',
                  cursor: isRunning ? 'not-allowed' : 'pointer',
                  opacity: isRunning && !isActive ? 0.6 : 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.15rem',
                  ...getCommonFocusStyle(focusedId === `ctx-${opt.id}`),
                }}
              >
                <span style={{ fontSize: '0.86rem', fontWeight: 700 }}>{opt.title}</span>
                <span style={{ fontSize: '0.74rem', color: TEXT_MUTED_SAFE }}>
                  {opt.hint}
                </span>
              </button>
            );
          })}
        </div>

        {/* Barra stato timer e contatori real-time */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
            gap: '0.6rem',
            padding: '0.75rem',
            borderRadius: '12px',
            backgroundColor: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div>
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>Tempo Residuo</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: ACCENT_CYAN }}>
              {formatCountdownSec(remainingSec)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>Stimoli Validi</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800 }}>
              {previewMetrics.validResponsesCount}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>Mediana RT</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800 }}>
              {previewMetrics.validResponsesCount > 0
                ? `${Number(previewMetrics.medianRtMs).toFixed(0)} ms`
                : 'N/D'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>
              Lapsus (&gt; {Number(PVTB_LAPSE_THRESHOLD_MS)} ms)
            </div>
            <div
              style={{
                fontSize: '1.05rem',
                fontWeight: 800,
                color: previewMetrics.lapsesCount > 0 ? WARNING_TEXT_SAFE : SUCCESS_TEXT_SAFE,
              }}
            >
              {previewMetrics.lapsesCount}
            </div>
          </div>
        </div>

        {/* Avviso invalidazione su cambio visibilità scheda */}
        {phase === 'invalidated' && (
          <div
            role="alert"
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '12px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.86rem',
              fontWeight: 600,
              lineHeight: 1.45,
            }}
          >
            {lastFeedback}
          </div>
        )}

        {/* Area stimolo ad alta precisione */}
        <button
          type="button"
          onPointerDown={handleStimulusPointerDown}
          disabled={!isRunning}
          onFocus={(e) => handleFocus('pvtb-stimulus-pad', e)}
          onBlur={handleBlur}
          aria-label="Area di risposta allo stimolo visivo PVT-B"
          style={{
            minHeight: `${PVTB_STIMULUS_AREA_MIN_HEIGHT_PX}px`,
            width: '100%',
            borderRadius: '14px',
            border: `2px solid ${
              phase === 'stimulus_active'
                ? SUCCESS_BORDER_COLOR
                : phase === 'invalidated'
                  ? ERROR_BORDER_COLOR
                  : SURFACE_BORDER_SUBTLE
            }`,
            backgroundColor:
              phase === 'stimulus_active' ? SUCCESS_SURFACE_BG : SURFACE_SUBTLE_BG,
            color: TEXT_PRIMARY_CONTRAST,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            cursor: isRunning ? 'pointer' : 'default',
            padding: '1rem',
            userSelect: 'none',
            touchAction: 'manipulation',
            ...getCommonFocusStyle(focusedId === 'pvtb-stimulus-pad'),
          }}
        >
          <span
            style={{
              fontSize: phase === 'stimulus_active' ? '2rem' : '1rem',
              fontWeight: 800,
              letterSpacing: '0.03em',
              color:
                phase === 'stimulus_active'
                  ? SUCCESS_TEXT_SAFE
                  : phase === 'invalidated'
                    ? ERROR_TEXT_SAFE
                    : TEXT_SECONDARY_CONTRAST,
            }}
          >
            {phase === 'stimulus_active'
              ? 'TOCCA ORA'
              : phase === 'waiting_isi'
                ? 'Attendi lo stimolo...'
                : phase === 'invalidated'
                  ? 'Prova Invalidata'
                  : phase === 'completed'
                    ? 'Prova Completata'
                    : 'Pronto per iniziare'}
          </span>
          <span style={{ fontSize: '0.8rem', color: TEXT_MUTED_SAFE }}>
            {lastFeedback}
          </span>
        </button>

        {/* Avviso tecnico modalità rapida / controlli */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.6rem',
            paddingTop: '0.5rem',
            borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
            {!isRunning && (
              <button
                type="button"
                onClick={startTest}
                onFocus={(e) => handleFocus('pvtb-start', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.55rem 1.05rem',
                  borderRadius: '10px',
                  border: `1px solid ${INFO_BORDER_COLOR}`,
                  backgroundColor: INFO_SURFACE_BG,
                  color: ACCENT_CYAN,
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === 'pvtb-start'),
                }}
              >
                {phase === 'invalidated' || trials.length > 0 ? 'Ripeti Test' : 'Avvia Test'}
              </button>
            )}

            {isRunning && (
              <button
                type="button"
                onClick={resetSession}
                onFocus={(e) => handleFocus('pvtb-reset', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.55rem 1rem',
                  borderRadius: '10px',
                  border: `1px solid ${WARNING_BORDER_COLOR}`,
                  backgroundColor: WARNING_SURFACE_BG,
                  color: WARNING_TEXT_SAFE,
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === 'pvtb-reset'),
                }}
              >
                Interrompi e Azzera
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={isSaveDisabled}
            onClick={handleCompleteRealTest}
            onFocus={(e) => handleFocus('pvtb-submit', e)}
            onBlur={handleBlur}
            title={
              isSaveDisabled
                ? 'Esegui almeno uno stimolo valido senza cambiare scheda del browser per registrare il test'
                : 'Registra l\'esito del test PVT-B'
            }
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 1.15rem',
              borderRadius: '10px',
              border: `1px solid ${
                wasTabHidden ? ERROR_BORDER_COLOR : SUCCESS_BORDER_COLOR
              }`,
              backgroundColor: isSaveDisabled
                ? SURFACE_SUBTLE_BG
                : wasTabHidden
                ? ERROR_SURFACE_BG
                : SUCCESS_SURFACE_BG,
              color: isSaveDisabled
                ? TEXT_MUTED_SAFE
                : wasTabHidden
                ? ERROR_TEXT_SAFE
                : SUCCESS_TEXT_SAFE,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: isSaveDisabled ? 'not-allowed' : 'pointer',
              opacity: isSaveDisabled ? 0.65 : 1,
              ...getCommonFocusStyle(focusedId === 'pvtb-submit'),
            }}
          >
            {wasTabHidden || phase === 'invalidated'
              ? 'Test Invalidato (Ripeti Prova)'
              : trials.length > 0
              ? 'Completa e Registra Esito'
              : 'Avvia e Registra Almeno 1 Stimolo'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PvtBTestModal;
