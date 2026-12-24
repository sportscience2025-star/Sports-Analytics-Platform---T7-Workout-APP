/**
 * src/features/physio/KneeProtocolPrescriptionPanel.tsx
 * Gestione dei 32 protocolli clinici del ginocchio (`cli_01..cli_32`) e progressione RTP a 6 fasi.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { kneeClinicalExercises } from '../../data/exercises/clinical-knee';
import type { RtpPhase } from '../../types/athlete';
import {
  RTP_PHASE_LABELS,
  RTP_PHASE_SEQUENCE,
  type ClinicalKneePrescription,
  type PhysioRtpEvaluation,
} from '../../services/api/physio-rehab-client';

const MIN_TOUCH_TARGET_PX = 44;

export interface KneeProtocolPrescriptionPanelProps {
  /** Fase RTP attuale dell'atleta. */
  readonly currentRtpPhase: RtpPhase;
  /** Esito criteri di avanzamento RTP. */
  readonly rtpEvaluation: PhysioRtpEvaluation;
  /** Prescrizioni attive di protocolli clinici ginocchio. */
  readonly prescriptions: readonly ClinicalKneePrescription[];
  /** Callback associazione nuovo protocollo. */
  readonly onAssignProtocol: (input: {
    readonly exerciseId: string;
    readonly targetSets: number;
    readonly targetRepsOrSec: string;
    readonly romLimitDeg?: number;
  }) => Promise<void> | void;
  /** Callback rimozione prescrizione. */
  readonly onRemoveProtocol: (prescriptionId: string) => Promise<void> | void;
  /** Callback avanzamento alla fase RTP successiva. */
  readonly onAdvanceRtpPhase: () => Promise<void> | void;
}

/**
 * Pannello di prescrizione dei 32 esercizi clinici ginocchio e controllo progressione RTP.
 */
