/**
 * src/features/catalog/ProVideoUploader.tsx
 * Studio Video Pro 1080p (FLOW-2B #08 - Tier 2):
 * - Validazione .mp4 / .mov / .webm fino a 1080p e 30/60fps ideal (mai exact: 60)
 * - Instradamento client mp4-muxer (< 100 MB) vs Cloud Run FFmpeg (>= 100 MB)
 * - Editor frame-accurate su VideoTimelineCanvas + trimming millimetrico [startMs..endMs]
 * - AI Coach 70% server-side con grounding deterministico 322 paper (NO RAG vettoriale)
 * - Collegamento opzionale baseExerciseId per toggle "Video 1080p Reale vs Modello 3D"
 * - Condivisione esclusiva 1:1 su Silo 1 Pro con consenso GDPR Art. 9
 *
 * Conforme a Regola 01 (zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc) e ADR-01/02/04.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { getAllExercises } from '../../data/exercises/index';
import type { Exercise, ProCustomVideoMetadata } from '../../types/exercise';
import { TIER_LEVEL_PRO } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useFavorites } from '../../hooks/useFavorites';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  MAX_PRO_VIDEO_RES,
  MAX_PRO_VIDEO_WIDTH_PX,
  MAX_PRO_VIDEO_HEIGHT_PX,
  DEFAULT_PRO_VIDEO_FPS_IDEAL,
  MAX_PRO_VIDEO_FPS_IDEAL,
  validateProVideoFile,
  buildIdealCaptureConstraints,
  type ProOneToOneShareReceipt,
} from '../../services/api';
import { VideoEditorTrimmer, DEFAULT_PRO_VIDEO_DURATION_MS } from './VideoEditorTrimmer';
import { AiCoachRationaleCard } from './AiCoachRationaleCard';
import { OneToOneShareModal } from './OneToOneShareModal';

export const PRO_STUDIO_DEFAULT_BYTES = 24 * 1024 * 1024;

export interface ProVideoUploaderProps {
  readonly initialExerciseId?: string;
  readonly onSaveCustomExercise?: (exercise: Exercise) => void;
  readonly onClose?: () => void;
}

/**
 * Workspace Studio Video Pro 1080p protetto da FeatureGate Tier 2+.
 *
 * @param props - Esercizio iniziale opzionale, callback salvataggio esercizio custom e chiusura vista
 * @returns Interfaccia completa upload, trimming, AI Coach 70% e assegnazione 1:1
 */
