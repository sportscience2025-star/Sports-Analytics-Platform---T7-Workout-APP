/**
 * src/features/catalog/ExerciseBiomechanicsModal.tsx
 * Scheda modale biomeccanica ad altissima fedeltà per i dettagli dell'esercizio.
 *
 * Conforme a:
 * - Regola 01: Zero emoji spontanee (icone SVG lineari).
 * - Regola 02: Costanti descrittive in MAIUSCOLO, zero numeri magici.
 * - Regola R1: Strict TypeScript, zero any.
 */

import React, { useState, useEffect, useContext } from 'react';
import type { Athlete } from '../../types/athlete';
import type { Exercise } from '../../types/exercise';
import { TierContext } from '../../context/TierContext';
import { useOptionalAthleteContext } from '../../context/AthleteContext';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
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
import type { ExerciseCautionIndicator } from './ExerciseCard';
import { Exercise3DViewer } from './Exercise3DViewer';
import { MuscularHeatmapHUD } from './MuscularHeatmapHUD';
import { WhyAndFixSection } from './WhyAndFixSection';
import { VideoTimelineCanvas } from '../../components/media/VideoTimelineCanvas';
import { getAllExercises } from '../../data/exercises/index';

export type BiomechanicsModalTab = 'overview' | 'viewer3d' | 'heatmap' | 'whyfix';
export type ViewerMediaMode = 'real-video' | 'model-3d';

export interface ExerciseBiomechanicsModalProps {
  exercise: Exercise | null;
  isOpen: boolean;
  onClose: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
  initialTab?: BiomechanicsModalTab;
  canOpenProVideo?: boolean;
  canOpenEliteSuite?: boolean;
  /** Eventuale indicazione clinica RTP già calcolata dal chiamante. */
  caution?: ExerciseCautionIndicator;
}

const MODAL_BACKDROP_BG = 'rgba(8, 12, 22, 0.88)';
const MODAL_Z_INDEX = 9999;
const PROGRAMMING_HASH = '#programmazione';
const GO_TO_PROGRAMMING_LABEL = 'Vai a Programmazione';
const RTP_CAUTION_BADGE_LABEL = 'Attenzione RTP';

const HIGH_STRESS_KEYWORDS: readonly string[] = Object.freeze([
  'pliometr',
  'plyo',
  'jump',
  'salto',
  'balz',
  'snatch',
  'strappo',
  'clean',
  'slancio',
  'massimal',
  'sprint',
  'profond',
  'squat',
  'stacco',
  'deadlift',
]);

/**
 * Valuta in modo puro la cautela clinica RTP di un esercizio rispetto allo stato reale dell'atleta attivo.
 * Non genera falsi avvisi se l'atleta è assente o completamente idoneo.
 * @param exercise Esercizio da esaminare
 * @param athlete Atleta attivo dal contesto clinico/sportivo oppure `null`
 * @returns Indicatore di cautela clinica coerente con `ExerciseCard`
 */
export function assessExerciseRtpCaution(
  exercise: Exercise,
  athlete: Athlete | null
): ExerciseCautionIndicator {
  if (!athlete || athlete.availabilityStatus === 'fit') {
    return { flagged: false, severity: 'moderate', reason: '' };
  }

  const text = `${exercise.name} ${exercise.description} ${(exercise.tags ?? []).join(' ')}`.toLowerCase();
  const hasHighImpactKeyword = HIGH_STRESS_KEYWORDS.some((kw) => text.includes(kw));
  const isHighIntensityProfile =
    exercise.quality === 'Potenza' ||
    exercise.quality === 'Forza' ||
    exercise.level === 'Avanzato' ||
    exercise.level === 'Elite/Pro';

  if (athlete.availabilityStatus === 'injured') {
    if (exercise.type === 'Multiarticolare' || hasHighImpactKeyword || isHighIntensityProfile) {
      return {
        flagged: true,
        severity: 'high',
        reason:
          'Attenzione RTP: controindicato in fase acuta, preferire esercizi isometrici o controllati.',
      };
    }
  }

  if (athlete.availabilityStatus === 'rehab') {
    if (hasHighImpactKeyword || exercise.quality === 'Potenza' || exercise.level === 'Elite/Pro') {
      return {
        flagged: true,
        severity: 'high',
        reason:
          'Attenzione RTP: carico balistico o assiale elevato non raccomandato durante la riabilitazione.',
      };
    }
  }

  if (athlete.availabilityStatus === 'caution') {
    if (exercise.level === 'Elite/Pro' || (exercise.quality === 'Potenza' && hasHighImpactKeyword)) {
      return {
        flagged: true,
        severity: 'moderate',
        reason:
          'Attenzione RTP: monitorare RPE e dolore articolare per profilo neuromuscolare impegnativo.',
      };
    }
  }

  return { flagged: false, severity: 'moderate', reason: '' };
}

