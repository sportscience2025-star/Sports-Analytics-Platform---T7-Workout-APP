/**
 * src/features/catalog/Exercise3DViewer.tsx
 * Visualizzatore interattivo 3D a 360 gradi (WebGL nativo + metadata GLB/Draco self-hosted)
 * con pool limitato a 8 contesti iOS Safari, dispose() garantito allo smontaggio e fallback
 * automatico a SVG anatomico 2D multivista (Anteriore / Laterale / Posteriore).
 *
 * Conforme a Regola 01 (zero any, zero emoji, zero pacchetti esterni non richiesti)
 * e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { Exercise } from '../../types/exercise';
import { resolveExerciseModelAsset } from '../../hooks/useExerciseCatalog';
import {
  classifyExerciseMuscleGroups,
  HEATMAP_PRIMARY_COLOR,
  HEATMAP_SYNERGIST_COLOR,
  HEATMAP_STABILIZER_COLOR,
  HEATMAP_INACTIVE_COLOR,
  HEATMAP_STROKE_COLOR,
  type AnatomicalRegion,
} from './MuscularHeatmapHUD';

export const MAX_WEBGL_CONTEXTS_IOS = 8;
export const DEFAULT_ORBIT_YAW_DEG = 0;
export const DEFAULT_ORBIT_PITCH_DEG = 12;
export const MIN_ORBIT_PITCH_DEG = -45;
export const MAX_ORBIT_PITCH_DEG = 45;
export const ORBIT_STEP_DEG = 15;
export const ORBIT_DRAG_SENSITIVITY = 0.5;
export const FULL_CIRCLE_DEG = 360;
export const CANVAS_WIDTH_PX = 420;
export const CANVAS_HEIGHT_PX = 290;

export type ViewerPresetKey = 'anteriore' | 'laterale' | 'posteriore';
export type ViewerRenderMode = 'webgl' | 'svg-2d';

export const VIEW_PRESETS: Readonly<Record<ViewerPresetKey, { readonly label: string; readonly yawDeg: number }>> =
  Object.freeze({
    anteriore: { label: 'Anteriore', yawDeg: 0 },
    laterale: { label: 'Laterale', yawDeg: 90 },
    posteriore: { label: 'Posteriore', yawDeg: 180 },
  });

let activeWebGlContextCount = 0;

/**
 * Restituisce il numero corrente di contesti WebGL attivi nel pool dell'applicazione.
 * @returns Conteggio contesti WebGL attivi
 */
export function getActiveWebGlContextCount(): number {
  return activeWebGlContextCount;
}

/**
 * Tenta di acquisire uno slot WebGL rispettando il tetto iOS Safari (8 contesti).
 * @returns true se lo slot e disponibile ed acquisito, false se il pool e saturo
 */
export function acquireWebGlContextSlot(): boolean {
  if (activeWebGlContextCount >= MAX_WEBGL_CONTEXTS_IOS) {
    return false;
  }
  activeWebGlContextCount += 1;
  return true;
}

/**
 * Rilascia uno slot WebGL precedentemente acquisito in fase di smontaggio/dispose.
 */
export function releaseWebGlContextSlot(): void {
  if (activeWebGlContextCount > 0) {
    activeWebGlContextCount -= 1;
  }
}

/**
 * Azzera il contatore globale degli slot WebGL (esclusivamente per test deterministici).
 */
export function resetWebGlContextPoolForTests(): void {
  activeWebGlContextCount = 0;
}

/**
 * Normalizza un angolo di rotazione orbitale nell'intervallo [0, 360).
 * @param deg - Angolo in gradi
 * @returns Angolo normalizzato tra 0 (incluso) e 360 (escluso)
 */
export function normalizeOrbitYaw(deg: number): number {
  const modded = deg % FULL_CIRCLE_DEG;
  return modded < 0 ? modded + FULL_CIRCLE_DEG : modded;
}

/**
 * Determina la proiezione anatomica 2D corrispondente all'angolo di yaw corrente.
 * @param yawDeg - Angolo di rotazione orizzontale in gradi
 * @returns Vista anatomica piu coerente ('anteriore', 'laterale', 'posteriore')
 */
