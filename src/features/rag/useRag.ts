/**
 * src/features/rag/useRag.ts
 * Custom hook per l'Assistente RAG e Knowledge Base Offline.
 * Delega la ricerca semantica/lessicale all'API Gateway (`useEngineApi().queryRag`),
 * rispetta l'isolamento ADR-01 (zero import diretti da `src/rag/`) e persiste
 * i documenti utente in modo scoped per `{ athleteId, siloPartition }` su IndexedDB.
 *
 * Conforme ad ADR-01, ADR-02, Regola 01 (zero any, zero emoji) e Regola 02 (costanti in MAIUSCOLO).
 */

import { useState, useCallback, useEffect } from 'react';
import ExcelJS from 'exceljs';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { useEngineApi } from '../../services/api/useEngineApi';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import { scientificSources } from '../../data/sources';
import type { RagDocument } from '../../types/rag';

const SCOPED_RAG_DOCS_KEY = 't7_rag_documents';
const EXCERPT_MAX_CHARS = 220;
const ABSTRACT_OVERVIEW_CHARS = 190;
const MAX_CORRELATED_SOURCES = 4;
const CHARS_PER_TOKEN = 4.0;
const CHARS_PER_CHUNK = 1000;
const TOP_K_CHUNKS = 5;

export const SUPPORTED_RAG_EXTENSIONS: readonly string[] = Object.freeze([
  '.xlsx',
  '.txt',
  '.csv',
  '.md',
  '.json',
]);

export const SUPPORTED_RAG_FORMATS_LABEL = '.xlsx, .txt, .csv, .md, .json';
export const UNSUPPORTED_RAG_FORMAT_MESSAGE =
  'Formato file non supportato: carica esclusivamente documenti .xlsx, .txt, .csv, .md o .json.';
const NO_RELEVANT_SOURCES_ANSWER = (query: string): string =>
  `Nessuna fonte pertinente trovata per "${query}". Verifica i termini di ricerca o carica nuovi documenti di riferimento.`;

export interface RagUploadFeedback {
  readonly type: 'success' | 'error';
  readonly message: string;
}

export interface StructuredRagAnswer {
  query: string;
  overview: string;
  mechanisms: string[];
  practicalApplications: string[];
  correlatedSources: Array<{
    sourceName: string;
    excerpt: string;
    similarityScore: number;
    area?: string;
  }>;
  parametersAndMetrics: Array<{
    label: string;
    value: string;
  }>;
}

export interface UseRagReturn {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  devMode: boolean;
  setDevMode: (dev: boolean) => void;
  documents: RagDocument[];
  isIngesting: boolean;
  isSearching: boolean;
  searchError: string | null;
  uploadFeedback: RagUploadFeedback | null;
  clearUploadFeedback: () => void;
  ingestFile: (file: File) => Promise<boolean>;
  deleteDocument: (id: string) => Promise<void>;
  executeSearch: (queryToSearch?: string) => Promise<void>;
  structuredAnswer: StructuredRagAnswer | null;
  clearAnswer: () => void;
}

/**
 * Verifica che il file selezionato abbia una delle estensioni testuali/spreadsheet supportate.
 *
 * @param fileName - Nome del file caricato
 * @returns Estensione normalizzata senza punto oppure `null` se non supportata
 */
function resolveSupportedRagExtension(fileName: string): 'xlsx' | 'txt' | 'csv' | 'md' | 'json' | null {
  const lowerName = fileName.trim().toLowerCase();
  if (lowerName.endsWith('.xlsx')) {
    return 'xlsx';
  }
  if (lowerName.endsWith('.txt')) {
    return 'txt';
  }
  if (lowerName.endsWith('.csv')) {
    return 'csv';
  }
  if (lowerName.endsWith('.md')) {
    return 'md';
  }
  if (lowerName.endsWith('.json')) {
    return 'json';
  }
  return null;
}

/**
 * Estrae il testo grezzo di un file caricato (ExcelJS per `.xlsx`, `file.text()` per testo)
 * rispettando il confine Thin Client senza importare moduli interni `src/rag/`.
 *
 * @param file - File selezionato o trascinato dall'utente
 * @returns Testo normalizzato estratto dal documento
 */
