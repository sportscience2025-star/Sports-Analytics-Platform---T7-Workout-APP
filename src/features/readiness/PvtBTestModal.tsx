/**
 * src/features/readiness/PvtBTestModal.tsx
 * Modale interattiva WAI-ARIA per l'esecuzione del protocollo PVT-B a 3 minuti (Pilastro 1 Readiness).
 * Acquisisce i tempi di reazione tramite `requestAnimationFrame` + `pointerdown.timeStamp` a risoluzione
 * millisecondo, con `ISI` randomizzato 1000-4000 ms, soglia lapsus `PVTB_LAPSE_THRESHOLD_MS = 355 ms`,
 * rilevazione false start (`< 100 ms`) e invalidazione automatica su evento `visibilitychange`.
 *
 * Conforme a Regola 01 (zero emoji, strict TS), Regola 02 (costanti MAIUSCOLE, JSDoc) e ADR-01.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  PVTB_FALSE_START_THRESHOLD_MS,
  PVTB_LAPSE_THRESHOLD_MS,
  PVTB_STANDARD_TEST_DURATION_SEC,
  type PvtBMetrics,
  type TestingContext,
} from '../../types/readiness';
import {
  PVTB_ISI_MAX_MS,
  PVTB_ISI_MIN_MS,
  readinessClient,
} from '../../services/api';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import type { DataSiloPartition, TierLevel } from '../../types/tier';

const PVTB_MODAL_Z_INDEX = 1350;
const PVTB_MODAL_MAX_WIDTH_PX = 560;
const PVTB_STIMULUS_RADIUS_PX = 10;
const PVTB_STIMULUS_PADDING_PX = 24;
const PVTB_DEMO_SIMULATION_SAMPLES: readonly number[] = Object.freeze([
  214, 228, 205, 241, 369, 232, 219, 250,
]);

type PvtPhase = 'idle' | 'waiting_isi' | 'stimulus_active' | 'invalidated' | 'completed';

export interface PvtBTestModalProps {
  /** Controlla l'apertura della modale. */
  readonly isOpen: boolean;
  /** Callback di chiusura modale. */
  readonly onClose: () => void;
  /** Tier attivo dell'utente (richiesto Tier 3 per invio Silo 2). */
  readonly tier: TierLevel;
  /** Partizione Silo dati corrente. */
  readonly siloPartition: DataSiloPartition;
  /** Identificativo atleta attivo. */
  readonly athleteId: string;
  /** Nome leggibile dell'atleta attivo. */
  readonly athleteName: string;
  /** Callback invocata al salvataggio valido di una sessione PVT-B. */
  readonly onSessionCompleted: (metrics: PvtBMetrics) => void;
}

/**
 * Calcola in modo puro un intervallo inter-stimolo randomizzato tra `PVTB_ISI_MIN_MS` e `PVTB_ISI_MAX_MS`.
 *
 * @returns Intervallo in millisecondi
 */
function sampleRandomIsiMs(): number {
  const span = PVTB_ISI_MAX_MS - PVTB_ISI_MIN_MS;
  return Math.round(PVTB_ISI_MIN_MS + Math.random() * span);
}

/**
 * Modale accessibile WAI-ARIA per somministrazione PVT-B (3 min) con `requestAnimationFrame` + `pointerdown`.
 *
 * @param props Proprieta controllo modale, atleta e callback completamento
 * @returns Dialog WAI-ARIA oppure `null` se chiuso
 */
