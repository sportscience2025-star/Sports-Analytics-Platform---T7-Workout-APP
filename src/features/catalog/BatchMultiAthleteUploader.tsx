/**
 * src/features/catalog/BatchMultiAthleteUploader.tsx
 * Uploader batch multi-atleta fino a 30 clip per il medesimo esercizio su Silo 2 (`silo2_club_bunker`)
 * per TASK-019B (FLOW-2C #14 - Tier 3 Elite Bunker):
 * - Selezione multipla atleti dal roster `useAthleteContext().athletes` o slot batch fino a `MAX_BATCH_ATHLETES_UPLOAD = 30`
 * - Checkbox esplicito consenso GDPR Art. 9 (strict opt-in `false` di default) per ogni atleta con blocco trasparente (`consent_blocked`)
 * - Avanzamento e stati individuali (`queued`, `uploading`, `analyzing_ai`, `completed`, `failed`, `consent_blocked`)
 * - Retry per singola clip (`retryBatchClipItem`) e pannello correzioni AI individualizzate server-side
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc),
 * ADR-01 (solo `src/services/api/`) e ADR-04 (touch target >= 44px).
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { TIER_LEVEL_ELITE, type UserRole } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useOptionalAuth } from '../../hooks/useAuth';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ACCENT_CYAN,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  INFO_TEXT_SAFE,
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
} from '../../components/common/ui-state-utils';
import {
  MAX_BATCH_ATHLETES_UPLOAD,
  eliteClubCollabClient,
  type BatchAthleteClipItem,
  type BatchClipStatus,
  type BatchUploadJob,
} from '../../services/api/elite-club-collab-client';
import { isApiGatewayError } from '../../services/api/contracts';

export const MIN_BATCH_TOUCH_PX = MIN_TOUCH_TARGET_PX;
export const DEFAULT_BATCH_EXERCISE_ID = 'cli_01';
export const DEFAULT_BATCH_EXERCISE_NAME = 'Squat Biomeccanico Secret Vault 4K';
export const DEFAULT_BATCH_CLUB_ID = 'T7-CLUB-BUNKER';
const PERCENT_FULL = 100;
const BUNKER_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);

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
  queued: { label: 'IN CODA OFFLINE', bg: SURFACE_SUBTLE_BG, color: TEXT_SECONDARY_CONTRAST },
  uploading: { label: 'UPLOADING', bg: INFO_SURFACE_BG, color: INFO_TEXT_SAFE },
  analyzing_ai: { label: 'ANALISI AI SILO 2', bg: 'rgba(168, 85, 247, 0.16)', color: '#D8B4FE' },
  completed: { label: 'COMPLETATO', bg: SUCCESS_SURFACE_BG, color: SUCCESS_TEXT_SAFE },
  failed: { label: 'ERRORE', bg: ERROR_SURFACE_BG, color: ERROR_TEXT_SAFE },
  consent_blocked: {
    label: 'BLOCCATO GDPR ART. 9',
    bg: WARNING_SURFACE_BG,
    color: WARNING_TEXT_SAFE,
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
 * verifica consenso GDPR Art. 9 strict opt-in per-atleta, retry granulare e correzioni AI individualizzate.
 *
 * @param props - Identificativi esercizio e club opzionali
 * @returns Interfaccia Dark Cockpit per gestione coda multi-atleta
 */
