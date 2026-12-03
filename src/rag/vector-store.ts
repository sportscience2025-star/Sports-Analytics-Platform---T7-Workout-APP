/**
 * src/rag/vector-store.ts
 * Archivio RAG locale con persistenza IndexedDB (database t7_rag_db) e indice lessicale TF-IDF deterministico.
 * Quando gli embedding vettoriali sono null opera esclusivamente tramite ranking lessicale TF-IDF,
 * esponendo anche cosineSimilarity per vettori numerici espliciti quando forniti.
 *
 * Rispetta la Regola 01 (Zero emoji), Regola 02 (Costanti in MAIUSCOLO, JSDoc) e Regola R1 (Zero any, TypeScript strict).
 */

import type { TextChunk } from './chunker';
import type { ParsedDocument } from './document-parser';
import type { RAGSearchResult } from '../types/rag';

const DB_NAME = 't7_rag_db';
const DB_VERSION = 1;
export const MIN_TOKEN_LENGTH = 2;
const SHORT_TOKEN_MAX_LENGTH = 3;
const DEFAULT_SEARCH_LIMIT = 5;
const TF_SATURATION_K = 0.5;
const SCORE_PRECISION_FACTOR = 100;
const MIN_POSITIVE_ROUNDED_SCORE = 0.01;
const KEY_FINDING_EXCERPT_CHARS = 150;
const TOKEN_SPLIT_PATTERN = /[^\p{L}\p{N}]+/u;
const DIGITS_ONLY_PATTERN = /^\d+$/;

/**
 * Calcola la similarita cosinusoidale tra due vettori numerici di uguale dimensione.
 *
 * @param vecA - Primo vettore numerico
 * @param vecB - Secondo vettore numerico
 * @returns Valore di similarita cosinusoidale nell'intervallo [-1, 1], oppure 0 per vettori vuoti/nulli
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA || !vecB || vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dotProduct = 0.0;
  let normA = 0.0;
  let normB = 0.0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Tokenizza una stringa di query o documento preservando i termini tecnici e biomeccanici
 * a 2 caratteri (es. sj, dj, kg, cm, hr, ea, v0, f0).
 *
 * @param text - Testo da tokenizzare
 * @returns Array di token normalizzati in minuscolo con lunghezza >= MIN_TOKEN_LENGTH
 */
export function tokenizeRagQuery(text: string): string[] {
  if (!text || typeof text !== 'string') {
    return [];
  }
  return text
    .toLowerCase()
    .trim()
    .split(TOKEN_SPLIT_PATTERN)
    .filter((token) => token.length >= MIN_TOKEN_LENGTH);
}

/**
 * Conta le occorrenze di un token di ricerca all'interno dei token di un chunk.
 * Per i token brevi (2-3 caratteri come kg, cm, sj, f0) applica il confronto esatto di parola
 * o di suffisso d'unita post-numerico (es. 100kg, 45cm) evitando falsi positivi lessicali.
 *
 * @param queryToken - Singolo token normalizzato della query
 * @param chunkTokens - Array dei token estratti dal chunk
 * @returns Numero intero di occorrenze rilevate nel chunk
 */
function countTokenOccurrencesInChunk(queryToken: string, chunkTokens: string[]): number {
  let count = 0;
  const isShortToken = queryToken.length <= SHORT_TOKEN_MAX_LENGTH;

  for (const chunkToken of chunkTokens) {
    if (chunkToken === queryToken) {
      count++;
    } else if (isShortToken) {
      if (
        chunkToken.length > queryToken.length &&
        chunkToken.endsWith(queryToken) &&
        DIGITS_ONLY_PATTERN.test(chunkToken.slice(0, -queryToken.length))
      ) {
        count++;
      }
    } else if (chunkToken.includes(queryToken)) {
      count++;
    }
  }

  return count;
}

/**
 * Apre la connessione al database IndexedDB locale t7_rag_db.
 *
 * @returns Promessa con l'istanza IDBDatabase aperta
 */
function openLocalDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponibile in questo ambiente.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('documents')) {
        db.createObjectStore('documents', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('chunks')) {
        const chunkStore = db.createObjectStore('chunks', { keyPath: 'id' });
        chunkStore.createIndex('documentId', 'documentId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Archivio in-memory per ambienti senza IndexedDB (SSR/Node) e cache di metadati documento
const memoryDocuments: Map<string, ParsedDocument> = new Map();
const memoryChunks: Map<string, TextChunk> = new Map();

/**
 * Risolve il nome effettivo del documento caricato a partire dalla mappa dei documenti salvati,
 * ripiegando su un'etichetta sintetica solo quando il documento padre non risulta presente.
 *
 * @param documentId - Identificativo del documento associato al chunk
 * @param documentsById - Mappa dei documenti indicizzati per id
 * @returns Nome reale del file/titolo del documento oppure etichetta di fallback
 */
function resolveStoredDocumentName(
  documentId: string,
  documentsById: ReadonlyMap<string, ParsedDocument>
): string {
  const storedDoc = documentsById.get(documentId);
  if (storedDoc) {
    const fileName = storedDoc.fileName?.trim();
    if (fileName) {
      return fileName;
    }
    const title = storedDoc.title?.trim();
    if (title) {
      return title;
    }
  }
  return `Documento ${documentId}`;
}

/**
 * Salva un documento e i rispettivi chunk nell'archivio locale (IndexedDB + specchio in-memory).
 *
 * @param document - Metadati e testo del documento analizzato
 * @param chunks - Lista di chunk estratti dal documento
 */
export async function saveDocumentToStore(
  document: ParsedDocument,
  chunks: TextChunk[]
): Promise<void> {
  memoryDocuments.set(document.id, document);
  for (const chunk of chunks) {
    memoryChunks.set(chunk.id, chunk);
  }

  try {
    const db = await openLocalDB();
    const tx = db.transaction(['documents', 'chunks'], 'readwrite');
    const docStore = tx.objectStore('documents');
    const chunkStore = tx.objectStore('chunks');

    docStore.put(document);
    for (const chunk of chunks) {
      chunkStore.put(chunk);
    }

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Mantiene la persistenza in-memory gia popolata quando IndexedDB non e disponibile
  }
}

/**
 * Restituisce l'elenco di tutti i documenti archiviati nel Knowledge Hub locale.
 *
 * @returns Array dei documenti ParsedDocument presenti nello store
 */
export async function getAllDocumentsFromStore(): Promise<ParsedDocument[]> {
  try {
    const db = await openLocalDB();
    const tx = db.transaction('documents', 'readonly');
    const store = tx.objectStore('documents');
    const request = store.getAll();

    return await new Promise<ParsedDocument[]>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as ParsedDocument[]);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return Array.from(memoryDocuments.values());
  }
}

/**
 * Esegue una ricerca lessicale TF-IDF deterministica sui chunk archiviati localmente.
 * Non utilizza embedding vettoriali neurali (embedding = null, vectorScore = 0) e risolve
 * il vero nome del documento caricato dalla mappa dei documenti persistiti.
 *
 * @param query - Testo della query di ricerca (inclusi token biomeccanici a 2 caratteri)
 * @param limit - Numero massimo di risultati da restituire
 * @returns Array di RAGSearchResult ordinati per rilevanza lessicale TF-IDF decrescente
 */
export async function searchChunksInStore(
  query: string,
  limit: number = DEFAULT_SEARCH_LIMIT
): Promise<RAGSearchResult[]> {
  const uniqueTokens = Array.from(new Set(tokenizeRagQuery(query)));
  if (uniqueTokens.length === 0) {
    return [];
  }

  let allChunks: TextChunk[] = [];
  const documentsById: Map<string, ParsedDocument> = new Map(memoryDocuments);

  try {
    const db = await openLocalDB();
    const tx = db.transaction(['documents', 'chunks'], 'readonly');
    const docRequest = tx.objectStore('documents').getAll();
    const chunkRequest = tx.objectStore('chunks').getAll();

    const [storedDocs, storedChunks] = await new Promise<[ParsedDocument[], TextChunk[]]>(
      (resolve, reject) => {
        let docsResult: ParsedDocument[] = [];
        let chunksResult: TextChunk[] = [];
        docRequest.onsuccess = () => {
          docsResult = docRequest.result as ParsedDocument[];
        };
        chunkRequest.onsuccess = () => {
          chunksResult = chunkRequest.result as TextChunk[];
        };
        tx.oncomplete = () => resolve([docsResult, chunksResult]);
        tx.onerror = () => reject(tx.error);
      }
    );

    for (const doc of storedDocs) {
      documentsById.set(doc.id, doc);
    }
    allChunks = storedChunks;
  } catch {
    allChunks = Array.from(memoryChunks.values());
  }

  if (allChunks.length === 0) {
    return [];
  }

  // Pre-tokenizzazione dei chunk e conteggio per documento
  const tokenizedChunks = allChunks.map((chunk) => ({
    chunk,
    tokens: tokenizeRagQuery(chunk.text),
  }));

  const chunkCountByDoc: Map<string, number> = new Map();
  for (const chunk of allChunks) {
    chunkCountByDoc.set(chunk.documentId, (chunkCountByDoc.get(chunk.documentId) ?? 0) + 1);
  }

  // Calcolo Document Frequency (DF) e Inverse Document Frequency (IDF) per ciascun token della query
  const idfByToken: Map<string, number> = new Map();
  let totalQueryIdf = 0;

  for (const queryToken of uniqueTokens) {
    let docFreq = 0;
    for (const item of tokenizedChunks) {
      if (countTokenOccurrencesInChunk(queryToken, item.tokens) > 0) {
        docFreq++;
      }
    }
    const idf = Math.log(1 + allChunks.length / (1 + docFreq));
    idfByToken.set(queryToken, idf);
    totalQueryIdf += idf;
  }

  const scored: RAGSearchResult[] = [];

  for (const { chunk, tokens: chunkTokens } of tokenizedChunks) {
    let weightedSum = 0;
    let matchedCount = 0;

    for (const queryToken of uniqueTokens) {
      const tf = countTokenOccurrencesInChunk(queryToken, chunkTokens);
      if (tf > 0) {
        matchedCount++;
        const tfWeight = tf / (tf + TF_SATURATION_K);
        const idf = idfByToken.get(queryToken) ?? 0;
        weightedSum += tfWeight * idf;
      }
    }

    if (matchedCount > 0 && totalQueryIdf > 0) {
      const rawLexicalScore = Math.min(1, weightedSum / totalQueryIdf);
      const roundedScore = Math.max(
        MIN_POSITIVE_ROUNDED_SCORE,
        Math.round(rawLexicalScore * SCORE_PRECISION_FACTOR) / SCORE_PRECISION_FACTOR
      );
      const resolvedDocumentName = resolveStoredDocumentName(chunk.documentId, documentsById);
      const totalDocChunks = chunkCountByDoc.get(chunk.documentId) ?? allChunks.length;

      scored.push({
        chunk: {
          id: chunk.id,
          documentId: chunk.documentId,
          chunkIndex: chunk.index,
          totalChunks: totalDocChunks,
          text: chunk.text,
          embedding: null,
          metadata: {
            documentName: resolvedDocumentName,
          },
        },
        score: roundedScore,
        vectorScore: 0,
        lexicalScore: roundedScore,
        documentName: resolvedDocumentName,
        chunkId: chunk.id,
        content: chunk.text,
        similarity: roundedScore,
        source: {
          title: resolvedDocumentName,
          authors: 'Knowledge Hub Locale',
          year: new Date().getFullYear(),
          journal: 'Archivio Locale TF-IDF',
          discipline: 'Sport Science',
          studyDesign: 'Indice Lessicale TF-IDF Locale',
          keyFindings: [chunk.text.slice(0, KEY_FINDING_EXCERPT_CHARS) + '...'],
        },
      });
    }
  }

  scored.sort((a, b) => (b.score || b.similarity || 0) - (a.score || a.similarity || 0));
  return scored.slice(0, limit);
}

/**
 * Elimina un documento e tutti i relativi chunk dall'archivio locale.
 *
 * @param documentId - Identificativo univoco del documento da rimuovere
 */
export async function deleteDocumentFromStore(documentId: string): Promise<void> {
  memoryDocuments.delete(documentId);
  for (const [id, chunk] of memoryChunks.entries()) {
    if (chunk.documentId === documentId) {
      memoryChunks.delete(id);
    }
  }

  try {
    const db = await openLocalDB();
    const tx = db.transaction(['documents', 'chunks'], 'readwrite');
    tx.objectStore('documents').delete(documentId);
    const chunkStore = tx.objectStore('chunks');
    const index = chunkStore.index('documentId');
    const req = index.getAllKeys(documentId);
    req.onsuccess = () => {
      const keys = req.result;
      keys.forEach((key) => chunkStore.delete(key));
    };

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Archivio in-memory gia ripulito sopra
  }
}

/**
 * Svuota completamente l'archivio locale dei documenti e dei chunk indicizzati.
 */
export async function clearStore(): Promise<void> {
  memoryDocuments.clear();
  memoryChunks.clear();

  try {
    const db = await openLocalDB();
    const tx = db.transaction(['documents', 'chunks'], 'readwrite');
    tx.objectStore('documents').clear();
    tx.objectStore('chunks').clear();

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Archivio in-memory gia svuotato sopra
  }
}
