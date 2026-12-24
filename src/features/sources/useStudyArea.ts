/**
 * src/features/sources/useStudyArea.ts
 * Hook React per l'Area Studio Digitale In-App Offline (TASK-031 / FLOW-5B #11).
 * Persiste appunti, tratti vettoriali (evidenziatore, matita, gomma), note adesive e mappe
 * concettuali SVG esclusivamente nello store `STORE_STUDY_NOTES` di `AthleteScopedStorage`
 * (unico DB IndexedDB `t7_workout_offline_db`, ZERO secondo database).
 *
 * Rispetta ADR-04 (cap DPI 1.5x, limite file 25 MB, cleanup ObjectURL, `navigator.storage.persist`),
 * Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti in MAIUSCOLO).
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import type { StudyNoteRecord } from '../../services/storage/types';
import { generateUuidV4 } from '../../utils/uuid';

// ============================================================================
// COSTANTI AREA STUDIO & BUDGET RAM iOS SAFARI (ADR-04 / REGOLA 02)
// ============================================================================

export const MAX_STUDY_PDF_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_STUDY_PDF_DPI_SCALE = 1.5;
export const MIN_STUDY_PDF_DPI_SCALE = 0.75;
export const DEFAULT_STUDY_PDF_DPI_SCALE = 1.0;
export const MAX_PDF_CANVAS_PIXELS = 4_194_304;
export const HIGHLIGHTER_OPACITY = 0.35;
export const PENCIL_OPACITY = 1.0;
export const DEFAULT_HIGHLIGHTER_WIDTH = 14;
export const DEFAULT_PENCIL_WIDTH = 2.5;
export const DEFAULT_CANVAS_WIDTH = 720;
export const DEFAULT_CANVAS_HEIGHT = 480;
export const SELF_HOSTED_PDF_WORKER_PATH = '/pdfjs/pdf.worker.min.mjs';

export type StudyDrawingTool = 'highlighter' | 'pencil' | 'eraser' | 'sticky_note' | 'concept_node';

export interface CanvasPoint {
  readonly x: number;
  readonly y: number;
}

export interface StudyVectorStroke {
  readonly id: string;
  readonly pageNumber: number;
  readonly tool: 'highlighter' | 'pencil';
  readonly color: string;
  readonly width: number;
  readonly opacity: number;
  readonly points: readonly CanvasPoint[];
}

export interface StudyStickyNote {
  readonly id: string;
  readonly pageNumber: number;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly color: string;
}

export interface ConceptMapNode {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
}

export interface ConceptMapEdge {
  readonly id: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
}

export interface SerializedStudyCanvasState {
  readonly strokes: readonly StudyVectorStroke[];
  readonly stickyNotes: readonly StudyStickyNote[];
  readonly conceptNodes: readonly ConceptMapNode[];
  readonly conceptEdges: readonly ConceptMapEdge[];
}

export interface LocalPdfDocumentState {
  readonly fileName: string;
  readonly fileSizeBytes: number;
  readonly objectUrl: string;
  readonly currentPage: number;
  readonly totalPages: number;
  readonly dpiScale: number;
}

export const EMPTY_CANVAS_STATE: SerializedStudyCanvasState = {
  strokes: [],
  stickyNotes: [],
  conceptNodes: [],
  conceptEdges: [],
};

/**
 * Deserializza in modo sicuro lo stato canvas/SVG salvato in `StudyNoteRecord.canvasData`.
 *
 * @param raw - Stringa JSON opzionale da IndexedDB
 * @returns Oggetto `SerializedStudyCanvasState` valido (fallback vuoto se assente o corrotto)
 */
export function parseStudyCanvasData(raw?: string): SerializedStudyCanvasState {
  if (!raw || typeof raw !== 'string') {
    return EMPTY_CANVAS_STATE;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SerializedStudyCanvasState>;
    return {
      strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
      stickyNotes: Array.isArray(parsed.stickyNotes) ? parsed.stickyNotes : [],
      conceptNodes: Array.isArray(parsed.conceptNodes) ? parsed.conceptNodes : [],
      conceptEdges: Array.isArray(parsed.conceptEdges) ? parsed.conceptEdges : [],
    };
  } catch {
    return EMPTY_CANVAS_STATE;
  }
}

