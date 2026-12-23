/**
 * src/services/export/UnifiedExportService.ts
 * Servizio unificato cross-modulo per l'esportazione documentale (XLSX, PDF, CSV, DOCX, PPTX).
 *
 * Responsabilita:
 * - Enforcement rigoroso del Tier Gating (Tier 1: PDF statico; Tier 2: +XLSX/CSV/DOCX; Tier 3: +PPTX).
 * - Esportazione Excel (.xlsx) sbloccata (protected: false, zero password, Regola 05) via ExcelJS.
 * - Generazione binaria PDF 1.4 statica pura TypeScript (iOS Safari PWA safe, zero window.open/document.write).
 * - Generazione CSV UTF-8 con BOM e neutralizzazione formula-injection (=, +, -, @, \t, \r).
 * - Instradamento Cloud Run Engine 5 per DOCX/PPTX con fallback automatico su SyncQueueService offline.
 *
 * Conforme a:
 * - ADR-01: Isolamento Thin-Client / API Gateway.
 * - ADR-02: Propagazione di X-Silo-Partition e X-Club-Tenant-ID.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 05: Fogli Excel sempre completamente modificabili (protected: false).
 */

import type { WorkoutProgram } from '../../types/program';
import {
  SILO2_CLUB_BUNKER,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import { readApiEnvironment } from '../api/api-client';
import { getApiAuthCallbacks } from '../api/auth-context-registry';
import {
  AUTH_SCHEME_BEARER,
  DEFAULT_API_TIMEOUT_MS,
  HEADER_ACCEPT,
  HEADER_AUTHORIZATION,
  HEADER_CLUB_TENANT_ID,
  HEADER_CONTENT_TYPE,
  HEADER_IDEMPOTENCY_KEY,
  HEADER_SILO_PARTITION,
  HTTP_METHOD_POST,
  MIME_APPLICATION_JSON,
  type AuthTokenProvider,
  type ClubTenantIdProvider,
  type FetchLike,
  type UnauthorizedRefreshHandler,
} from '../api/http-engine-adapter';
import { syncQueueService, type SyncQueueService } from '../storage/sync-queue';

// ============================================================================
// TIPI PUBBLICI DI ESPORTAZIONE UNIFICATA
// ============================================================================

/** Formati di esportazione supportati dalla piattaforma T7 */
export type ExportFormat = 'xlsx' | 'pdf' | 'csv' | 'docx' | 'pptx' | 'notes';

/** Modalita di consegna dell'artefatto esportato */
export type ExportDeliveryMode = 'LOCAL_BLOB' | 'CLOUD_ENGINE_5' | 'QUEUED_OFFLINE';

/** Valore scalare ammesso nelle celle tabellari esportate */
export type ExportCellValue = string | number | boolean | null | undefined;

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

/** Opzioni di inizializzazione per UnifiedExportService */
export interface UnifiedExportServiceOptions {
  readonly syncQueue?: SyncQueueService;
  readonly apiBaseUrl?: string;
  readonly useCloudBackend?: boolean;
  readonly getAuthToken?: AuthTokenProvider;
  readonly getClubTenantId?: ClubTenantIdProvider;
  readonly onUnauthorized?: UnauthorizedRefreshHandler;
  readonly fetchFn?: FetchLike;
  readonly timeoutMs?: number;
  readonly isOnlineFn?: () => boolean;
}

// ============================================================================
// COSTANTI DI CONFIGURAZIONE, MIME TYPE, TIER MATRIX E LAYOUT PDF/EXCEL
// ============================================================================

/** Endpoint Cloud Run Engine 5 per la generazione dossier DOCX e PPTX */
export const CLOUD_EXPORT_ENDPOINT = '/api/v1/club/analysis/export-dossier';

/** Codice errore canonico per formato non consentito dal piano di abbonamento */
export const EXPORT_TIER_DENIED_CODE = 'EXPORT_TIER_DENIED';

/** Byte Order Mark UTF-8 per compatibilita Excel su Windows/macOS */
export const UTF8_BOM = '\uFEFF';

/** Prefissi potenzialmente eseguibili come formule nei fogli di calcolo */
export const CSV_FORMULA_TRIGGER_PREFIXES: readonly string[] = Object.freeze([
  '=',
  '+',
  '-',
  '@',
  '\t',
  '\r',
]);

/** Mappa immutabile dei MIME type ufficiali per ciascun formato supportato */
export const EXPORT_MIME_TYPES: Readonly<Record<ExportFormat, string>> = Object.freeze({
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
  csv: 'text/csv;charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  notes: 'text/plain;charset=utf-8',
});

/** Mappa immutabile delle estensioni file canoniche per ciascun formato esportato */
const EXPORT_FILE_EXTENSIONS: Readonly<Record<ExportFormat, string>> = Object.freeze({
  xlsx: '.xlsx',
  pdf: '.pdf',
  csv: '.csv',
  docx: '.docx',
  pptx: '.pptx',
  notes: '.txt',
});

/** Matrice di gating dei formati consentiti per ciascun Tier di abbonamento */
export const ALLOWED_EXPORT_FORMATS_BY_TIER: Readonly<Record<TierLevel, readonly ExportFormat[]>> =
  Object.freeze({
    tier1: Object.freeze<readonly ExportFormat[]>(['pdf']),
    tier2: Object.freeze<readonly ExportFormat[]>(['pdf', 'xlsx', 'csv', 'docx', 'notes']),
    tier3: Object.freeze<readonly ExportFormat[]>(['pdf', 'xlsx', 'csv', 'docx', 'pptx', 'notes']),
  });

const CSV_FORMULA_ESCAPE_PREFIX = "'";
const CSV_LINE_ENDING = '\r\n';
const CELL_EMPTY_FALLBACK = '';
const TABLE_EMPTY_PLACEHOLDER = '-';

const PDF_HEADER_LINE = '%PDF-1.4\n';
const PDF_PAGE_WIDTH_PT = 595;
const PDF_PAGE_HEIGHT_PT = 842;
const PDF_MARGIN_LEFT_PT = 48;
const PDF_MARGIN_TOP_PT = 794;
const PDF_FOOTER_Y_PT = 24;
const PDF_TITLE_FONT_SIZE = 16;
const PDF_SUBTITLE_FONT_SIZE = 10;
const PDF_BODY_FONT_SIZE = 9;
const PDF_TITLE_LINE_HEIGHT_PT = 22;
const PDF_SUBTITLE_LINE_HEIGHT_PT = 15;
const PDF_BODY_LINE_HEIGHT_PT = 13;
const PDF_MAX_LINES_PER_PAGE = 48;
const PDF_MAX_CHARS_PER_LINE = 90;
const PDF_XREF_OFFSET_WIDTH = 10;
const PDF_BASE_OBJECT_COUNT = 4;
const ASCII_PRINTABLE_MIN = 32;
const ASCII_PRINTABLE_MAX = 126;
const LATIN1_EXTENDED_MIN = 160;
const LATIN1_EXTENDED_MAX = 255;

const EXCEL_MIN_COL_WIDTH = 14;
const EXCEL_MAX_COL_WIDTH = 44;
const EXCEL_COL_PADDING = 4;
const EXCEL_TITLE_ROW_HEIGHT = 30;
const EXCEL_SUBTITLE_ROW_HEIGHT = 20;
const EXCEL_HEADER_ROW_HEIGHT = 22;
const EXCEL_DATA_ROW_HEIGHT = 20;
const EXCEL_DEFAULT_SHEET_NAME = 'Esportazione T7';
const EXCEL_MAX_SHEET_NAME_LENGTH = 31;
const EXCEL_NUMFMT_KG = '0.0 "kg"';
const EXCEL_NUMFMT_INT = '0';
const EXCEL_NUMFMT_DEC = '0.0';
const EXCEL_NUMFMT_SEC = '0 "s"';

const HTTP_SUCCESS_STATUS_MIN = 200;
const HTTP_SUCCESS_STATUS_MAX = 299;
const HTTP_STATUS_UNAUTHORIZED = 401;
const BLOB_REVOKE_DELAY_MS = 1000;
const DEFAULT_OFFLINE_USER_ID = 'offline_export_user';
const DEFAULT_OFFLINE_CLUB_ID = 'offline_club_pending';
const DEFAULT_EXPORT_FILENAME_BASE = 't7_export';
const TYPEOF_UNDEFINED = 'undefined';
const TYPEOF_FUNCTION = 'function';
const UUID_FALLBACK_TEMPLATE = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
const UUID_HEX_RADIX = 16;

/** Linea tipizzata da renderizzare all'interno del documento PDF 1.4 */
interface PdfTextLine {
  readonly text: string;
  readonly font: 'F1' | 'F2';
  readonly fontSize: number;
  readonly lineHeight: number;
}

/** Dati tabellari normalizzati estratti dalla richiesta o dal WorkoutProgram */
interface NormalizedTabularData {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly ExportCellValue[])[];
}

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
// HELPER PURI DI SICUREZZA, FORMATTAZIONE E GENERAZIONE BINARIA
// ============================================================================

