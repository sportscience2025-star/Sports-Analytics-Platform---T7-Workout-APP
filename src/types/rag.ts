/**
 * src/types/rag.ts
 * Interfacce condivise per il Knowledge Hub, le Fonti Scientifiche e il RAG in-browser.
 * Rispetta la Regola R1 (Divieto di any), Regola R2 (Interfacce condivise) e Regola 04.
 */

import type { ScientificSourceRecord } from './sources';

/** Alias canonico verso `ScientificSourceRecord` per compatibilita RAG/Knowledge Hub. */
export type ScientificSource = ScientificSourceRecord;

export interface DocumentChunk {
  id?: number | string;
  documentId: string;
  chunkIndex: number;
  totalChunks: number;
  text: string;
  embedding: number[] | null;
  metadata?: {
    documentName: string;
    sectionTitle?: string;
    pageNumber?: number;
  };
}

export interface RAGSearchResult {
  chunk: DocumentChunk;
  score: number;
  vectorScore: number;
  lexicalScore: number;
  documentName: string;
  highlightedText?: string;
  chunkId?: string;
  content?: string;
  similarity?: number;
  source?: {
    title: string;
    authors: string;
    year: number;
    journal: string;
    discipline: string;
    studyDesign: string;
    keyFindings: string[];
  };
}

export interface ExecutiveSummary {
  overviewText: string;
  physiologicalMechanisms: string[];
  practicalTakeaways: string[];
  extractedMetrics: Array<{ label: string; value: string }>;
  sourceCount: number;
}

export interface RagDocument {
  id: string;
  name: string;
  sizeBytes: number;
  tokenCount: number;
  uploadedAt: string;
  status: 'processing' | 'ready' | 'error';
  fileType: 'pdf' | 'docx' | 'xlsx' | 'txt' | 'csv' | 'md' | 'json';
  rawText: string;
  chunksCount: number;
}