export const KneeProtocolPrescriptionPanel: React.FC<KneeProtocolPrescriptionPanelProps> = ({
  currentRtpPhase,
  rtpEvaluation,
  prescriptions,
  onAssignProtocol,
  onRemoveProtocol,
  onAdvanceRtpPhase,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(kneeClinicalExercises[0]?.id ?? '');
  const [targetSets, setTargetSets] = useState<string>('3');
  const [targetRepsOrSec, setTargetRepsOrSec] = useState<string>('30 s');
  const [romLimitDeg, setRomLimitDeg] = useState<string>('60');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const filteredProtocols = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return kneeClinicalExercises;
    return kneeClinicalExercises.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) ||
        ex.description.toLowerCase().includes(q) ||
        (ex.tags?.some((t) => t.toLowerCase().includes(q)) ?? false)
    );
  }, [searchQuery]);

  const activeStageIndex = RTP_PHASE_SEQUENCE.indexOf(currentRtpPhase);

  const handleAssignSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      if (!selectedExerciseId) {
        setErrorMessage('Seleziona un protocollo clinico dall’elenco.');
        return;
      }
      setErrorMessage(null);
      try {
        await onAssignProtocol({
          exerciseId: selectedExerciseId,
          targetSets: Math.max(1, Number(targetSets) || 3),
          targetRepsOrSec: targetRepsOrSec.trim() || '30 s',
          romLimitDeg: romLimitDeg.trim() ? Number(romLimitDeg) : undefined,
        });
      } catch (error: unknown) {
        setErrorMessage(error instanceof Error ? error.message : 'Errore nella prescrizione.');
      }
    },
    [onAssignProtocol, romLimitDeg, selectedExerciseId, targetRepsOrSec, targetSets]
  );

  return (
    <section
      aria-label="Protocolli riabilitativi ginocchio e progressione RTP"
      style={{
        background: '#111827',
        border: '1px solid #1f293d',
        borderRadius: '0.75rem',
        padding: '1.1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      {/* Progressione RTP 6 fasi */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
              Percorso RTP e protocolli ginocchio ({kneeClinicalExercises.length} esercizi)
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
              Fase attuale: <strong style={{ color: '#38bdf8' }}>{RTP_PHASE_LABELS[currentRtpPhase]}</strong>
            </p>
          </div>
          <button
            type="button"
            disabled={!rtpEvaluation.canAdvance}
            onClick={() => {
              void onAdvanceRtpPhase();
            }}
            title={
              rtpEvaluation.canAdvance
                ? 'Avanza alla fase RTP successiva'
                : rtpEvaluation.blockingReasons.join(' ')
            }
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.95rem',
              borderRadius: '0.5rem',
              border: rtpEvaluation.canAdvance
                ? '1px solid rgba(16, 185, 129, 0.55)'
                : '1px solid rgba(148, 163, 184, 0.3)',
              background: rtpEvaluation.canAdvance
                ? 'rgba(16, 185, 129, 0.18)'
                : 'rgba(100, 116, 139, 0.14)',
              color: rtpEvaluation.canAdvance ? '#6ee7b7' : '#94a3b8',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: rtpEvaluation.canAdvance ? 'pointer' : 'not-allowed',
              boxSizing: 'border-box',
            }}
          >
            {rtpEvaluation.nextPhase ? 'Avanza alla fase RTP successiva' : 'Percorso completato'}
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
          {RTP_PHASE_SEQUENCE.map((phase, index) => {
            const isActive = index === activeStageIndex;
            const isDone = index < activeStageIndex;
            return (
              <span
                key={phase}
                style={{
                  fontSize: '0.72rem',
                  fontWeight: isActive ? 700 : 500,
                  padding: '0.28rem 0.65rem',
                  borderRadius: '999px',
                  border: isActive
                    ? '1px solid rgba(56, 189, 248, 0.65)'
                    : isDone
                      ? '1px solid rgba(16, 185, 129, 0.45)'
                      : '1px solid #1f293d',
                  background: isActive
                    ? 'rgba(56, 189, 248, 0.18)'
                    : isDone
                      ? 'rgba(16, 185, 129, 0.12)'
                      : '#080c16',
                  color: isActive ? '#e0f2fe' : isDone ? '#6ee7b7' : '#94a3b8',
                }}
              >
                {RTP_PHASE_LABELS[phase]}
              </span>
            );
          })}
        </div>

        {!rtpEvaluation.canAdvance && rtpEvaluation.blockingReasons.length > 0 && (
          <div role="note" style={{ fontSize: '0.78rem', color: '#fcd34d' }}>
            {rtpEvaluation.blockingReasons.join(' ')}
          </div>
        )}
      </div>

      {/* Form assegnazione protocollo clinico */}
      <form
        onSubmit={(event) => {
          void handleAssignSubmit(event);
        }}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
          background: '#080c16',
          border: '1px solid #1f293d',
          borderRadius: '0.6rem',
          padding: '0.85rem',
        }}
      >
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filtra protocolli ginocchio per nome o obiettivo..."
          aria-label="Filtra protocolli clinici ginocchio"
          style={{
            minHeight: `${MIN_TOUCH_TARGET_PX}px`,
            padding: '0 0.75rem',
            borderRadius: '0.45rem',
            border: '1px solid #334155',
            background: '#111827',
            color: '#f1f5f9',
            fontSize: '0.82rem',
            boxSizing: 'border-box',
          }}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', flex: '1 1 240px' }}>
            <span>Esercizio clinico</span>
            <select
              value={selectedExerciseId}
              onChange={(e) => setSelectedExerciseId(e.target.value)}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0 0.65rem',
                borderRadius: '0.45rem',
                border: '1px solid #334155',
                background: '#111827',
                color: '#f1f5f9',
                fontSize: '0.82rem',
              }}
            >
              {filteredProtocols.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '80px' }}>
            <span>Serie</span>
            <input
              type="number"
              min={1}
              max={10}
              value={targetSets}
              onChange={(e) => setTargetSets(e.target.value)}
              style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, padding: '0 0.6rem', borderRadius: '0.45rem', border: '1px solid #334155', background: '#111827', color: '#f1f5f9', fontSize: '0.84rem', boxSizing: 'border-box' }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '120px' }}>
            <span>Ripetizioni / tempo</span>
            <input
              type="text"
              value={targetRepsOrSec}
              onChange={(e) => setTargetRepsOrSec(e.target.value)}
              style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, padding: '0 0.6rem', borderRadius: '0.45rem', border: '1px solid #334155', background: '#111827', color: '#f1f5f9', fontSize: '0.84rem', boxSizing: 'border-box' }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '110px' }}>
            <span>Limite ROM (°)</span>
            <input
              type="number"
              min={0}
              max={180}
              value={romLimitDeg}
              onChange={(e) => setRomLimitDeg(e.target.value)}
              style={{ minHeight: `${MIN_TOUCH_TARGET_PX}px`, padding: '0 0.6rem', borderRadius: '0.45rem', border: '1px solid #334155', background: '#111827', color: '#f1f5f9', fontSize: '0.84rem', boxSizing: 'border-box' }}
            />
          </label>

          <button
            type="submit"
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 1rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(99, 102, 241, 0.55)',
              background: 'rgba(99, 102, 241, 0.2)',
              color: '#e0e7ff',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Assegna protocollo
          </button>
        </div>

        {errorMessage && (
          <div role="alert" style={{ fontSize: '0.78rem', color: '#fda4af' }}>
            {errorMessage}
          </div>
        )}
      </form>

      {/* Prescrizioni attive */}
      {prescriptions.length > 0 ? (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {prescriptions.map((rx) => (
            <li
              key={rx.prescriptionId}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                padding: '0.6rem 0.8rem',
                borderRadius: '0.5rem',
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid #1f293d',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                <strong style={{ fontSize: '0.86rem', color: '#f8fafc' }}>{rx.exerciseName}</strong>
                <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                  {rx.targetSets} serie · {rx.targetRepsOrSec}
                  {rx.romLimitDeg !== undefined ? ` · Limite ROM ${rx.romLimitDeg}°` : ''} · {RTP_PHASE_LABELS[rx.rtpPhase]}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void onRemoveProtocol(rx.prescriptionId);
                }}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.35rem 0.8rem',
                  borderRadius: '0.45rem',
                  border: '1px solid rgba(244, 63, 94, 0.4)',
                  background: 'transparent',
                  color: '#fda4af',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                Rimuovi
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
          Nessun protocollo clinico assegnato al momento.
        </div>
      )}
    </section>
  );
};
