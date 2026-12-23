/**
 * src/services/export/exportTierGuard.ts
 * Scopo: Tipi pubblici, matrice di Tier Gating, sanitizzazione nomi file, MIME type,
 *        normalizzazione valori tabellari e conversione flat di WorkoutProgram.
 * Usato da: UnifiedExportService, csvNotesWriter, xlsxUnlockedWriter, pdfStaticWriter.
 * Dipende da: types/program, types/tier.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLO, JSDoc).
 */

import type { WorkoutProgram } from '../../types/program';
import type { DataSiloPartition, TierLevel, UserRole } from '../../types/tier';

// ============================================================================
// TIPI PUBBLICI DI ESPORTAZIONE UNIFICATA
// ============================================================================

/** Formati di esportazione supportati dalla piattaforma T7 */
export type ExportFormat = 'xlsx' | 'pdf' | 'csv' | 'docx' | 'pptx' | 'notes';

/** Modalita di consegna dell'artefatto esportato */
export type ExportDeliveryMode = 'LOCAL_BLOB' | 'CLOUD_ENGINE_5' | 'QUEUED_OFFLINE';

/** Valore scalare ammesso nelle celle tabellari esportate */
export type ExportCellValue = string | number | boolean | null | undefined;

/** Dati tabellari normalizzati estratti dalla richiesta o dal WorkoutProgram */
export interface NormalizedTabularData {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly ExportCellValue[])[];
}

/** Richiesta tipizzata verso UnifiedExportService */
export interface UnifiedExportRequest {
  readonly format: ExportFormat;
  readonly filename: string;
  readonly tier: TierLevel;
  readonly role?: UserRole;
  readonly siloPartition: DataSiloPartition;
  readonly title: string;
  readonly subtitle?: string;
  readonly headers?: readonly string[];
  readonly rows?: readonly (readonly ExportCellValue[])[];
  readonly program?: WorkoutProgram;
  readonly offlineFallback?: boolean;
  readonly userId?: string;
  readonly clubId?: string;
  readonly autoDownload?: boolean;
  readonly preferCloudEngine5?: boolean;
}

/** Risultato normalizzato di una operazione di esportazione */
export interface UnifiedExportResult {
  readonly ok: boolean;
  readonly format: ExportFormat;
  readonly filename: string;
  readonly mimeType: string;
  readonly deliveryMode: ExportDeliveryMode;
  readonly blob?: Blob;
  readonly bytes?: Uint8Array;
  readonly protected: false;
  readonly queuedTransactionId?: string;
  readonly message: string;
}

// ============================================================================
// COSTANTI DI CONFIGURAZIONE, MIME TYPE E MATRICE TIER
// ============================================================================

/** Endpoint Cloud Run Engine 5 per la generazione dossier DOCX e PPTX */
export const CLOUD_EXPORT_ENDPOINT = '/api/v1/club/analysis/export-dossier';

/** Codice errore canonico per formato non consentito dal piano di abbonamento */
export const EXPORT_TIER_DENIED_CODE = 'EXPORT_TIER_DENIED';

/** Mappa immutabile dei MIME type ufficiali per ciascun formato supportato */
export const EXPORT_MIME_TYPES: Readonly<Record<ExportFormat, string>> = Object.freeze({
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
  csv: 'text/csv;charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  notes: 'text/plain;charset=utf-8',
});

/** Matrice di gating dei formati consentiti per ciascun Tier di abbonamento */
export const ALLOWED_EXPORT_FORMATS_BY_TIER: Readonly<Record<TierLevel, readonly ExportFormat[]>> =
  Object.freeze({
    tier1: Object.freeze<readonly ExportFormat[]>(['pdf']),
    tier2: Object.freeze<readonly ExportFormat[]>(['pdf', 'xlsx', 'csv', 'docx', 'notes']),
    tier3: Object.freeze<readonly ExportFormat[]>(['pdf', 'xlsx', 'csv', 'docx', 'pptx', 'notes']),
  });

/** Stringa vuota di ripiego per celle assenti o non valide */
export const CELL_EMPTY_FALLBACK = '';

/** Segnaposto testuale per valori mancanti in tabelle e riepiloghi */
export const TABLE_EMPTY_PLACEHOLDER = '-';

/** Mappa immutabile delle estensioni file canoniche per ciascun formato esportato */
const EXPORT_FILE_EXTENSIONS: Readonly<Record<ExportFormat, string>> = Object.freeze({
  xlsx: '.xlsx',
  pdf: '.pdf',
  csv: '.csv',
  docx: '.docx',
  pptx: '.pptx',
  notes: '.txt',
});

