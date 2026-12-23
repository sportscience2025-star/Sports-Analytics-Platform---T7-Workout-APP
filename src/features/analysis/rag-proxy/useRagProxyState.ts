/**
 * src/features/analysis/rag-proxy/useRagProxyState.ts
 * Scopo: Hook di stato e chiamate API server-side per caricamento documenti/audio, query RLS-Before-LLM e bridge cross-modulo.
 * Usato da: `RoleBasedRagProxyPanel.tsx`.
 * Dipende da: `useAthleteContext`, `useTier`, `role-based-rag-client`, `ClubVaultExerciseSaver`,
 *             `CrossModuleBaselineBridge`, `ui-state-utils`, `role-labels`, `tier`, `rag-proxy-constants.ts`.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sanitizeDisplayText } from '../../../components/common/ui-state-utils';
import { useAthleteContext } from '../../../hooks/useAthleteContext';
import { useTier } from '../../../hooks/useTier';
import {
  resolvePreferredAudioMimeType,
  roleBasedRagClient,
  type ClubVaultSaveResponse,
  type ConfidentialityLevel,
  type RagConflictAlert,
  type RagQueryVerifyResponse,
  type RagTargetLanguage,
  type SeasonalBaselineMetricKey,
  type SeasonalBaselineSyncResponse,
  type UniversalDocumentType,
  type UniversalUploadResponse,
  type VerifyWorkoutPlanResponse,
} from '../../../services/api/role-based-rag-client';
import { isClinicalStaff, type UserRole } from '../../../types/tier';
import { formatUserRoleLabel } from '../../roster/role-labels';
import { clubVaultExerciseSaver } from '../ClubVaultExerciseSaver';
import { crossModuleBaselineBridge } from '../CrossModuleBaselineBridge';
import {
  BASELINE_METRIC_OPTIONS,
  DEFAULT_ATHLETE_ID,
  DEFAULT_BASELINE_VALUE,
  DEFAULT_CLUB_ID,
  DEFAULT_PROPOSED_EXERCISE,
  DEFAULT_QUERY_TEXT,
  DEFAULT_SQUAT_LOAD_KG,
  DEFAULT_UPLOAD_SIZE_BYTES,
  DEFAULT_VAULT_CORRECTION_NOTE,
  DEFAULT_VAULT_CORRECTION_TIMESTAMP_SEC,
  DEFAULT_VAULT_TITLE,
  DEFAULT_VOICE_SAMPLE_BYTES,
  resolveValidatedMimeType,
} from './rag-proxy-constants';

export interface UseRagProxyStateReturn {
  readonly role: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly athleteDisplayName: string;
  readonly roleLabel: string;
  readonly canInspectMedicalRecords: boolean;
  readonly documentType: UniversalDocumentType;
  readonly setDocumentType: React.Dispatch<React.SetStateAction<UniversalDocumentType>>;
  readonly confidentiality: ConfidentialityLevel;
  readonly setConfidentiality: React.Dispatch<React.SetStateAction<ConfidentialityLevel>>;
  readonly uploadReceipt: UniversalUploadResponse | null;
  readonly uploadError: string | null;
  readonly isUploading: boolean;
  readonly isRecordingAudio: boolean;
  readonly audioStatusNote: string | null;
  readonly preferredAudioMime: string | null;
  readonly queryText: string;
  readonly setQueryText: React.Dispatch<React.SetStateAction<string>>;
  readonly targetLanguage: RagTargetLanguage;
  readonly setTargetLanguage: React.Dispatch<React.SetStateAction<RagTargetLanguage>>;
  readonly enableCoachStyleCloning: boolean;
  readonly setEnableCoachStyleCloning: React.Dispatch<React.SetStateAction<boolean>>;
  readonly proposedExerciseName: string;
  readonly setProposedExerciseName: React.Dispatch<React.SetStateAction<string>>;
  readonly proposedEccentricLoadKg: number;
  readonly setProposedEccentricLoadKg: React.Dispatch<React.SetStateAction<number>>;
  readonly ragResponse: RagQueryVerifyResponse | null;
  readonly planCheckResponse: VerifyWorkoutPlanResponse | null;
  readonly activeConflict: RagConflictAlert | null;
  readonly ragError: string | null;
  readonly isQuerying: boolean;
  readonly baselineMetricKey: SeasonalBaselineMetricKey;
  readonly setBaselineMetricKey: React.Dispatch<React.SetStateAction<SeasonalBaselineMetricKey>>;
  readonly baselineValue: number;
  readonly setBaselineValue: React.Dispatch<React.SetStateAction<number>>;
  readonly baselineResult: SeasonalBaselineSyncResponse | null;
  readonly vaultTitle: string;
  readonly setVaultTitle: React.Dispatch<React.SetStateAction<string>>;
  readonly vaultCorrectionNote: string;
  readonly setVaultCorrectionNote: React.Dispatch<React.SetStateAction<string>>;
  readonly vaultResult: ClubVaultSaveResponse | null;
  readonly bridgeError: string | null;
  readonly handleFileSelected: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  readonly handleToggleVoiceNote: () => Promise<void>;
  readonly handleRunRagQuery: () => Promise<void>;
  readonly handleVerifyWorkoutPlan: () => Promise<void>;
  readonly handleSyncBaseline: () => Promise<void>;
  readonly handleSaveVaultClip: () => Promise<void>;
}

/**
 * Gestisce ciclo di vita upload/audio, interrogazione enclave RAG, verifica conflitti e ponti cross-modulo.
 *
 * @returns Stato completo e callback per le sezioni UI di `RoleBasedRagProxyPanel`
 */