const BIOMECHANICS_TABS: ReadonlyArray<{ readonly id: BiomechanicsModalTab; readonly label: string }> =
  Object.freeze([
    { id: 'overview', label: 'Scheda Tecnica' },
    { id: 'viewer3d', label: 'Modello 3D / Anatomia' },
    { id: 'heatmap', label: 'Mappa Muscolare HUD' },
    { id: 'whyfix', label: 'Why & Fix' },
  ]);

const QUALITY_COLOR_MAP: Record<string, string> = {
  Forza: '#6366f1',
  Potenza: '#ec4899',
  Ipertrofia: '#10b981',
  Stabilità: '#06b6d4',
  Resistenza: '#f59e0b',
};

const LEVEL_COLOR_MAP: Record<string, string> = {
  Principiante: '#22c55e',
  Intermedio: '#eab308',
  Avanzato: '#ef4444',
  'Elite/Pro': '#a855f7',
};

/**
 * Modale della Scheda Biomeccanica dell'Esercizio con supporto WAI-ARIA Dialog.
 * @param props Dati esercizio, stato apertura, callback chiusura e gestione preferiti
 * @returns Dialog accessibile con dettagli biomeccanici o null quando chiuso
 */
export const ExerciseBiomechanicsModal: React.FC<ExerciseBiomechanicsModalProps> = ({
  exercise,
  isOpen,
  onClose,
  isFavorite = false,
  onToggleFavorite,
  initialTab = 'overview',
  canOpenProVideo,
  canOpenEliteSuite,
  caution,
}) => {
  const tierContext = useContext(TierContext);
  const athleteContext = useOptionalAthleteContext();
  const [activeTab, setActiveTab] = useState<BiomechanicsModalTab>(initialTab);
  const [viewerMediaMode, setViewerMediaMode] = useState<ViewerMediaMode>(
    exercise?.customVideo ? 'real-video' : 'model-3d'
  );
  const isDialogActive = Boolean(isOpen && exercise);
  const { dialogRef, titleId } = useModalDialog({
    isOpen: isDialogActive,
    onClose,
  });

  useEffect(() => {
    if (!isDialogActive || typeof window === 'undefined') {
      return;
    }
    const handleEscapeKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscapeKey);
    return () => {
      window.removeEventListener('keydown', handleEscapeKey);
    };
  }, [isDialogActive, onClose]);

  useEffect(() => {
    setActiveTab(initialTab);
    setViewerMediaMode(exercise?.customVideo ? 'real-video' : 'model-3d');
  }, [exercise?.id, exercise?.customVideo, initialTab]);

  if (!isDialogActive || !exercise) {
    return null;
  }

  const isProVideoEnabled =
    canOpenProVideo ?? Boolean(tierContext && (tierContext.tier === 'tier2' || tierContext.tier === 'tier3'));
  const isEliteSuiteEnabled =
    canOpenEliteSuite ??
    Boolean(
      tierContext &&
        tierContext.tier === 'tier3' &&
        tierContext.role !== 'athlete' &&
        tierContext.role !== 'researcher'
    );

  const handleOpenProVideo = (): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#catalog-pro-video?exercise=${encodeURIComponent(exercise.id)}`;
    }
    onClose();
  };

  const handleOpenEliteSuite = (): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#catalog-elite-4k?exercise=${encodeURIComponent(exercise.id)}`;
    }
    onClose();
  };

  /**
   * Porta l'utente al modulo Programmazione chiudendo in modo pulito la modale.
   */
  const handleGoToProgramming = (): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = PROGRAMMING_HASH;
    }
    onClose();
  };

  const activeCaution =
    caution ?? assessExerciseRtpCaution(exercise, athleteContext?.selectedAthlete ?? null);
  const isCautionHigh = activeCaution.severity === 'high';

  const linkedBaseExercise =
    (exercise.baseExerciseId
      ? getAllExercises().find((ex) => ex.id === exercise.baseExerciseId)
      : undefined) ?? exercise;

  const qualityColor = QUALITY_COLOR_MAP[exercise.quality] || TEXT_MUTED_SAFE;
  const levelColor = LEVEL_COLOR_MAP[exercise.level] || TEXT_MUTED_SAFE;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: MODAL_BACKDROP_BG,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        zIndex: MODAL_Z_INDEX,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
        boxSizing: 'border-box',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{
          background: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: '0.75rem',
          maxWidth: '820px',
          width: '100%',
          minWidth: 0,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {/* Header modale */}
        <div
          style={{
            padding: '1.15rem 1.25rem',
            borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            background: SURFACE_DARK_BG,
          }}
        >
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '4px',
                  background: qualityColor,
                  color: TEXT_PRIMARY_CONTRAST,
                  fontWeight: 600,
                }}
              >
                {exercise.quality}
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '4px',
                  background: levelColor,
                  color: SURFACE_DARK_BG,
                  fontWeight: 700,
                }}
              >
                {exercise.level}
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.5rem',
                  borderRadius: '4px',
                  background: 'rgba(6, 182, 212, 0.15)',
                  color: ACCENT_CYAN,
                  border: '1px solid rgba(6, 182, 212, 0.3)',
                  fontWeight: 600,
                }}
              >
                {exercise.type}
              </span>
              {activeCaution.flagged && (
                <span
                  role="status"
                  title={activeCaution.reason}
                  style={{
                    fontSize: '0.75rem',
                    padding: '0.2rem 0.55rem',
                    borderRadius: '4px',
                    background: isCautionHigh ? ERROR_SURFACE_BG : WARNING_SURFACE_BG,
                    color: isCautionHigh ? ERROR_TEXT_SAFE : WARNING_TEXT_SAFE,
                    border: `1px solid ${isCautionHigh ? ERROR_BORDER_COLOR : WARNING_BORDER_COLOR}`,
                    fontWeight: 700,
                  }}
                >
                  {RTP_CAUTION_BADGE_LABEL}
                </span>
              )}
            </div>
            <h2
              id={titleId}
              style={{
                fontSize: '1.35rem',
                fontWeight: 700,
                color: TEXT_PRIMARY_CONTRAST,
                margin: 0,
                overflowWrap: 'anywhere',
              }}
            >
              {exercise.name}
            </h2>
            {exercise.nameEn && (
              <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: TEXT_SECONDARY_CONTRAST, fontStyle: 'italic', overflowWrap: 'anywhere' }}>
                {exercise.nameEn}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flexShrink: 0 }}>
            {isProVideoEnabled && (
              <button
                type="button"
                onClick={handleOpenProVideo}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '0.375rem',
                  border: `1px solid ${ACCENT_INDIGO}`,
                  background: 'rgba(94, 106, 210, 0.2)',
                  color: TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Apri in Studio Video Pro
              </button>
            )}
            {isEliteSuiteEnabled && (
              <button
                type="button"
                onClick={handleOpenEliteSuite}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '0.375rem',
                  border: '1px solid #A855F7',
                  background: 'rgba(168, 85, 247, 0.2)',
                  color: '#F3E8FF',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Apri in Suite Elite 4K &amp; Telestrator
              </button>
            )}
            {onToggleFavorite && (
              <button
                type="button"
                aria-pressed={isFavorite}
                onClick={() => onToggleFavorite(exercise.id)}
                style={{
                  background: isFavorite ? ERROR_SURFACE_BG : SURFACE_SUBTLE_BG,
                  color: isFavorite ? ERROR_TEXT_SAFE : TEXT_PRIMARY_CONTRAST,
                  border: isFavorite ? `1px solid ${ERROR_BORDER_COLOR}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  borderRadius: '0.375rem',
                  padding: '0.45rem 0.85rem',
                  minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill={isFavorite ? '#ef4444' : 'none'}
                  stroke={isFavorite ? '#ef4444' : 'currentColor'}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <span>{isFavorite ? 'Salvato' : 'Salva'}</span>
              </button>
            )}
            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              aria-label="Chiudi finestra"
              style={{
                background: SURFACE_SUBTLE_BG,
                color: TEXT_SECONDARY_CONTRAST,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '0.375rem',
                minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                width: `${MIN_TOUCH_TARGET_PX}px`,
                height: `${MIN_TOUCH_TARGET_PX}px`,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Barra Tab WAI-ARIA per navigazione interna alla scheda */}
        <div
          role="tablist"
          aria-label="Sezioni scheda biomeccanica esercizio"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.4rem',
            padding: '0.65rem 1.25rem',
            background: SURFACE_DARK_BG,
            borderBottom: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          {BIOMECHANICS_TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`tabpanel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.4rem 0.85rem',
                  borderRadius: '0.375rem',
                  border: isSelected ? `1px solid ${ACCENT_INDIGO}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: isSelected ? 'rgba(94, 106, 210, 0.22)' : SURFACE_CARD_BG,
                  color: isSelected ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.82rem',
                  fontWeight: isSelected ? 700 : 600,
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Corpo modale con scroll */}
        <div
          id={`tabpanel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          style={{
            padding: '1.25rem',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          {activeCaution.flagged && (
            <div
              role="note"
              style={{
                padding: '0.7rem 0.9rem',
                borderRadius: '0.5rem',
                background: isCautionHigh ? ERROR_SURFACE_BG : WARNING_SURFACE_BG,
                border: `1px solid ${isCautionHigh ? ERROR_BORDER_COLOR : WARNING_BORDER_COLOR}`,
                color: isCautionHigh ? ERROR_TEXT_SAFE : WARNING_TEXT_SAFE,
                fontSize: '0.82rem',
                fontWeight: 600,
                lineHeight: 1.45,
              }}
            >
              {activeCaution.reason}
            </div>
          )}
          {activeTab === 'viewer3d' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {exercise.customVideo && (
                <div
                  role="group"
                  aria-label="Selettore vista Video 1080p Reale vs Modello 3D"
                  style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}
                >
                  <button
                    type="button"
                    aria-pressed={viewerMediaMode === 'real-video'}
                    onClick={() => setViewerMediaMode('real-video')}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.35rem 0.85rem',
                      borderRadius: '0.375rem',
                      border: viewerMediaMode === 'real-video' ? `1px solid ${SUCCESS_BORDER_COLOR}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      background: viewerMediaMode === 'real-video' ? SUCCESS_SURFACE_BG : SURFACE_CARD_BG,
                      color: viewerMediaMode === 'real-video' ? SUCCESS_TEXT_SAFE : TEXT_SECONDARY_CONTRAST,
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Video 1080p Reale
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewerMediaMode === 'model-3d'}
                    onClick={() => setViewerMediaMode('model-3d')}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      padding: '0.35rem 0.85rem',
                      borderRadius: '0.375rem',
                      border: viewerMediaMode === 'model-3d' ? `1px solid ${ACCENT_CYAN}` : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                      background: viewerMediaMode === 'model-3d' ? 'rgba(56, 189, 248, 0.18)' : SURFACE_CARD_BG,
                      color: viewerMediaMode === 'model-3d' ? TEXT_PRIMARY_CONTRAST : TEXT_SECONDARY_CONTRAST,
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Modello 3D
                  </button>
                  {exercise.baseExerciseId && (
                    <span style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST }}>
                      Modello 3D di riferimento: <strong>{linkedBaseExercise.name}</strong>
                    </span>
                  )}
                </div>
              )}

              {exercise.customVideo && viewerMediaMode === 'real-video' ? (
                <VideoTimelineCanvas
                  src={exercise.customVideo.videoUrl}
                  fps={exercise.customVideo.fps}
                  showFilmstrip={true}
                  showGoniometerToggle={true}
                  showSplitToggle={false}
                  watermarkText="T7 Studio Video Pro 1080p"
                />
              ) : (
                <Exercise3DViewer exercise={linkedBaseExercise} />
              )}
            </div>
          )}

          {activeTab === 'heatmap' && <MuscularHeatmapHUD exercise={exercise} />}

          {activeTab === 'whyfix' && <WhyAndFixSection exercise={exercise} />}

          {activeTab === 'overview' && (
            <>
              {/* Quadro Biomeccanico */}
              {exercise.description && (
                <div
                  style={{
                    background: SURFACE_SUBTLE_BG,
                    padding: '0.875rem 1rem',
                    borderRadius: '0.5rem',
                    borderLeft: `4px solid ${ACCENT_INDIGO}`,
                    color: TEXT_SECONDARY_CONTRAST,
                    fontSize: '0.9rem',
                    lineHeight: 1.5,
                  }}
                >
                  <strong style={{ color: '#A5B4FC' }}>Razionale Biomeccanico:</strong> {exercise.description}
                </div>
              )}

              {/* Griglia Informazioni Muscolari & Attrezzatura */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))',
                  gap: '0.75rem',
                }}
              >
                <div style={{ background: SURFACE_DARK_BG, padding: '0.75rem', borderRadius: '0.375rem', border: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                  <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST, textTransform: 'uppercase' }}>Muscolo Primario</div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 600, color: TEXT_PRIMARY_CONTRAST, marginTop: '0.2rem' }}>
                    {exercise.primaryMuscle}
                  </div>
                </div>

                <div style={{ background: SURFACE_DARK_BG, padding: '0.75rem', borderRadius: '0.375rem', border: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                  <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST, textTransform: 'uppercase' }}>Attrezzatura</div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 600, color: TEXT_PRIMARY_CONTRAST, marginTop: '0.2rem' }}>
                    {exercise.equipment}
                  </div>
                </div>

                {exercise.secondaryMuscles && exercise.secondaryMuscles.length > 0 && (
                  <div style={{ background: SURFACE_DARK_BG, padding: '0.75rem', borderRadius: '0.375rem', border: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                    <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY_CONTRAST, textTransform: 'uppercase' }}>Sinergici / Stabilizzatori</div>
                    <div style={{ fontSize: '0.9rem', color: TEXT_SECONDARY_CONTRAST, marginTop: '0.2rem' }}>
                      {exercise.secondaryMuscles.join(', ')}
                    </div>
                  </div>
                )}
              </div>

              {/* Varianti Tecniche */}
              {exercise.variants && exercise.variants.length > 0 && (
                <div style={{ background: SURFACE_DARK_BG, padding: '0.85rem 1rem', borderRadius: '0.5rem', border: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                  <h3 style={{ fontSize: '0.85rem', fontWeight: 600, color: ACCENT_CYAN, margin: '0 0 0.4rem 0', textTransform: 'uppercase' }}>
                    Varianti Certificate
                  </h3>
                  <div style={{ fontSize: '0.875rem', color: TEXT_SECONDARY_CONTRAST }}>
                    {exercise.variants.join(' | ')}
                  </div>
                </div>
              )}

              {/* Sezione Come Eseguire: Setup ed Esecuzione */}
              {exercise.execution && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST, margin: 0, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Come Eseguire
                  </h3>

                  {/* Setup Iniziale */}
                  {exercise.execution.setup && exercise.execution.setup.length > 0 && (
                    <div style={{ background: SURFACE_DARK_BG, padding: '1rem', borderRadius: '0.5rem', border: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                      <h4 style={{ fontSize: '0.85rem', fontWeight: 600, color: ACCENT_CYAN, margin: '0 0 0.5rem 0', textTransform: 'uppercase' }}>
                        Setup Iniziale
                      </h4>
                      <ul style={{ margin: 0, paddingLeft: '1.25rem', color: TEXT_SECONDARY_CONTRAST, fontSize: '0.875rem' }}>
                        {exercise.execution.setup.map((s, idx) => (
                          <li key={idx} style={{ marginBottom: '0.25rem' }}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Step di Esecuzione */}
                  {exercise.execution.steps && exercise.execution.steps.length > 0 && (
                    <div style={{ background: SURFACE_DARK_BG, padding: '1rem', borderRadius: '0.5rem', border: `1px solid ${SURFACE_BORDER_SUBTLE}` }}>
                      <h4 style={{ fontSize: '0.85rem', fontWeight: 600, color: SUCCESS_TEXT_SAFE, margin: '0 0 0.5rem 0', textTransform: 'uppercase' }}>
                        Fasi di Esecuzione
                      </h4>
                      <ol style={{ margin: 0, paddingLeft: '1.25rem', color: TEXT_SECONDARY_CONTRAST, fontSize: '0.875rem' }}>
                        {exercise.execution.steps.map((st, idx) => (
                          <li key={idx} style={{ marginBottom: '0.35rem' }}>{st}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer CTA cross-modulo */}
        <div
          style={{
            padding: '0.75rem 1.25rem',
            borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            background: SURFACE_DARK_BG,
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '0.65rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={handleGoToProgramming}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 1rem',
              borderRadius: '0.375rem',
              border: `1px solid ${ACCENT_INDIGO}`,
              background: ACCENT_INDIGO,
              color: TEXT_PRIMARY_CONTRAST,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <span>{GO_TO_PROGRAMMING_LABEL}</span>
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};
