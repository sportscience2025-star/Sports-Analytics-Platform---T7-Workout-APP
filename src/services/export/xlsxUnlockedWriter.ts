/**
 * src/services/export/xlsxUnlockedWriter.ts
 * Scopo: Generazione binaria Excel (.xlsx) completamente modificabile (protected: false,
 *        zero password, zero blocco fogli/celle conforme a Regola 05) via dynamic import('exceljs').
 * Usato da: UnifiedExportService.
 * Dipende da: exceljs (caricamento dinamico), exportTierGuard.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji), Regola 02 (costanti MAIUSCOLO, JSDoc)
 * e Regola 05 (fogli Excel sempre sbloccati e modificabili).
 */

import {
  CELL_EMPTY_FALLBACK,
  formatSafeCellText,
  resolveTabularData,
  toStrictUint8Array,
  type UnifiedExportRequest,
} from './exportTierGuard';

// ============================================================================
// COSTANTI DI LAYOUT E FORMATTAZIONE EXCEL (REGOLA 05)
// ============================================================================

const EXCEL_MIN_COL_WIDTH = 14;
const EXCEL_MAX_COL_WIDTH = 44;
const EXCEL_COL_PADDING = 4;
const EXCEL_TITLE_ROW_HEIGHT = 30;
const EXCEL_SUBTITLE_ROW_HEIGHT = 20;
const EXCEL_HEADER_ROW_HEIGHT = 22;
const EXCEL_DATA_ROW_HEIGHT = 20;
const EXCEL_DEFAULT_SHEET_NAME = 'Esportazione T7';
const EXCEL_MAX_SHEET_NAME_LENGTH = 31;
const EXCEL_SHEET_NAME_FORBIDDEN_REGEX = /[\\/?*[\]:]+/g;
const EXCEL_NUMFMT_KG = '0.0 "kg"';
const EXCEL_NUMFMT_INT = '0';
const EXCEL_NUMFMT_DEC = '0.0';
const EXCEL_NUMFMT_SEC = '0 "s"';

/**
 * Genera i byte binari di un file Excel (.xlsx) completamente modificabile (protected: false,
 * zero password, zero blocco fogli o celle conforme alla Regola 05) mediante ExcelJS dinamico.
 *
 * @param request - Richiesta di esportazione tabellare o basata su WorkoutProgram
 * @returns Byte binari del workbook .xlsx in Uint8Array<ArrayBuffer>
 */
export async function buildUnlockedExcelBytes(
  request: UnifiedExportRequest
): Promise<Uint8Array<ArrayBuffer>> {
  const excelModule = await import('exceljs');
  const WorkbookCtor = excelModule.default?.Workbook ?? excelModule.Workbook;
  const workbook = new WorkbookCtor();
  workbook.creator = 'T7 Workout Platform';
  workbook.lastModifiedBy = 'T7 Workout Platform';
  workbook.created = new Date();

  const sheetTitle = formatSafeCellText(request.title, EXCEL_DEFAULT_SHEET_NAME)
    .replace(EXCEL_SHEET_NAME_FORBIDDEN_REGEX, ' ')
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