const DEFAULT_EXPORT_FILENAME_BASE = 't7_export';
const FILENAME_INVALID_CHARS_REGEX = /[\\/:*?"<>|]+/g;
const FILENAME_WHITESPACE_REGEX = /\s+/g;

// ============================================================================
// ERRORE TIPIZZATO TIER GATING
// ============================================================================

/**
 * Errore esplicito sollevato quando un formato di esportazione non e consentito dal Tier corrente.
 */
export class ExportTierDeniedError extends Error {
  public readonly code = EXPORT_TIER_DENIED_CODE;
  public readonly tier: TierLevel;
  public readonly format: ExportFormat;

  /**
   * Inizializza l'errore di negazione formato per Tier non abilitato.
   *
   * @param tier - Livello di abbonamento dell'utente
   * @param format - Formato richiesto ma non autorizzato
   * @param message - Messaggio descrittivo in italiano
   */
  constructor(tier: TierLevel, format: ExportFormat, message: string) {
    super(message);
    this.name = 'ExportTierDeniedError';
    this.tier = tier;
    this.format = format;
  }
}

// ============================================================================
// HELPER DI GATING, NOMI FILE E NORMALIZZAZIONE TABELLARE
// ============================================================================

/** Etichette leggibili dei piani di abbonamento per i messaggi mostrati all'utente */
const TIER_HUMAN_LABELS: Readonly<Record<TierLevel, string>> = Object.freeze({
  tier1: 'Base',
  tier2: 'Pro',
  tier3: 'Club',
});

/**
 * Verifica che il formato richiesto sia consentito per il Tier di abbonamento corrente.
 * Solleva ExportTierDeniedError con codice EXPORT_TIER_DENIED in caso di violazione.
 *
 * @param tier - Livello abbonamento corrente (tier1 | tier2 | tier3)
 * @param format - Formato richiesto (xlsx | pdf | csv | docx | pptx | notes)
 */
export function assertExportFormatAllowed(tier: TierLevel, format: ExportFormat): void {
  const allowedFormats = ALLOWED_EXPORT_FORMATS_BY_TIER[tier];
  if (allowedFormats.includes(format)) {
    return;
  }

  const currentPlanLabel = TIER_HUMAN_LABELS[tier];
  const requiredPlanLabel = format === 'pptx' ? 'Piano Club' : 'Piano Pro o Piano Club';
  const formatUpper = format.toUpperCase();
  throw new ExportTierDeniedError(
    tier,
    format,
    `${EXPORT_TIER_DENIED_CODE}: Il Piano ${currentPlanLabel} non consente l'esportazione in formato ${formatUpper}. Funzionalità riservata a ${requiredPlanLabel}.`
  );
}

/**
 * Normalizza il nome file rimuovendo caratteri non validi e assicurando l'estensione del formato.
 *
 * @param rawFilename - Nome file richiesto dal chiamante
 * @param format - Formato esportato
 * @returns Nome file sicuro terminante con l'estensione canonica (es. .txt per notes)
 */
export function normalizeExportFilename(rawFilename: string, format: ExportFormat): string {
  const cleaned = rawFilename
    .trim()
    .replace(FILENAME_INVALID_CHARS_REGEX, '_')
    .replace(FILENAME_WHITESPACE_REGEX, '_');
  const baseName = cleaned.length > 0 ? cleaned : DEFAULT_EXPORT_FILENAME_BASE;
  const expectedExt = EXPORT_FILE_EXTENSIONS[format];
  if (baseName.toLowerCase().endsWith(expectedExt)) {
    return baseName;
  }
  return `${baseName}${expectedExt}`;
}

/**
 * Normalizza un valore di cella evitando NaN, null e undefined nell'output esportato.
 *
 * @param value - Valore grezzo della cella
 * @param fallback - Testo di ripiego se assente o non numerico
 * @returns Stringa sicura e leggibile
 */
export function formatSafeCellText(value: unknown, fallback: string = CELL_EMPTY_FALLBACK): string {
  if (value === null || value === undefined) {
    return fallback;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return fallback;
    }
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'SI' : 'NO';
  }
  const text = String(value);
  return text.length > 0 ? text : fallback;
}

/**
 * Normalizza un valore di cella preservando i numeri finiti reali per l'esportazione Excel
 * e convertendo i valori mancanti o non validi in stringa sicura.
 *
 * @param value - Valore grezzo della cella
 * @param fallback - Testo di ripiego se assente o non numerico
 * @returns Numero finito oppure stringa sicura
 */
export function normalizeTabularCellValue(
  value: unknown,
  fallback: string = CELL_EMPTY_FALLBACK
): ExportCellValue {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  return formatSafeCellText(value, fallback);
}

/**
 * Converte un buffer generico (ArrayBuffer o ArrayBufferView) in Uint8Array<ArrayBuffer>
 * compatibile in modo stretto con il costruttore Blob di TypeScript 5+.
 *
 * @param raw - Buffer sorgente
 * @returns Copia tipizzata Uint8Array<ArrayBuffer>
 */
