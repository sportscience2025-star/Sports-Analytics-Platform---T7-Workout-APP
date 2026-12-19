/**
 * src/features/analysis/RoleBasedRagProxyPanel.tsx
 * Enclave UI Thin-Client per TASK-029 (`FLOW-4C #16 - Tier 3`):
 * 1. Caricamento Universale Multi-Formato & Audio (`Engine 4`: PDF, Excel, Word, CSV, note vocali `audio/mp4` / `audio/webm`);
 * 2. Interrogazione enclave `RLS-Before-LLM` con `pgvector VECTOR(768)` 100% server-side e clonazione stile coach;
 * 3. Verifica deterministica schede su `club_conflict_rules` tramite `ConflictAlertBanner`;
 * 4. Ponte Cross-Modulo (`CrossModuleBaselineBridge` verso Programmazione #15 e `ClubVaultExerciseSaver` verso Catalogo #14).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 KMS), ADR-04 (Engine 4 server-side) e Regole 01/02/03.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ACCENT_CYAN,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import {
  ALLOWED_UNIVERSAL_UPLOAD_MIMES,
  resolvePreferredAudioMimeType,
  roleBasedRagClient,
  type ClubVaultSaveResponse,
  type ConfidentialityLevel,
  type RagQueryVerifyResponse,
  type RagTargetLanguage,
  type SeasonalBaselineMetricKey,
  type SeasonalBaselineSyncResponse,
  type UniversalDocumentType,
  type UniversalUploadResponse,
  type VerifyWorkoutPlanResponse,
} from '../../services/api/role-based-rag-client';
import { isClinicalStaff } from '../../types/tier';
import { formatNumericValue } from '../../utils/number-format';
import { formatUserRoleLabel } from '../roster/role-labels';
import { clubVaultExerciseSaver } from './ClubVaultExerciseSaver';
import { ConflictAlertBanner } from './ConflictAlertBanner';
import { crossModuleBaselineBridge } from './CrossModuleBaselineBridge';

const DEFAULT_CLUB_ID = 'CLUB_ELITE_01';
const DEFAULT_ATHLETE_ID = 'ath_10';
const DEFAULT_UPLOAD_SIZE_BYTES = 148000;
const DEFAULT_SQUAT_LOAD_KG = 140;
const DEFAULT_BASELINE_VALUE = 0.86;
const DEFAULT_VOICE_SAMPLE_BYTES = 48000;

const DOCUMENT_TYPE_OPTIONS: readonly { readonly value: UniversalDocumentType; readonly label: string }[] =
  Object.freeze([
    { value: 'MEDICAL_REPORT', label: 'Referto Medico (PDF/Word)' },
    { value: 'VOICE_NOTE', label: 'Nota Vocale Staff (Audio)' },
    { value: 'GPS_CSV', label: 'Tracciato GPS / Telemetria (CSV)' },
    { value: 'VBT_RAW', label: 'Esportazione Encoder VBT (Excel)' },
    { value: 'WORKOUT_DOC', label: 'Scheda o Linee Guida Club' },
  ]);

const CONFIDENTIALITY_OPTIONS: readonly { readonly value: ConfidentialityLevel; readonly label: string }[] =
  Object.freeze([
    { value: 'RESTRICTED_MEDICAL', label: 'Riservato Sanitario (GDPR Art. 9)' },
    { value: 'STAFF_OPERATIONAL', label: 'Operativo Staff Tecnico' },
    { value: 'ATHLETE_VISIBLE', label: 'Visibile anche ad Atleta' },
  ]);

const EXTENSION_TO_MIME: Readonly<Record<string, string>> = Object.freeze({
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  csv: 'text/csv',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  webm: 'audio/webm',
});

/**
 * Risolve e valida il tipo MIME di un file caricato senza mai mascherare
 * estensioni sconosciute come PDF.
 *
 * @param file - File selezionato dall'utente
 * @returns Tipo MIME valido oppure `null` se il formato non è supportato
 */
function resolveValidatedMimeType(file: File): string | null {
  const declared = file.type.trim().toLowerCase();
  if (declared && ALLOWED_UNIVERSAL_UPLOAD_MIMES.includes(declared)) {
    return declared;
  }
  const dotIndex = file.name.lastIndexOf('.');
  if (dotIndex < 0) {
    return null;
  }
  const ext = file.name.slice(dotIndex + 1).toLowerCase();
  const mapped = EXTENSION_TO_MIME[ext];
  if (mapped && ALLOWED_UNIVERSAL_UPLOAD_MIMES.includes(mapped)) {
    return mapped;
  }
  return null;
}

