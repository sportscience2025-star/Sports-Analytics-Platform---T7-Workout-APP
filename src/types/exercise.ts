/**
 * src/types/exercise.ts
 * Interfacce condivise per il dominio Esercizi (Single Source of Truth).
 * Rispetta la Regola R1 (Divieto di any) e Regola R2 (Interfacce condivise).
 */

export type ExerciseLevel = 'Principiante' | 'Intermedio' | 'Avanzato' | 'Elite/Pro';
export type ExerciseType = 'Multiarticolare' | 'Isolamento' | 'Isometrico';
export type ExerciseQuality = 'Forza' | 'Ipertrofia' | 'Stabilità' | 'Potenza' | 'Resistenza';

export interface CommonError {
  error: string;
  why: string;
  fix: string;
}

export interface ExecutionGuide {
  context?: string;
  setup?: string[];
  steps: string[];
  cues?: string[];
  criteria?: string[];
}

export type ProVideoTranscodingStrategy = 'client-mp4-muxer' | 'cloud-run-ffmpeg-fallback';

/**
 * Metadati del video personalizzato 1080p caricato dal Coach Pro (Tier 2 - Silo 1 Pro).
 */
export interface ProCustomVideoMetadata {
  readonly videoUrl: string;
  readonly fileName: string;
  readonly mimeType: 'video/mp4' | 'video/quicktime' | 'video/webm';
  readonly resolution: '1080p';
  readonly widthPx: number;
  readonly heightPx: number;
  readonly fps: number;
  readonly durationMs: number;
  readonly trimStartMs: number;
  readonly trimEndMs: number;
  readonly sizeBytes: number;
  readonly transcodingStrategy: ProVideoTranscodingStrategy;
  readonly assignedAthleteId?: string;
  readonly siloPartition: 'silo1_pro';
  readonly gdprArt9ConsentAccepted: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  nameEn?: string;
  primaryMuscle: string;
  secondaryMuscles?: string[];
  muscles: string[];
  type: ExerciseType;
  level: ExerciseLevel;
  equipment: string;
  variants?: string[];
  quality: ExerciseQuality;
  execution: ExecutionGuide;
  errors: CommonError[];
  description: string;
  tags?: string[];
  baseExerciseId?: string;
  customVideo?: ProCustomVideoMetadata;
}