/**
 * Verifica che il formato richiesto sia consentito per il Tier di abbonamento corrente.
 * Solleva ExportTierDeniedError con codice EXPORT_TIER_DENIED in caso di violazione.
 *
 * @param tier - Livello abbonamento corrente (tier1 | tier2 | tier3)
 * @param format - Formato richiesto (xlsx | pdf | csv | docx | pptx)
 */
export function assertExportFormatAllowed(tier: TierLevel, format: ExportFormat): void {
  const allowedFormats = ALLOWED_EXPORT_FORMATS_BY_TIER[tier];
  if (allowedFormats.includes(format)) {
    return;
  }

  const requiredTierLabel = format === 'pptx' ? 'Tier 3 Elite' : 'Tier 2 Pro o Tier 3 Elite';
  const formatUpper = format.toUpperCase();
  throw new ExportTierDeniedError(
    tier,
    format,
    `${EXPORT_TIER_DENIED_CODE}: Il piano ${tier.toUpperCase()} non consente l'esportazione in formato ${formatUpper}. Funzionalita riservata a ${requiredTierLabel}.`
  );
}

/**
 * Normalizza un valore di cella evitando NaN, null e undefined nell'output esportato.
 *
 * @param value - Valore grezzo della cella
 * @param fallback - Testo di ripiego se assente o non numerico
 * @returns Stringa sicura e leggibile
 */
function formatSafeCellText(value: unknown, fallback: string = CELL_EMPTY_FALLBACK): string {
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
 * Sanitizza una singola cella CSV secondo RFC 4180 e neutralizza la CSV Formula Injection
 * anteponendo un apostrofo singolo ai valori che iniziano con '=', '+', '-', '@', '\t' o '\r'.
 *
 * @param value - Valore grezzo della cella
 * @returns Cella CSV sicura e correttamente quotata
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = formatSafeCellText(value, CELL_EMPTY_FALLBACK);
  if (raw.length === 0) {
    return CELL_EMPTY_FALLBACK;
  }

  // Neutralizzazione CSV formula-injection prima della quotatura RFC 4180
  const startsWithFormulaTrigger = CSV_FORMULA_TRIGGER_PREFIXES.some((prefix) =>
    raw.startsWith(prefix)
  );
  const neutralized = startsWithFormulaTrigger ? `${CSV_FORMULA_ESCAPE_PREFIX}${raw}` : raw;

  const needsQuoting =
    neutralized.includes(',') ||
    neutralized.includes('"') ||
    neutralized.includes('\n') ||
    neutralized.includes('\r');

  if (needsQuoting) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Costruisce il contenuto completo di un file CSV con UTF-8 BOM, intestazioni SI
 * e neutralizzazione formula-injection su ogni cella.
 *
 * @param headers - Intestazioni delle colonne
 * @param rows - Righe tabellari da serializzare
 * @returns Stringa CSV completa con prefisso UTF-8 BOM
 */
export function buildCsvContent(
  headers: readonly string[],
  rows: readonly (readonly ExportCellValue[])[]
): string {
  const lines: string[] = [];

  if (headers.length > 0) {
    lines.push(headers.map((header) => sanitizeCsvCell(header)).join(','));
  }

  for (const row of rows) {
    lines.push(row.map((cell) => sanitizeCsvCell(cell)).join(','));
  }

  return `${UTF8_BOM}${lines.join(CSV_LINE_ENDING)}`;
}

/**
 * Converte una stringa arbitraria in testo compatibile WinAnsi/Latin-1 per PDF Type1
 * eseguendo l'escape rigoroso di backslash e parentesi tonde.
 *
 * @param input - Testo sorgente
 * @returns Stringa sicura per operatore PDF Tj
 */
function escapePdfWinAnsiText(input: string): string {
  const normalizedUnicode = input
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u20AC/g, 'EUR');

  let sanitized = '';
  for (let i = 0; i < normalizedUnicode.length; i++) {
    const code = normalizedUnicode.charCodeAt(i);
    if (
      (code >= ASCII_PRINTABLE_MIN && code <= ASCII_PRINTABLE_MAX) ||
      (code >= LATIN1_EXTENDED_MIN && code <= LATIN1_EXTENDED_MAX)
    ) {
      sanitized += normalizedUnicode.charAt(i);
    } else if (code === 9 || code === 10 || code === 13) {
      sanitized += ' ';
    }
  }

  return sanitized
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Suddivide una stringa lunga in piu righe rispettando il limite di caratteri per pagina A4.
 *
 * @param text - Testo da spezzare
 * @param maxChars - Numero massimo di caratteri per riga
 * @returns Elenco di righe troncate/wrappate
 */
function wrapTextForPdf(text: string, maxChars: number): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) {
    return [cleaned];
  }

  const lines: string[] = [];
  let remaining = cleaned;
  while (remaining.length > maxChars) {
    let breakIdx = remaining.lastIndexOf(' ', maxChars);
    if (breakIdx <= 0) {
      breakIdx = maxChars;
    }
    lines.push(remaining.slice(0, breakIdx).trim());
    remaining = remaining.slice(breakIdx).trim();
  }
  if (remaining.length > 0) {
    lines.push(remaining);
  }
  return lines;
}

