/**
 * src/types/sources.ts
 * Interfacce condivise per il modulo Libreria Fonti Scientifiche.
 * Rispetta la Regola R1 (Strict TypeScript, zero any) e la Regola 04
 * (distinzione rigorosa tra livelli di evidenza scientifica CEBM e Tier commerciali).
 */

export type ScientificArea =
  | 'Biomeccanica'
  | 'Fisiologia'
  | 'VBT'
  | 'Atletica'
  | 'Atletica Leggera'
  | 'Sollevamento Pesi'
  | 'Clinico'
  | 'Sport di Squadra'
  | 'Riabilitazione'
  | 'Nutrizione Sportiva'
  | 'Prevenzione Infortuni'
  | 'Psicologia dello Sport'
  | 'Sport Individuali';

/**
 * Regime di accesso editoriale della pubblicazione scientifica (distinto dai Tier abbonamento 1/2/3).
 */
export type SourceAccessTier = 'open_access' | 'premium_synthesis';

/**
 * Gerarchia delle prove di efficacia secondo la classificazione Oxford CEBM.
 */
export type CebmEvidenceLevel = '1a' | '1b' | '2a' | '2b' | '3a' | '3b' | '4' | '5';

/**
 * Quartile bibliometrico della rivista secondo Journal Citation Reports (JCR).
 */
export type JcrQuartile = 'Q1' | 'Q2' | 'Q3' | 'Q4';

/**
 * Regole anamnestiche e contestuali associate allo studio per matching clinico-sportivo.
 */
export interface ScientificSourceRules {
  patientTypes?: string[];
  sports?: string[];
  goals?: string[];
  injuries?: string[];
}

/**
 * Record canonico unificato per la Libreria Fonti Scientifiche (unifica `ScientificPaper` e `ScientificSource`).
 */
export interface ScientificSourceRecord {
  id: string;
  title: string;
  authors: string;
  journal: string;
  year: number;
  area: string;
  abstract: string;
  url: string;
  pmid?: string;
  doi?: string;
  studyType?: string;
  rules?: ScientificSourceRules;
  muscleTargets?: readonly string[];
  trainingCategory?: string;
  keyFindings?: string[];
  practicalTakeaways?: string[];
  isOpenAccess?: boolean;
  accessTier?: SourceAccessTier;
  cebmLevel?: CebmEvidenceLevel;
  jcrQuartile?: JcrQuartile;
}

/** Alias retrocompatibile per `ScientificSourceRecord` */
export type ScientificPaper = ScientificSourceRecord;