export const PvtBTestModal: React.FC<PvtBTestModalProps> = ({
  isOpen,
  onClose,
  tier,
  siloPartition,
  athleteId,
  athleteName,
  onSessionCompleted,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const { dialogRef, titleId, descriptionId } = useModalDialog({
    isOpen,
    onClose,
    initialFocusRef: closeButtonRef,
  });

  const [context, setContext] = useState<TestingContext>('morning_fasted');
  const [phase, setPhase] = useState<PvtPhase>('idle');
  const [samplesMs, setSamplesMs] = useState<number[]>([]);
  const [falseStarts, setFalseStarts] = useState<number>(0);
  const [lastRtMs, setLastRtMs] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const stimulusOnsetTimeRef = useRef<number | null>(null);
  const testStartTimeRef = useRef<number | null>(null);
  const isiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const clearTimers = useCallback((): void => {
    if (isiTimerRef.current !== null) {
      clearTimeout(isiTimerRef.current);
      isiTimerRef.current = null;
    }
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const scheduleNextStimulus = useCallback((): void => {
    clearTimers();
    stimulusOnsetTimeRef.current = null;
    setPhase('waiting_isi');

    const delayMs = sampleRandomIsiMs();
    isiTimerRef.current = setTimeout(() => {
      if (typeof requestAnimationFrame === 'function') {
        rafIdRef.current = requestAnimationFrame((frameTimestamp) => {
          stimulusOnsetTimeRef.current = frameTimestamp;
          setPhase('stimulus_active');
        });
      } else {
        stimulusOnsetTimeRef.current = performance.now();
        setPhase('stimulus_active');
      }
    }, delayMs);
  }, [clearTimers]);

  // Invalidazione automatica del test su cambio visibilita del documento (`visibilitychange`)
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      return;
    }
    const handleVisibilityChange = (): void => {
      if (
        document.hidden &&
        (phase === 'waiting_isi' || phase === 'stimulus_active')
      ) {
        clearTimers();
        stimulusOnsetTimeRef.current = null;
        setPhase('invalidated');
        setErrorMessage(
          'Test PVT-B invalidato automaticamente: cambio finestra o perdita di visibilita rilevata (visibilitychange).'
        );
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearTimers, isOpen, phase]);

  useEffect(() => {
    if (!isOpen) {
      clearTimers();
      setPhase('idle');
      setErrorMessage(null);
      setLastRtMs(null);
    }
    return () => {
      clearTimers();
    };
  }, [clearTimers, isOpen]);

  const handleStartTest = useCallback((): void => {
    setSamplesMs([]);
    setFalseStarts(0);
    setLastRtMs(null);
    setErrorMessage(null);
    testStartTimeRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    scheduleNextStimulus();
  }, [scheduleNextStimulus]);

  const handleTargetPointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>): void => {
      if (phase === 'waiting_isi') {
        setFalseStarts((prev) => prev + 1);
        setLastRtMs(0);
        setSamplesMs((prev) => [...prev, Number(PVTB_FALSE_START_THRESHOLD_MS) - 20]);
        return;
      }
      if (phase === 'stimulus_active' && stimulusOnsetTimeRef.current !== null) {
        const tapTs = Number.isFinite(event.timeStamp) && event.timeStamp > 0
          ? event.timeStamp
          : performance.now();
        const rt = Math.max(1, Math.round(tapTs - stimulusOnsetTimeRef.current));
        setLastRtMs(rt);
        const updatedSamples = [...samplesMs, rt];
        setSamplesMs(updatedSamples);

        const elapsedSec =
          testStartTimeRef.current !== null
            ? ((typeof performance !== 'undefined' ? performance.now() : Date.now()) -
                testStartTimeRef.current) /
              1000
            : 0;
        if (elapsedSec >= Number(PVTB_STANDARD_TEST_DURATION_SEC)) {
          clearTimers();
          setPhase('completed');
        } else {
          scheduleNextStimulus();
        }
      }
    },
    [clearTimers, phase, samplesMs, scheduleNextStimulus]
  );

  const handleSubmitSamples = useCallback(
    async (samplesToSubmit: readonly number[]): Promise<void> => {
      setIsSubmitting(true);
      setErrorMessage(null);
      try {
        const res = await readinessClient.submitPvtBSession({
          tier,
          siloPartition,
          clubId: 'T7-CLUB-BUNKER',
          athleteId,
          athleteName,
          context,
          reactionTimesMs: samplesToSubmit,
          wasInterruptedByVisibility: phase === 'invalidated',
        });
        clearTimers();
        setPhase('completed');
        onSessionCompleted(res.data);
        onClose();
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Errore durante la registrazione del test PVT-B.'
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [athleteId, athleteName, clearTimers, context, onClose, onSessionCompleted, phase, siloPartition, tier]
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: PVTB_MODAL_Z_INDEX,
        backgroundColor: 'rgba(9, 11, 14, 0.85)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        boxSizing: 'border-box',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: `${PVTB_MODAL_MAX_WIDTH_PX}px`,
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '12px',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          color: TEXT_PRIMARY_CONTRAST,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div>
            <h3 id={titleId} style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
              Protocollo PVT-B (3 Minuti) — {athleteName}
            </h3>
            <p id={descriptionId} style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Acquisizione millisecond-precision via rAF + pointerdown (Lapsus &gt; {Number(PVTB_LAPSE_THRESHOLD_MS)} ms,
              False Start &lt; {Number(PVTB_FALSE_START_THRESHOLD_MS)} ms, Durata {Number(PVTB_STANDARD_TEST_DURATION_SEC)} s).
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="modal-close-btn"
            aria-label="Chiudi modale test PVT-B"
            onClick={onClose}
            style={{
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              background: SURFACE_SUBTLE_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '8px',
              color: TEXT_PRIMARY_CONTRAST,
              cursor: 'pointer',
              fontWeight: 600,
              padding: '0 0.75rem',
            }}
          >
            Chiudi
          </button>
        </div>

        {/* Selettore Contesto Dual Testing Protocol */}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            aria-pressed={context === 'morning_fasted'}
            disabled={phase === 'waiting_isi' || phase === 'stimulus_active'}
            onClick={() => setContext('morning_fasted')}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              flex: '1 1 180px',
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              border: context === 'morning_fasted' ? `1px solid ${ACCENT_CYAN}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: context === 'morning_fasted' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
              color: context === 'morning_fasted' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
              fontWeight: 600,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            Mattutino a Digiuno (Basale)
          </button>
          <button
            type="button"
            aria-pressed={context === 'pre_session_acute'}
            disabled={phase === 'waiting_isi' || phase === 'stimulus_active'}
            onClick={() => setContext('pre_session_acute')}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              flex: '1 1 180px',
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              border: context === 'pre_session_acute' ? `1px solid ${ACCENT_CYAN}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: context === 'pre_session_acute' ? 'rgba(56, 189, 248, 0.14)' : SURFACE_SUBTLE_BG,
              color: context === 'pre_session_acute' ? ACCENT_CYAN : TEXT_SECONDARY_CONTRAST,
              fontWeight: 600,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            Pre-Sessione Acuta (Arousal)
          </button>
        </div>

        {/* Area Stimolo Touch / Pointer */}
        <button
          type="button"
          onPointerDown={handleTargetPointerDown}
          disabled={phase === 'idle' || phase === 'invalidated' || phase === 'completed'}
          style={{
            width: '100%',
            minHeight: '148px',
            padding: `${PVTB_STIMULUS_PADDING_PX}px`,
            borderRadius: `${PVTB_STIMULUS_RADIUS_PX}px`,
            border:
              phase === 'stimulus_active'
                ? '2px solid #16C784'
                : phase === 'invalidated'
                ? '1px solid #F04438'
                : `1px solid ${SURFACE_BORDER_SUBTLE}`,
            backgroundColor:
              phase === 'stimulus_active'
                ? 'rgba(22, 199, 132, 0.20)'
                : phase === 'invalidated'
                ? 'rgba(240, 68, 56, 0.14)'
                : SURFACE_DARK_BG,
            color: TEXT_PRIMARY_CONTRAST,
            touchAction: 'none',
            cursor: phase === 'waiting_isi' || phase === 'stimulus_active' ? 'pointer' : 'default',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
          }}
        >
          <span className="t7-tabular" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
            {phase === 'idle' && 'Pronto per avvio test PVT-B'}
            {phase === 'waiting_isi' && `Attendi stimolo (${PVTB_ISI_MIN_MS}-${PVTB_ISI_MAX_MS} ms)...`}
            {phase === 'stimulus_active' && 'TOCCA ORA'}
            {phase === 'invalidated' && 'SESSIONE INVALIDATA'}
            {phase === 'completed' && 'SESSIONE COMPLETATA'}
          </span>
          <span className="t7-tabular" style={{ fontSize: '0.8rem', color: TEXT_MUTED_SAFE }}>
            Campioni: {samplesMs.length} | False Start: {falseStarts} | Ultimo RT:{' '}
            {lastRtMs !== null ? `${lastRtMs} ms` : '--'}
          </span>
        </button>

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              backgroundColor: 'rgba(240, 68, 56, 0.14)',
              border: '1px solid rgba(240, 68, 56, 0.45)',
              color: '#FCA5A5',
              fontSize: '0.8rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={handleStartTest}
            disabled={isSubmitting}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 0.95rem',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              backgroundColor: 'rgba(56, 189, 248, 0.14)',
              color: ACCENT_CYAN,
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            {phase === 'waiting_isi' || phase === 'stimulus_active' ? 'Riavvia Test' : 'Avvia Timer 3 Min'}
          </button>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSubmitSamples(PVTB_DEMO_SIMULATION_SAMPLES)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.85rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                backgroundColor: SURFACE_SUBTLE_BG,
                color: TEXT_SECONDARY_CONTRAST,
                fontWeight: 600,
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              Simula Batch Demo (Test)
            </button>

            <button
              type="button"
              disabled={isSubmitting || samplesMs.length === 0 || phase === 'invalidated'}
              onClick={() => void handleSubmitSamples(samplesMs)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.95rem',
                borderRadius: '8px',
                border: '1px solid rgba(22, 199, 132, 0.45)',
                backgroundColor: 'rgba(22, 199, 132, 0.16)',
                color: '#16C784',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: samplesMs.length === 0 || phase === 'invalidated' ? 'not-allowed' : 'pointer',
              }}
            >
              Invia Sessione a Silo 2
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