export function useRagProxyState(): UseRagProxyStateReturn {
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

  const [queryText, setQueryText] = useState<string>(DEFAULT_QUERY_TEXT);
  const [targetLanguage, setTargetLanguage] = useState<RagTargetLanguage>('it');
  const [enableCoachStyleCloning, setEnableCoachStyleCloning] = useState<boolean>(true);
  const [proposedExerciseName, setProposedExerciseName] = useState<string>(DEFAULT_PROPOSED_EXERCISE);
  const [proposedEccentricLoadKg, setProposedEccentricLoadKg] = useState<number>(DEFAULT_SQUAT_LOAD_KG);

  const [ragResponse, setRagResponse] = useState<RagQueryVerifyResponse | null>(null);
  const [planCheckResponse, setPlanCheckResponse] = useState<VerifyWorkoutPlanResponse | null>(null);
  const [ragError, setRagError] = useState<string | null>(null);
  const [isQuerying, setIsQuerying] = useState<boolean>(false);

  const [baselineMetricKey, setBaselineMetricKey] =
    useState<SeasonalBaselineMetricKey>('vbt_mean_velocity_mps');
  const [baselineValue, setBaselineValue] = useState<number>(DEFAULT_BASELINE_VALUE);
  const [baselineResult, setBaselineResult] = useState<SeasonalBaselineSyncResponse | null>(null);

  const [vaultTitle, setVaultTitle] = useState<string>(DEFAULT_VAULT_TITLE);
  const [vaultCorrectionNote, setVaultCorrectionNote] = useState<string>(DEFAULT_VAULT_CORRECTION_NOTE);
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

  /**
   * Valida e carica un documento o file audio nel bunker cifrato del club.
   *
   * @param event Evento change dell'input file
   */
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

  /**
   * Avvia o interrompe la registrazione della nota vocale staff inviandola al server protetto.
   */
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

  /**
   * Interroga l'enclave RAG server-side con filtro ruolo e controllo conflitti.
   */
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

  /**
   * Verifica in modo deterministico se la scheda proposta viola regole di conflitto del club.
   */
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

  /**
   * Sincronizza la metrica stagionale di riferimento verso il modulo Programmazione.
   */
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

  /**
   * Salva una clip corretta nell'archivio esercizi riservato del club.
   */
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
            timestampSec: DEFAULT_VAULT_CORRECTION_TIMESTAMP_SEC,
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

  return {
    role,
    hasClinicalLicense,
    athleteDisplayName,
    roleLabel,
    canInspectMedicalRecords,
    documentType,
    setDocumentType,
    confidentiality,
    setConfidentiality,
    uploadReceipt,
    uploadError,
    isUploading,
    isRecordingAudio,
    audioStatusNote,
    preferredAudioMime,
    queryText,
    setQueryText,
    targetLanguage,
    setTargetLanguage,
    enableCoachStyleCloning,
    setEnableCoachStyleCloning,
    proposedExerciseName,
    setProposedExerciseName,
    proposedEccentricLoadKg,
    setProposedEccentricLoadKg,
    ragResponse,
    planCheckResponse,
    activeConflict,
    ragError,
    isQuerying,
    baselineMetricKey,
    setBaselineMetricKey,
    baselineValue,
    setBaselineValue,
    baselineResult,
    vaultTitle,
    setVaultTitle,
    vaultCorrectionNote,
    setVaultCorrectionNote,
    vaultResult,
    bridgeError,
    handleFileSelected,
    handleToggleVoiceNote,
    handleRunRagQuery,
    handleVerifyWorkoutPlan,
    handleSyncBaseline,
    handleSaveVaultClip,
  };
}
