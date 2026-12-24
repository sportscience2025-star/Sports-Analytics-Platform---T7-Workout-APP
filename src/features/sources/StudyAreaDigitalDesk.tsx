/**
 * src/features/sources/StudyAreaDigitalDesk.tsx
 * Area Studio Digitale In-App Offline (TASK-031 / FLOW-5B #11).
 * Banco di lavoro con rendering PDF locale a pagina singola (cap DPI 1.5x anti-OOM su iOS Safari),
 * lavagna vettoriale SVG (evidenziatore, matita, gomma, note adesive, nodi mappa concettuale)
 * tramite PointerEvents touch-friendly e persistenza offline su `STORE_STUDY_NOTES`.
 *
 * Vincoli:
 * - Zero chiamate AI o ricerca semantica nel Piano Professionista.
 * - Singolo database locale gestito da `AthleteScopedStorage`.
 * - Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti in MAIUSCOLO), Regola 11.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import type { ScientificSourceRecord } from '../../types/sources';
import { FeatureGate } from '../../components/common/FeatureGate';
import { useTier } from '../../hooks/useTier';
import { generateUuidV4 } from '../../utils/uuid';
import { OneClickRagSyncButton } from './OneClickRagSyncButton';
import { StudyChatbotPanel } from './StudyChatbotPanel';
import {
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  DEFAULT_HIGHLIGHTER_WIDTH,
  DEFAULT_PENCIL_WIDTH,
  EMPTY_CANVAS_STATE,
  HIGHLIGHTER_OPACITY,
  MAX_STUDY_PDF_DPI_SCALE,
  MIN_STUDY_PDF_DPI_SCALE,
  PENCIL_OPACITY,
  parseStudyCanvasData,
  useStudyArea,
  type CanvasPoint,
  type ConceptMapEdge,
  type ConceptMapNode,
  type SerializedStudyCanvasState,
  type StudyDrawingTool,
  type StudyStickyNote,
  type StudyVectorStroke,
} from './useStudyArea';

const MIN_TOUCH_TARGET_PX = 44;
const HIGHLIGHTER_COLOR = '#facc15';
const PENCIL_COLOR = '#38bdf8';
const STICKY_NOTE_COLOR = '#fde68a';
const CONCEPT_NODE_RADIUS_W = 128;
const CONCEPT_NODE_RADIUS_H = 38;
const ERASER_HIT_THRESHOLD_PX = 18;
const DPI_STEP = 0.25;

interface ToolOption {
  readonly id: StudyDrawingTool;
  readonly label: string;
}

const TOOL_OPTIONS: readonly ToolOption[] = Object.freeze([
  { id: 'highlighter', label: 'Evidenziatore' },
  { id: 'pencil', label: 'Matita' },
  { id: 'eraser', label: 'Gomma' },
  { id: 'sticky_note', label: 'Nota adesiva' },
  { id: 'concept_node', label: 'Nodo mappa' },
]);

export interface StudyAreaDigitalDeskProps {
  /** Studio scientifico attivo opzionale aperto dall'archivio fonti. */
  readonly activeSource?: ScientificSourceRecord | null;
  /** Callback opzionale per richiedere l'upgrade dal fallback del Piano Base. */
  readonly onUpgradeClick?: () => void;
  /** Callback opzionale per tornare alla vista elenco fonti. */
  readonly onBackToArchive?: () => void;
}

/**
 * Trasforma un array di punti vettoriali in attributo SVG `points`.
 *
 * @param points - Elenco coordinate `[x, y]`
 * @returns Stringa compatibile con `<polyline points="..." />`
 */
function formatSvgPoints(points: readonly CanvasPoint[]): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/**
 * Calcola se un punto di tocco/puntatore è sufficientemente vicino a un tratto vettoriale per cancellarlo.
 *
 * @param stroke - Tratto vettoriale esistente
 * @param target - Coordinata del puntatore
 * @returns `true` se almeno un vertice dista meno di `ERASER_HIT_THRESHOLD_PX`
 */
function isPointerNearStroke(stroke: StudyVectorStroke, target: CanvasPoint): boolean {
  return stroke.points.some((pt) => {
    const dx = pt.x - target.x;
    const dy = pt.y - target.y;
    return Math.hypot(dx, dy) <= ERASER_HIT_THRESHOLD_PX;
  });
}

