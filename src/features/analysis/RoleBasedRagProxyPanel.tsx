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

import React, { useMemo, useRef, useState } from 'react';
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
  RAG_EMBEDDING_DIMENSIONS,
  RAG_PRIVACY_LEVEL_KMS,
  RAG_RLS_POLICY_LABEL,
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
import { SILO2_CLUB_BUNKER, isClinicalStaff } from '../../types/tier';
import { formatNumericValue } from '../../utils/number-format';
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

const BASELINE_METRIC_OPTIONS: readonly {
  readonly value: SeasonalBaselineMetricKey;
  readonly label: string;
  readonly unit: string;
}[] = Object.freeze([
  { value: 'vbt_mean_velocity_mps', label: 'Velocita Media VBT @ carico ref', unit: 'm/s' },
  { value: 'f0_relative_n_kg', label: 'Forza Teorica F0 Relativa', unit: 'N/kg' },
  { value: 'pmax_w_kg', label: 'Potenza Massima Pmax', unit: 'W/kg' },
  { value: 'hrv_ln_rmssd', label: 'HRV Notturna ln(rMSSD)', unit: 'ln(ms)' },
  { value: 'hsr_distance_m', label: 'Distanza High-Speed Running', unit: 'm' },
  { value: 'gait_symmetry_pct', label: 'Simmetria Corsa Kinepose', unit: '%' },
]);

/**
 * Pannello principale di controllo per Enclave RAG Privata, Verifica Conflitti e Cross-Module Bridge (Tier 3).
 *
 * @returns Vista protetta da `FeatureGate` Tier 3 (`canAccessMultiStaffBunker`)
 */
