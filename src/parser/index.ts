/**
 * src/parser/index.ts
 * Entry point unificato per la suite di Parsing Multi-Encoder e Strumenti di Misura Biomeccanici.
 * Rispetta la Regola R1 (Zero any) e Regola R2 (Single Source of Truth).
 */

import { readDelimitedText, readExcelWorkbookBuffer, type ParsedFileDataset } from './file-readers';
import { detectInstrumentType, type InstrumentDetectionResult } from './instrument-detector';
import { aggregateRepsByLoad, toLoadVelocityPoints, type AggregatedLoadStep } from './load-aggregator';
import type { LoadVelocityPoint } from '../types/physics';

export * from './file-readers';
export * from './header-mapper';
export * from './athlete-resolver';
export * from './instrument-detector';
export * from './load-aggregator';
export * from './exercise-dict';

/** Firme testuali riconosciute per encoder e pedane di forza di terze parti (Tier 3 ONLY) */
export const THIRD_PARTY_ENCODER_SIGNATURES: readonly string[] = Object.freeze([
  'vitruve',
  'gymaware',
  'beast',
  'speed4lifts',
  'forcedecks',
  'hawkin',
  'kistler',
  'optojump',
  'microgate',
  'freelap',
  'witty',
]);

export interface MeasurementFileResult {
  instrument: InstrumentDetectionResult;
  athleteName: string;
  exerciseName: string;
  headers: string[];
  aggregatedSteps: AggregatedLoadStep[];
  points: LoadVelocityPoint[];
  rawRecordsCount: number;
}

/**
 * Determina se il dataset importato proviene da un encoder o strumento di terze parti
 * riservato al piano Tier 3 Elite (escludendo i file manuali generici e i dispositivi T7).
 *
 * @param fileName - Nome del file caricato
 * @param instrumentLabel - Etichetta dello strumento rilevato da `detectInstrumentType`
 * @param headers - Intestazioni del foglio importato
 * @returns true se la sorgente corrisponde a un dispositivo di terze parti
 */
export function isThirdPartyEncoderSource(
  fileName: string,
  instrumentLabel: string,
  headers: readonly string[] = []
): boolean {
  const combined = `${fileName} ${instrumentLabel} ${headers.join(' ')}`.toLowerCase();
  if (/\bt7\b|t7[-_\s]?encoder|t7[-_\s]?wear/i.test(combined)) {
    return false;
  }
  return THIRD_PARTY_ENCODER_SIGNATURES.some((sig) => combined.includes(sig));
}

/**
 * Funzione principale di parsing per file esportati da encoder e pedane di forza.
 *
 * @param content - Stringa di testo (CSV, TSV) del file
 * @param fileName - Nome del file caricato
 * @returns Oggetto MeasurementFileResult pronto per l'analisi VBT
 */
function buildMeasurementResult(parsed: ParsedFileDataset): MeasurementFileResult {
  const instrument = detectInstrumentType(parsed.headers, parsed.records as unknown as Record<string, unknown>[]);
  const aggregatedSteps = aggregateRepsByLoad(parsed.records);
  const points = toLoadVelocityPoints(aggregatedSteps, false);

  return {
    instrument,
    athleteName: parsed.athleteName,
    exerciseName: parsed.exerciseName,
    headers: parsed.headers,
    aggregatedSteps,
    points,
    rawRecordsCount: parsed.records.length,
  };
}

/**
 * Funzione principale di parsing per file esportati da encoder e pedane di forza.
 *
 * @param content - Stringa di testo (CSV, TSV) del file
 * @param fileName - Nome del file caricato
 * @returns Oggetto MeasurementFileResult pronto per l'analisi VBT
 */
export function parseMeasurementFile(
  content: string,
  fileName: string = ''
): MeasurementFileResult {
  return buildMeasurementResult(readDelimitedText(content, fileName));
}

/**
 * Funzione di parsing unificata per file binari Excel (.xlsx/.xls) tramite import dinamico ExcelJS.
 *
 * @param buffer - Buffer binario ArrayBuffer del file Excel
 * @param fileName - Nome del file caricato
 * @returns Promise risolta con MeasurementFileResult pronto per l'analisi VBT
 */
export async function parseMeasurementBuffer(
  buffer: ArrayBuffer,
  fileName: string = ''
): Promise<MeasurementFileResult> {
  const parsed = await readExcelWorkbookBuffer(buffer, fileName);
  return buildMeasurementResult(parsed);
}