export function resolve2DFallbackProjection(yawDeg: number): ViewerPresetKey {
  const norm = normalizeOrbitYaw(yawDeg);
  if (norm < 60 || norm >= 300) {
    return 'anteriore';
  }
  if (norm >= 120 && norm < 240) {
    return 'posteriore';
  }
  return 'laterale';
}

interface WebGlPipelineHandle {
  readonly gl: WebGLRenderingContext;
  readonly program: WebGLProgram;
  readonly buffer: WebGLBuffer;
  readonly vertexCount: number;
  readonly uYawLoc: WebGLUniformLocation | null;
  readonly uPitchLoc: WebGLUniformLocation | null;
  slotAcquired: boolean;
}

const VERTEX_SHADER_SOURCE = `
  attribute vec3 aPos;
  uniform float uYaw;
  uniform float uPitch;
  void main() {
    float cy = cos(uYaw);
    float sy = sin(uYaw);
    float cp = cos(uPitch);
    float sp = sin(uPitch);
    vec3 rotY = vec3(aPos.x * cy + aPos.z * sy, aPos.y, -aPos.x * sy + aPos.z * cy);
    vec3 rotP = vec3(rotY.x, rotY.y * cp - rotY.z * sp, rotY.y * sp + rotY.z * cp);
    float persp = 1.0 / (1.0 - rotP.z * 0.25);
    gl_Position = vec4(rotP.x * persp, rotP.y * persp, rotP.z * 0.5, 1.0);
  }
`;

const FRAGMENT_SHADER_SOURCE = `
  precision mediump float;
  void main() {
    gl_FragColor = vec4(0.22, 0.74, 0.97, 0.95);
  }
`;

// Segmenti scheletrici 3D (x, y, z a coppie) per il manichino cinematico nativo WebGL
const KINEMATIC_WIREFRAME_VERTICES = new Float32Array([
  // Asse vertebrale (colonna + collo)
  0.0, 0.72, 0.0, 0.0, 0.02, 0.0,
  // Cingolo scapolare
  -0.36, 0.52, 0.0, 0.36, 0.52, 0.0,
  // Arto superiore sinistro e destro
  -0.36, 0.52, 0.0, -0.44, 0.08, 0.1,
  0.36, 0.52, 0.0, 0.44, 0.08, 0.1,
  // Bacino
  -0.24, 0.02, 0.0, 0.24, 0.02, 0.0,
  // Coscia sinistra e destra
  -0.24, 0.02, 0.0, -0.26, -0.44, 0.08,
  0.24, 0.02, 0.0, 0.26, -0.44, 0.08,
  // Gamba sinistra e destra
  -0.26, -0.44, 0.08, -0.24, -0.86, 0.0,
  0.26, -0.44, 0.08, 0.24, -0.86, 0.0,
  // Base di riferimento pavimento (assi sagittale e frontale)
  -0.55, -0.88, 0.0, 0.55, -0.88, 0.0,
  0.0, -0.88, -0.45, 0.0, -0.88, 0.45,
]);

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) {
    return null;
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createWebGlPipeline(gl: WebGLRenderingContext): WebGlPipelineHandle | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, KINEMATIC_WIREFRAME_VERTICES, gl.STATIC_DRAW);

  const aPosLoc = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPosLoc);
  gl.vertexAttribPointer(aPosLoc, 3, gl.FLOAT, false, 0, 0);

  return {
    gl,
    program,
    buffer,
    vertexCount: KINEMATIC_WIREFRAME_VERTICES.length / 3,
    uYawLoc: gl.getUniformLocation(program, 'uYaw'),
    uPitchLoc: gl.getUniformLocation(program, 'uPitch'),
    slotAcquired: true,
  };
}

function disposeWebGlPipeline(handle: WebGlPipelineHandle | null): void {
  if (!handle) {
    return;
  }
  const { gl, buffer, program, slotAcquired } = handle;
  try {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) {
      loseExt.loseContext();
    }
  } finally {
    if (slotAcquired) {
      handle.slotAcquired = false;
      releaseWebGlContextSlot();
    }
  }
}

export interface Exercise3DViewerProps {
  readonly exercise: Exercise;
  /** Forza la modalita SVG 2D di fallback (utile per dispositivi low-power o test). */
  readonly force2DFallback?: boolean;
}