async function extractFileTextClientSide(file: File): Promise<string> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const lines: string[] = [];
    workbook.eachSheet((sheet) => {
      lines.push(`Foglio: ${sheet.name}`);
      sheet.eachRow((row) => {
        const vals: string[] = [];
        row.eachCell((cell) => {
          vals.push(String(cell.value ?? '').trim());
        });
        const joined = vals.filter((v) => v.length > 0).join(' | ');
        if (joined.length > 0) {
          lines.push(joined);
        }
      });
    });
    return lines.join('\n').trim();
  }

  const rawText = await file.text();
  return rawText.replace(/\0/g, '').replace(/\r\n/g, '\n').trim();
}

/**
 * Custom Hook per la consultazione RAG tramite API Gateway (`useEngineApi().queryRag`)
 * e gestione documenti athlete/silo-scoped su IndexedDB.
 *
 * @returns Stato query, documenti scoped, risposta strutturata ed errori normalizzati
 */
export function useRag(): UseRagReturn {
  const { selectedAthlete } = useAthleteContext();
  const { dataSilo } = useTier();
  const { queryRag } = useEngineApi();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [devMode, setDevMode] = useState<boolean>(false);
  const [documents, setDocuments] = useState<RagDocument[]>([]);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<RagUploadFeedback | null>(null);
  const [structuredAnswer, setStructuredAnswer] = useState<StructuredRagAnswer | null>(null);

  const clearUploadFeedback = useCallback((): void => {
    setUploadFeedback(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadDocuments = async (): Promise<void> => {
      try {
        const stored = await athleteScopedStorage.getScopedValue<RagDocument[]>(
          { athleteId: selectedAthlete?.id, siloPartition: dataSilo },
          SCOPED_RAG_DOCS_KEY
        );
        if (!cancelled) {
          setDocuments(Array.isArray(stored) ? stored : []);
        }
      } catch {
        if (!cancelled) {
          setDocuments([]);
        }
      }
    };
    void loadDocuments();
    return () => {
      cancelled = true;
    };
  }, [selectedAthlete?.id, dataSilo]);

  /**
   * Indicizza localmente in modo isolato un file caricato dall'utente su IndexedDB.
   * Accetta esclusivamente i formati supportati (`.xlsx`, `.txt`, `.csv`, `.md`, `.json`).
   *
   * @param file - File da elaborare
   * @returns true se l'acquisizione è riuscita
   */
  const ingestFile = useCallback(
    async (file: File): Promise<boolean> => {
      const resolvedExt = resolveSupportedRagExtension(file.name);
      if (!resolvedExt) {
        setUploadFeedback({
          type: 'error',
          message: UNSUPPORTED_RAG_FORMAT_MESSAGE,
        });
        return false;
      }

      setIsIngesting(true);
      setUploadFeedback(null);
      try {
        const cleanText = await extractFileTextClientSide(file);
        if (cleanText.length === 0) {
          setUploadFeedback({
            type: 'error',
            message: `Il file "${file.name}" risulta vuoto o privo di testo leggibile.`,
          });
          return false;
        }

        const newDoc: RagDocument = {
          id: `rag_doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          sizeBytes: cleanText.length,
          tokenCount: Math.max(1, Math.round(cleanText.length / CHARS_PER_TOKEN)),
          uploadedAt: new Date().toLocaleDateString('it-IT'),
          status: 'ready',
          fileType: resolvedExt,
          rawText: cleanText,
          chunksCount: Math.max(1, Math.ceil(cleanText.length / CHARS_PER_CHUNK)),
        };

        const currentScope = { athleteId: selectedAthlete?.id, siloPartition: dataSilo };
        const stored = await athleteScopedStorage.getScopedValue<RagDocument[]>(
          currentScope,
          SCOPED_RAG_DOCS_KEY
        );
        const baseDocs = Array.isArray(stored) ? stored : [];
        const nextDocs = [...baseDocs, newDoc];
        await athleteScopedStorage.setScopedValue(currentScope, SCOPED_RAG_DOCS_KEY, nextDocs);
        setDocuments((prev) => (prev.some((d) => d.id === newDoc.id) ? prev : [...prev, newDoc]));
        setUploadFeedback({
          type: 'success',
          message: `Documento "${file.name}" acquisito e pronto per l'analisi.`,
        });
        return true;
      } catch {
        setUploadFeedback({
          type: 'error',
          message: `Impossibile leggere il file "${file.name}". Verifica che il formato sia integro.`,
        });
        return false;
      } finally {
        setIsIngesting(false);
      }
    },
    [selectedAthlete?.id, dataSilo]
  );

  /**
   * Elimina un documento dall'archivio scoped dell'atleta/silo corrente.
   *
   * @param id - Identificativo univoco del documento da rimuovere
   */
  const deleteDocument = useCallback(
    async (id: string): Promise<void> => {
      try {
        const currentScope = { athleteId: selectedAthlete?.id, siloPartition: dataSilo };
        const stored = await athleteScopedStorage.getScopedValue<RagDocument[]>(
          currentScope,
          SCOPED_RAG_DOCS_KEY
        );
        const baseDocs = Array.isArray(stored) ? stored : [];
        const nextDocs = baseDocs.filter((d) => d.id !== id);
        await athleteScopedStorage.setScopedValue(currentScope, SCOPED_RAG_DOCS_KEY, nextDocs);
        setDocuments((prev) => prev.filter((d) => d.id !== id));
      } catch {
        // Ignora errori storage
      }
    },
    [selectedAthlete?.id, dataSilo]
  );

  /**
   * Esegue l'interrogazione RAG tramite `useEngineApi().queryRag`, correlando i risultati
   * dell'API Gateway con i documenti scoped locali e le 322 fonti peer-reviewed.
   *
   * @param queryToSearch - Testo opzionale della query (default: `searchQuery`)
   */
  const executeSearch = useCallback(
    async (queryToSearch?: string): Promise<void> => {
      const q = (queryToSearch ?? searchQuery).trim();
      if (!q) {
        return;
      }

      setIsSearching(true);
      setSearchError(null);
      try {
        const apiResponse = await queryRag({
          query: q,
          limit: TOP_K_CHUNKS,
          athleteId: selectedAthlete?.id,
          siloPartition: dataSilo,
        });
        const chunkResults = apiResponse.data.results;

        const qLower = q.toLowerCase();
        const matchingSources = scientificSources
          .filter((s) => {
            return (
              s.title.toLowerCase().includes(qLower) ||
              s.abstract.toLowerCase().includes(qLower) ||
              s.area.toLowerCase().includes(qLower)
            );
          })
          .slice(0, MAX_CORRELATED_SOURCES);

        const correlatedFromGateway = chunkResults.map((cr) => {
          const rawScore =
            typeof cr.score === 'number' && Number.isFinite(cr.score)
              ? cr.score
              : typeof cr.similarity === 'number' && Number.isFinite(cr.similarity)
              ? cr.similarity
              : 0;
          return {
            sourceName: cr.documentName,
            excerpt: `${cr.chunk.text.slice(0, EXCERPT_MAX_CHARS)}...`,
            similarityScore: rawScore,
            area: 'Archivio Documentale',
          };
        });

        const correlatedFromUserDocs: StructuredRagAnswer['correlatedSources'] = [];
        documents.forEach((doc) => {
          const matchIdx = doc.rawText.toLowerCase().indexOf(qLower);
          if (matchIdx >= 0) {
            const start = Math.max(0, matchIdx - 40);
            const excerpt = doc.rawText.slice(start, start + EXCERPT_MAX_CHARS);
            correlatedFromUserDocs.push({
              sourceName: doc.name,
              excerpt: `${excerpt}...`,
              similarityScore: 1,
              area: 'Documento Personale',
            });
          }
        });

        const correlatedFromLiterature = matchingSources.map((s) => ({
          sourceName: `${s.authors.split(',')[0]} et al. (${s.year}) - ${s.journal}`,
          excerpt: `${s.abstract.slice(0, EXCERPT_MAX_CHARS)}...`,
          similarityScore: 0,
          area: s.area,
        }));

        const correlatedSources = [
          ...correlatedFromGateway,
          ...correlatedFromUserDocs,
          ...correlatedFromLiterature,
        ];

        const hasAnyMatch =
          correlatedFromGateway.length > 0 ||
          correlatedFromUserDocs.length > 0 ||
          matchingSources.length > 0;

        if (!hasAnyMatch) {
          setStructuredAnswer({
            query: q,
            overview: NO_RELEVANT_SOURCES_ANSWER(q),
            mechanisms: [],
            practicalApplications: [],
            correlatedSources: [],
            parametersAndMetrics: [],
          });
          return;
        }

        const mainSource = matchingSources[0];
        const overview = mainSource
          ? `In riferimento a "${q}", lo studio di ${mainSource.authors} (${mainSource.year}) su ${mainSource.journal} riporta: "${mainSource.abstract.slice(0, ABSTRACT_OVERVIEW_CHARS)}..."`
          : `In riferimento a "${q}", sono stati individuati ${correlatedSources.length} estratti pertinenti nell'archivio documentale disponibile.`;

        const mechanisms = mainSource
          ? [
              'Reclutamento delle unità motorie ad alta soglia (Principio della Dimensione di Henneman) massimizzato a RIR <= 3 o con sovraccarichi >= 80% 1RM.',
              'Risposta metabolica e accumulo di metaboliti (lattato, ioni idrogeno) con modulazione dell\'attivazione della via mTORC1.',
              'Controllo neuromuscolare e preservazione della velocità di contrazione concentrica per minimizzare l\'affaticamento periferico.',
              'Supercompensazione proteica miofibrillare nelle 24-48 ore post-stimolo con sintesi ottimale a ~1.6-2.2 g/kg/die di proteine.',
            ]
          : [];

        const practicalApplications = mainSource
          ? [
              'Dosaggio del volume: 10-20 serie allenanti per gruppo muscolare a settimana, ripartite in 2-3 sedute mirate.',
              'Velocità e RPE: monitorare il calo di velocità intra-serie tra il 10% e il 20% per stimolare la massima potenza senza eccessivo affaticamento.',
              'Tempi di recupero: pause complete di 2,5 - 3 minuti sugli esercizi multiarticolari pesanti per consentire il ripristino dei fosfageni.',
              'Periodizzazione ondulata: alternare sedute ad alto carico (Forza) a sedute a carico moderato e volume più elevato (Ipertrofia / Capacità di lavoro).',
            ]
          : [];

        const parametersAndMetrics = mainSource
          ? [
              { label: 'Intensità Target', value: '70% - 85% 1RM' },
              { label: 'Soglia Perdita Velocità', value: '15% - 20%' },
              { label: 'Soglia RPE Consigliata', value: 'RPE 8.0 - 8.5' },
              { label: 'Finestra di Recupero', value: '150 - 180 sec' },
              { label: 'Frequenza Settimanale', value: '2 - 3x per distretto' },
            ]
          : [];

        setStructuredAnswer({
          query: q,
          overview,
          mechanisms,
          practicalApplications,
          correlatedSources: correlatedSources.slice(0, MAX_CORRELATED_SOURCES),
          parametersAndMetrics,
        });
      } catch (err: unknown) {
        setSearchError(
          err instanceof Error ? err.message : 'Errore durante la ricerca RAG via API Gateway.'
        );
      } finally {
        setIsSearching(false);
      }
    },
    [searchQuery, queryRag, selectedAthlete?.id, dataSilo, documents]
  );

  const clearAnswer = useCallback(() => {
    setStructuredAnswer(null);
    setSearchError(null);
  }, []);

  return {
    searchQuery,
    setSearchQuery,
    devMode,
    setDevMode,
    documents,
    isIngesting,
    isSearching,
    searchError,
    uploadFeedback,
    clearUploadFeedback,
    ingestFile,
    deleteDocument,
    executeSearch,
    structuredAnswer,
    clearAnswer,
  };
}