export const ProVideoUploader: React.FC<ProVideoUploaderProps> = ({
  initialExerciseId,
  onSaveCustomExercise,
  onClose,
}) => {
  const { tier } = useTier();
  const { roster } = useAthleteContext();
  const { addCustomExercise } = useFavorites();

  const certifiedExercises = useMemo(() => getAllExercises(), []);

  const [exerciseTitle, setExerciseTitle] = useState<string>('Squat Tecnico Personalizzato Pro');
  const [baseExerciseId, setBaseExerciseId] = useState<string>(() => {
    if (initialExerciseId && certifiedExercises.some((ex) => ex.id === initialExerciseId)) {
      return initialExerciseId;
    }
    return certifiedExercises[0]?.id ?? 'cli_01';
  });

  useEffect(() => {
    if (initialExerciseId && certifiedExercises.some((ex) => ex.id === initialExerciseId)) {
      setBaseExerciseId(initialExerciseId);
    }
  }, [initialExerciseId, certifiedExercises]);
  const [fileName, setFileName] = useState<string>('clip_pro_1080p.mp4');
  const [mimeType, setMimeType] = useState<string>('video/mp4');
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [widthPx, setWidthPx] = useState<number>(MAX_PRO_VIDEO_WIDTH_PX);
  const [heightPx, setHeightPx] = useState<number>(MAX_PRO_VIDEO_HEIGHT_PX);
  const [preferredFps, setPreferredFps] = useState<30 | 60>(MAX_PRO_VIDEO_FPS_IDEAL);
  const [sizeBytes, setSizeBytes] = useState<number>(PRO_STUDIO_DEFAULT_BYTES);
  const [trimStartMs, setTrimStartMs] = useState<number>(0);
  const [trimEndMs, setTrimEndMs] = useState<number>(DEFAULT_PRO_VIDEO_DURATION_MS);
  const [rationaleNotes, setRationaleNotes] = useState<{
    strengths: string;
    weaknesses: string;
    rationale: string;
  }>({
    strengths: '',
    weaknesses: '',
    rationale: '',
  });
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [shareReceipt, setShareReceipt] = useState<ProOneToOneShareReceipt | null>(null);
  const [savedExerciseId, setSavedExerciseId] = useState<string | null>(null);

  const selectedBaseExercise = useMemo(
    () => certifiedExercises.find((ex) => ex.id === baseExerciseId) ?? certifiedExercises[0],
    [certifiedExercises, baseExerciseId]
  );

  const validation = useMemo(
    () =>
      validateProVideoFile({
        fileName,
        mimeType,
        widthPx,
        heightPx,
        sizeBytes,
        fps: preferredFps,
      }),
    [fileName, mimeType, widthPx, heightPx, sizeBytes, preferredFps]
  );

  const captureConstraints = useMemo(
    () => buildIdealCaptureConstraints(preferredFps),
    [preferredFps]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    setFileName(file.name);
    setMimeType(file.type || 'video/mp4');
    setSizeBytes(file.size > 0 ? file.size : PRO_STUDIO_DEFAULT_BYTES);
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      setVideoUrl(URL.createObjectURL(file));
    }
  };

  const draftExerciseId = useMemo(
    () => `pro_video_${baseExerciseId || 'custom'}`,
    [baseExerciseId]
  );

  const handleSaveProExercise = (): void => {
    if (!validation.valid || !validation.normalizedMime || !validation.transcodingStrategy) {
      return;
    }

    const customMeta: ProCustomVideoMetadata = {
      videoUrl: videoUrl || `/models/pro/${fileName}`,
      fileName,
      mimeType: validation.normalizedMime,
      resolution: MAX_PRO_VIDEO_RES,
      widthPx,
      heightPx,
      fps: captureConstraints.video.frameRate.ideal,
      durationMs: DEFAULT_PRO_VIDEO_DURATION_MS,
      trimStartMs,
      trimEndMs,
      sizeBytes,
      transcodingStrategy: validation.transcodingStrategy,
      assignedAthleteId: shareReceipt?.assignedAthleteId,
      siloPartition: 'silo1_pro',
      gdprArt9ConsentAccepted: Boolean(shareReceipt?.gdprArt9ConsentAccepted),
    };

    const nextExercise: Exercise = {
      id: `${draftExerciseId}_${Date.now()}`,
      name: exerciseTitle.trim() || 'Esercizio Video Pro 1080p',
      primaryMuscle: selectedBaseExercise?.primaryMuscle ?? 'Quadricipiti',
      secondaryMuscles: selectedBaseExercise?.secondaryMuscles,
      muscles: selectedBaseExercise?.muscles ?? ['Quadricipiti'],
      type: selectedBaseExercise?.type ?? 'Multiarticolare',
      level: selectedBaseExercise?.level ?? 'Intermedio',
      equipment: selectedBaseExercise?.equipment ?? 'Corpo Libero',
      quality: selectedBaseExercise?.quality ?? 'Forza',
      description:
        rationaleNotes.rationale ||
        selectedBaseExercise?.description ||
        'Esercizio personalizzato con clip tecnica 1080p.',
      execution: {
        context: rationaleNotes.strengths || undefined,
        steps: selectedBaseExercise?.execution?.steps ?? [
          'Eseguire il movimento rispettando i riferimenti video 1080p.',
        ],
        cues: rationaleNotes.strengths ? [rationaleNotes.strengths] : selectedBaseExercise?.execution?.cues,
      },
      errors: rationaleNotes.weaknesses
        ? [
            {
              error: 'Compensazione rilevata dal Coach Pro',
              why: rationaleNotes.weaknesses,
              fix: 'Rallentare il tempo eccentrico seguendo la clip di riferimento.',
            },
          ]
        : selectedBaseExercise?.errors ?? [],
      baseExerciseId: selectedBaseExercise?.id,
      customVideo: customMeta,
    };

    addCustomExercise(nextExercise);
    if (onSaveCustomExercise) {
      onSaveCustomExercise(nextExercise);
    }
    setSavedExerciseId(nextExercise.id);
  };

  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_PRO}
      title="Studio Video Pro 1080p & AI Coach"
      description="Il caricamento di video personalizzati 1080p, trimmer biomeccanico e condivisione 1:1 su Silo 1 Pro sono riservati ai piani Tier 2 Pro e Tier 3 Elite."
    >
      <div
        aria-label="Studio Video Pro 1080p e Trimmer Biomeccanico"
        style={{
          maxWidth: '1120px',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* Header Studio */}
        <header
          style={{
            background: '#0b0e14',
            border: '1px solid #1f293d',
            borderRadius: '0.75rem',
            padding: '1rem 1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '4px',
                  background: 'rgba(99, 102, 241, 0.18)',
                  color: '#a5b4fc',
                  border: '1px solid rgba(99, 102, 241, 0.35)',
                }}
              >
                FLOW-2B #08 | MAX {MAX_PRO_VIDEO_RES} ({preferredFps}fps ideal)
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontFamily: 'monospace',
                  padding: '0.2rem 0.55rem',
                  borderRadius: '4px',
                  background: '#111827',
                  color: '#38bdf8',
                  border: '1px solid #1e293b',
                }}
              >
                {validation.transcodingStrategy ?? 'formato-non-valido'}
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc' }}>
              Pro Custom Video Uploader &amp; AI Coach Studio
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: '42px',
                padding: '0.45rem 0.9rem',
                background: '#1e293b',
                color: '#e2e8f0',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Torna al Catalogo
            </button>
          )}
        </header>

        {/* Sezione Caricamento & Link Modello 3D Base */}
        <section
          aria-label="Configurazione clip 1080p e modello 3D base"
          style={{
            background: '#0b0e14',
            border: '1px solid #1f293d',
            borderRadius: '0.625rem',
            padding: '1rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
            gap: '0.85rem',
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
            <span>Titolo Esercizio Video Pro</span>
            <input
              type="text"
              value={exerciseTitle}
              onChange={(e) => setExerciseTitle(e.target.value)}
              style={{
                minHeight: '42px',
                background: '#080c16',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                padding: '0.45rem 0.65rem',
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
            <span>Modello 3D di Riferimento (`baseExerciseId`)</span>
            <select
              value={baseExerciseId}
              onChange={(e) => setBaseExerciseId(e.target.value)}
              style={{
                minHeight: '42px',
                background: '#080c16',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                padding: '0.45rem 0.65rem',
              }}
            >
              {certifiedExercises.slice(0, 60).map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.id})
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
            <span>File Video (.mp4, .mov, .webm)</span>
            <input
              type="file"
              accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
              onChange={handleFileChange}
              style={{
                minHeight: '42px',
                background: '#080c16',
                color: '#cbd5e1',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                padding: '0.4rem',
              }}
            />
          </label>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'end' }}>
            <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              <span>FPS Ideal</span>
              <select
                value={preferredFps}
                onChange={(e) =>
                  setPreferredFps(
                    Number(e.target.value) === DEFAULT_PRO_VIDEO_FPS_IDEAL
                      ? DEFAULT_PRO_VIDEO_FPS_IDEAL
                      : MAX_PRO_VIDEO_FPS_IDEAL
                  )
                }
                style={{
                  minHeight: '42px',
                  background: '#080c16',
                  color: '#f8fafc',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  padding: '0.4rem',
                }}
              >
                <option value={30}>30 fps (ideal)</option>
                <option value={60}>60 fps (ideal)</option>
              </select>
            </label>

            <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              <span>Altezza Max (px)</span>
              <input
                type="number"
                value={heightPx}
                onChange={(e) => {
                  const h = Number(e.target.value);
                  setHeightPx(h);
                  setWidthPx(Math.round((h * 16) / 9));
                }}
                style={{
                  minHeight: '42px',
                  background: '#080c16',
                  color: '#f8fafc',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  padding: '0.4rem',
                }}
              />
            </label>
          </div>
        </section>

        {!validation.valid && (
          <div
            role="alert"
            style={{
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#fca5a5',
              borderRadius: '0.5rem',
              padding: '0.75rem 1rem',
              fontSize: '0.84rem',
            }}
          >
            {validation.message}
          </div>
        )}

        <VideoEditorTrimmer
          src={videoUrl}
          durationMs={DEFAULT_PRO_VIDEO_DURATION_MS}
          fps={preferredFps}
          trimStartMs={trimStartMs}
          trimEndMs={trimEndMs}
          onTrimChange={(next) => {
            setTrimStartMs(next.startMs);
            setTrimEndMs(next.endMs);
          }}
        />

        <AiCoachRationaleCard
          exerciseName={exerciseTitle}
          primaryMuscle={selectedBaseExercise?.primaryMuscle ?? 'Quadricipiti'}
          quality={selectedBaseExercise?.quality ?? 'Forza'}
          tier={tier}
          onApplyRationale={(payload) => setRationaleNotes(payload)}
        />

        {/* Barra Azioni: Assegnazione 1:1 + Salvataggio su Silo 1 Pro */}
        <footer
          style={{
            background: '#0b0e14',
            border: '1px solid #1f293d',
            borderRadius: '0.625rem',
            padding: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
            {shareReceipt
              ? `Assegnato 1:1 all atleta ${shareReceipt.assignedAthleteId} su ${shareReceipt.siloPartition}`
              : 'Condivisione limitata a 1 singolo allievo su Silo 1 Pro (consenso GDPR Art. 9 richiesto).'}
          </div>

          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setIsShareModalOpen(true)}
              style={{
                minHeight: '44px',
                padding: '0.5rem 1rem',
                borderRadius: '0.375rem',
                border: '1px solid #38bdf8',
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#e0f2fe',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Assegna 1:1 a Singolo Atleta
            </button>

            <button
              type="button"
              disabled={!validation.valid}
              onClick={handleSaveProExercise}
              style={{
                minHeight: '44px',
                padding: '0.5rem 1.15rem',
                borderRadius: '0.375rem',
                border: 'none',
                background: validation.valid ? '#10b981' : '#334155',
                color: '#052e16',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: validation.valid ? 'pointer' : 'not-allowed',
              }}
            >
              Salva Scheda Video Pro (Silo 1 Pro)
            </button>
          </div>
        </footer>

        {savedExerciseId && (
          <div
            role="status"
            style={{
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: '#a7f3d0',
              borderRadius: '0.5rem',
              padding: '0.75rem 1rem',
              fontSize: '0.84rem',
            }}
          >
            Esercizio video Pro salvato con successo (ID: <code>{savedExerciseId}</code>, toggle Video 1080p Reale vs Modello 3D attivo).
          </div>
        )}

        <OneToOneShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          exerciseId={draftExerciseId}
          exerciseName={exerciseTitle}
          athletes={roster}
          tier={tier}
          onShared={(receipt) => setShareReceipt(receipt)}
        />
      </div>
    </FeatureGate>
  );
};
