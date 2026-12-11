/**
 * src/features/catalog/BatchMultiAthleteUploader.tsx
 * Uploader batch multi-atleta fino a 30 clip per il medesimo esercizio su Silo 2 (`silo2_club_bunker`)
 * per TASK-019B (FLOW-2C #14 - Tier 3 Elite Bunker):
 * - Selezione multipla atleti dal roster `useAthleteContext().athletes` o slot batch fino a `MAX_BATCH_ATHLETES_UPLOAD = 30`
 * - Checkbox esplicito consenso GDPR Art. 9 per ogni atleta con blocco trasparente (`consent_blocked`)
 * - Avanzamento e stati individuali (`queued`, `uploading`, `analyzing_ai`, `completed`, `failed`, `consent_blocked`)
 * - Retry per singola clip (`retryBatchClipItem`) e pannello correzioni AI individualizzate server-side
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc),
 * ADR-01 (solo `src/services/api/`) e ADR-04 (touch target >= 44px).
 */

import React, { useState, useMemo } from 'react';
import { SILO2_CLUB_BUNKER, TIER_LEVEL_ELITE } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  MAX_BATCH_ATHLETES_UPLOAD,
  eliteClubCollabClient,
  type BatchAthleteClipItem,
  type BatchClipStatus,
  type BatchUploadJob,
} from '../../services/api/elite-club-collab-client';
import { isApiGatewayError } from '../../services/api/contracts';

export const MIN_BATCH_TOUCH_PX = 44;
export const DEFAULT_BATCH_EXERCISE_ID = 'cli_01';
export const DEFAULT_BATCH_EXERCISE_NAME = 'Squat Biomeccanico Secret Vault 4K';
export const DEFAULT_BATCH_CLUB_ID = 'T7-CLUB-BUNKER';
const PERCENT_FULL = 100;

interface DraftBatchSlot {
  readonly clipId: string;
  readonly athleteId: string;
  readonly athleteName: string;
  readonly fileName: string;
  readonly gdprArt9Consent: boolean;
}

export interface BatchMultiAthleteUploaderProps {
  readonly exerciseId?: string;
  readonly exerciseName?: string;
  readonly clubId?: string;
}

const STATUS_BADGE_MAP: Readonly<
  Record<
    BatchClipStatus,
    { readonly label: string; readonly bg: string; readonly color: string }
  >
> = Object.freeze({
  queued: { label: 'IN CODA OFFLINE', bg: 'rgba(148, 163, 184, 0.16)', color: '#cbd5e1' },
  uploading: { label: 'UPLOADING', bg: 'rgba(56, 189, 248, 0.16)', color: '#7dd3fc' },
  analyzing_ai: { label: 'ANALISI AI SILO 2', bg: 'rgba(168, 85, 247, 0.16)', color: '#d8b4fe' },
  completed: { label: 'COMPLETATO', bg: 'rgba(34, 197, 94, 0.16)', color: '#86efac' },
  failed: { label: 'ERRORE', bg: 'rgba(239, 68, 68, 0.16)', color: '#fca5a5' },
  consent_blocked: {
    label: 'BLOCCATO GDPR ART. 9',
    bg: 'rgba(245, 158, 11, 0.16)',
    color: '#fcd34d',
  },
});

/**
 * Calcola la percentuale media di avanzamento complessivo di un job batch multi-atleta.
 *
 * @param items - Elenco delle clip presenti nel job corrente
 * @returns Percentuale intera compresa in `[0..100]`
 */
function computeOverallProgressPct(items: readonly BatchAthleteClipItem[]): number {
  if (items.length === 0) {
    return 0;
  }
  const sum = items.reduce((acc, item) => acc + item.progressPct, 0);
  return Math.round(sum / items.length);
}

/**
 * Componente batch multi-upload fino a 30 clip atleta per singolo esercizio con gating Tier 3,
 * verifica consenso GDPR Art. 9 per-atleta, retry granulare e correzioni AI individualizzate.
 *
 * @param props - Identificativi esercizio e club opzionali
 * @returns Interfaccia Dark Cockpit per gestione coda multi-atleta
 */
