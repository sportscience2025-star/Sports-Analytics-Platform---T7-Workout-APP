/**
 * src/features/rag/useRag.ts
 * Custom hook per l'Assistente RAG e Knowledge Base Offline.
 * Delega la ricerca semantica/lessicale all'API Gateway (`useEngineApi().queryRag`),
 * rispetta l'isolamento ADR-01 (zero import diretti da `src/rag/`) e persiste
 * i documenti utente in modo scoped per `{ athleteId, siloPartition }` su IndexedDB.
 *
 * Conforme ad ADR-01, ADR-02, Regola 01 (zero any, zero emoji) e Regola 02 (costanti in MAIUSCOLO).
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import ExcelJS from 'exceljs';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { useEngineApi } from '../../services/api/useEngineApi';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import { scientificSources } from '../../data/sources';
import type { RagDocument, ScientificSource } from '../../types/rag';

const SCOPED_RAG_DOCS_KEY = 't7_rag_documents';
const EXCERPT_MAX_CHARS = 220;
const EXCERPT_CONTEXT_BEFORE_CHARS = 40;
const ABSTRACT_OVERVIEW_CHARS = 190;
const MAX_CORRELATED_SOURCES = 4;
const MAX_EXTRACTED_POINTS = 4;
const MIN_QUERY_TOKEN_LENGTH = 3;
const FALLBACK_MIN_TOKEN_LENGTH = 2;
const MIN_SENTENCE_CHARS = 24;
const CHARS_PER_TOKEN = 4.0;
const CHARS_PER_CHUNK = 1000;
const TOP_K_CHUNKS = 5;

const QUERY_STOPWORDS: ReadonlySet<string> = new Set([
  'con', 'per', 'tra', 'fra', 'nel', 'nella', 'nello', 'nei', 'negli', 'nelle',
  'del', 'della', 'dello', 'dei', 'degli', 'delle', 'dal', 'dalla', 'dallo',
  'sul', 'sulla', 'sullo', 'che', 'chi', 'cui', 'non', 'piu', 'più', 'come',
  'una', 'uno', 'gli', 'the', 'and', 'for', 'with', 'from', 'that', 'this',
]);

const PRACTICAL_SENTENCE_KEYWORDS: readonly string[] = Object.freeze([
  'allenamento',
  'programmazione',
  'protocollo',
  'carico',
  'volume',
  'intensit',
  'eserciz',
  'recupero',
  'riabilitaz',
  'deve',
  'consente',
  'raccomand',
  'prescriz',
  'training',
  'protocol',
  'load',
  'practical',
]);

/**
 * Tokenizza una query utente in termini significativi deduplicati, escludendo stopwords comuni.
 *
 * @param query - Testo grezzo inserito dall'utente
 * @returns Elenco di token normalizzati in minuscolo
 */
function tokenizeQueryTerms(query: string): readonly string[] {
  const rawTokens = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  const filtered = Array.from(
    new Set(
      rawTokens.filter(
        (token) => token.length >= MIN_QUERY_TOKEN_LENGTH && !QUERY_STOPWORDS.has(token)
      )
    )
  );
  if (filtered.length > 0) {
    return filtered;
  }
  return Array.from(new Set(rawTokens.filter((token) => token.length >= FALLBACK_MIN_TOKEN_LENGTH)));
}

/**
 * Calcola il rapporto onesto di sovrapposizione lessicale tra i token della query e un testo.
 *
 * @param queryTokens - Token estratti dalla query
 * @param haystack - Testo completo in cui cercare
 * @returns Rapporto normalizzato in [0, 1] (0 se nessun termine presente)
 */
function computeTermOverlapRatio(queryTokens: readonly string[], haystack: string): number {
  if (queryTokens.length === 0 || !haystack.trim()) {
    return 0;
  }
  const haystackLower = haystack.toLowerCase();
  let matchedCount = 0;
  for (const token of queryTokens) {
    if (haystackLower.includes(token)) {
      matchedCount += 1;
    }
  }
  return matchedCount / queryTokens.length;
}

/**
 * Estrae punti reali di meccanismi e indicazioni pratiche dalle fonti scientifiche corrispondenti,
 * senza mai generare frasi precompilate scollegate dalla query.
 *
 * @param matchedSources - Fonti peer-reviewed abbinate alla query
 * @returns Oggetto con liste reali di meccanismi, applicazioni pratiche e metriche/metadati
 */