/**
 * Visualizzatore 3D a 360 gradi dell'esercizio con pipeline WebGL nativa,
 * gestione esplicita della memoria (dispose al smontaggio, cap iOS 8 contesti),
 * metadata Draco self-hosted (/draco/) e degradazione automatica a SVG 2D anatomico.
 *
 * @param props - Esercizio corrente e flag opzionale di fallback 2D
 * @returns Viewer interattivo accessibile da tastiera, puntatore e preset multivista
 */
export const Exercise3DViewer: React.FC<Exercise3DViewerProps> = ({
  exercise,
  force2DFallback = false,
}) => {
  const [yawDeg, setYawDeg] = useState<number>(DEFAULT_ORBIT_YAW_DEG);
  const [pitchDeg, setPitchDeg] = useState<number>(DEFAULT_ORBIT_PITCH_DEG);
  const [renderMode, setRenderMode] = useState<ViewerRenderMode>('svg-2d');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipelineRef = useRef<WebGlPipelineHandle | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);

  const modelAsset = useMemo(
    () => resolveExerciseModelAsset(exercise.id),
    [exercise.id]
  );

  const classification = useMemo(
    () => classifyExerciseMuscleGroups(exercise),
    [exercise]
  );

  const activeProjection = useMemo(
    () => resolve2DFallbackProjection(yawDeg),
    [yawDeg]
  );

  const fillForRegion = useCallback(
    (region: AnatomicalRegion): string => {
      if (classification.primary.includes(region)) {
        return HEATMAP_PRIMARY_COLOR;
      }
      if (classification.synergists.includes(region)) {
        return HEATMAP_SYNERGIST_COLOR;
      }
      if (classification.stabilizers.includes(region)) {
        return HEATMAP_STABILIZER_COLOR;
      }
      return HEATMAP_INACTIVE_COLOR;
    },
    [classification]
  );

  // Inizializzazione e dispose garantito del contesto WebGL sul mount/unmount del viewer.
  useEffect(() => {
    if (force2DFallback || typeof window === 'undefined') {
      setRenderMode('svg-2d');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      setRenderMode('svg-2d');
      return;
    }

    if (!acquireWebGlContextSlot()) {
      setRenderMode('svg-2d');
      return;
    }

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }

    if (!gl) {
      releaseWebGlContextSlot();
      setRenderMode('svg-2d');
      return;
    }

    const pipeline = createWebGlPipeline(gl);
    if (!pipeline) {
      const loseExt = gl.getExtension('WEBGL_lose_context');
      if (loseExt) {
        loseExt.loseContext();
      }
      releaseWebGlContextSlot();
      setRenderMode('svg-2d');
      return;
    }

    pipelineRef.current = pipeline;
    setRenderMode('webgl');

    return () => {
      disposeWebGlPipeline(pipelineRef.current);
      pipelineRef.current = null;
    };
  }, [force2DFallback, exercise.id]);

  // Aggiornamento frame WebGL quando cambiano gli angoli di orbita.
  useEffect(() => {
    const pipeline = pipelineRef.current;
    if (renderMode !== 'webgl' || !pipeline) {
      return;
    }

    const { gl, program, vertexCount, uYawLoc, uPitchLoc } = pipeline;
    gl.viewport(0, 0, CANVAS_WIDTH_PX, CANVAS_HEIGHT_PX);
    gl.clearColor(0.03, 0.05, 0.09, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);

    const yawRad = (yawDeg * Math.PI) / 180;
    const pitchRad = (pitchDeg * Math.PI) / 180;
    if (uYawLoc) gl.uniform1f(uYawLoc, yawRad);
    if (uPitchLoc) gl.uniform1f(uPitchLoc, pitchRad);

    gl.drawArrays(gl.LINES, 0, vertexCount);
  }, [renderMode, yawDeg, pitchDeg]);

  const handleSelectPreset = (preset: ViewerPresetKey): void => {
    setYawDeg(VIEW_PRESETS[preset].yawDeg);
    setPitchDeg(DEFAULT_ORBIT_PITCH_DEG);
  };

  const handleResetView = (): void => {
    setYawDeg(DEFAULT_ORBIT_YAW_DEG);
    setPitchDeg(DEFAULT_ORBIT_PITCH_DEG);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragOriginRef.current) {
      return;
    }
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };

    setYawDeg((prev) => normalizeOrbitYaw(prev + dx * ORBIT_DRAG_SENSITIVITY));
    setPitchDeg((prev) =>
      Math.max(MIN_ORBIT_PITCH_DEG, Math.min(MAX_ORBIT_PITCH_DEG, prev + dy * ORBIT_DRAG_SENSITIVITY))
    );
  };

  const handlePointerEnd = (): void => {
    dragOriginRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setYawDeg((prev) => normalizeOrbitYaw(prev + ORBIT_STEP_DEG));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setYawDeg((prev) => normalizeOrbitYaw(prev - ORBIT_STEP_DEG));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setPitchDeg((prev) => Math.min(MAX_ORBIT_PITCH_DEG, prev + ORBIT_STEP_DEG));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setPitchDeg((prev) => Math.max(MIN_ORBIT_PITCH_DEG, prev - ORBIT_STEP_DEG));
    } else if (e.key === 'Home') {
      e.preventDefault();
      handleResetView();
    }
  };

  return (
    <section
      aria-label={`Visualizzatore 3D e anatomia multivista per ${exercise.name}`}
      style={{
        background: '#0b0e14',
        border: '1px solid #1f293d',
        borderRadius: '0.625rem',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      {/* Header stato decoder Draco & fallback */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.2rem 0.55rem',
              borderRadius: '4px',
              background: renderMode === 'webgl' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(56, 189, 248, 0.15)',
              color: renderMode === 'webgl' ? '#34d399' : '#7dd3fc',
              border:
                renderMode === 'webgl'
                  ? '1px solid rgba(16, 185, 129, 0.35)'
                  : '1px solid rgba(56, 189, 248, 0.35)',
            }}
          >
            {renderMode === 'webgl'
              ? 'WebGL 3D Attivo (360 deg)'
              : 'Modalita 2D Anatomica (Fallback WebGL)'}
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontFamily: 'monospace',
              color: '#94a3b8',
              background: '#111827',
              padding: '0.2rem 0.5rem',
              borderRadius: '4px',
              border: '1px solid #1e293b',
            }}
          >
            Draco: {modelAsset.dracoDecoderPath} | Cache: Runtime LRU
          </span>
        </div>

        <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontFamily: 'monospace' }}>
          Yaw {Math.round(yawDeg)} deg / Pitch {Math.round(pitchDeg)} deg
        </div>
      </div>

      {/* Stage interattivo 360 gradi (puntatore + tastiera) */}
      <div
        role="application"
        tabIndex={0}
        aria-label="Controllo rotazione 360 gradi: trascina oppure usa i tasti freccia e Home per ripristinare"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
        onKeyDown={handleKeyDown}
        style={{
          position: 'relative',
          background: '#080c16',
          border: '1px solid #1e293b',
          borderRadius: '0.5rem',
          minHeight: `${CANVAS_HEIGHT_PX}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'grab',
          userSelect: 'none',
          overflow: 'hidden',
          outlineOffset: '2px',
        }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH_PX}
          height={CANVAS_HEIGHT_PX}
          aria-hidden={renderMode !== 'webgl'}
          style={{
            display: renderMode === 'webgl' ? 'block' : 'none',
            width: '100%',
            maxWidth: `${CANVAS_WIDTH_PX}px`,
            height: `${CANVAS_HEIGHT_PX}px`,
          }}
        />

        {renderMode === 'svg-2d' && (
          <svg
            role="img"
            aria-label={`Vista anatomica 2D ${activeProjection} per ${exercise.name}`}
            viewBox="0 0 260 220"
            width="260"
            height="220"
          >
            {/* Griglia assi biomeccanici */}
            <line x1="130" y1="12" x2="130" y2="208" stroke="#1e293b" strokeDasharray="4 4" />
            <line x1="25" y1="192" x2="235" y2="192" stroke="#334155" strokeWidth="1.5" />

            {activeProjection === 'laterale' ? (
              <g data-projection="laterale">
                {/* Profilo laterale semplificato */}
                <circle cx="130" cy="34" r="13" fill="rgba(148,163,184,0.18)" stroke={HEATMAP_STROKE_COLOR} />
                <rect x="118" y="50" width="24" height="44" rx="8" fill={fillForRegion('back')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="118" y="64" width="20" height="32" rx="6" fill={fillForRegion('core')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="124" y="54" width="12" height="42" rx="5" fill={fillForRegion('arms')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="114" y="96" width="28" height="20" rx="6" fill={fillForRegion('glutes')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="116" y="118" width="22" height="40" rx="7" fill={fillForRegion('quads')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="118" y="160" width="18" height="30" rx="6" fill={fillForRegion('calves')} stroke={HEATMAP_STROKE_COLOR} />
              </g>
            ) : (
              <g data-projection={activeProjection}>
                <circle cx="130" cy="34" r="13" fill="rgba(148,163,184,0.18)" stroke={HEATMAP_STROKE_COLOR} />
                <ellipse cx="96" cy="60" rx="12" ry="9" fill={fillForRegion('shoulders')} stroke={HEATMAP_STROKE_COLOR} />
                <ellipse cx="164" cy="60" rx="12" ry="9" fill={fillForRegion('shoulders')} stroke={HEATMAP_STROKE_COLOR} />
                <rect
                  x="108"
                  y="52"
                  width="44"
                  height="34"
                  rx="6"
                  fill={activeProjection === 'anteriore' ? fillForRegion('chest') : fillForRegion('back')}
                  stroke={HEATMAP_STROKE_COLOR}
                />
                <rect x="84" y="72" width="14" height="42" rx="6" fill={fillForRegion('arms')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="162" y="72" width="14" height="42" rx="6" fill={fillForRegion('arms')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="112" y="88" width="36" height="28" rx="6" fill={fillForRegion('core')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="108" y="118" width="44" height="16" rx="6" fill={fillForRegion('glutes')} stroke={HEATMAP_STROKE_COLOR} />
                <rect
                  x="110"
                  y="136"
                  width="16"
                  height="32"
                  rx="6"
                  fill={activeProjection === 'anteriore' ? fillForRegion('quads') : fillForRegion('hamstrings')}
                  stroke={HEATMAP_STROKE_COLOR}
                />
                <rect
                  x="134"
                  y="136"
                  width="16"
                  height="32"
                  rx="6"
                  fill={activeProjection === 'anteriore' ? fillForRegion('quads') : fillForRegion('hamstrings')}
                  stroke={HEATMAP_STROKE_COLOR}
                />
                <rect x="112" y="170" width="13" height="22" rx="5" fill={fillForRegion('calves')} stroke={HEATMAP_STROKE_COLOR} />
                <rect x="135" y="170" width="13" height="22" rx="5" fill={fillForRegion('calves')} stroke={HEATMAP_STROKE_COLOR} />
              </g>
            )}

            <text
              x="130"
              y="211"
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="10"
              fontFamily="monospace"
            >
              Proiezione {VIEW_PRESETS[activeProjection].label} ({Math.round(yawDeg)} deg)
            </text>
          </svg>
        )}
      </div>

      {/* Controlli rapidi di orientamento */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div role="group" aria-label="Preset orientamento 3D" style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          {(Object.keys(VIEW_PRESETS) as ViewerPresetKey[]).map((key) => {
            const preset = VIEW_PRESETS[key];
            const isActive = activeProjection === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectPreset(key)}
                style={{
                  minHeight: '36px',
                  padding: '0.35rem 0.7rem',
                  borderRadius: '0.375rem',
                  border: isActive ? '1px solid #38bdf8' : '1px solid #334155',
                  background: isActive ? 'rgba(56, 189, 248, 0.16)' : '#111827',
                  color: isActive ? '#e0f2fe' : '#cbd5e1',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {preset.label} ({preset.yawDeg} deg)
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleResetView}
          style={{
            minHeight: '36px',
            padding: '0.35rem 0.75rem',
            borderRadius: '0.375rem',
            border: '1px solid #334155',
            background: '#111827',
            color: '#cbd5e1',
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Reset Vista
        </button>
      </div>

      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
        Asset GLB: <code style={{ color: '#94a3b8' }}>{modelAsset.glbUrl}</code> (caricamento on-demand senza precache SW, limite iOS {MAX_WEBGL_CONTEXTS_IOS} contesti WebGL).
      </div>
    </section>
  );
};