export const BatchMultiAthleteUploader: React.FC<BatchMultiAthleteUploaderProps> = ({
  exerciseId = DEFAULT_BATCH_EXERCISE_ID,
  exerciseName = DEFAULT_BATCH_EXERCISE_NAME,
  clubId,
}) => {
  const { tier } = useTier();
  const { roster, allAthletes, selectedTeam, selectedAthlete } = useAthleteContext();
  const athletes = roster.length > 0 ? roster : allAthletes;

  const resolvedClubId = clubId ?? selectedTeam?.clubCode ?? DEFAULT_BATCH_CLUB_ID;
  const resolvedUserId = selectedAthlete ? `staff_${selectedAthlete.id}` : 'staff_elite_01';

  const [slots, setSlots] = useState<readonly DraftBatchSlot[]>(() =>
    athletes.slice(0, MAX_BATCH_ATHLETES_UPLOAD).map((ath, idx) => ({
      clipId: `slot_${ath.id}_${idx + 1}`,
      athleteId: ath.id,
      athleteName: `${ath.name} ${ath.surname}`,
      fileName: `${exerciseId}_${ath.id}.mp4`,
      gdprArt9Consent: idx === 0,
    }))
  );

  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);
  const [activeJob, setActiveJob] = useState<BatchUploadJob | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const slotsCount = slots.length;
  const isAtMaxCap = slotsCount >= MAX_BATCH_ATHLETES_UPLOAD;

  const overallProgressPct = useMemo(() => {
    if (!activeJob) {
      return 0;
    }
    return computeOverallProgressPct(activeJob.items);
  }, [activeJob]);

  const completedItems = useMemo(
    () => (activeJob ? activeJob.items.filter((item) => item.aiCorrectionSummary !== null) : []),
    [activeJob]
  );

  const handleToggleRosterAthlete = (athleteId: string, fullName: string): void => {
    setErrorMessage(null);
    const exists = slots.some((slot) => slot.athleteId === athleteId);
    if (exists) {
      setSlots((prev) => prev.filter((slot) => slot.athleteId !== athleteId));
      return;
    }
    if (slots.length >= MAX_BATCH_ATHLETES_UPLOAD) {
      setErrorMessage(
        `Cap massimo raggiunto: ${MAX_BATCH_ATHLETES_UPLOAD} / ${MAX_BATCH_ATHLETES_UPLOAD} atleti per batch.`
      );
      return;
    }
    const nextIndex = slots.length + 1;
    setSlots((prev) => [
      ...prev,
      {
        clipId: `slot_${athleteId}_${nextIndex}`,
        athleteId,
        athleteName: fullName,
        fileName: `${exerciseId}_${athleteId}.mp4`,
        gdprArt9Consent: false,
      },
    ]);
  };

  const handleAddExtraSlot = (): void => {
    setErrorMessage(null);
    if (slots.length >= MAX_BATCH_ATHLETES_UPLOAD) {
      setErrorMessage(
        `Impossibile aggiungere altri atleti: limite massimo ${MAX_BATCH_ATHLETES_UPLOAD} / ${MAX_BATCH_ATHLETES_UPLOAD}.`
      );
      return;
    }
    const nextNumber = slots.length + 1;
    setSlots((prev) => [
      ...prev,
      {
        clipId: `slot_extra_${nextNumber}`,
        athleteId: `ath_batch_${nextNumber}`,
        athleteName: `Atleta Squadra #${nextNumber}`,
        fileName: `${exerciseId}_atleta_${nextNumber}.mp4`,
        gdprArt9Consent: true,
      },
    ]);
  };

  const handleFillRosterToBatch = (): void => {
    setErrorMessage(null);
    const existingIds = new Set(slots.map((s) => s.athleteId));
    const additions: DraftBatchSlot[] = [];
    for (const ath of athletes) {
      if (existingIds.has(ath.id)) {
        continue;
      }
      if (slots.length + additions.length >= MAX_BATCH_ATHLETES_UPLOAD) {
        break;
      }
      additions.push({
        clipId: `slot_${ath.id}_${slots.length + additions.length + 1}`,
        athleteId: ath.id,
        athleteName: `${ath.name} ${ath.surname}`,
        fileName: `${exerciseId}_${ath.id}.mp4`,
        gdprArt9Consent: false,
      });
    }
    if (additions.length > 0) {
      setSlots((prev) => [...prev, ...additions]);
    }
  };

  const handleUpdateSlotFile = (clipId: string, fileName: string): void => {
    setSlots((prev) =>
      prev.map((slot) => (slot.clipId === clipId ? { ...slot, fileName } : slot))
    );
  };

  const handleToggleConsent = (clipId: string): void => {
    setSlots((prev) =>
      prev.map((slot) =>
        slot.clipId === clipId
          ? { ...slot, gdprArt9Consent: !slot.gdprArt9Consent }
          : slot
      )
    );
  };

  const handleRemoveSlot = (clipId: string): void => {
    setSlots((prev) => prev.filter((slot) => slot.clipId !== clipId));
  };

  const handleSubmitBatch = async (): Promise<void> => {
    setErrorMessage(null);
    if (slots.length === 0) {
      setErrorMessage('Aggiungere almeno una clip atleta prima di inviare il batch.');
      return;
    }
    setIsSubmitting(true);
    try {
      const response = await eliteClubCollabClient.submitBatchAthleteUpload({
        tier,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: resolvedClubId,
        exerciseId,
        exerciseName,
        userId: resolvedUserId,
        simulateOffline,
        items: slots.map((slot) => ({
          clipId: slot.clipId,
          athleteId: slot.athleteId,
          athleteName: slot.athleteName,
          fileName: slot.fileName,
          gdprArt9Consent: slot.gdprArt9Consent,
        })),
      });
      setActiveJob(response.data);
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore durante l invio del batch multi-atleta.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryClip = async (clipId: string): Promise<void> => {
    if (!activeJob) {
      return;
    }
    setErrorMessage(null);
    const matchingDraft = slots.find((slot) => slot.clipId === clipId);
    setIsSubmitting(true);
    try {
      const response = await eliteClubCollabClient.retryBatchClipItem({
        tier,
        siloPartition: SILO2_CLUB_BUNKER,
        job: activeJob,
        clipId,
        gdprArt9ConsentOverride: matchingDraft?.gdprArt9Consent,
        userId: resolvedUserId,
      });
      setActiveJob(response.data);
    } catch (err: unknown) {
      setErrorMessage(
        isApiGatewayError(err) ? err.message : 'Errore durante il retry della clip.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      title="Batch Multi-Upload 30 Atleti & AI Silo 2"
      description="Il caricamento simultaneo fino a 30 clip atleta con verifica consenso GDPR Art. 9 e correzioni AI individualizzate e riservato al piano Tier 3 Elite Bunker."
    >
      <section
        aria-label="Batch Multi-Upload Atleti per Esercizio"
        style={{
          background: '#0b0e14',
          border: '1px solid #1f293d',
          borderRadius: '0.75rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          color: '#f8fafc',
        }}
      >
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, textTransform: 'uppercase' }}>
              Batch Multi-Upload Atleti (Esercizio Unico)
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
              Esercizio: <strong>{exerciseName}</strong> | Silo: <code>{SILO2_CLUB_BUNKER}</code> | Consenso GDPR Art. 9 obbligatorio per ogni atleta.
            </p>
          </div>

          <span
            data-testid="batch-counter"
            style={{
              fontSize: '0.82rem',
              fontWeight: 700,
              fontFamily: 'monospace',
              padding: '0.35rem 0.7rem',
              borderRadius: '0.5rem',
              background: isAtMaxCap ? 'rgba(245, 158, 11, 0.16)' : 'rgba(56, 189, 248, 0.16)',
              color: isAtMaxCap ? '#fcd34d' : '#7dd3fc',
              border: isAtMaxCap
                ? '1px solid rgba(245, 158, 11, 0.4)'
                : '1px solid rgba(56, 189, 248, 0.4)',
            }}
          >
            {slotsCount} / {MAX_BATCH_ATHLETES_UPLOAD}
          </span>
        </header>

        {/* Selezione rapida dal roster reale */}
        <div
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.5rem',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#cbd5e1' }}>
              Seleziona Atleti dal Roster ({athletes.length} disponibili)
            </span>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleFillRosterToBatch}
                disabled={isAtMaxCap}
                style={{
                  minHeight: MIN_BATCH_TOUCH_PX,
                  padding: '0.4rem 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #334155',
                  background: '#1e293b',
                  color: '#f8fafc',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: isAtMaxCap ? 'not-allowed' : 'pointer',
                }}
              >
                Aggiungi Tutto il Roster
              </button>
              <button
                type="button"
                onClick={handleAddExtraSlot}
                disabled={isAtMaxCap}
                style={{
                  minHeight: MIN_BATCH_TOUCH_PX,
                  padding: '0.4rem 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #38bdf8',
                  background: isAtMaxCap ? '#1e293b' : 'rgba(56, 189, 248, 0.14)',
                  color: isAtMaxCap ? '#64748b' : '#7dd3fc',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: isAtMaxCap ? 'not-allowed' : 'pointer',
                }}
              >
                + Aggiungi Slot Atleta ({slotsCount} / {MAX_BATCH_ATHLETES_UPLOAD})
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {athletes.map((ath) => {
              const fullName = `${ath.name} ${ath.surname}`;
              const selected = slots.some((slot) => slot.athleteId === ath.id);
              return (
                <button
                  key={ath.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleToggleRosterAthlete(ath.id, fullName)}
                  style={{
                    minHeight: MIN_BATCH_TOUCH_PX,
                    padding: '0.35rem 0.75rem',
                    borderRadius: '0.5rem',
                    border: selected ? '1px solid #fbbf24' : '1px solid #334155',
                    background: selected ? 'rgba(251, 191, 36, 0.14)' : '#080c16',
                    color: selected ? '#fbbf24' : '#cbd5e1',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {fullName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Lista Slot Atleta + Clip Video + Consenso GDPR Art. 9 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {slots.map((slot) => {
            const jobItem = activeJob?.items.find((item) => item.clipId === slot.clipId);
            const badge = jobItem ? STATUS_BADGE_MAP[jobItem.status] : null;
            return (
              <div
                key={slot.clipId}
                style={{
                  background: '#111827',
                  border:
                    jobItem?.status === 'consent_blocked'
                      ? '1px solid rgba(245, 158, 11, 0.5)'
                      : '1px solid #1f293d',
                  borderRadius: '0.5rem',
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '0.85rem', color: '#f8fafc' }}>
                      {slot.athleteName}
                    </strong>
                    <span style={{ marginLeft: '0.5rem', fontSize: '0.72rem', color: '#94a3b8' }}>
                      ({slot.athleteId})
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {badge && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.5rem',
                          borderRadius: '4px',
                          background: badge.bg,
                          color: badge.color,
                        }}
                      >
                        {badge.label} ({jobItem?.progressPct ?? 0}%)
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(slot.clipId)}
                      style={{
                        minHeight: MIN_BATCH_TOUCH_PX,
                        minWidth: MIN_BATCH_TOUCH_PX,
                        padding: '0 0.65rem',
                        borderRadius: '0.375rem',
                        border: '1px solid #334155',
                        background: '#080c16',
                        color: '#94a3b8',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                      }}
                    >
                      Rimuovi
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
                    gap: '0.65rem',
                    alignItems: 'center',
                  }}
                >
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', color: '#cbd5e1' }}>
                    <span>Clip Video Selezionata</span>
                    <input
                      type="file"
                      accept="video/*"
                      aria-label={`Seleziona video per ${slot.athleteName}`}
                      onChange={(e) => {
                        const selectedFile = e.target.files?.[0];
                        if (selectedFile) {
                          handleUpdateSlotFile(slot.clipId, selectedFile.name);
                        }
                      }}
                      style={{
                        minHeight: MIN_BATCH_TOUCH_PX,
                        background: '#080c16',
                        color: '#cbd5e1',
                        border: '1px solid #334155',
                        borderRadius: '0.375rem',
                        padding: '0.45rem',
                        fontSize: '0.75rem',
                      }}
                    />
                    <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: '#94a3b8' }}>
                      File: {slot.fileName}
                    </span>
                  </label>

                  <label
                    style={{
                      minHeight: MIN_BATCH_TOUCH_PX,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.55rem',
                      padding: '0.45rem 0.7rem',
                      borderRadius: '0.375rem',
                      background: '#080c16',
                      border: slot.gdprArt9Consent
                        ? '1px solid rgba(34, 197, 94, 0.45)'
                        : '1px solid rgba(245, 158, 11, 0.45)',
                      fontSize: '0.78rem',
                      color: '#e2e8f0',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={slot.gdprArt9Consent}
                      onChange={() => handleToggleConsent(slot.clipId)}
                      style={{ width: 20, height: 20, cursor: 'pointer' }}
                    />
                    <span>Consenso esplicito GDPR Art. 9 (analisi biometrica/clinica)</span>
                  </label>
                </div>

                {jobItem?.errorMessage && (
                  <div style={{ fontSize: '0.76rem', color: '#fcd34d' }}>
                    {jobItem.errorMessage}
                  </div>
                )}

                {jobItem && (jobItem.status === 'consent_blocked' || jobItem.status === 'failed' || jobItem.status === 'queued') && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleRetryClip(slot.clipId)}
                      style={{
                        minHeight: MIN_BATCH_TOUCH_PX,
                        padding: '0.4rem 0.85rem',
                        borderRadius: '0.375rem',
                        border: '1px solid #fbbf24',
                        background: 'rgba(251, 191, 36, 0.14)',
                        color: '#fbbf24',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Retry Singola Clip ({jobItem.retryCount})
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Controlli Invio Batch + Barra Avanzamento */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.5rem',
            padding: '0.8rem',
          }}
        >
          <label
            style={{
              minHeight: MIN_BATCH_TOUCH_PX,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.78rem',
              color: '#cbd5e1',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={simulateOffline}
              onChange={(e) => setSimulateOffline(e.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            <span>Simula modalita offline (accoda su SyncQueue Silo 2)</span>
          </label>

          <button
            type="button"
            disabled={isSubmitting || slots.length === 0}
            onClick={() => void handleSubmitBatch()}
            style={{
              minHeight: MIN_BATCH_TOUCH_PX,
              padding: '0.5rem 1.2rem',
              borderRadius: '0.5rem',
              border: 'none',
              background: slots.length > 0 ? '#fbbf24' : '#334155',
              color: '#0b0e14',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: slots.length > 0 && !isSubmitting ? 'pointer' : 'not-allowed',
            }}
          >
            {isSubmitting ? 'Elaborazione Batch...' : `Invia Batch (${slotsCount} / ${MAX_BATCH_ATHLETES_UPLOAD})`}
          </button>
        </div>

        {activeJob && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#cbd5e1' }}>
              <span>
                Avanzamento Job <code>{activeJob.jobId}</code> {activeJob.queuedOffline ? '(In coda offline Silo 2)' : ''}
              </span>
              <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{overallProgressPct}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={PERCENT_FULL}
              aria-valuenow={overallProgressPct}
              style={{
                height: '10px',
                borderRadius: '999px',
                background: '#111827',
                border: '1px solid #334155',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${overallProgressPct}%`,
                  height: '100%',
                  background: '#22c55e',
                }}
              />
            </div>
          </div>
        )}

        {/* Pannello Correzioni AI Individualizzate Server-Side */}
        {completedItems.length > 0 && (
          <div
            aria-label="Correzioni AI Individualizzate Server-Side"
            style={{
              background: '#111827',
              border: '1px solid rgba(34, 197, 94, 0.35)',
              borderRadius: '0.5rem',
              padding: '0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <strong style={{ fontSize: '0.84rem', color: '#86efac' }}>
              Correzioni AI Individualizzate (Server-Side Silo 2)
            </strong>
            {completedItems.map((item) => (
              <div
                key={`ai_${item.clipId}`}
                style={{
                  background: '#080c16',
                  border: '1px solid #1f293d',
                  borderRadius: '0.375rem',
                  padding: '0.6rem 0.75rem',
                  fontSize: '0.78rem',
                  color: '#e2e8f0',
                }}
              >
                {item.aiCorrectionSummary}
              </div>
            ))}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            style={{
              background: 'rgba(239, 68, 68, 0.14)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              color: '#fca5a5',
              borderRadius: '0.5rem',
              padding: '0.65rem 0.85rem',
              fontSize: '0.8rem',
            }}
          >
            {errorMessage}
          </div>
        )}
      </section>
    </FeatureGate>
  );
};

export default BatchMultiAthleteUploader;