function deriveStructuredInsightsFromSources(matchedSources: readonly ScientificSource[]): {
  readonly mechanisms: string[];
  readonly practicalApplications: string[];
  readonly parametersAndMetrics: Array<{ label: string; value: string }>;
} {
  if (matchedSources.length === 0) {
    return {
      mechanisms: [],
      practicalApplications: [],
      parametersAndMetrics: [],
    };
  }

  const mechanisms: string[] = [];
  const practicalApplications: string[] = [];
  const seenNormalized = new Set<string>();

  const pushUnique = (target: string[], candidate: string): void => {
    const clean = candidate.trim();
    const key = clean.toLowerCase();
    if (clean.length >= MIN_SENTENCE_CHARS && !seenNormalized.has(key) && target.length < MAX_EXTRACTED_POINTS) {
      seenNormalized.add(key);
      target.push(clean);
    }
  };

  for (const source of matchedSources) {
    if (Array.isArray(source.keyFindings)) {
      for (const finding of source.keyFindings) {
        pushUnique(mechanisms, finding);
      }
    }
    if (Array.isArray(source.practicalTakeaways)) {
      for (const takeaway of source.practicalTakeaways) {
        pushUnique(practicalApplications, takeaway);
      }
    }

    const sentences = source.abstract
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= MIN_SENTENCE_CHARS);

    for (const sentence of sentences) {
      const lower = sentence.toLowerCase();
      const isPractical = PRACTICAL_SENTENCE_KEYWORDS.some((kw) => lower.includes(kw));
      if (isPractical && practicalApplications.length < MAX_EXTRACTED_POINTS) {
        pushUnique(practicalApplications, sentence);
      } else if (mechanisms.length < MAX_EXTRACTED_POINTS) {
        pushUnique(mechanisms, sentence);
      }
    }
  }

  const mainSource = matchedSources[0];
  const parametersAndMetrics: Array<{ label: string; value: string }> = [
    { label: 'Area Scientifica', value: mainSource.area },
    { label: 'Anno Pubblicazione', value: String(mainSource.year) },
  ];
  if (mainSource.studyType) {
    parametersAndMetrics.push({ label: 'Tipo di Studio', value: mainSource.studyType });
  }
  if (mainSource.cebmLevel) {
    parametersAndMetrics.push({ label: 'Evidenza CEBM', value: `Livello ${mainSource.cebmLevel}` });
  }
  if (mainSource.trainingCategory) {
    parametersAndMetrics.push({ label: 'Ambito Applicativo', value: mainSource.trainingCategory });
  }
  if (mainSource.muscleTargets && mainSource.muscleTargets.length > 0) {
    parametersAndMetrics.push({
      label: 'Distretto Target',
      value: mainSource.muscleTargets.slice(0, 2).join(', '),
    });
  }

  return {
    mechanisms,
    practicalApplications,
    parametersAndMetrics,
  };
}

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
  const scopeSeqRef = useRef<number>(0);

  const clearUploadFeedback = useCallback((): void => {
    setUploadFeedback(null);
  }, []);

  // Resetta risposta strutturata, feedback upload ed errori al cambio atleta o partizione
  useEffect(() => {
    scopeSeqRef.current += 1;
    setStructuredAnswer(null);
    setUploadFeedback(null);
    setSearchError(null);
    setIsSearching(false);
    setIsIngesting(false);
  }, [selectedAthlete?.id, dataSilo]);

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

      const requestScopeSeq = scopeSeqRef.current;
      setIsIngesting(true);
      setUploadFeedback(null);
      try {
        const cleanText = await extractFileTextClientSide(file);
        if (scopeSeqRef.current !== requestScopeSeq) {
          return false;
        }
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
        if (scopeSeqRef.current !== requestScopeSeq) {
          return false;
        }
        setDocuments((prev) => (prev.some((d) => d.id === newDoc.id) ? prev : [...prev, newDoc]));
        setUploadFeedback({
          type: 'success',
          message: `Documento "${file.name}" acquisito e pronto per l'analisi.`,
        });
        return true;
      } catch {
        if (scopeSeqRef.current !== requestScopeSeq) {
          return false;
        }
        setUploadFeedback({
          type: 'error',
          message: `Impossibile leggere il file "${file.name}". Verifica che il formato sia integro.`,
        });
        return false;
      } finally {
        if (scopeSeqRef.current === requestScopeSeq) {
          setIsIngesting(false);
        }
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

      const requestScopeSeq = scopeSeqRef.current;
      setIsSearching(true);
      setSearchError(null);
      try {
        const apiResponse = await queryRag({
          query: q,
          limit: TOP_K_CHUNKS,
          athleteId: selectedAthlete?.id,
          siloPartition: dataSilo,
        });
        if (scopeSeqRef.current !== requestScopeSeq) {
          return;
        }
        const chunkResults = apiResponse.data.results;

        const queryTokens = tokenizeQueryTerms(q);
        const scoredSources = scientificSources
          .map((s) => {
            const searchable = `${s.title} ${s.abstract} ${s.area} ${s.trainingCategory ?? ''} ${(s.muscleTargets ?? []).join(' ')}`;
            return {
              source: s,
              overlap: computeTermOverlapRatio(queryTokens, searchable),
            };
          })
          .filter((entry) => entry.overlap > 0)
          .sort((a, b) => b.overlap - a.overlap || b.source.year - a.source.year)
          .slice(0, MAX_CORRELATED_SOURCES);

        const matchingSources = scoredSources.map((entry) => entry.source);

        const correlatedFromGateway = chunkResults.map((cr) => {
          const rawScore =
            typeof cr.score === 'number' && Number.isFinite(cr.score)
              ? cr.score
              : typeof cr.similarity === 'number' && Number.isFinite(cr.similarity)
              ? cr.similarity
              : computeTermOverlapRatio(queryTokens, cr.chunk.text);
          return {
            sourceName: cr.documentName,
            excerpt: `${cr.chunk.text.slice(0, EXCERPT_MAX_CHARS)}...`,
            similarityScore: rawScore,
            area: 'Archivio Documentale',
          };
        });

        const correlatedFromUserDocs: StructuredRagAnswer['correlatedSources'] = [];
        documents.forEach((doc) => {
          const docOverlap = computeTermOverlapRatio(queryTokens, `${doc.name} ${doc.rawText}`);
          if (docOverlap > 0) {
            const rawLower = doc.rawText.toLowerCase();
            let firstMatchIdx = -1;
            for (const token of queryTokens) {
              const idx = rawLower.indexOf(token);
              if (idx >= 0 && (firstMatchIdx < 0 || idx < firstMatchIdx)) {
                firstMatchIdx = idx;
              }
            }
            const start = firstMatchIdx >= 0 ? Math.max(0, firstMatchIdx - EXCERPT_CONTEXT_BEFORE_CHARS) : 0;
            const excerpt = doc.rawText.slice(start, start + EXCERPT_MAX_CHARS);
            correlatedFromUserDocs.push({
              sourceName: doc.name,
              excerpt: `${excerpt}...`,
              similarityScore: docOverlap,
              area: 'Documento Personale',
            });
          }
        });

        const correlatedFromLiterature = scoredSources.map(({ source: s, overlap }) => ({
          sourceName: `${s.authors.split(',')[0]} et al. (${s.year}) - ${s.journal}`,
          excerpt: `${s.abstract.slice(0, EXCERPT_MAX_CHARS)}...`,
          similarityScore: overlap,
          area: s.area,
        }));

        const correlatedSources = [
          ...correlatedFromGateway,
          ...correlatedFromUserDocs,
          ...correlatedFromLiterature,
        ].sort((a, b) => b.similarityScore - a.similarityScore);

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
          ? `In riferimento a "${q}", lo studio di ${mainSource.authors} (${mainSource.year}) su ${mainSource.journal} ("${mainSource.title}") riporta: "${mainSource.abstract.slice(0, ABSTRACT_OVERVIEW_CHARS)}..."`
          : `In riferimento a "${q}", sono stati individuati ${correlatedSources.length} estratti pertinenti nei documenti caricati.`;

        const { mechanisms, practicalApplications, parametersAndMetrics } =
          deriveStructuredInsightsFromSources(matchingSources);

        setStructuredAnswer({
          query: q,
          overview,
          mechanisms,
          practicalApplications,
          correlatedSources: correlatedSources.slice(0, MAX_CORRELATED_SOURCES),
          parametersAndMetrics,
        });
      } catch (err: unknown) {
        if (scopeSeqRef.current !== requestScopeSeq) {
          return;
        }
        setSearchError(
          err instanceof Error ? err.message : 'Errore durante la ricerca RAG via API Gateway.'
        );
      } finally {
        if (scopeSeqRef.current === requestScopeSeq) {
          setIsSearching(false);
        }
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