/**
 * Calcola il fattore DPI sicuro entro il budget RAM di iOS Safari PWA (ADR-04).
 *
 * @param requestedScale - Scala richiesta dall'utente
 * @param pageWidthPx - Larghezza base pagina in pixel
 * @param pageHeightPx - Altezza base pagina in pixel
 * @returns Scala clamped tra `MIN_STUDY_PDF_DPI_SCALE` e `MAX_STUDY_PDF_DPI_SCALE` entro `MAX_PDF_CANVAS_PIXELS`
 */
export function clampStudyDpiScale(
  requestedScale: number,
  pageWidthPx: number = DEFAULT_CANVAS_WIDTH,
  pageHeightPx: number = DEFAULT_CANVAS_HEIGHT
): number {
  const safeRequested = Number.isFinite(requestedScale)
    ? Math.min(MAX_STUDY_PDF_DPI_SCALE, Math.max(MIN_STUDY_PDF_DPI_SCALE, requestedScale))
    : DEFAULT_STUDY_PDF_DPI_SCALE;

  const basePixels = Math.max(1, pageWidthPx * pageHeightPx);
  const maxScaleByRam = Math.sqrt(MAX_PDF_CANVAS_PIXELS / basePixels);
  return Number(Math.min(safeRequested, maxScaleByRam).toFixed(2));
}

export interface UseStudyAreaReturn {
  readonly notes: readonly StudyNoteRecord[];
  readonly isLoadingNotes: boolean;
  readonly storagePersistent: boolean;
  readonly statusMessage: string | null;
  readonly errorMessage: string | null;
  readonly pdfDocument: LocalPdfDocumentState | null;
  readonly saveNote: (params: {
    readonly noteId?: string;
    readonly sourceId: string;
    readonly sourceTitle: string;
    readonly title: string;
    readonly content: string;
    readonly tags: readonly string[];
    readonly canvasState: SerializedStudyCanvasState;
  }) => Promise<StudyNoteRecord | null>;
  readonly deleteNote: (noteId: string) => Promise<boolean>;
  readonly loadLocalPdf: (file: File) => void;
  readonly clearLocalPdf: () => void;
  readonly setPdfPage: (page: number) => void;
  readonly setPdfDpiScale: (scale: number) => void;
}

/**
 * Hook principale per la gestione offline degli appunti e del banco PDF/SVG dell'Area Studio.
 *
 * @param sourceIdFilter - Identificativo studio opzionale per filtrare gli appunti salvati
 * @returns Stato e azioni di persistenza su `AthleteScopedStorage` (`STORE_STUDY_NOTES`)
 */