/**
 * Banco di lavoro digitale offline dell'Area Studio per professionisti e club.
 *
 * @param props - Studio opzionale selezionato e callback di navigazione/upgrade
 * @returns Vista protetta da `FeatureGate` con strumenti vettoriali SVG e archivio appunti locali
 */
export const StudyAreaDigitalDesk: React.FC<StudyAreaDigitalDeskProps> = ({
  activeSource = null,
  onUpgradeClick,
  onBackToArchive,
}) => {
  const { isTier3 } = useTier();
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const {
    notes,
    isLoadingNotes,
    storagePersistent,
    statusMessage,
    errorMessage,
    pdfDocument,
    saveNote,
    deleteNote,
    loadLocalPdf,
    clearLocalPdf,
    setPdfPage,
    setPdfDpiScale,
  } = useStudyArea(activeSource?.id);

  const [selectedTool, setSelectedTool] = useState<StudyDrawingTool>('highlighter');
  const [noteTitle, setNoteTitle] = useState<string>(
    activeSource ? `Appunti — ${activeSource.title}` : ''
  );
  const [noteContent, setNoteContent] = useState<string>('');
  const [noteTagsInput, setNoteTagsInput] = useState<string>(
    activeSource ? activeSource.area : ''
  );
  const [editingNoteId, setEditingNoteId] = useState<string | undefined>(undefined);
  const [stickyDraft, setStickyDraft] = useState<string>('Punto chiave da approfondire');
  const [conceptNodeDraft, setConceptNodeDraft] = useState<string>('Concetto');
  const [canvasState, setCanvasState] = useState<SerializedStudyCanvasState>(EMPTY_CANVAS_STATE);
  const [activeStroke, setActiveStroke] = useState<StudyVectorStroke | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeSource) {
      setEditingNoteId(undefined);
      setNoteTitle(`Appunti — ${activeSource.title}`);
      setNoteTagsInput(activeSource.area);
    }
  }, [activeSource]);

  const activePageNumber = pdfDocument?.currentPage ?? 1;

  const toCanvasPoint = useCallback((clientX: number, clientY: number): CanvasPoint => {
    const svg = svgRef.current;
    if (!svg) {
      return { x: 0, y: 0 };
    }
    const rect = svg.getBoundingClientRect();
    const scaleX = DEFAULT_CANVAS_WIDTH / Math.max(1, rect.width);
    const scaleY = DEFAULT_CANVAS_HEIGHT / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(DEFAULT_CANVAS_WIDTH, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(DEFAULT_CANVAS_HEIGHT, (clientY - rect.top) * scaleY)),
    };
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<SVGSVGElement>): void => {
      const point = toCanvasPoint(event.clientX, event.clientY);

      if (selectedTool === 'eraser') {
        setCanvasState((prev) => ({
          ...prev,
          strokes: prev.strokes.filter(
            (stroke) => stroke.pageNumber !== activePageNumber || !isPointerNearStroke(stroke, point)
          ),
        }));
        return;
      }

      if (selectedTool === 'sticky_note') {
        const cleanText = stickyDraft.trim() || 'Nota di studio';
        const nextSticky: StudyStickyNote = {
          id: `stk_${generateUuidV4()}`,
          pageNumber: activePageNumber,
          x: point.x,
          y: point.y,
          text: cleanText,
          color: STICKY_NOTE_COLOR,
        };
        setCanvasState((prev) => ({
          ...prev,
          stickyNotes: [...prev.stickyNotes, nextSticky],
        }));
        return;
      }

      if (selectedTool === 'concept_node') {
        const cleanLabel = conceptNodeDraft.trim() || 'Concetto';
        const newNode: ConceptMapNode = {
          id: `node_${generateUuidV4()}`,
          label: cleanLabel,
          x: Math.max(
            CONCEPT_NODE_RADIUS_W / 2,
            Math.min(DEFAULT_CANVAS_WIDTH - CONCEPT_NODE_RADIUS_W / 2, point.x)
          ),
          y: Math.max(
            CONCEPT_NODE_RADIUS_H / 2,
            Math.min(DEFAULT_CANVAS_HEIGHT - CONCEPT_NODE_RADIUS_H / 2, point.y)
          ),
        };
        setCanvasState((prev) => {
          const previousNode = prev.conceptNodes[prev.conceptNodes.length - 1];
          const nextEdges: ConceptMapEdge[] = previousNode
            ? [
                ...prev.conceptEdges,
                {
                  id: `edge_${generateUuidV4()}`,
                  fromNodeId: previousNode.id,
                  toNodeId: newNode.id,
                },
              ]
            : [...prev.conceptEdges];
          return {
            ...prev,
            conceptNodes: [...prev.conceptNodes, newNode],
            conceptEdges: nextEdges,
          };
        });
        return;
      }

      // Disegno a tratto libero con evidenziatore o matita via PointerEvents
      activePointerIdRef.current = event.pointerId;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setActiveStroke({
        id: `str_${generateUuidV4()}`,
        pageNumber: activePageNumber,
        tool: selectedTool,
        color: selectedTool === 'highlighter' ? HIGHLIGHTER_COLOR : PENCIL_COLOR,
        width:
          selectedTool === 'highlighter' ? DEFAULT_HIGHLIGHTER_WIDTH : DEFAULT_PENCIL_WIDTH,
        opacity: selectedTool === 'highlighter' ? HIGHLIGHTER_OPACITY : PENCIL_OPACITY,
        points: [point],
      });
    },
    [activePageNumber, conceptNodeDraft, selectedTool, stickyDraft, toCanvasPoint]
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<SVGSVGElement>): void => {
      if (activePointerIdRef.current !== event.pointerId || !activeStroke) {
        return;
      }
      const nextPoint = toCanvasPoint(event.clientX, event.clientY);
      setActiveStroke((prev) =>
        prev ? { ...prev, points: [...prev.points, nextPoint] } : null
      );
    },
    [activeStroke, toCanvasPoint]
  );

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<SVGSVGElement>): void => {
      if (activePointerIdRef.current !== event.pointerId) {
        return;
      }
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      activePointerIdRef.current = null;
      if (activeStroke && activeStroke.points.length > 0) {
        const finalized = activeStroke;
        setCanvasState((prev) => ({
          ...prev,
          strokes: [...prev.strokes, finalized],
        }));
      }
      setActiveStroke(null);
    },
    [activeStroke]
  );

  const handleUndo = useCallback((): void => {
    setCanvasState((prev) => {
      if (prev.strokes.length > 0) {
        return { ...prev, strokes: prev.strokes.slice(0, -1) };
      }
      if (prev.stickyNotes.length > 0) {
        return { ...prev, stickyNotes: prev.stickyNotes.slice(0, -1) };
      }
      if (prev.conceptNodes.length > 0) {
        const removedNode = prev.conceptNodes[prev.conceptNodes.length - 1];
        return {
          ...prev,
          conceptNodes: prev.conceptNodes.slice(0, -1),
          conceptEdges: prev.conceptEdges.filter(
            (edge) =>
              edge.fromNodeId !== removedNode.id && edge.toNodeId !== removedNode.id
          ),
        };
      }
      return prev;
    });
  }, []);

  const handleClearCanvas = useCallback((): void => {
    setCanvasState(EMPTY_CANVAS_STATE);
    setActiveStroke(null);
  }, []);

  const handleSaveNoteSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      setLocalError(null);
      const parsedTags = noteTagsInput
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0);
      const saved = await saveNote({
        noteId: editingNoteId,
        sourceId: activeSource?.id ?? (pdfDocument ? `pdf_${pdfDocument.fileName}` : 'studio_personale'),
        sourceTitle: activeSource?.title ?? pdfDocument?.fileName ?? 'Sessione di studio personale',
        title: noteTitle,
        content: noteContent,
        tags: parsedTags,
        canvasState,
      });
      if (saved) {
        setEditingNoteId(saved.noteId);
      }
    },
    [activeSource, canvasState, editingNoteId, noteContent, noteTagsInput, noteTitle, pdfDocument, saveNote]
  );

  const handleLoadSavedNote = useCallback((noteId: string): void => {
    const matched = notes.find((item) => item.noteId === noteId);
    if (!matched) {
      return;
    }
    setEditingNoteId(matched.noteId);
    setNoteTitle(matched.title);
    setNoteContent(matched.content);
    setNoteTagsInput(matched.tags.join(', '));
    setCanvasState(parseStudyCanvasData(matched.canvasData));
  }, [notes]);

  const handleFileInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>): void => {
      setLocalError(null);
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }
      loadLocalPdf(file);
      event.target.value = '';
    },
    [loadLocalPdf]
  );

  const visibleStrokes = canvasState.strokes.filter(
    (stroke) => stroke.pageNumber === activePageNumber
  );
  const visibleStickyNotes = canvasState.stickyNotes.filter(
    (note) => note.pageNumber === activePageNumber
  );

  const combinedError = localError ?? errorMessage;

  return (
    <FeatureGate
      requiredTier="tier2"
      title="Area Studio Digitale Offline"
      description="Evidenzia documenti PDF in locale, prendi appunti e crea mappe concettuali sul tuo dispositivo con il Piano Professionista."
      onUpgradeClick={onUpgradeClick}
    >
      <section
        aria-label="Area Studio Digitale Offline"
        data-testid="study-area-digital-desk"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1.1rem',
          minWidth: 0,
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        {/* Header Area Studio */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            background: '#0f172a',
            border: '1px solid #1f293d',
            borderRadius: '0.75rem',
            padding: '1rem',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.3rem' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.14)',
                  color: '#34d399',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                }}
              >
                Archivio locale offline
              </span>
              {storagePersistent && (
                <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                  Archiviazione persistente attiva
                </span>
              )}
            </div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#f1f5f9' }}>
              Area Studio Digitale
            </h3>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
              {activeSource
                ? `Studio selezionato: ${activeSource.title}`
                : 'Carica un PDF personale o lavora sulle tue note direttamente sul dispositivo.'}
            </p>
          </div>

          {onBackToArchive && (
            <button
              type="button"
              onClick={onBackToArchive}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.95rem',
                borderRadius: '0.5rem',
                border: '1px solid #334155',
                background: '#1e293b',
                color: '#e2e8f0',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Torna all&apos;archivio
            </button>
          )}
        </div>

        {/* Barra rapida Club: sincronizzazione 1-Click al RAG del team + assistente contestuale */}
        {isTier3 && activeSource && (
          <div
            role="region"
            aria-label="Sincronizzazione RAG e assistente studio"
            style={{
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.35)',
              borderRadius: '0.75rem',
              padding: '0.85rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.65rem',
              }}
            >
              <span style={{ fontSize: '0.82rem', color: '#e0e7ff', fontWeight: 600 }}>
                Strumenti del club collegati allo studio attivo (include appunti e mappa concettuale).
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <OneClickRagSyncButton
                  source={activeSource}
                  includePersonalNotes
                  includeConceptMap
                  compact
                />
                <button
                  type="button"
                  aria-expanded={isAssistantOpen}
                  onClick={() => setIsAssistantOpen((prev) => !prev)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.9rem',
                    borderRadius: '0.5rem',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: isAssistantOpen
                      ? 'rgba(56, 189, 248, 0.22)'
                      : 'rgba(56, 189, 248, 0.12)',
                    color: '#e0f2fe',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  {isAssistantOpen ? 'Nascondi assistente AI' : 'Apri assistente AI'}
                </button>
              </div>
            </div>

            {isAssistantOpen && (
              <StudyChatbotPanel
                source={activeSource}
                studyNotesContext={noteContent}
                onUpgradeClick={onUpgradeClick}
              />
            )}
          </div>
        )}

        {/* Controlli PDF pagina singola + Toolbar strumenti */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            background: '#0f172a',
            border: '1px solid #1f293d',
            borderRadius: '0.75rem',
            padding: '0.9rem 1rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
            <label
              htmlFor="study-area-pdf-input"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.95rem',
                borderRadius: '0.5rem',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                color: '#38bdf8',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Carica PDF locale (max 25 MB)
            </label>
            <input
              id="study-area-pdf-input"
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileInputChange}
              style={{ display: 'none' }}
            />

            {pdfDocument && (
              <>
                <span style={{ fontSize: '0.8rem', color: '#cbd5e1', overflowWrap: 'anywhere' }}>
                  {pdfDocument.fileName} — Pagina {pdfDocument.currentPage} di {pdfDocument.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPdfPage(pdfDocument.currentPage - 1)}
                  disabled={pdfDocument.currentPage <= 1}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.4rem 0.7rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#1e293b',
                    color: '#e2e8f0',
                    cursor: pdfDocument.currentPage <= 1 ? 'not-allowed' : 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  Prec.
                </button>
                <button
                  type="button"
                  onClick={() => setPdfPage(pdfDocument.currentPage + 1)}
                  disabled={pdfDocument.currentPage >= pdfDocument.totalPages}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.4rem 0.7rem',
                    borderRadius: '0.45rem',
                    border: '1px solid #334155',
                    background: '#1e293b',
                    color: '#e2e8f0',
                    cursor: pdfDocument.currentPage >= pdfDocument.totalPages ? 'not-allowed' : 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  Succ.
                </button>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                    Nitidezza ({pdfDocument.dpiScale}x):
                  </span>
                  <button
                    type="button"
                    aria-label="Riduci nitidezza pagina"
                    onClick={() => setPdfDpiScale(pdfDocument.dpiScale - DPI_STEP)}
                    disabled={pdfDocument.dpiScale <= MIN_STUDY_PDF_DPI_SCALE}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                      borderRadius: '0.45rem',
                      border: '1px solid #334155',
                      background: '#1e293b',
                      color: '#e2e8f0',
                      cursor: 'pointer',
                      boxSizing: 'border-box',
                    }}
                  >
                    -
                  </button>
                  <button
                    type="button"
                    aria-label="Aumenta nitidezza pagina"
                    onClick={() => setPdfDpiScale(pdfDocument.dpiScale + DPI_STEP)}
                    disabled={pdfDocument.dpiScale >= MAX_STUDY_PDF_DPI_SCALE}
                    style={{
                      minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                      minWidth: `${MIN_TOUCH_TARGET_PX}px`,
                      borderRadius: '0.45rem',
                      border: '1px solid #334155',
                      background: '#1e293b',
                      color: '#e2e8f0',
                      cursor: 'pointer',
                      boxSizing: 'border-box',
                    }}
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={clearLocalPdf}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.4rem 0.8rem',
                    borderRadius: '0.45rem',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    background: 'rgba(239, 68, 68, 0.12)',
                    color: '#fca5a5',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  Rimuovi PDF
                </button>
              </>
            )}
          </div>

          {/* Barra strumenti disegno */}
          <div
            role="toolbar"
            aria-label="Strumenti di annotazione lavagna"
            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}
          >
            {TOOL_OPTIONS.map((tool) => {
              const isActive = selectedTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedTool(tool.id)}
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 0.85rem',
                    borderRadius: '0.45rem',
                    border: isActive
                      ? '1px solid rgba(56, 189, 248, 0.7)'
                      : '1px solid #334155',
                    background: isActive
                      ? 'rgba(56, 189, 248, 0.2)'
                      : '#1e293b',
                    color: isActive ? '#e0f2fe' : '#cbd5e1',
                    fontSize: '0.8rem',
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  {tool.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleUndo}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '0.45rem',
                border: '1px solid #334155',
                background: 'transparent',
                color: '#cbd5e1',
                fontSize: '0.8rem',
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={handleClearCanvas}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.85rem',
                borderRadius: '0.45rem',
                border: '1px solid rgba(248, 113, 113, 0.4)',
                background: 'transparent',
                color: '#fca5a5',
                fontSize: '0.8rem',
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Pulisci lavagna
            </button>
          </div>

          {selectedTool === 'sticky_note' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              Testo nota adesiva da inserire al tocco
              <input
                type="text"
                value={stickyDraft}
                onChange={(e) => setStickyDraft(e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.75rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  background: '#080c16',
                  color: '#f1f5f9',
                  fontSize: '0.85rem',
                  boxSizing: 'border-box',
                  width: '100%',
                  maxWidth: '420px',
                }}
              />
            </label>
          )}

          {selectedTool === 'concept_node' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              Etichetta nodo mappa concettuale (collegato automaticamente al precedente)
              <input
                type="text"
                value={conceptNodeDraft}
                onChange={(e) => setConceptNodeDraft(e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.75rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  background: '#080c16',
                  color: '#f1f5f9',
                  fontSize: '0.85rem',
                  boxSizing: 'border-box',
                  width: '100%',
                  maxWidth: '420px',
                }}
              />
            </label>
          )}
        </div>

        {/* Griglia principale: lavagna vettoriale SVG + form appunti */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
            gap: '1rem',
            alignItems: 'start',
          }}
        >
          {/* Lavagna vettoriale SVG */}
          <div
            style={{
              background: '#080c16',
              border: '1px solid #1f293d',
              borderRadius: '0.75rem',
              padding: '0.75rem',
              minWidth: 0,
              maxWidth: '100%',
              overflowX: 'auto',
              boxSizing: 'border-box',
            }}
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${DEFAULT_CANVAS_WIDTH} ${DEFAULT_CANVAS_HEIGHT}`}
              role="img"
              aria-label="Lavagna vettoriale di studio e mappe concettuali"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                width: '100%',
                height: 'auto',
                display: 'block',
                background: '#0b1120',
                borderRadius: '0.5rem',
                border: '1px dashed #334155',
                touchAction: 'none',
                cursor: selectedTool === 'eraser' ? 'crosshair' : 'default',
              }}
            >
              {/* Collegamenti mappa concettuale */}
              {canvasState.conceptEdges.map((edge) => {
                const fromNode = canvasState.conceptNodes.find((n) => n.id === edge.fromNodeId);
                const toNode = canvasState.conceptNodes.find((n) => n.id === edge.toNodeId);
                if (!fromNode || !toNode) {
                  return null;
                }
                return (
                  <line
                    key={edge.id}
                    x1={fromNode.x}
                    y1={fromNode.y}
                    x2={toNode.x}
                    y2={toNode.y}
                    stroke="#818cf8"
                    strokeWidth={2}
                  />
                );
              })}

              {/* Tratti vettoriali salvati */}
              {visibleStrokes.map((stroke) => (
                <polyline
                  key={stroke.id}
                  points={formatSvgPoints(stroke.points)}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={stroke.width}
                  strokeOpacity={stroke.opacity}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* Tratto attivo in disegno */}
              {activeStroke && (
                <polyline
                  points={formatSvgPoints(activeStroke.points)}
                  fill="none"
                  stroke={activeStroke.color}
                  strokeWidth={activeStroke.width}
                  strokeOpacity={activeStroke.opacity}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Note adesive */}
              {visibleStickyNotes.map((sticky) => (
                <g key={sticky.id}>
                  <rect
                    x={Math.max(4, sticky.x - 8)}
                    y={Math.max(4, sticky.y - 16)}
                    width={168}
                    height={36}
                    rx={6}
                    fill={sticky.color}
                    fillOpacity={0.92}
                  />
                  <text
                    x={Math.max(12, sticky.x)}
                    y={Math.max(26, sticky.y + 6)}
                    fill="#0f172a"
                    fontSize={12}
                    fontWeight={600}
                  >
                    {sticky.text.slice(0, 24)}
                  </text>
                </g>
              ))}

              {/* Nodi mappa concettuale */}
              {canvasState.conceptNodes.map((node) => (
                <g key={node.id}>
                  <rect
                    x={node.x - CONCEPT_NODE_RADIUS_W / 2}
                    y={node.y - CONCEPT_NODE_RADIUS_H / 2}
                    width={CONCEPT_NODE_RADIUS_W}
                    height={CONCEPT_NODE_RADIUS_H}
                    rx={10}
                    fill="#1e293b"
                    stroke="#38bdf8"
                    strokeWidth={1.5}
                  />
                  <text
                    x={node.x}
                    y={node.y + 4}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize={12}
                    fontWeight={700}
                  >
                    {node.label.slice(0, 18)}
                  </text>
                </g>
              ))}

              {visibleStrokes.length === 0 &&
                visibleStickyNotes.length === 0 &&
                canvasState.conceptNodes.length === 0 &&
                !activeStroke && (
                  <text
                    x={DEFAULT_CANVAS_WIDTH / 2}
                    y={DEFAULT_CANVAS_HEIGHT / 2}
                    textAnchor="middle"
                    fill="#64748b"
                    fontSize={15}
                  >
                    Disegna con evidenziatore o matita, oppure aggiungi note e nodi
                  </text>
                )}
            </svg>
            <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', color: '#94a3b8' }}>
              Salvataggio interamente locale sul dispositivo. Limite file PDF: 25 MB (pagina singola, nitidezza massima 1.5x).
            </p>
          </div>

          {/* Form appunti testuali */}
          <form
            onSubmit={handleSaveNoteSubmit}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              background: '#0f172a',
              border: '1px solid #1f293d',
              borderRadius: '0.75rem',
              padding: '1rem',
              minWidth: 0,
              boxSizing: 'border-box',
            }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
              Titolo appunto
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                required
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.75rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  background: '#080c16',
                  color: '#f1f5f9',
                  fontSize: '0.85rem',
                  boxSizing: 'border-box',
                  width: '100%',
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
              Note e sintesi personale
              <textarea
                rows={5}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                style={{
                  minHeight: '110px',
                  padding: '0.6rem 0.75rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  background: '#080c16',
                  color: '#f1f5f9',
                  fontSize: '0.85rem',
                  lineHeight: 1.5,
                  resize: 'vertical',
                  boxSizing: 'border-box',
                  width: '100%',
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#e2e8f0' }}>
              Etichette (separate da virgola)
              <input
                type="text"
                value={noteTagsInput}
                onChange={(e) => setNoteTagsInput(e.target.value)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.75rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #334155',
                  background: '#080c16',
                  color: '#f1f5f9',
                  fontSize: '0.85rem',
                  boxSizing: 'border-box',
                  width: '100%',
                }}
              />
            </label>

            {combinedError && (
              <div
                role="alert"
                style={{
                  padding: '0.6rem 0.8rem',
                  borderRadius: '0.45rem',
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  color: '#fecaca',
                  fontSize: '0.8rem',
                }}
              >
                {combinedError}
              </div>
            )}

            {statusMessage && (
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: '0.6rem 0.8rem',
                  borderRadius: '0.45rem',
                  background: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  color: '#a7f3d0',
                  fontSize: '0.8rem',
                }}
              >
                {statusMessage}
              </div>
            )}

            <button
              type="submit"
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.55rem 1rem',
                borderRadius: '0.5rem',
                border: 'none',
                background: '#6366f1',
                color: '#ffffff',
                fontSize: '0.86rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Salva appunti offline
            </button>
          </form>
        </div>

        {/* Elenco appunti salvati offline */}
        <div
          style={{
            background: '#0f172a',
            border: '1px solid #1f293d',
            borderRadius: '0.75rem',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#f1f5f9' }}>
            Appunti salvati in locale ({notes.length})
          </h4>
          {isLoadingNotes ? (
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#94a3b8' }}>
              Caricamento appunti locali...
            </p>
          ) : notes.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#94a3b8' }}>
              Nessun appunto salvato per lo studio corrente. Compila il modulo qui sopra per iniziare.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {notes.map((item) => (
                <div
                  key={item.noteId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.6rem',
                    padding: '0.7rem 0.85rem',
                    borderRadius: '0.5rem',
                    background: '#080c16',
                    border: '1px solid #1f293d',
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <strong style={{ display: 'block', fontSize: '0.85rem', color: '#e2e8f0' }}>
                      {item.title}
                    </strong>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      Aggiornato: {item.updatedAt.slice(0, 10)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => handleLoadSavedNote(item.noteId)}
                      style={{
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0.4rem 0.8rem',
                        borderRadius: '0.45rem',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: 'rgba(56, 189, 248, 0.14)',
                        color: '#38bdf8',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        boxSizing: 'border-box',
                      }}
                    >
                      Apri
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteNote(item.noteId);
                      }}
                      style={{
                        minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                        padding: '0.4rem 0.8rem',
                        borderRadius: '0.45rem',
                        border: '1px solid rgba(239, 68, 68, 0.4)',
                        background: 'rgba(239, 68, 68, 0.12)',
                        color: '#fca5a5',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        boxSizing: 'border-box',
                      }}
                    >
                      Elimina
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </FeatureGate>
  );
};