const BASELINE_METRIC_OPTIONS: readonly {
  readonly value: SeasonalBaselineMetricKey;
  readonly label: string;
  readonly unit: string;
}[] = Object.freeze([
  { value: 'vbt_mean_velocity_mps', label: 'Velocità media VBT al carico di riferimento', unit: 'm/s' },
  { value: 'f0_relative_n_kg', label: 'Forza teorica F0 relativa', unit: 'N/kg' },
  { value: 'pmax_w_kg', label: 'Potenza massima Pmax', unit: 'W/kg' },
  { value: 'hrv_ln_rmssd', label: 'HRV notturna ln(rMSSD)', unit: 'ln(ms)' },
  { value: 'hsr_distance_m', label: 'Distanza corsa ad alta velocità', unit: 'm' },
  { value: 'gait_symmetry_pct', label: 'Simmetria della corsa', unit: '%' },
]);

/**
 * Pannello principale di controllo per Enclave RAG Privata, Verifica Conflitti e Cross-Module Bridge (Tier 3).
 *
 * @returns Vista protetta da `FeatureGate` Tier 3 (`canAccessMultiStaffBunker`)
 */
export const RoleBasedRagProxyPanel: React.FC = () => {
  const { tier, role, dataSilo, hasClinicalLicense } = useTier();
  const { selectedAthlete } = useAthleteContext();

  const athleteId = selectedAthlete?.id ?? DEFAULT_ATHLETE_ID;
  const athleteDisplayName = selectedAthlete
    ? `${sanitizeDisplayText(selectedAthlete.name, 'Atleta')} ${sanitizeDisplayText(selectedAthlete.surname, '')}`.trim()
    : 'Atleta selezionato';
  const roleLabel = formatUserRoleLabel(role);

  const canInspectMedicalRecords = isClinicalStaff(role) && hasClinicalLicense;

  const [documentType, setDocumentType] = useState<UniversalDocumentType>('MEDICAL_REPORT');
  const [confidentiality, setConfidentiality] = useState<ConfidentialityLevel>('RESTRICTED_MEDICAL');
  const [uploadReceipt, setUploadReceipt] = useState<UniversalUploadResponse | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const [isRecordingAudio, setIsRecordingAudio] = useState<boolean>(false);
  const [audioStatusNote, setAudioStatusNote] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.onstop = null;
          recorder.stop();
        } catch {
          // Ignora eventuale stato già chiuso durante unmount
        }
      }
      mediaRecorderRef.current = null;
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
    };
  }, []);

  const [queryText, setQueryText] = useState<string>(
    'Verifica se la progressione di squat eccentrico a 140 kg rispetta i referti del club'
  );
  const [targetLanguage, setTargetLanguage] = useState<RagTargetLanguage>('it');
  const [enableCoachStyleCloning, setEnableCoachStyleCloning] = useState<boolean>(true);
  const [proposedExerciseName, setProposedExerciseName] = useState<string>('Back Squat Eccentrico');
  const [proposedEccentricLoadKg, setProposedEccentricLoadKg] = useState<number>(DEFAULT_SQUAT_LOAD_KG);

  const [ragResponse, setRagResponse] = useState<RagQueryVerifyResponse | null>(null);
  const [planCheckResponse, setPlanCheckResponse] = useState<VerifyWorkoutPlanResponse | null>(null);
  const [ragError, setRagError] = useState<string | null>(null);
  const [isQuerying, setIsQuerying] = useState<boolean>(false);

  const [baselineMetricKey, setBaselineMetricKey] =
    useState<SeasonalBaselineMetricKey>('vbt_mean_velocity_mps');
  const [baselineValue, setBaselineValue] = useState<number>(DEFAULT_BASELINE_VALUE);
  const [baselineResult, setBaselineResult] = useState<SeasonalBaselineSyncResponse | null>(null);

  const [vaultTitle, setVaultTitle] = useState<string>('Squat Monopodalico Controllato (Corretto AI)');
  const [vaultCorrectionNote, setVaultCorrectionNote] = useState<string>(
    'Mantenere valgo ginocchio < 5 gradi in fase eccentrica'
  );
  const [vaultResult, setVaultResult] = useState<ClubVaultSaveResponse | null>(null);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  const preferredAudioMime = useMemo(() => resolvePreferredAudioMimeType(), []);
  const selectedBaselineMeta = useMemo(
    () =>
      BASELINE_METRIC_OPTIONS.find((item) => item.value === baselineMetricKey) ??
      BASELINE_METRIC_OPTIONS[0],
    [baselineMetricKey]
  );

  const activeConflict =
    planCheckResponse?.conflictAlert ?? ragResponse?.conflictAlert ?? null;

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const validatedMimeType = resolveValidatedMimeType(file);
    if (!validatedMimeType) {
      setUploadError(
        'Formato file non supportato. Carica un documento PDF, Excel, Word, CSV oppure una nota vocale MP4/WebM.'
      );
      event.target.value = '';
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    try {
      const result = await roleBasedRagClient.uploadDocument({
        tier,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_ID,
        uploaderRole: role,
        documentType,
        confidentialityLevel: confidentiality,
        fileName: file.name,
        mimeType: validatedMimeType,
        sizeBytes: file.size > 0 ? file.size : DEFAULT_UPLOAD_SIZE_BYTES,
        fileBlob: file,
      });
      setUploadReceipt(result.data);
    } catch (error: unknown) {
      setUploadError(
        error instanceof Error ? error.message : 'Errore durante l\'upload protetto del documento.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleToggleVoiceNote = async (): Promise<void> => {
    if (isRecordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingAudio(false);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined' ||
      !preferredAudioMime
    ) {
      setAudioStatusNote(
        'Registrazione microfono non disponibile in questo browser: puoi caricare un file audio registrato sul dispositivo.'
      );
      return;
    }

    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isMountedRef.current) {
        acquiredStream.getTracks().forEach((track) => track.stop());
        return;
      }
      mediaStreamRef.current = acquiredStream;

      const recorder = new MediaRecorder(acquiredStream, { mimeType: preferredAudioMime });
      audioChunksRef.current = [];

      recorder.ondataavailable = (chunkEvent: BlobEvent): void => {
        if (chunkEvent.data && chunkEvent.data.size > 0) {
          audioChunksRef.current.push(chunkEvent.data);
        }
      };

      recorder.onstop = (): void => {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        }
        mediaRecorderRef.current = null;
        const extension = preferredAudioMime === 'audio/mp4' ? 'm4a' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: preferredAudioMime });
        const sizeBytes = blob.size > 0 ? blob.size : DEFAULT_VOICE_SAMPLE_BYTES;
        void roleBasedRagClient
          .uploadDocument({
            tier,
            siloPartition: dataSilo,
            clubId: DEFAULT_CLUB_ID,
            uploaderRole: role,
            documentType: 'VOICE_NOTE',
            confidentialityLevel: confidentiality,
            fileName: `nota_vocale_staff.${extension}`,
            mimeType: preferredAudioMime,
            sizeBytes,
            fileBlob: blob,
          })
          .then((res) => {
            if (isMountedRef.current) {
              setUploadReceipt(res.data);
              setAudioStatusNote('Nota vocale inviata per la trascrizione protetta.');
            }
          })
          .catch((err: unknown) => {
            if (isMountedRef.current) {
              setUploadError(
                err instanceof Error ? err.message : 'Errore durante l\'invio della nota vocale.'
              );
            }
          });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setAudioStatusNote('Registrazione vocale attiva...');
    } catch {
      if (acquiredStream) {
        acquiredStream.getTracks().forEach((track) => track.stop());
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      mediaRecorderRef.current = null;
      setIsRecordingAudio(false);
      setAudioStatusNote('Permesso microfono negato o dispositivo audio assente.');
    }
  };

  const handleRunRagQuery = async (): Promise<void> => {
    setIsQuerying(true);
    setRagError(null);
    setPlanCheckResponse(null);
    try {
      const response = await roleBasedRagClient.queryAndVerify({
        tier,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_ID,
        athleteId,
        userRole: role,
        hasClinicalLicense,
        query: queryText,
        proposedExerciseName,
        proposedEccentricLoadKg,
        enableCoachStyleCloning,
        targetLanguage,
      });
      setRagResponse(response.data);
    } catch (error: unknown) {
      setRagError(
        error instanceof Error ? error.message : 'Errore durante l\'interrogazione dell\'archivio riservato.'
      );
    } finally {
      setIsQuerying(false);
    }
  };

  const handleVerifyWorkoutPlan = async (): Promise<void> => {
    setIsQuerying(true);
    setRagError(null);
    try {
      const response = await roleBasedRagClient.verifyWorkoutPlan({
        tier,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_ID,
        athleteId,
        userRole: role,
        hasClinicalLicense,
        exerciseName: proposedExerciseName,
        proposedEccentricLoadKg,
      });
      setPlanCheckResponse(response.data);
    } catch (error: unknown) {
      setRagError(
        error instanceof Error ? error.message : 'Errore durante il controllo conflitti scheda.'
      );
    } finally {
      setIsQuerying(false);
    }
  };

  const handleSyncBaseline = async (): Promise<void> => {
    setBridgeError(null);
    try {
      const res = await crossModuleBaselineBridge.syncSeasonalBaseline({
        tier,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_ID,
        athleteId,
        userRole: role,
        scope: 'SEASONAL_BASELINE',
        metricKey: baselineMetricKey,
        metricValue: baselineValue,
        unit: selectedBaselineMeta.unit,
      });
      setBaselineResult(res.data);
    } catch (error: unknown) {
      setBridgeError(
        error instanceof Error ? error.message : 'Errore sincronizzazione riferimento stagionale.'
      );
    }
  };

  const handleSaveVaultClip = async (): Promise<void> => {
    setBridgeError(null);
    try {
      const res = await clubVaultExerciseSaver.saveClipToVault({
        tier,
        siloPartition: dataSilo,
        clubId: DEFAULT_CLUB_ID,
        athleteId,
        userRole: role,
        title: vaultTitle,
        videoUri: `silo2://vault/${DEFAULT_CLUB_ID}/${athleteId}/session_clip.mp4`,
        corrections: [
          {
            timestampSec: 1.4,
            jointLabel: 'Ginocchio Sinistro',
            note: vaultCorrectionNote,
          },
        ],
      });
      setVaultResult(res.data);
    } catch (error: unknown) {
      setBridgeError(
        error instanceof Error ? error.message : 'Errore salvataggio nell\'archivio esercizi del club.'
      );
    }
  };

  return (
    <FeatureGate
      requiredTier="tier3"
      featureKey="canAccessMultiStaffBunker"
      title="Documenti riservati e controllo conflitti"
      description="L'archivio riservato del club con protezione dei dati sanitari, il controllo automatico dei conflitti tra schede e referti e l'invio all'archivio esercizi del club sono disponibili nel Piano Elite."
    >
      <div
        data-testid="role-based-rag-proxy-root"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* 1. Intestazione Documenti riservati */}
        <section
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '14px',
            padding: '1.15rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#34d399',
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              Archivio cifrato riservato al club
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: ACCENT_CYAN,
                background: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              Accesso filtrato per ruolo
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: canInspectMedicalRecords ? '#34d399' : '#fbbf24',
                background: canInspectMedicalRecords
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'rgba(251, 191, 36, 0.12)',
                border: canInspectMedicalRecords
                  ? '1px solid rgba(16, 185, 129, 0.35)'
                  : '1px solid rgba(251, 191, 36, 0.4)',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              {canInspectMedicalRecords
                ? `Ruolo: ${roleLabel} (Accesso clinico completo)`
                : `Ruolo: ${roleLabel} (Modalità mascherata Art. 348 c.p.)`}
            </span>
          </div>

          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Documenti riservati e controllo conflitti — {athleteDisplayName}
          </h3>
          <p style={{ margin: 0, fontSize: '0.84rem', color: TEXT_SECONDARY_CONTRAST }}>
            L&apos;indicizzazione dei documenti e la trascrizione delle note vocali avvengono interamente sul server protetto. I dati sanitari restano filtrati in base al tuo ruolo prima di ogni risposta.
          </p>
        </section>

        {/* 2. Caricamento Documenti e Note Vocali */}
        <section
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '14px',
            padding: '1.15rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            1. Caricamento documenti e note vocali
          </h4>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
              gap: '0.75rem',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Tipo Documento
              <select
                aria-label="Tipo documento"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as UniversalDocumentType)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Livello di riservatezza
              <select
                aria-label="Livello di riservatezza"
                value={confidentiality}
                onChange={(e) => setConfidentiality(e.target.value as ConfidentialityLevel)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                {CONFIDENTIALITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border: `1px dashed ${ACCENT_CYAN}`,
                background: 'rgba(56, 189, 248, 0.08)',
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <span>{isUploading ? 'Caricamento in corso...' : 'Carica PDF / Excel / Word / CSV / Audio'}</span>
              <input
                type="file"
                aria-label="Seleziona documento o audio da caricare"
                accept=".pdf,.xlsx,.xls,.docx,.doc,.csv,audio/mp4,audio/webm"
                onChange={(e) => void handleFileSelected(e)}
                style={{ display: 'none' }}
              />
            </label>

            <button
              type="button"
              onClick={() => void handleToggleVoiceNote()}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.95rem',
                borderRadius: '8px',
                border: '1px solid rgba(251, 191, 36, 0.45)',
                background: isRecordingAudio ? 'rgba(244, 63, 94, 0.18)' : 'rgba(251, 191, 36, 0.12)',
                color: isRecordingAudio ? '#fda4af' : '#fbbf24',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isRecordingAudio
                ? 'Ferma e invia nota vocale'
                : preferredAudioMime
                  ? 'Registra nota vocale'
                  : 'Registrazione non supportata'}
            </button>
          </div>

          {audioStatusNote && (
            <div role="status" style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              {audioStatusNote}
            </div>
          )}

          {uploadError && (
            <div role="alert" style={{ fontSize: '0.82rem', color: '#fda4af' }}>
              {uploadError}
            </div>
          )}

          {uploadReceipt && (
            <div
              role="status"
              style={{
                background: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '10px',
                padding: '0.75rem 0.9rem',
                fontSize: '0.82rem',
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              <strong>Documento archiviato:</strong>{' '}
              {formatNumericValue(uploadReceipt.chunksCreated, 0)} sezioni indicizzate, regole di sicurezza estratte:{' '}
              {formatNumericValue(uploadReceipt.conflictRulesExtracted.length, 0)}.
            </div>
          )}
        </section>

        {/* 3. Ricerca riservata e controllo conflitti */}
        <section
          style={{
            background: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '14px',
            padding: '1.15rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            2. Interrogazione archivio e controllo conflitti scheda/referto
          </h4>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
            Domanda sui documenti dell&apos;atleta
            <textarea
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              rows={2}
              aria-label="Richiesta sui documenti riservati dell'atleta"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                background: SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.85rem',
              }}
            />
          </label>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
              gap: '0.75rem',
              alignItems: 'end',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Esercizio proposto
              <input
                type="text"
                aria-label="Esercizio proposto"
                value={proposedExerciseName}
                onChange={(e) => setProposedExerciseName(e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Carico eccentrico proposto (kg)
              <input
                type="number"
                aria-label="Carico eccentrico proposto in chilogrammi"
                min={0}
                max={400}
                step={5}
                value={proposedEccentricLoadKg}
                onChange={(e) => setProposedEccentricLoadKg(Number(e.target.value) || 0)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Lingua Output Staff/Atleta
              <select
                aria-label="Lingua della risposta"
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value as RagTargetLanguage)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                <option value="it">Italiano (IT)</option>
                <option value="en">English (EN)</option>
                <option value="es">Español (ES)</option>
                <option value="fr">Français (FR)</option>
              </select>
            </label>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                fontSize: '0.82rem',
                color: TEXT_PRIMARY_CONTRAST,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={enableCoachStyleCloning}
                onChange={(e) => setEnableCoachStyleCloning(e.target.checked)}
                style={{ width: '18px', height: '18px' }}
              />
              Adatta allo stile dell&apos;allenatore
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <button
              type="button"
              disabled={isQuerying}
              onClick={() => void handleRunRagQuery()}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 1.05rem',
                borderRadius: '8px',
                border: 'none',
                background: ACCENT_CYAN,
                color: '#090b0e',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isQuerying ? 'Verifica in corso...' : 'Interroga archivio e verifica'}
            </button>

            <button
              type="button"
              disabled={isQuerying}
              onClick={() => void handleVerifyWorkoutPlan()}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 1.05rem',
                borderRadius: '8px',
                border: '1px solid rgba(251, 191, 36, 0.45)',
                background: 'rgba(251, 191, 36, 0.12)',
                color: '#fbbf24',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Verifica conflitto scheda
            </button>
          </div>

          {ragError && (
            <div role="alert" style={{ fontSize: '0.82rem', color: '#fda4af' }}>
              {ragError}
            </div>
          )}

          {activeConflict && activeConflict.hasConflict ? (
            <ConflictAlertBanner
              conflict={activeConflict}
              athleteName={athleteDisplayName}
              roleOverride={role}
              hasClinicalLicenseOverride={hasClinicalLicense}
            />
          ) : (
            (ragResponse || planCheckResponse) && (
              <div
                role="status"
                style={{
                  background: SURFACE_SUBTLE_BG,
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: '10px',
                  padding: '0.85rem 1rem',
                  fontSize: '0.84rem',
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                <strong>Verifica superata:</strong>{' '}
                {ragResponse?.answer ??
                  `Scheda validata rispetto a ${formatNumericValue(planCheckResponse?.checkedRulesCount ?? 1, 0)} regole attive senza conflitti clinici.`}
              </div>
            )
          )}
        </section>

        {/* 4. Aggiornamento riferimenti stagionali e Archivio esercizi del club */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
            gap: '1rem',
          }}
        >
          <div
            style={{
              background: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '14px',
              padding: '1.1rem 1.2rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
              3. Aggiornamento riferimenti stagionali per Programmazione
            </h4>
            <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_MUTED_SAFE }}>
              Aggiorna in modo controllato i valori di riferimento stagionali separati dalla prontezza giornaliera, con filtraggio automatico dei valori anomali.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
              <select
                aria-label="Metrica di riferimento stagionale"
                value={baselineMetricKey}
                onChange={(e) => setBaselineMetricKey(e.target.value as SeasonalBaselineMetricKey)}
                style={{
                  flex: '1 1 180px',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0.45rem 0.7rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                {BASELINE_METRIC_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label} ({item.unit})
                  </option>
                ))}
              </select>

              <input
                type="number"
                aria-label="Valore di riferimento stagionale"
                step="0.01"
                value={baselineValue}
                onChange={(e) => setBaselineValue(Number(e.target.value) || 0)}
                style={{
                  width: '105px',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  boxSizing: 'border-box',
                  padding: '0.45rem 0.7rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => void handleSyncBaseline()}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.95rem',
                borderRadius: '8px',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                background: 'rgba(16, 185, 129, 0.14)',
                color: '#34d399',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Aggiorna riferimento stagionale
            </button>

            {baselineResult && (
              <div role="status" style={{ fontSize: '0.8rem', color: '#34d399' }}>
                Riferimento aggiornato alla versione {formatNumericValue(baselineResult.baselineVersion, 0)}:{' '}
                {formatNumericValue(baselineResult.acceptedValue, 3)} {baselineResult.unit}.
              </div>
            )}
          </div>

          <div
            style={{
              background: SURFACE_CARD_BG,
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              borderRadius: '14px',
              padding: '1.1rem 1.2rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
              4. Salvataggio clip con correzioni in Archivio esercizi del club
            </h4>

            <input
              type="text"
              value={vaultTitle}
              onChange={(e) => setVaultTitle(e.target.value)}
              aria-label="Titolo esercizio per l'archivio esercizi del club"
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0.45rem 0.75rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                background: SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />

            <input
              type="text"
              value={vaultCorrectionNote}
              onChange={(e) => setVaultCorrectionNote(e.target.value)}
              aria-label="Nota correttiva trascritta"
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                boxSizing: 'border-box',
                padding: '0.45rem 0.75rem',
                borderRadius: '8px',
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                background: SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
              }}
            />

            <button
              type="button"
              onClick={() => void handleSaveVaultClip()}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.5rem 0.95rem',
                borderRadius: '8px',
                border: `1px solid ${ACCENT_CYAN}`,
                background: 'rgba(56, 189, 248, 0.12)',
                color: ACCENT_CYAN,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Salva clip nell&apos;Archivio esercizi del club
            </button>

            {vaultResult && (
              <div role="status" style={{ fontSize: '0.8rem', color: ACCENT_CYAN }}>
                Clip salvata nell&apos;Archivio esercizi del club.
              </div>
            )}

            {bridgeError && (
              <div role="alert" style={{ fontSize: '0.8rem', color: '#fda4af' }}>
                {bridgeError}
              </div>
            )}
          </div>
        </section>
      </div>
    </FeatureGate>
  );
};