export function useStudyArea(sourceIdFilter?: string): UseStudyAreaReturn {
  const { selectedAthlete } = useAthleteContext();
  const { dataSilo } = useTier();

  const [notes, setNotes] = useState<StudyNoteRecord[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState<boolean>(false);
  const [storagePersistent, setStoragePersistent] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pdfDocument, setPdfDocument] = useState<LocalPdfDocumentState | null>(null);

  const activeObjectUrlRef = useRef<string | null>(null);
  const athleteId = selectedAthlete?.id ?? 'default';

  // Mitigazione eviction iOS Safari 7 giorni (ADR-04)
  useEffect(() => {
    let cancelled = false;
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      navigator.storage
        .persist()
        .then((persisted) => {
          if (!cancelled) {
            setStoragePersistent(Boolean(persisted));
          }
        })
        .catch(() => {
          // Ambiente non supportato o negato silenziosamente
        });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Caricamento appunti scoped da STORE_STUDY_NOTES con cancellation guard
  useEffect(() => {
    let cancelled = false;
    setIsLoadingNotes(true);
    setErrorMessage(null);

    athleteScopedStorage
      .getStudyNotes({ athleteId, siloPartition: dataSilo }, sourceIdFilter)
      .then((records) => {
        if (!cancelled) {
          setNotes(records);
          setIsLoadingNotes(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMessage('Impossibile caricare gli appunti salvati in locale.');
          setIsLoadingNotes(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [athleteId, dataSilo, sourceIdFilter]);

  // Cleanup obbligatorio dell'ObjectURL PDF allo smontaggio (zero memory leak)
  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current && typeof URL !== 'undefined') {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  const saveNote = useCallback(
    async (params: {
      readonly noteId?: string;
      readonly sourceId: string;
      readonly sourceTitle: string;
      readonly title: string;
      readonly content: string;
      readonly tags: readonly string[];
      readonly canvasState: SerializedStudyCanvasState;
    }): Promise<StudyNoteRecord | null> => {
      const normalizedTitle = params.title.trim();
      if (!normalizedTitle) {
        setErrorMessage('Inserisci un titolo prima di salvare l\'appunto.');
        return null;
      }
      setErrorMessage(null);
      const nowIso = new Date().toISOString();
      const record: StudyNoteRecord = {
        noteId: params.noteId ?? `note_${generateUuidV4()}`,
        userId: `${dataSilo}::${athleteId}`,
        sourceId: params.sourceId.trim() || 'studio_personale',
        sourceTitle: params.sourceTitle.trim() || 'Documento di studio locale',
        athleteId,
        title: normalizedTitle,
        content: params.content,
        tags: params.tags.filter((tag) => tag.trim().length > 0),
        canvasData: JSON.stringify(params.canvasState),
        siloPartition: dataSilo,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        const saved = await athleteScopedStorage.saveStudyNote(
          { athleteId, siloPartition: dataSilo },
          record
        );
        setNotes((prev) => {
          const filtered = prev.filter((item) => item.noteId !== saved.noteId);
          return [saved, ...filtered];
        });
        setStatusMessage('Appunto salvato in locale sul dispositivo.');
        return saved;
      } catch {
        setErrorMessage('Salvataggio locale dell\'appunto non riuscito.');
        return null;
      }
    },
    [athleteId, dataSilo]
  );

  const deleteNote = useCallback(
    async (noteId: string): Promise<boolean> => {
      setErrorMessage(null);
      try {
        const removed = await athleteScopedStorage.deleteStudyNote(
          { athleteId, siloPartition: dataSilo },
          noteId
        );
        if (removed) {
          setNotes((prev) => prev.filter((item) => item.noteId !== noteId));
          setStatusMessage('Appunto rimosso dallo spazio locale.');
        }
        return removed;
      } catch {
        setErrorMessage('Rimozione dell\'appunto non riuscita.');
        return false;
      }
    },
    [athleteId, dataSilo]
  );

  const clearLocalPdf = useCallback((): void => {
    if (activeObjectUrlRef.current && typeof URL !== 'undefined') {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setPdfDocument(null);
    setStatusMessage(null);
  }, []);

  const loadLocalPdf = useCallback((file: File): void => {
    setErrorMessage(null);
    const isPdfByExt = file.name.toLowerCase().endsWith('.pdf');
    const isPdfByMime = file.type === 'application/pdf';
    if (!isPdfByExt && !isPdfByMime) {
      setErrorMessage('Seleziona un documento in formato PDF (.pdf) per l\'Area Studio.');
      return;
    }
    if (file.size > MAX_STUDY_PDF_FILE_SIZE_BYTES) {
      setErrorMessage('Il PDF supera il limite massimo di 25 MB previsto per la memoria del dispositivo.');
      return;
    }
    if (activeObjectUrlRef.current && typeof URL !== 'undefined') {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    const objectUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : '';
    activeObjectUrlRef.current = objectUrl || null;
    setPdfDocument({
      fileName: file.name,
      fileSizeBytes: file.size,
      objectUrl,
      currentPage: 1,
      totalPages: 1,
      dpiScale: clampStudyDpiScale(DEFAULT_STUDY_PDF_DPI_SCALE),
    });
    setStatusMessage(`Documento "${file.name}" caricato in modalità pagina singola a basso consumo memoria.`);
  }, []);

  const setPdfPage = useCallback((page: number): void => {
    setPdfDocument((prev) => {
      if (!prev) {
        return null;
      }
      const nextPage = Math.max(1, Math.min(prev.totalPages, Math.floor(page)));
      return { ...prev, currentPage: nextPage };
    });
  }, []);

  const setPdfDpiScale = useCallback((scale: number): void => {
    setPdfDocument((prev) => {
      if (!prev) {
        return null;
      }
      return {
        ...prev,
        dpiScale: clampStudyDpiScale(scale),
      };
    });
  }, []);

  return {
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
  };
}