/**
 * Codifica una stringa single-byte Latin-1 in Uint8Array con buffer ArrayBuffer dedicato.
 * Garantisce corrispondenza 1:1 tra lunghezza stringa e offset byte nella tabella xref PDF.
 *
 * @param latin1Text - Stringa PDF gia sanitizzata in byte 0..255
 * @returns Uint8Array pronto per Blob o download binario
 */
function encodeLatin1ToUint8Array(latin1Text: string): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(latin1Text.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < latin1Text.length; i++) {
    bytes[i] = latin1Text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Genera un documento binario PDF 1.4 valido (%PDF-1.4 ... %%EOF) in TypeScript puro,
 * senza alcuna dipendenza esterna e senza window.open/document.write (100% compatibile iOS Safari PWA).
 *
 * @param title - Titolo principale del documento
 * @param subtitle - Sottotitolo opzionale
 * @param headers - Intestazioni opzionali della tabella dati
 * @param rows - Righe opzionali della tabella dati
 * @returns Byte binari validi del file PDF 1.4
 */
export function buildStaticPdfBytes(
  title: string,
  subtitle?: string,
  headers?: readonly string[],
  rows?: readonly (readonly ExportCellValue[])[]
): Uint8Array<ArrayBuffer> {
  const allLines: PdfTextLine[] = [];
  const safeTitle = formatSafeCellText(title, 'Report T7 Workout Platform');

  for (const wrapped of wrapTextForPdf(safeTitle, PDF_MAX_CHARS_PER_LINE - 20)) {
    allLines.push({
      text: wrapped,
      font: 'F2',
      fontSize: PDF_TITLE_FONT_SIZE,
      lineHeight: PDF_TITLE_LINE_HEIGHT_PT,
    });
  }

  if (subtitle && subtitle.trim().length > 0) {
    for (const wrapped of wrapTextForPdf(subtitle, PDF_MAX_CHARS_PER_LINE)) {
      allLines.push({
        text: wrapped,
        font: 'F1',
        fontSize: PDF_SUBTITLE_FONT_SIZE,
        lineHeight: PDF_SUBTITLE_LINE_HEIGHT_PT,
      });
    }
  }

  const generatedDate = new Date().toISOString().slice(0, 10);
  allLines.push({
    text: `T7 Workout Platform | Documento PDF statico (${generatedDate})`,
    font: 'F1',
    fontSize: PDF_BODY_FONT_SIZE,
    lineHeight: PDF_BODY_LINE_HEIGHT_PT,
  });
  allLines.push({
    text: '-'.repeat(PDF_MAX_CHARS_PER_LINE),
    font: 'F1',
    fontSize: PDF_BODY_FONT_SIZE,
    lineHeight: PDF_BODY_LINE_HEIGHT_PT,
  });

  if (headers && headers.length > 0) {
    const headerRowText = headers
      .map((header) => formatSafeCellText(header, TABLE_EMPTY_PLACEHOLDER))
      .join(' | ');
    for (const wrapped of wrapTextForPdf(headerRowText, PDF_MAX_CHARS_PER_LINE)) {
      allLines.push({
        text: wrapped,
        font: 'F2',
        fontSize: PDF_BODY_FONT_SIZE,
        lineHeight: PDF_BODY_LINE_HEIGHT_PT,
      });
    }
    allLines.push({
      text: '-'.repeat(PDF_MAX_CHARS_PER_LINE),
      font: 'F1',
      fontSize: PDF_BODY_FONT_SIZE,
      lineHeight: PDF_BODY_LINE_HEIGHT_PT,
    });
  }

  if (rows && rows.length > 0) {
    for (const row of rows) {
      const rowText = row
        .map((cell) => formatSafeCellText(cell, TABLE_EMPTY_PLACEHOLDER))
        .join(' | ');
      for (const wrapped of wrapTextForPdf(rowText, PDF_MAX_CHARS_PER_LINE)) {
        allLines.push({
          text: wrapped,
          font: 'F1',
          fontSize: PDF_BODY_FONT_SIZE,
          lineHeight: PDF_BODY_LINE_HEIGHT_PT,
        });
      }
    }
  } else if (!headers || headers.length === 0) {
    allLines.push({
      text: 'Nessun dato tabellare aggiuntivo presente in questo report.',
      font: 'F1',
      fontSize: PDF_BODY_FONT_SIZE,
      lineHeight: PDF_BODY_LINE_HEIGHT_PT,
    });
  }

  // Suddivisione in pagine A4
  const pages: PdfTextLine[][] = [];
  for (let i = 0; i < allLines.length; i += PDF_MAX_LINES_PER_PAGE) {
    pages.push(allLines.slice(i, i + PDF_MAX_LINES_PER_PAGE));
  }
  if (pages.length === 0) {
    pages.push([]);
  }

  const pageObjIds: number[] = [];
  const pdfObjects: string[] = [];

  // Placeholder per Catalog (1), Pages (2), Font regolare (3), Font grassetto (4)
  pdfObjects.push('<< /Type /Catalog /Pages 2 0 R >>');
  pdfObjects.push('');
  pdfObjects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  pdfObjects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const totalPages = pages.length;
  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const pageObjId = PDF_BASE_OBJECT_COUNT + 1 + pageIdx * 2;
    const contentObjId = pageObjId + 1;
    pageObjIds.push(pageObjId);

    const streamCommands: string[] = [];
    let currentY = PDF_MARGIN_TOP_PT;

    for (const line of pages[pageIdx]) {
      const escaped = escapePdfWinAnsiText(line.text);
      streamCommands.push(
        `BT /${line.font} ${line.fontSize} Tf 1 0 0 1 ${PDF_MARGIN_LEFT_PT} ${currentY} Tm (${escaped}) Tj ET`
      );
      currentY -= line.lineHeight;
    }

    const footerText = escapePdfWinAnsiText(`Pagina ${pageIdx + 1} di ${totalPages}`);
    streamCommands.push(
      `BT /F1 ${PDF_BODY_FONT_SIZE} Tf 1 0 0 1 ${PDF_MARGIN_LEFT_PT} ${PDF_FOOTER_Y_PT} Tm (${footerText}) Tj ET`
    );

    const contentStream = streamCommands.join('\n');
    const pageObject =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH_PT} ${PDF_PAGE_HEIGHT_PT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>`;
    const contentObject = `<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream`;

    pdfObjects.push(pageObject);
    pdfObjects.push(contentObject);
  }

  const kidsRefs = pageObjIds.map((id) => `${id} 0 R`).join(' ');
  pdfObjects[1] = `<< /Type /Pages /Kids [${kidsRefs}] /Count ${totalPages} >>`;

  // Assemblaggio finale con tabella xref e offset byte esatti
  let pdfString = PDF_HEADER_LINE;
  const offsets: number[] = [];

  for (let i = 0; i < pdfObjects.length; i++) {
    offsets.push(pdfString.length);
    pdfString += `${i + 1} 0 obj\n${pdfObjects[i]}\nendobj\n`;
  }

  const xrefOffset = pdfString.length;
  pdfString += `xref\n0 ${pdfObjects.length + 1}\n`;
  pdfString += '0000000000 65535 f \n';
  for (const offset of offsets) {
    pdfString += `${String(offset).padStart(PDF_XREF_OFFSET_WIDTH, '0')} 00000 n \n`;
  }

  pdfString += `trailer\n<< /Size ${pdfObjects.length + 1} /Root 1 0 R >>\n`;
  pdfString += `startxref\n${xrefOffset}\n%%EOF\n`;

  return encodeLatin1ToUint8Array(pdfString);
}

/**
 * Avvia il download di un Blob nel browser senza aprire nuove finestre (compatibile iOS Safari PWA).
 * Restituisce false in ambienti privi di DOM (es. test unitari Node/TSX).
 *
 * @param blob - Contenuto binario da scaricare
 * @param filename - Nome file suggerito per il salvataggio
 * @returns true se il trigger DOM e stato eseguito, false altrimenti
 */
export function triggerBlobDownload(blob: Blob, filename: string): boolean {
  if (
    typeof document === TYPEOF_UNDEFINED ||
    typeof URL === TYPEOF_UNDEFINED ||
    typeof URL.createObjectURL !== TYPEOF_FUNCTION
  ) {
    return false;
  }

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';

  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Rilascio differito per garantire il completamento del download su iOS Safari PWA
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, BLOB_REVOKE_DELAY_MS);

  return true;
}

// ============================================================================
// HELPER INTERNI DI SUPPORTO (NORMALIZZAZIONE, EXCEL UNLOCKED, CLOUD FETCH)
// ============================================================================

const NOTES_SECTION_DIVIDER = '========================================================================';
const NOTES_SUBSECTION_DIVIDER = '------------------------------------------------------------------------';

/**
 * Formatta un singolo esercizio in una riga testuale leggibile per esportazione Apple Notes / TXT UTF-8.
 *
 * @param ex - Esercizio formattato della seduta
 * @param index - Indice progressivo 1-based
 * @returns Riga testuale strutturata senza valori undefined/NaN
 */
function formatExerciseLineForNotes(
  ex: WorkoutProgram['phases'][number]['sessions'][number]['exercises'][number],
  index: number
): string {
  const safeName = formatSafeCellText(ex.name, TABLE_EMPTY_PLACEHOLDER);
  const safeSets = formatSafeCellText(ex.sets, TABLE_EMPTY_PLACEHOLDER);
  const safeReps = formatSafeCellText(ex.reps, TABLE_EMPTY_PLACEHOLDER);
  const loadSegments: string[] = [];

  if (typeof ex.loadKg === 'number' && Number.isFinite(ex.loadKg) && ex.loadKg > 0) {
    loadSegments.push(`${ex.loadKg} kg`);
  }
  if (typeof ex.loadPct1RM === 'number' && Number.isFinite(ex.loadPct1RM) && ex.loadPct1RM > 0) {
    loadSegments.push(`${ex.loadPct1RM}% 1RM`);
  }
  const loadText = loadSegments.length > 0 ? loadSegments.join(' / ') : 'Carico autoregolato';
  const rpeText =
    typeof ex.rpe === 'number' && Number.isFinite(ex.rpe) ? `RPE ${ex.rpe}` : 'RPE n.d.';
  const restText =
    typeof ex.restSec === 'number' && Number.isFinite(ex.restSec)
      ? `Rec ${ex.restSec}s`
      : 'Rec n.d.';
  const tempoText = formatSafeCellText(ex.tempo, TABLE_EMPTY_PLACEHOLDER);
  const notesText = formatSafeCellText(ex.notes, '');

  const baseLine = `    ${index}. ${safeName} | ${safeSets} x ${safeReps} | ${loadText} | ${rpeText} | ${restText} | Tempo ${tempoText}`;
  return notesText.length > 0 ? `${baseLine}\n       Note: ${notesText}` : baseLine;
}

/**
 * Genera testo UTF-8 pulito e strutturato per esportazione in formato Notes (.txt),
 * includendo fasi, settimane, segnalazione scarico -40%, esercizi (serie/reps/kg/RPE) e note cliniche.
 *
 * @param title - Titolo principale del documento
 * @param subtitle - Sottotitolo opzionale
 * @param headers - Intestazioni tabellari opzionali
 * @param rows - Righe tabellari opzionali
 * @param program - Programma periodizzato strutturato opzionale
 * @returns Testo UTF-8 pronto per salvataggio su file .txt / Apple Notes
 */
export function buildNotesContent(
  title: string,
  subtitle?: string,
  headers?: readonly string[],
  rows?: readonly (readonly ExportCellValue[])[],
  program?: WorkoutProgram
): string {
  const lines: string[] = [];
  const safeTitle = formatSafeCellText(title, 'Report T7 Workout Platform');
  const generatedDate = new Date().toISOString().slice(0, 10);

  lines.push(NOTES_SECTION_DIVIDER);
  lines.push(safeTitle);
  if (subtitle && subtitle.trim().length > 0) {
    lines.push(subtitle.trim());
  }
  lines.push(`T7 Workout Platform | Export Notes UTF-8 (${generatedDate})`);
  lines.push(NOTES_SECTION_DIVIDER);
  lines.push('');

  if (program) {
    const safeAthlete = formatSafeCellText(program.athleteName, 'Atleta T7');
    const safeSport = formatSafeCellText(program.sport, 'Preparazione Atletica');
    const safeGoal = formatSafeCellText(program.goal, 'Forza');
    const safeWeeks = formatSafeCellText(program.durationWeeks, TABLE_EMPTY_PLACEHOLDER);
    const safeDays = formatSafeCellText(program.daysPerWeek, TABLE_EMPTY_PLACEHOLDER);
    const safeMethod = formatSafeCellText(program.periodizationMethod, 'DUP');

    lines.push(`Atleta: ${safeAthlete}`);
    lines.push(`Sport: ${safeSport} | Obiettivo: ${safeGoal}`);
    lines.push(`Durata Macrociclo: ${safeWeeks} settimane | Frequenza: ${safeDays} sedute/settimana | Modello: ${safeMethod}`);
    lines.push(
      `Profilo Rischio Clinico: ${program.riskProfile.level.toUpperCase()} (Score: ${program.riskProfile.score}, Patologie attive: ${program.riskProfile.activePathologyCount})`
    );

    if (program.riskProfile.notes.length > 0) {
      lines.push('');
      lines.push('NOTE CLINICHE E ANAMNESTICHE:');
      for (const note of program.riskProfile.notes) {
        const cleanNote = formatSafeCellText(note, '');
        if (cleanNote.length > 0) {
          lines.push(`  - ${cleanNote}`);
        }
      }
    }

    lines.push('');
    let weekStart = 1;
    for (const phase of program.phases) {
      const duration = Math.max(1, Math.round(phase.durationWeeks));
      const weekEnd = weekStart + duration - 1;
      const weekRangeLabel = duration === 1 ? `Settimana ${weekStart}` : `Settimane ${weekStart}-${weekEnd}`;
      const lowerPhaseText = `${phase.name} ${phase.weeklyFocus}`.toLowerCase();
      const isDeload =
        lowerPhaseText.includes('scarico') ||
        lowerPhaseText.includes('tapering') ||
        lowerPhaseText.includes('deload') ||
        lowerPhaseText.includes('-40%');
      const deloadBadge = isDeload ? ' [SCARICO -40% VOLUME]' : '';

      lines.push(NOTES_SUBSECTION_DIVIDER);
      lines.push(`${phase.name} (${weekRangeLabel})${deloadBadge}`);
      lines.push(
        `Volume: ${phase.volumeTier} | Intensita: ${phase.intensityPctRange[0]}-${phase.intensityPctRange[1]}% 1RM | RPE Cap: ${phase.rpeCap}${
          typeof phase.kneeRomLimitDeg === 'number' ? ` | ROM Ginocchio Max: ${phase.kneeRomLimitDeg} deg` : ''
        }`
      );
      lines.push(`Focus Fase: ${formatSafeCellText(phase.weeklyFocus, TABLE_EMPTY_PLACEHOLDER)}`);

      for (const session of phase.sessions) {
        lines.push('');
        lines.push(`  ${session.dayName} — ${session.focus} (~${session.estimatedDurationMin} min)`);
        if (session.warmup.length > 0) {
          lines.push('    [Riscaldamento]');
          session.warmup.forEach((item, idx) => {
            lines.push(formatExerciseLineForNotes(item, idx + 1));
          });
        }
        if (session.exercises.length > 0) {
          lines.push('    [Lavoro Principale / Clinico]');
          session.exercises.forEach((ex, idx) => {
            lines.push(formatExerciseLineForNotes(ex, idx + 1));
          });
        } else {
          lines.push('    [Lavoro Principale] Nessun esercizio idoneo: richiesta supervisione clinica diretta.');
        }
        if (session.cooldown.length > 0) {
          lines.push('    [Defaticamento]');
          session.cooldown.forEach((item, idx) => {
            lines.push(formatExerciseLineForNotes(item, idx + 1));
          });
        }
      }

      lines.push('');
      weekStart = weekEnd + 1;
    }

    lines.push(NOTES_SUBSECTION_DIVIDER);
    lines.push('RAZIONALE SCIENTIFICO:');
    lines.push(`- Profilo: ${formatSafeCellText(program.rationale.athleteProfile, TABLE_EMPTY_PLACEHOLDER)}`);
    lines.push(`- Architettura: ${formatSafeCellText(program.rationale.periodizationArchitecture, TABLE_EMPTY_PLACEHOLDER)}`);
    lines.push(`- Biomeccanica: ${formatSafeCellText(program.rationale.biomechanicalPrescriptions, TABLE_EMPTY_PLACEHOLDER)}`);
    lines.push(`- Strategia VBT: ${formatSafeCellText(program.rationale.vbtStrategy, TABLE_EMPTY_PLACEHOLDER)}`);
    if (program.rationale.citations.length > 0) {
      lines.push('- Riferimenti Bibliografici:');
      for (const citation of program.rationale.citations) {
        lines.push(`  * ${citation}`);
      }
    }
  }

  if ((headers && headers.length > 0) || (rows && rows.length > 0)) {
    lines.push('');
    lines.push(NOTES_SUBSECTION_DIVIDER);
    lines.push('RIEPILOGO TABELLARE:');
    if (headers && headers.length > 0) {
      lines.push(headers.map((h) => formatSafeCellText(h, TABLE_EMPTY_PLACEHOLDER)).join(' | '));
    }
    if (rows && rows.length > 0) {
      for (const row of rows) {
        lines.push(row.map((cell) => formatSafeCellText(cell, TABLE_EMPTY_PLACEHOLDER)).join(' | '));
      }
    }
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Normalizza il nome file rimuovendo caratteri non validi e assicurando l'estensione del formato.
 *
 * @param rawFilename - Nome file richiesto dal chiamante
 * @param format - Formato esportato
 * @returns Nome file sicuro terminante con l'estensione canonica (es. .txt per notes)
 */
function normalizeExportFilename(rawFilename: string, format: ExportFormat): string {
  const cleaned = rawFilename
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_');
  const baseName = cleaned.length > 0 ? cleaned : DEFAULT_EXPORT_FILENAME_BASE;
  const expectedExt = EXPORT_FILE_EXTENSIONS[format];
  if (baseName.toLowerCase().endsWith(expectedExt)) {
    return baseName;
  }
  return `${baseName}${expectedExt}`;
}

/**
 * Converte un buffer generico (ArrayBuffer o ArrayBufferView) in Uint8Array<ArrayBuffer>
 * compatibile in modo stretto con il costruttore Blob di TypeScript 5+.
 *
 * @param raw - Buffer sorgente
 * @returns Copia tipizzata Uint8Array<ArrayBuffer>
 */
function toStrictUint8Array(raw: ArrayBuffer | ArrayBufferView): Uint8Array<ArrayBuffer> {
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
 * Normalizza un valore di cella preservando i numeri finiti reali per l'esportazione Excel
 * e convertendo i valori mancanti/non validi in stringa sicura.
 *
 * @param value - Valore grezzo della cella
 * @param fallback - Testo di ripiego se assente o non numerico
 * @returns Numero finito oppure stringa sicura
 */
function normalizeTabularCellValue(
  value: unknown,
  fallback: string = CELL_EMPTY_FALLBACK
): ExportCellValue {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  return formatSafeCellText(value, fallback);
}

/**
 * Estrae intestazioni e righe normalizzate dalla richiesta o, in assenza di righe esplicite,
 * dal WorkoutProgram allegato.
 *
 * @param request - Richiesta di esportazione
 * @returns Struttura tabellare normalizzata
 */
function resolveTabularData(request: UnifiedExportRequest): NormalizedTabularData {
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

/**
 * Genera i byte binari di un file Excel (.xlsx) completamente modificabile (protected: false,
 * zero password, zero blocco fogli o celle conforme alla Regola 05) mediante ExcelJS dinamico.
 *
 * @param request - Richiesta di esportazione
 * @returns Byte binari del workbook .xlsx
 */
async function buildUnlockedExcelBytes(
  request: UnifiedExportRequest
): Promise<Uint8Array<ArrayBuffer>> {
  const excelModule = await import('exceljs');
  const WorkbookCtor = excelModule.default?.Workbook ?? excelModule.Workbook;
  const workbook = new WorkbookCtor();
  workbook.creator = 'T7 Workout Platform';
  workbook.lastModifiedBy = 'T7 Workout Platform';
  workbook.created = new Date();

  const sheetTitle = formatSafeCellText(request.title, EXCEL_DEFAULT_SHEET_NAME)
    .replace(/[\\/?*[\]:]+/g, ' ')
    .trim()
    .slice(0, EXCEL_MAX_SHEET_NAME_LENGTH) || EXCEL_DEFAULT_SHEET_NAME;

  const worksheet = workbook.addWorksheet(sheetTitle, {
    views: [{ showGridLines: true }],
  });

  const tabular = resolveTabularData(request);
  const columnCount = Math.max(
    1,
    tabular.headers.length,
    ...tabular.rows.map((row) => row.length)
  );

  // Riga titolo
  const titleRow = worksheet.addRow([formatSafeCellText(request.title, EXCEL_DEFAULT_SHEET_NAME)]);
  titleRow.height = EXCEL_TITLE_ROW_HEIGHT;
  if (columnCount > 1) {
    worksheet.mergeCells(1, 1, 1, columnCount);
  }
  const titleCell = worksheet.getCell(1, 1);
  titleCell.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };

  if (request.subtitle && request.subtitle.trim().length > 0) {
    const subRow = worksheet.addRow([request.subtitle.trim()]);
    subRow.height = EXCEL_SUBTITLE_ROW_HEIGHT;
    if (columnCount > 1) {
      worksheet.mergeCells(subRow.number, 1, subRow.number, columnCount);
    }
    const subCell = worksheet.getCell(subRow.number, 1);
    subCell.font = { name: 'Segoe UI', size: 10, italic: true, color: { argb: 'FF334155' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left' };
  }

  // Intestazioni colonne
  if (tabular.headers.length > 0) {
    const headerRow = worksheet.addRow([...tabular.headers]);
    headerRow.height = EXCEL_HEADER_ROW_HEIGHT;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
      cell.protection = { locked: false };
    });
  }

  // Righe dati (esplicitamente sbloccate: Regola 05) con numFmt numerico reale
  for (let rowIdx = 0; rowIdx < tabular.rows.length; rowIdx++) {
    const dataRow = worksheet.addRow([...tabular.rows[rowIdx]]);
    dataRow.height = EXCEL_DATA_ROW_HEIGHT;
    const fillHex = rowIdx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
    dataRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Segoe UI', size: 10, color: { argb: 'FF1E293B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillHex } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      cell.protection = { locked: false };
      if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
        const headerLabel = (tabular.headers[colNumber - 1] ?? '').toLowerCase();
        if (headerLabel.includes('kg')) {
          cell.numFmt = EXCEL_NUMFMT_KG;
        } else if (headerLabel.includes('(s)') || headerLabel.includes('recupero')) {
          cell.numFmt = EXCEL_NUMFMT_SEC;
        } else {
          cell.numFmt = Number.isInteger(cell.value) ? EXCEL_NUMFMT_INT : EXCEL_NUMFMT_DEC;
        }
      }
    });
  }

  // Calcolo larghezza colonne leggibile per i preparatori
  for (let colIdx = 0; colIdx < columnCount; colIdx++) {
    let maxLen = EXCEL_MIN_COL_WIDTH;
    const headerText = tabular.headers[colIdx];
    if (headerText) {
      maxLen = Math.max(maxLen, headerText.length + EXCEL_COL_PADDING);
    }
    for (const row of tabular.rows) {
      const cellText = formatSafeCellText(row[colIdx], CELL_EMPTY_FALLBACK);
      if (cellText) {
        maxLen = Math.max(maxLen, cellText.length + EXCEL_COL_PADDING);
      }
    }
    worksheet.getColumn(colIdx + 1).width = Math.min(EXCEL_MAX_COL_WIDTH, maxLen);
  }

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return toStrictUint8Array(rawBuffer);
}

/**
 * Genera un identificatore UUID v4 per Idempotency-Key delle chiamate verso Engine 5.
 *
 * @returns Stringa UUID v4 univoca
 */
function generateIdempotencyKey(): string {
  if (typeof crypto !== TYPEOF_UNDEFINED && typeof crypto.randomUUID === TYPEOF_FUNCTION) {
    return crypto.randomUUID();
  }
  return UUID_FALLBACK_TEMPLATE.replace(/[xy]/g, (char) => {
    const rand = (Math.random() * UUID_HEX_RADIX) | 0;
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(UUID_HEX_RADIX);
  });
}

/**
 * Risolve l'URL completo verso l'endpoint Cloud Run combinando baseUrl e percorso relativo.
 *
 * @param baseUrl - URL base del gateway API
 * @param endpoint - Percorso relativo dell'endpoint
 * @returns URL completo normalizzato
 */
function buildCloudExportUrl(baseUrl: string, endpoint: string): string {
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${normalizedBase}${normalizedEndpoint}`;
}

/**
 * Determina in sicurezza se il runtime corrente dispone di connettivita di rete attiva.
 *
 * @returns true se online o ambiente headless, false se browser esplicitamente offline
 */
function defaultIsOnline(): boolean {
  if (typeof navigator === TYPEOF_UNDEFINED) {
    return true;
  }
  return navigator.onLine !== false;
}

// ============================================================================
// CLASSE SERVIZIO UNIFICATO DI ESPORTAZIONE
// ============================================================================

/**
 * Servizio unificato di esportazione multi-formato con Tier Gating, generazione locale
 * offline-safe (PDF 1.4 binario, CSV BOM anti-injection, XLSX sbloccato) e integrazione
 * Cloud Run Engine 5 con fallback automatico su coda offline per DOCX/PPTX.
 */
export class UnifiedExportService {
  private readonly syncQueue: SyncQueueService;
  private readonly apiBaseUrl: string;
  private readonly useCloudBackend: boolean;
  private readonly getAuthToken?: AuthTokenProvider;
  private readonly getClubTenantId?: ClubTenantIdProvider;
  private readonly onUnauthorized?: UnauthorizedRefreshHandler;
  private readonly fetchFn?: FetchLike;
  private readonly timeoutMs: number;
  private readonly isOnlineFn: () => boolean;

  /**
   * Inizializza UnifiedExportService con dipendenze iniettabili per test e produzione.
   *
   * @param options - Configurazione opzionale per syncQueue, Cloud Run URL, auth e fetch
   */
  constructor(options: UnifiedExportServiceOptions = {}) {
    const env = readApiEnvironment();
    this.syncQueue = options.syncQueue ?? syncQueueService;
    this.apiBaseUrl = (options.apiBaseUrl ?? env.apiBaseUrl).trim();
    this.useCloudBackend =
      options.useCloudBackend !== undefined
        ? options.useCloudBackend
        : env.useCloudBackend || options.apiBaseUrl !== undefined || options.fetchFn !== undefined;
    this.getAuthToken =
      options.getAuthToken ?? (() => getApiAuthCallbacks().getAuthToken?.());
    this.getClubTenantId =
      options.getClubTenantId ?? (() => getApiAuthCallbacks().getClubTenantId?.());
    this.onUnauthorized =
      options.onUnauthorized ??
      (() => getApiAuthCallbacks().onUnauthorized?.() ?? Promise.resolve(null));
    this.fetchFn =
      options.fetchFn ??
      (typeof globalThis.fetch === TYPEOF_FUNCTION
        ? (input: string, init?: RequestInit) => globalThis.fetch(input, init)
        : undefined);
    this.timeoutMs =
      options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? Math.floor(options.timeoutMs)
        : DEFAULT_API_TIMEOUT_MS;
    this.isOnlineFn = options.isOnlineFn ?? defaultIsOnline;
  }

  /**
   * Esegue l'esportazione nel formato richiesto applicando Tier Gating e instradamento appropriato.
   *
   * @param request - Richiesta unificata di esportazione
   * @returns Risultato UnifiedExportResult con garanzia programmatica protected: false
   */
  public async export(request: UnifiedExportRequest): Promise<UnifiedExportResult> {
    assertExportFormatAllowed(request.tier, request.format);

    const filename = normalizeExportFilename(request.filename, request.format);
    const mimeType = EXPORT_MIME_TYPES[request.format];

    if (request.format === 'pdf') {
      if (request.preferCloudEngine5) {
        return this.exportCloudDossier(request, filename, mimeType);
      }
      return this.exportStaticPdf(request, filename, mimeType);
    }

    if (request.format === 'csv') {
      return this.exportCsv(request, filename, mimeType);
    }

    if (request.format === 'xlsx') {
      return this.exportUnlockedExcel(request, filename, mimeType);
    }

    if (request.format === 'notes') {
      return this.exportNotes(request, filename, mimeType);
    }

    return this.exportCloudDossier(request, filename, mimeType);
  }

  /**
   * Genera un documento PDF 1.4 statico in memoria (iOS Safari PWA safe).
   *
   * @param request - Richiesta di esportazione
   * @param filename - Nome file normalizzato
   * @param mimeType - MIME type application/pdf
   * @returns Risultato LOCAL_BLOB con bytes e Blob PDF
   */
  private exportStaticPdf(
    request: UnifiedExportRequest,
    filename: string,
    mimeType: string
  ): UnifiedExportResult {
    const tabular = resolveTabularData(request);
    const bytes = buildStaticPdfBytes(
      request.title,
      request.subtitle,
      tabular.headers,
      tabular.rows
    );
    const blob = new Blob([bytes], { type: mimeType });

    if (request.autoDownload) {
      triggerBlobDownload(blob, filename);
    }

    return {
      ok: true,
      format: 'pdf',
      filename,
      mimeType,
      deliveryMode: 'LOCAL_BLOB',
      blob,
      bytes,
      protected: false,
      message: 'Documento PDF statico generato correttamente in locale.',
    };
  }

  /**
   * Genera un file CSV UTF-8 con BOM e neutralizzazione formula-injection.
   *
   * @param request - Richiesta di esportazione
   * @param filename - Nome file normalizzato
   * @param mimeType - MIME type text/csv;charset=utf-8
   * @returns Risultato LOCAL_BLOB con bytes e Blob CSV
   */
  private exportCsv(
    request: UnifiedExportRequest,
    filename: string,
    mimeType: string
  ): UnifiedExportResult {
    const tabular = resolveTabularData(request);
    const csvContent = buildCsvContent(tabular.headers, tabular.rows);
    const encoded = new TextEncoder().encode(csvContent);
    const bytes = toStrictUint8Array(encoded);
    const blob = new Blob([bytes], { type: mimeType });

    if (request.autoDownload) {
      triggerBlobDownload(blob, filename);
    }

    return {
      ok: true,
      format: 'csv',
      filename,
      mimeType,
      deliveryMode: 'LOCAL_BLOB',
      blob,
      bytes,
      protected: false,
      message: 'File CSV generato con BOM UTF-8 e protezione anti-formula injection.',
    };
  }

  /**
   * Genera un file di testo UTF-8 strutturato compatibile con Apple Notes (.txt) in locale.
   *
   * @param request - Richiesta di esportazione
   * @param filename - Nome file normalizzato terminante con .txt
   * @param mimeType - MIME type text/plain;charset=utf-8
   * @returns Risultato LOCAL_BLOB con bytes, Blob e protected: false
   */
  private exportNotes(
    request: UnifiedExportRequest,
    filename: string,
    mimeType: string
  ): UnifiedExportResult {
    const notesText = buildNotesContent(
      request.title,
      request.subtitle,
      request.headers,
      request.rows,
      request.program
    );
    const encoded = new TextEncoder().encode(notesText);
    const bytes = toStrictUint8Array(encoded);
    const blob = new Blob([bytes], { type: mimeType });

    if (request.autoDownload) {
      triggerBlobDownload(blob, filename);
    }

    return {
      ok: true,
      format: 'notes',
      filename,
      mimeType,
      deliveryMode: 'LOCAL_BLOB',
      blob,
      bytes,
      protected: false,
      message: 'Documento Notes (.txt) UTF-8 generato correttamente in locale.',
    };
  }

  /**
   * Genera una cartella di lavoro Excel (.xlsx) completamente modificabile (protected: false).
   *
   * @param request - Richiesta di esportazione
   * @param filename - Nome file normalizzato
   * @param mimeType - MIME type OpenXML Spreadsheet
   * @returns Risultato LOCAL_BLOB con bytes e Blob XLSX sbloccato
   */
  private async exportUnlockedExcel(
    request: UnifiedExportRequest,
    filename: string,
    mimeType: string
  ): Promise<UnifiedExportResult> {
    const bytes = await buildUnlockedExcelBytes(request);
    const blob = new Blob([bytes], { type: mimeType });

    if (request.autoDownload) {
      triggerBlobDownload(blob, filename);
    }

    return {
      ok: true,
      format: 'xlsx',
      filename,
      mimeType,
      deliveryMode: 'LOCAL_BLOB',
      blob,
      bytes,
      protected: false,
      message: 'Cartella di lavoro Excel (.xlsx) generata in formato aperto e modificabile.',
    };
  }

  /**
   * Instrada l'esportazione DOCX/PPTX verso Cloud Run Engine 5 quando online e configurato,
   * oppure accoda la richiesta su SyncQueueService in modalita QUEUED_OFFLINE senza bloccare la UI.
   *
   * @param request - Richiesta di esportazione dossier DOCX/PPTX
   * @param filename - Nome file normalizzato
   * @param mimeType - MIME type del formato target
   * @returns Risultato CLOUD_ENGINE_5 o QUEUED_OFFLINE
   */
  private async exportCloudDossier(
    request: UnifiedExportRequest,
    filename: string,
    mimeType: string
  ): Promise<UnifiedExportResult> {
    const tabular = resolveTabularData(request);
    const cloudPayload = {
      format: request.format,
      filename,
      tier: request.tier,
      role: request.role,
      siloPartition: request.siloPartition,
      title: request.title,
      subtitle: request.subtitle,
      headers: tabular.headers,
      rows: tabular.rows,
      program: request.program,
    };

    const resolvedClubId = (
      request.clubId ??
      this.getClubTenantId?.() ??
      ''
    ).trim();

    const canCallCloud =
      this.isOnlineFn() &&
      this.useCloudBackend &&
      this.apiBaseUrl.length > 0 &&
      this.fetchFn !== undefined;

    if (canCallCloud && this.fetchFn) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => {
        controller.abort();
      }, this.timeoutMs);

      try {
        const url = buildCloudExportUrl(this.apiBaseUrl, CLOUD_EXPORT_ENDPOINT);
        const headers: Record<string, string> = {
          [HEADER_CONTENT_TYPE]: MIME_APPLICATION_JSON,
          [HEADER_ACCEPT]: `${mimeType}, ${MIME_APPLICATION_JSON}`,
          [HEADER_SILO_PARTITION]: request.siloPartition,
          [HEADER_IDEMPOTENCY_KEY]: generateIdempotencyKey(),
        };

        if (resolvedClubId.length > 0) {
          headers[HEADER_CLUB_TENANT_ID] = resolvedClubId;
        }

        const rawToken = this.getAuthToken ? await this.getAuthToken() : undefined;
        if (typeof rawToken === 'string' && rawToken.trim().length > 0) {
          headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${rawToken.trim()}`;
        }

        let response = await this.fetchFn(url, {
          method: HTTP_METHOD_POST,
          headers,
          body: JSON.stringify(cloudPayload),
          signal: controller.signal,
        });

        if (response.status === HTTP_STATUS_UNAUTHORIZED && this.onUnauthorized) {
          const refreshedToken = await this.onUnauthorized();
          if (typeof refreshedToken === 'string' && refreshedToken.trim().length > 0) {
            headers[HEADER_AUTHORIZATION] = `${AUTH_SCHEME_BEARER} ${refreshedToken.trim()}`;
            response = await this.fetchFn(url, {
              method: HTTP_METHOD_POST,
              headers,
              body: JSON.stringify(cloudPayload),
              signal: controller.signal,
            });
          }
        }

        const isSuccess2xx =
          response.status >= HTTP_SUCCESS_STATUS_MIN &&
          response.status <= HTTP_SUCCESS_STATUS_MAX;

        if (isSuccess2xx) {
          const arrayBuffer = await response.arrayBuffer();
          const bytes = toStrictUint8Array(arrayBuffer);
          const blob = new Blob([bytes], { type: mimeType });

          if (request.autoDownload) {
            triggerBlobDownload(blob, filename);
          }

          return {
            ok: true,
            format: request.format,
            filename,
            mimeType,
            deliveryMode: 'CLOUD_ENGINE_5',
            blob,
            bytes,
            protected: false,
            message: `Dossier ${request.format.toUpperCase()} generato tramite Cloud Run Engine 5.`,
          };
        }
      } catch {
        // Fallback gestito sotto per evitare il blocco dell'interfaccia utente
      } finally {
        clearTimeout(timeoutHandle);
      }
    }

    if (request.offlineFallback === false) {
      return {
        ok: false,
        format: request.format,
        filename,
        mimeType,
        deliveryMode: 'CLOUD_ENGINE_5',
        protected: false,
        message: `Servizio Cloud Run Engine 5 non raggiungibile per l'esportazione ${request.format.toUpperCase()}.`,
      };
    }

    const effectiveUserId = (request.userId ?? '').trim() || DEFAULT_OFFLINE_USER_ID;
    const effectiveClubId =
      resolvedClubId.length > 0
        ? resolvedClubId
        : request.siloPartition === SILO2_CLUB_BUNKER
          ? DEFAULT_OFFLINE_CLUB_ID
          : undefined;

    const queuedTransactionId = await this.syncQueue.enqueue({
      endpoint: CLOUD_EXPORT_ENDPOINT,
      method: HTTP_METHOD_POST,
      payload: cloudPayload,
      siloPartition: request.siloPartition,
      userId: effectiveUserId,
      clubId: effectiveClubId,
    });

    return {
      ok: true,
      format: request.format,
      filename,
      mimeType,
      deliveryMode: 'QUEUED_OFFLINE',
      protected: false,
      queuedTransactionId,
      message: `Richiesta ${request.format.toUpperCase()} accodata offline su SyncQueueService (ID: ${queuedTransactionId}).`,
    };
  }
}

/** Istanza singleton condivisa di UnifiedExportService */
export const unifiedExportService = new UnifiedExportService();
