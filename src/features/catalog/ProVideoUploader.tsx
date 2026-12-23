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

import React, { useState, useMemo, useEffect, useRef } from 'react';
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
const MIN_PRO_VIDEO_HEIGHT_PX = 144;
const MAX_PRO_VIDEO_INPUT_HEIGHT_PX = 4320;
const VIDEO_ASPECT_RATIO_WIDTH = 16;
const VIDEO_ASPECT_RATIO_HEIGHT = 9;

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
  const [baseExerciseFilter, setBaseExerciseFilter] = useState<string>('');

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

  const filteredBaseExercises = useMemo(() => {
    const query = baseExerciseFilter.trim().toLowerCase();
    if (!query) {
      return certifiedExercises;
    }
    const matches = certifiedExercises.filter(
      (ex) =>
        ex.name.toLowerCase().includes(query) ||
        ex.primaryMuscle.toLowerCase().includes(query)
    );
    if (matches.some((ex) => ex.id === baseExerciseId)) {
      return matches;
    }
    const selected = certifiedExercises.find((ex) => ex.id === baseExerciseId);
    return selected ? [selected, ...matches] : matches;
  }, [baseExerciseFilter, baseExerciseId, certifiedExercises]);
  const [fileName, setFileName] = useState<string>('clip_pro_1080p.mp4');
  const [mimeType, setMimeType] = useState<string>('video/mp4');
  const [videoUrl, setVideoUrl] = useState<string>('');
  const persistedUrlsRef = useRef<Set<string>>(new Set());

  // Rilascia eventuali object URL `blob:` non salvati al cambio sorgente o allo smontaggio per evitare memory leak
  useEffect(() => {
    if (!videoUrl.startsWith('blob:') || typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
      return;
    }
    const capturedUrl = videoUrl;
    return () => {
      if (!persistedUrlsRef.current.has(capturedUrl)) {
        URL.revokeObjectURL(capturedUrl);
      }
    };
  }, [videoUrl]);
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

  const assignedAthleteLabel = useMemo(() => {
    if (!shareReceipt) {
      return '';
    }
    const athlete = roster.find((a) => a.id === shareReceipt.assignedAthleteId);
    return athlete ? `${athlete.name} ${athlete.surname}` : 'Atleta selezionato';
  }, [roster, shareReceipt]);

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

  /**
   * Aggiorna altezza e larghezza video (16:9) scartando valori non finiti o non positivi.
   *
   * @param e - Evento di modifica del campo altezza video
   */
  const handleHeightChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const raw = e.target.value.trim();
    if (!raw) {
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return;
    }
    const sanitizedHeight = Math.min(MAX_PRO_VIDEO_INPUT_HEIGHT_PX, Math.round(parsed));
    setHeightPx(sanitizedHeight);
    setWidthPx(Math.round((sanitizedHeight * VIDEO_ASPECT_RATIO_WIDTH) / VIDEO_ASPECT_RATIO_HEIGHT));
  };

  /**
   * Normalizza il valore di altezza all'uscita dal campo garantendo almeno la risoluzione minima positiva.
   */
  const handleHeightBlur = (): void => {
    const clampedHeight = Math.min(
      MAX_PRO_VIDEO_INPUT_HEIGHT_PX,
      Math.max(MIN_PRO_VIDEO_HEIGHT_PX, Number.isFinite(heightPx) ? Math.round(heightPx) : MAX_PRO_VIDEO_HEIGHT_PX)
    );
    if (clampedHeight !== heightPx) {
      setHeightPx(clampedHeight);
      setWidthPx(Math.round((clampedHeight * VIDEO_ASPECT_RATIO_WIDTH) / VIDEO_ASPECT_RATIO_HEIGHT));
    }
  };

  const handleSaveProExercise = (): void => {
    if (!validation.valid || !validation.normalizedMime || !validation.transcodingStrategy) {
      return;
    }

    const finalVideoUrl = videoUrl || `/models/pro/${fileName}`;
    if (finalVideoUrl.startsWith('blob:')) {
      persistedUrlsRef.current.add(finalVideoUrl);
    }

    const customMeta: ProCustomVideoMetadata = {
      videoUrl: finalVideoUrl,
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
      description="Il caricamento di video personalizzati 1080p, l'editor biomeccanico e la condivisione privata 1:1 sono riservati ai piani Pro ed Elite."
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
                STUDIO VIDEO PRO | MAX {MAX_PRO_VIDEO_RES} ({preferredFps} fps)
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc' }}>
              Studio Video Pro &amp; Analisi Tecnica
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: '44px',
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
                minHeight: '44px',
                background: '#080c16',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                padding: '0.45rem 0.65rem',
              }}
            />
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
            <span>Modello 3D di Riferimento</span>
            <input
              type="search"
              aria-label="Filtra modelli 3D per nome o muscolo"
              placeholder="Filtra esercizi certificati..."
              value={baseExerciseFilter}
              onChange={(e) => setBaseExerciseFilter(e.target.value)}
              style={{
                minHeight: '44px',
                background: '#080c16',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                padding: '0.45rem 0.65rem',
              }}
            />
            <select
              aria-label="Seleziona modello 3D di riferimento"
              value={baseExerciseId}
              onChange={(e) => setBaseExerciseId(e.target.value)}
              style={{
                minHeight: '44px',
                background: '#080c16',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: '0.375rem',
                padding: '0.45rem 0.65rem',
              }}
            >
              {filteredBaseExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
            <span>File Video (.mp4, .mov, .webm)</span>
            <input
              type="file"
              accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
              onChange={handleFileChange}
              style={{
                minHeight: '44px',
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
              <span>Frequenza fotogrammi (fps)</span>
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
                  minHeight: '44px',
                  background: '#080c16',
                  color: '#f8fafc',
                  border: '1px solid #334155',
                  borderRadius: '0.375rem',
                  padding: '0.4rem',
                }}
              >
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </label>

            <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              <span>Altezza Max (px)</span>
              <input
                type="number"
                min={MIN_PRO_VIDEO_HEIGHT_PX}
                max={MAX_PRO_VIDEO_INPUT_HEIGHT_PX}
                step={1}
                value={heightPx}
                onChange={handleHeightChange}
                onBlur={handleHeightBlur}
                style={{
                  minHeight: '44px',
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
              ? `Assegnato in modalità privata 1:1 all'atleta ${assignedAthleteLabel}`
              : 'Condivisione privata limitata a un singolo atleta (consenso GDPR Art. 9 richiesto).'}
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
              Salva Scheda Video Pro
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
            Esercizio video Pro salvato con successo (modalità confronto Video 1080p Reale vs Modello 3D attiva).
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