export function toStrictUint8Array(raw: ArrayBuffer | ArrayBufferView): Uint8Array<ArrayBuffer> {
  const source =
    raw instanceof ArrayBuffer
      ? new Uint8Array(raw)
      : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const targetBuffer = new ArrayBuffer(source.byteLength);
  const copy = new Uint8Array(targetBuffer);
  copy.set(source);
  return copy;
}

/**
 * Estrae intestazioni e righe normalizzate dalla richiesta o, in assenza di righe esplicite,
 * dal WorkoutProgram allegato.
 *
 * @param request - Richiesta di esportazione
 * @returns Struttura tabellare normalizzata
 */
export function resolveTabularData(request: UnifiedExportRequest): NormalizedTabularData {
  if ((request.headers && request.headers.length > 0) || (request.rows && request.rows.length > 0)) {
    return {
      headers: (request.headers ?? []).map((h) => formatSafeCellText(h, TABLE_EMPTY_PLACEHOLDER)),
      rows: (request.rows ?? []).map((row) =>
        row.map((cell) => normalizeTabularCellValue(cell, CELL_EMPTY_FALLBACK))
      ),
    };
  }

  if (request.program) {
    return extractTabularDataFromProgram(request.program);
  }

  return { headers: [], rows: [] };
}

/**
 * Converte un WorkoutProgram in vista tabellare flat riutilizzabile da PDF, CSV e XLSX,
 * includendo la colonna `'Carico (kg)'` da `ex.loadKg` e valori numerici reali.
 *
 * @param program - Programma di allenamento strutturato
 * @returns Intestazioni e righe esercizi
 */
export function extractTabularDataFromProgram(program: WorkoutProgram): NormalizedTabularData {
  const headers: string[] = [
    'Fase',
    'Giorno',
    'Blocco',
    'Esercizio',
    'Serie',
    'Ripetizioni',
    'Carico (kg)',
    'Carico (% 1RM)',
    'RPE',
    'Recupero (s)',
    'Note',
  ];

  const rows: ExportCellValue[][] = [];
  for (const phase of program.phases) {
    for (const session of phase.sessions) {
      for (const item of session.warmup) {
        rows.push([
          `Fase ${phase.phaseIndex}`,
          formatSafeCellText(session.dayName, TABLE_EMPTY_PLACEHOLDER),
          'Riscaldamento',
          formatSafeCellText(item.name, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(item.sets, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(item.reps, TABLE_EMPTY_PLACEHOLDER),
          typeof item.loadKg === 'number' && Number.isFinite(item.loadKg) && item.loadKg > 0
            ? item.loadKg
            : TABLE_EMPTY_PLACEHOLDER,
          TABLE_EMPTY_PLACEHOLDER,
          normalizeTabularCellValue(item.rpe, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(item.restSec, TABLE_EMPTY_PLACEHOLDER),
          formatSafeCellText(item.notes, CELL_EMPTY_FALLBACK),
        ]);
      }

      for (const ex of session.exercises) {
        rows.push([
          `Fase ${phase.phaseIndex}`,
          formatSafeCellText(session.dayName, TABLE_EMPTY_PLACEHOLDER),
          formatSafeCellText(ex.category, 'Principale'),
          formatSafeCellText(ex.name, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(ex.sets, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(ex.reps, TABLE_EMPTY_PLACEHOLDER),
          typeof ex.loadKg === 'number' && Number.isFinite(ex.loadKg) && ex.loadKg > 0
            ? ex.loadKg
            : TABLE_EMPTY_PLACEHOLDER,
          ex.loadPct1RM !== undefined && Number.isFinite(ex.loadPct1RM)
            ? `${ex.loadPct1RM}%`
            : TABLE_EMPTY_PLACEHOLDER,
          normalizeTabularCellValue(ex.rpe, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(ex.restSec, TABLE_EMPTY_PLACEHOLDER),
          formatSafeCellText(ex.notes, CELL_EMPTY_FALLBACK),
        ]);
      }

      for (const item of session.cooldown) {
        rows.push([
          `Fase ${phase.phaseIndex}`,
          formatSafeCellText(session.dayName, TABLE_EMPTY_PLACEHOLDER),
          'Defaticamento',
          formatSafeCellText(item.name, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(item.sets, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(item.reps, TABLE_EMPTY_PLACEHOLDER),
          typeof item.loadKg === 'number' && Number.isFinite(item.loadKg) && item.loadKg > 0
            ? item.loadKg
            : TABLE_EMPTY_PLACEHOLDER,
          TABLE_EMPTY_PLACEHOLDER,
          normalizeTabularCellValue(item.rpe, TABLE_EMPTY_PLACEHOLDER),
          normalizeTabularCellValue(item.restSec, TABLE_EMPTY_PLACEHOLDER),
          formatSafeCellText(item.notes, CELL_EMPTY_FALLBACK),
        ]);
      }
    }
  }

  return { headers, rows };
}