export const BatchMultiAthleteUploader: React.FC<BatchMultiAthleteUploaderProps> = ({
  exerciseId = DEFAULT_BATCH_EXERCISE_ID,
  exerciseName = DEFAULT_BATCH_EXERCISE_NAME,
  clubId,
}) => {
  const { tier, role, dataSilo } = useTier();
  const auth = useOptionalAuth();
  const { roster, allAthletes, selectedTeam } = useAthleteContext();
  const athletes = useMemo(
    () => (roster.length > 0 ? roster : allAthletes),
    [roster, allAthletes]
  );

  const resolvedClubId = clubId ?? selectedTeam?.clubCode ?? DEFAULT_BATCH_CLUB_ID;
  const resolvedUserId = auth?.claims?.sub ?? `session_${role}_account`;

  const clipSeqRef = useRef<number>(athletes.length + 1);
  const isFirstMountRef = useRef<boolean>(true);

  const [slots, setSlots] = useState<readonly DraftBatchSlot[]>(() =>
    athletes.slice(0, MAX_BATCH_ATHLETES_UPLOAD).map((ath, idx) => ({
      clipId: `slot_${ath.id}_${idx + 1}`,
      athleteId: ath.id,
      athleteName: `${ath.name} ${ath.surname}`,
      fileName: `${exerciseId}_${ath.id}.mp4`,
      gdprArt9Consent: false,
    }))
  );

  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);
  const [activeJob, setActiveJob] = useState<BatchUploadJob | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Riallinea slot, job attivo ed errori al cambio team, roster o esercizio selezionato
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    const nextSlots = athletes.slice(0, MAX_BATCH_ATHLETES_UPLOAD).map((ath) => {
      const seq = clipSeqRef.current;
      clipSeqRef.current += 1;
      return {
        clipId: `slot_${ath.id}_${seq}`,
        athleteId: ath.id,
        athleteName: `${ath.name} ${ath.surname}`,
        fileName: `${exerciseId}_${ath.id}.mp4`,
        gdprArt9Consent: false,
      };
    });
    setSlots(nextSlots);
    setActiveJob(null);
    setErrorMessage(null);
  }, [selectedTeam?.id, roster, athletes, exerciseId]);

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
    const nextSeq = clipSeqRef.current;
    clipSeqRef.current += 1;
    setSlots((prev) => [
      ...prev,
      {
        clipId: `slot_${athleteId}_${nextSeq}`,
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
    const nextSeq = clipSeqRef.current;
    clipSeqRef.current += 1;
    setSlots((prev) => [
      ...prev,
      {
        clipId: `slot_extra_${nextSeq}`,
        athleteId: `ath_batch_${nextSeq}`,
        athleteName: `Atleta Squadra #${nextSeq}`,
        fileName: `${exerciseId}_atleta_${nextSeq}.mp4`,
        gdprArt9Consent: false,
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
      const nextSeq = clipSeqRef.current;
      clipSeqRef.current += 1;
      additions.push({
        clipId: `slot_${ath.id}_${nextSeq}`,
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
        siloPartition: dataSilo,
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
        siloPartition: dataSilo,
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
      blockedRoles={BUNKER_BLOCKED_ROLES}
      title="Batch Multi-Upload 30 Atleti & AI Silo 2"
      description="Il caricamento simultaneo fino a 30 clip atleta con verifica consenso GDPR Art. 9 e correzioni AI individualizzate e riservato allo staff abilitato del piano Tier 3 Elite Bunker."
    >
      <section
        aria-label="Batch Multi-Upload Atleti per Esercizio"
        style={{
          background: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '0.75rem',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          color: TEXT_PRIMARY_CONTRAST,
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
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, textTransform: 'uppercase', color: TEXT_PRIMARY_CONTRAST }}>
              Batch Multi-Upload Atleti (Esercizio Unico)
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
              Esercizio: <strong>{exerciseName}</strong> | Silo: <code>{dataSilo}</code> | Consenso GDPR Art. 9 obbligatorio per ogni atleta.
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
              background: isAtMaxCap ? WARNING_SURFACE_BG : INFO_SURFACE_BG,
              color: isAtMaxCap ? WARNING_TEXT_SAFE : INFO_TEXT_SAFE,
              border: isAtMaxCap
                ? `1px solid ${WARNING_BORDER_COLOR}`
                : `1px solid ${INFO_BORDER_COLOR}`,
            }}
          >
            {slotsCount} / {MAX_BATCH_ATHLETES_UPLOAD}
          </span>
        </header>

        {/* Selezione rapida dal roster reale */}
        <div
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.5rem',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: TEXT_SECONDARY_CONTRAST }}>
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
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: isAtMaxCap ? TEXT_MUTED_SAFE : TEXT_PRIMARY_CONTRAST,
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
                  border: `1px solid ${isAtMaxCap ? SURFACE_BORDER_SUBTLE : ACCENT_CYAN}`,
                  background: isAtMaxCap ? SURFACE_SUBTLE_BG : INFO_SURFACE_BG,
                  color: isAtMaxCap ? TEXT_MUTED_SAFE : INFO_TEXT_SAFE,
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
                    border: selected ? `1px solid ${WARNING_TEXT_SAFE}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                    background: selected ? WARNING_SURFACE_BG : SURFACE_DARK_BG,
                    color: selected ? WARNING_TEXT_SAFE : TEXT_SECONDARY_CONTRAST,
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
                  background: SURFACE_CARD_BG,
                  border:
                    jobItem?.status === 'consent_blocked'
                      ? `1px solid ${WARNING_BORDER_COLOR}`
                      : `1px solid ${SURFACE_BORDER_SUBTLE}`,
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
                    <strong style={{ fontSize: '0.85rem', color: TEXT_PRIMARY_CONTRAST }}>
                      {slot.athleteName}
                    </strong>
                    <span style={{ marginLeft: '0.5rem', fontSize: '0.72rem', color: TEXT_SECONDARY_CONTRAST }}>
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
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        background: SURFACE_DARK_BG,
                        color: TEXT_SECONDARY_CONTRAST,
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
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.25rem',
                      fontSize: '0.75rem',
                      color: TEXT_SECONDARY_CONTRAST,
                      minWidth: 0,
                    }}
                  >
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
                        width: '100%',
                        maxWidth: '100%',
                        boxSizing: 'border-box',
                        minWidth: 0,
                        minHeight: MIN_BATCH_TOUCH_PX,
                        background: SURFACE_DARK_BG,
                        color: TEXT_SECONDARY_CONTRAST,
                        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                        borderRadius: '0.375rem',
                        padding: '0.45rem',
                        fontSize: '0.75rem',
                      }}
                    />
                    <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: TEXT_MUTED_SAFE }}>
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
                      background: SURFACE_DARK_BG,
                      border: slot.gdprArt9Consent
                        ? `1px solid ${SUCCESS_BORDER_COLOR}`
                        : `1px solid ${WARNING_BORDER_COLOR}`,
                      fontSize: '0.78rem',
                      color: TEXT_PRIMARY_CONTRAST,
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
                  <div
                    role="alert"
                    style={{
                      fontSize: '0.76rem',
                      color: WARNING_TEXT_SAFE,
                      background: WARNING_SURFACE_BG,
                      border: `1px solid ${WARNING_BORDER_COLOR}`,
                      borderRadius: '0.375rem',
                      padding: '0.45rem 0.65rem',
                    }}
                  >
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
                        border: `1px solid ${WARNING_BORDER_COLOR}`,
                        background: WARNING_SURFACE_BG,
                        color: WARNING_TEXT_SAFE,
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
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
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
              color: TEXT_SECONDARY_CONTRAST,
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
              background: slots.length > 0 ? WARNING_TEXT_SAFE : SURFACE_SUBTLE_BG,
              color: slots.length > 0 ? SURFACE_DARK_BG : TEXT_MUTED_SAFE,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: slots.length > 0 && !isSubmitting ? 'pointer' : 'not-allowed',
            }}
          >
            {isSubmitting ? 'Elaborazione Batch...' : `Invia Batch (${slotsCount} / ${MAX_BATCH_ATHLETES_UPLOAD})`}
          </button>
        </div>

        {activeJob && (
          <div
            role="status"
            aria-live="polite"
            style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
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
                background: SURFACE_CARD_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${overallProgressPct}%`,
                  height: '100%',
                  background: SUCCESS_TEXT_SAFE,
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
              background: SURFACE_CARD_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              borderRadius: '0.5rem',
              padding: '0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <strong style={{ fontSize: '0.84rem', color: SUCCESS_TEXT_SAFE }}>
              Correzioni AI Individualizzate (Server-Side Silo 2)
            </strong>
            {completedItems.map((item) => (
              <div
                key={`ai_${item.clipId}`}
                style={{
                  background: SURFACE_DARK_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  borderRadius: '0.375rem',
                  padding: '0.6rem 0.75rem',
                  fontSize: '0.78rem',
                  color: TEXT_PRIMARY_CONTRAST,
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
              background: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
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