export const RoleBasedRagProxyPanel: React.FC = () => {
  const { tier, role, hasClinicalLicense } = useTier();
  const { selectedAthlete } = useAthleteContext();

  const athleteId = selectedAthlete?.id ?? DEFAULT_ATHLETE_ID;
  const athleteDisplayName = selectedAthlete
    ? `${sanitizeDisplayText(selectedAthlete.name, 'Atleta')} ${sanitizeDisplayText(selectedAthlete.surname, '')}`.trim()
    : 'Atleta #10';

  const canInspectMedicalRecords = isClinicalStaff(role) && hasClinicalLicense;

  const [documentType, setDocumentType] = useState<UniversalDocumentType>('MEDICAL_REPORT');
  const [confidentiality, setConfidentiality] = useState<ConfidentialityLevel>('RESTRICTED_MEDICAL');
  const [uploadReceipt, setUploadReceipt] = useState<UniversalUploadResponse | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const [isRecordingAudio, setIsRecordingAudio] = useState<boolean>(false);
  const [audioStatusNote, setAudioStatusNote] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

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

    setIsUploading(true);
    setUploadError(null);
    try {
      const result = await roleBasedRagClient.uploadDocument({
        tier,
        siloPartition: SILO2_CLUB_BUNKER,
        clubId: DEFAULT_CLUB_ID,
        uploaderRole: role,
        documentType,
        confidentialityLevel: confidentiality,
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        sizeBytes: file.size > 0 ? file.size : DEFAULT_UPLOAD_SIZE_BYTES,
        fileBlob: file,
      });
      setUploadReceipt(result.data);
    } catch (error: unknown) {
      setUploadError(
        error instanceof Error ? error.message : 'Errore durante l upload cifrato su Engine 4.'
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
        'Registrazione microfono live non disponibile in questo ambiente: simulazione codec pronto via upload.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: preferredAudioMime });
      audioChunksRef.current = [];

      recorder.ondataavailable = (chunkEvent: BlobEvent): void => {
        if (chunkEvent.data && chunkEvent.data.size > 0) {
          audioChunksRef.current.push(chunkEvent.data);
        }
      };

      recorder.onstop = (): void => {
        stream.getTracks().forEach((track) => track.stop());
        const extension = preferredAudioMime === 'audio/mp4' ? 'm4a' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: preferredAudioMime });
        const sizeBytes = blob.size > 0 ? blob.size : DEFAULT_VOICE_SAMPLE_BYTES;
        void roleBasedRagClient
          .uploadDocument({
            tier,
            siloPartition: SILO2_CLUB_BUNKER,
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
            setUploadReceipt(res.data);
            setAudioStatusNote(`Nota vocale (${preferredAudioMime}) inviata ad Engine 4 Whisper.`);
          })
          .catch((err: unknown) => {
            setUploadError(
              err instanceof Error ? err.message : 'Errore upload nota vocale verso Engine 4.'
            );
          });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setAudioStatusNote(`Registrazione attiva (${preferredAudioMime})...`);
    } catch {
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
        siloPartition: SILO2_CLUB_BUNKER,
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
        error instanceof Error ? error.message : 'Errore durante l interrogazione RAG Silo 2.'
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
        siloPartition: SILO2_CLUB_BUNKER,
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
        siloPartition: SILO2_CLUB_BUNKER,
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
        error instanceof Error ? error.message : 'Errore sincronizzazione baseline stagionale.'
      );
    }
  };

  const handleSaveVaultClip = async (): Promise<void> => {
    setBridgeError(null);
    try {
      const res = await clubVaultExerciseSaver.saveClipToVault({
        tier,
        siloPartition: SILO2_CLUB_BUNKER,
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
        error instanceof Error ? error.message : 'Errore esportazione clip nella Vault di club.'
      );
    }
  };

  return (
    <FeatureGate
      requiredTier="tier3"
      featureKey="canAccessMultiStaffBunker"
      title="Private Role-Based RAG & Cross-Module Bridge (Tier 3 Elite)"
      description="L enclave crittografata Silo 2 KMS con Engine 4 (ASR Whisper, OCR, pgvector VECTOR(768), RLS-Before-LLM) e il ponte verso Programmazione (#15) e Catalogo (#14) sono riservati ai club Tier 3 Elite."
    >
      <div
        data-testid="role-based-rag-proxy-root"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* 1. Enclave Security Header */}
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
              {RAG_PRIVACY_LEVEL_KMS}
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
              {RAG_RLS_POLICY_LABEL}
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: TEXT_PRIMARY_CONTRAST,
                background: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
              }}
            >
              pgvector VECTOR({RAG_EMBEDDING_DIMENSIONS}) — Engine 4 Server-Side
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
                ? `Ruolo: ${role} (Accesso Clinico Completo)`
                : `Ruolo: ${role} (Modalita Mascherata Art. 348 c.p.)`}
            </span>
          </div>

          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
            Enclave RAG Privata Silo 2 KMS &amp; Cross-Module Bridge — {athleteDisplayName}
          </h3>
          <p style={{ margin: 0, fontSize: '0.84rem', color: TEXT_SECONDARY_CONTRAST }}>
            Nessun chunking, OCR, trascrizione audio o ricerca vettoriale viene eseguito nel browser (ADR-01 / ADR-04). Tutti i referti e le note vocali sono filtrati da PostgreSQL FORCE ROW LEVEL SECURITY prima dell LLM.
          </p>
        </section>

        {/* 2. Universal Upload Multi-Formato & Audio Engine 4 */}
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
            1. Ingestion Universale Multi-Formato &amp; Note Vocali (Engine 4)
          </h4>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.75rem',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Tipo Documento
              <select
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as UniversalDocumentType)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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
              Livello Confidenzialita KMS
              <select
                value={confidentiality}
                onChange={(e) => setConfidentiality(e.target.value as ConfidentialityLevel)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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
              <span>{isUploading ? 'Indicizzazione Engine 4...' : 'Carica PDF / Excel / Word / CSV / Audio'}</span>
              <input
                type="file"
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
                ? 'Ferma e Invia Nota Vocale'
                : `Registra Nota Vocale (${preferredAudioMime ?? 'Non supportato'})`}
            </button>
          </div>

          {audioStatusNote && (
            <div style={{ fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>{audioStatusNote}</div>
          )}

          {uploadError && (
            <div style={{ fontSize: '0.82rem', color: '#fda4af' }}>{uploadError}</div>
          )}

          {uploadReceipt && (
            <div
              style={{
                background: SURFACE_SUBTLE_BG,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '10px',
                padding: '0.75rem 0.9rem',
                fontSize: '0.82rem',
                color: TEXT_PRIMARY_CONTRAST,
              }}
            >
              <strong>Indicizzato Server-Side:</strong> {uploadReceipt.documentId} —{' '}
              {formatNumericValue(uploadReceipt.chunksCreated, 0)} chunk in pgvector VECTOR(
              {formatNumericValue(uploadReceipt.embeddingDimensions, 0)}), regole estratte:{' '}
              {formatNumericValue(uploadReceipt.conflictRulesExtracted.length, 0)}.
            </div>
          )}
        </section>

        {/* 3. Query RAG & Verifica Deterministica Scheda */}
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
            2. Query Enclave RLS-Before-LLM &amp; Controllo Conflitti Scheda/Referto
          </h4>

          <textarea
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            rows={2}
            aria-label="Richiesta semantica al RAG privato"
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

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '0.75rem',
              alignItems: 'end',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: TEXT_SECONDARY_CONTRAST }}>
              Esercizio proposto
              <input
                type="text"
                value={proposedExerciseName}
                onChange={(e) => setProposedExerciseName(e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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
                min={0}
                max={400}
                step={5}
                value={proposedEccentricLoadKg}
                onChange={(e) => setProposedEccentricLoadKg(Number(e.target.value) || 0)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value as RagTargetLanguage)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: SURFACE_SUBTLE_BG,
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                <option value="it">Italiano (IT)</option>
                <option value="en">English (EN)</option>
                <option value="es">Espanol (ES)</option>
                <option value="fr">Francais (FR)</option>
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
              />
              Clonazione Stile Coach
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
              {isQuerying ? 'Verifica RLS-Before-LLM...' : 'Interroga Enclave & Verifica'}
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
              Verifica Conflitto Scheda
            </button>
          </div>

          {ragError && <div style={{ fontSize: '0.82rem', color: '#fda4af' }}>{ragError}</div>}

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
                style={{
                  background: SURFACE_SUBTLE_BG,
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: '10px',
                  padding: '0.85rem 1rem',
                  fontSize: '0.84rem',
                  color: TEXT_PRIMARY_CONTRAST,
                }}
              >
                <strong>Verifica Enclave Silo 2 superata:</strong>{' '}
                {ragResponse?.answer ??
                  `Scheda validata contro ${formatNumericValue(planCheckResponse?.checkedRulesCount ?? 1, 0)} regole attive senza conflitti clinici.`}
              </div>
            )
          )}
        </section>

        {/* 4. Cross-Module Baseline Bridge (#15) & Club Vault Saver (#14) */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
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
              3. Cross-Module Baseline Bridge (verso Programmazione #15)
            </h4>
            <p style={{ margin: 0, fontSize: '0.78rem', color: TEXT_MUTED_SAFE }}>
              Aggiornamento controllato della baseline stagionale separata dalla readiness acuta; filtro outlier MAD/IQR eseguito lato server.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
              <select
                value={baselineMetricKey}
                onChange={(e) => setBaselineMetricKey(e.target.value as SeasonalBaselineMetricKey)}
                style={{
                  flex: '1 1 180px',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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
                step="0.01"
                value={baselineValue}
                onChange={(e) => setBaselineValue(Number(e.target.value) || 0)}
                style={{
                  width: '105px',
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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
              Sincronizza Baseline Stagionale
            </button>

            {baselineResult && (
              <div style={{ fontSize: '0.8rem', color: '#34d399' }}>
                Baseline v{formatNumericValue(baselineResult.baselineVersion, 0)} sincronizzata ({baselineResult.outlierFilterMode}):{' '}
                {formatNumericValue(baselineResult.acceptedValue, 3)} {baselineResult.unit} verso{' '}
                {baselineResult.propagatedModules.join(', ')}.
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
              4. Esportazione Clip con Correzioni in Vault Club (#14)
            </h4>

            <input
              type="text"
              value={vaultTitle}
              onChange={(e) => setVaultTitle(e.target.value)}
              aria-label="Titolo esercizio per la Vault di club"
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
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
              Salva Clip nella Vault Club (FLOW-2C)
            </button>

            {vaultResult && (
              <div style={{ fontSize: '0.8rem', color: ACCENT_CYAN }}>
                Salvato in {vaultResult.catalogModule}: {vaultResult.vaultExerciseId} (Watermark:{' '}
                {vaultResult.watermarkToken}).
              </div>
            )}

            {bridgeError && <div style={{ fontSize: '0.8rem', color: '#fda4af' }}>{bridgeError}</div>}
          </div>
        </section>
      </div>
    </FeatureGate>
  );
};
