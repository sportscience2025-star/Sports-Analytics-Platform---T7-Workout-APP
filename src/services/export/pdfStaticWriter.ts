/**
 * src/services/export/pdfStaticWriter.ts
 * Scopo: Generatore binario puro TypeScript di documenti PDF 1.4 statici (%PDF-1.4 ... %%EOF)
 *        compatibile iOS Safari PWA (zero window.open, zero document.write, zero dipendenze esterne).
 * Usato da: UnifiedExportService.
 * Dipende da: exportTierGuard.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLO, JSDoc).
 */

import {
  TABLE_EMPTY_PLACEHOLDER,
  formatSafeCellText,
  type ExportCellValue,
} from './exportTierGuard';

// ============================================================================
// COSTANTI DI GEOMETRIA E CODIFICA PDF 1.4 (A4 PORTRAIT)
// ============================================================================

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
const PDF_TITLE_LINE_CHAR_REDUCTION = 20;
const PDF_XREF_OFFSET_WIDTH = 10;
const PDF_BASE_OBJECT_COUNT = 4;
const ASCII_PRINTABLE_MIN = 32;
const ASCII_PRINTABLE_MAX = 126;
const LATIN1_EXTENDED_MIN = 160;
const LATIN1_EXTENDED_MAX = 255;
const BYTE_MASK_LATIN1 = 0xff;
const PDF_REPORT_DEFAULT_TITLE = 'Report T7 Workout Platform';
const PDF_EMPTY_DATA_FALLBACK = 'Nessun dato tabellare aggiuntivo presente in questo report.';

/** Linea tipizzata da renderizzare all'interno del documento PDF 1.4 */
interface PdfTextLine {
  readonly text: string;
  readonly font: 'F1' | 'F2';
  readonly fontSize: number;
  readonly lineHeight: number;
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
    bytes[i] = latin1Text.charCodeAt(i) & BYTE_MASK_LATIN1;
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
  const safeTitle = formatSafeCellText(title, PDF_REPORT_DEFAULT_TITLE);

  for (const wrapped of wrapTextForPdf(safeTitle, PDF_MAX_CHARS_PER_LINE - PDF_TITLE_LINE_CHAR_REDUCTION)) {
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
      text: PDF_EMPTY_DATA_FALLBACK,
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
