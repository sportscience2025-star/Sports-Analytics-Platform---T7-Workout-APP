/**
 * src/parser/file-readers.ts
 * Lettore ed estrattore di file per dati sport science e encoder VBT (CSV, TSV, testo delimitato).
 * Include algoritmo di individuazione euristica dell'intestazione (Header Scoring).
 *
 * Rispetta la Regola 01 (Zero emoji) e Regola R1 (Zero any, TypeScript strict).
 */

import { mapHeaders, type HeaderMapResult } from './header-mapper';
import { normalizeExercise } from './exercise-dict';
import { resolveAthleteName } from './athlete-resolver';
import { type RawRepetition } from './load-aggregator';

const FORMULA_INJECTION_REGEX = /^(?:[=@]|[+-](?!\s*\d+(?:[.,]\d+)?$))/;
const EXCEL_SAFE_ESCAPE_PREFIX = "'";

/**
 * Neutralizza possibili formule malevole (CSV/Excel Formula Injection) su celle non numeriche.
 * Preserva numeri firmati standard (es. `-10`, `+12.5`) per il successivo filtraggio metrologico.
 *
 * @param raw - Valore testuale grezzo della cella
 * @returns Testo sanitizzato sicuro contro esecuzione di formule
 */
export function sanitizeSpreadsheetCell(raw: string): string {
  const cleaned = raw.replace(/[\t\r\n]+/g, ' ').trim();
  if (!cleaned) {
    return '';
  }
  if (FORMULA_INJECTION_REGEX.test(cleaned)) {
    return `${EXCEL_SAFE_ESCAPE_PREFIX}${cleaned}`;
  }
  return cleaned;
}

/**
 * Estrae una rappresentazione testuale pulita da una cella ExcelJS senza usare `any`.
 *
 * @param cellValue - Valore tipizzato della cella ExcelJS
 * @returns Stringa sanitizzata pronta per serializzazione tabellare
 */
function formatExcelCellValue(cellValue: unknown): string {
  if (cellValue === null || cellValue === undefined) {
    return '';
  }
  if (typeof cellValue === 'number' || typeof cellValue === 'string' || typeof cellValue === 'boolean') {
    return sanitizeSpreadsheetCell(String(cellValue));
  }
  if (cellValue instanceof Date) {
    return cellValue.toISOString();
  }
  if (typeof cellValue === 'object') {
    const obj = cellValue as Record<string, unknown>;
    if ('result' in obj && obj.result !== undefined && obj.result !== null) {
      return sanitizeSpreadsheetCell(String(obj.result));
    }
    if ('richText' in obj && Array.isArray(obj.richText)) {
      const joined = obj.richText
        .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
        .join('');
      return sanitizeSpreadsheetCell(joined);
    }
    if ('text' in obj && typeof obj.text === 'string') {
      return sanitizeSpreadsheetCell(obj.text);
    }
  }
  return '';
}

export interface ParsedFileDataset {
  athleteName: string;
  exerciseName: string;
  headers: string[];
  records: RawRepetition[];
  rawRowsCount: number;
}

/**
 * Divide una riga CSV gestendo correttamente i campi racchiusi tra virgolette.
 */
export function parseDelimitedLine(line: string, delimiter?: string): string[] {
  const d = delimiter || (line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',');
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === d && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

const MAX_HEADER_PROBE_ROWS = 30;
const MAX_DELIMITER_PROBE_ROWS = 10;
const CANDIDATE_DELIMITERS: readonly string[] = [';', '\t', ','];
const HEADERLESS_MIN_LOAD_KG = 0;
const HEADERLESS_MAX_LOAD_KG = 500;
const HEADERLESS_MIN_VELOCITY_MPS = 0.05;
const HEADERLESS_MAX_VELOCITY_MPS = 3.5;
const HEADERLESS_MIN_POINTS = 2;

/**
 * Estrae record Carico-Velocità da righe prive di intestazione assumendo
 * le prime due colonne come Carico (kg) e Velocità (m/s) entro i limiti fisiologici VBT.
 *
 * @param rows - Matrice di celle delimitate estratte dal file
 * @returns Array di `RawRepetition` validi (vuoto se meno di `HEADERLESS_MIN_POINTS`)
 */
function extractHeaderlessTwoColumnRecords(rows: readonly string[][]): RawRepetition[] {
  const candidates: RawRepetition[] = [];
  for (const row of rows) {
    if (row.length < 2) {
      continue;
    }
    const loadVal = parseFloat(row[0].replace(',', '.'));
    const velVal = parseFloat(row[1].replace(',', '.'));
    if (
      Number.isFinite(loadVal) &&
      Number.isFinite(velVal) &&
      loadVal >= HEADERLESS_MIN_LOAD_KG &&
      loadVal <= HEADERLESS_MAX_LOAD_KG &&
      velVal > HEADERLESS_MIN_VELOCITY_MPS &&
      velVal <= HEADERLESS_MAX_VELOCITY_MPS
    ) {
      candidates.push({ load: loadVal, velocity: velVal });
    }
  }
  return candidates.length >= HEADERLESS_MIN_POINTS ? candidates : [];
}

/**
 * Individua il delimitatore tabellare prevalente ispezionando le prime righe non vuote
 * (gestisce correttamente file con riga titolo/preambolo priva di separatori).
 *
 * @param lines - Righe non vuote del file testuale
 * @returns Delimitatore rilevato (';', '\t' oppure ',')
 */
function detectDelimiter(lines: readonly string[]): string {
  const sampleLines = lines.slice(0, MAX_DELIMITER_PROBE_ROWS);
  let bestDelimiter = ',';
  let bestMultiColLines = 0;

  for (const candidate of CANDIDATE_DELIMITERS) {
    let multiColLines = 0;

    for (const line of sampleLines) {
      if (line.includes(candidate)) {
        multiColLines += 1;
      }
    }

    if (multiColLines > bestMultiColLines) {
      bestDelimiter = candidate;
      bestMultiColLines = multiColLines;
    }
  }

  return bestDelimiter;
}

/**
 * Individua la riga contenente l'intestazione della tabella tramite scoring pesato.
 */
function findHeaderRowIndex(rows: string[][]): { index: number; map: HeaderMapResult } {
  let bestIndex = 0;
  let bestScore = -1;
  let bestMap = mapHeaders([]);

  const maxRowsToInspect = Math.min(rows.length, MAX_HEADER_PROBE_ROWS);

  for (let i = 0; i < maxRowsToInspect; i++) {
    const candidateHeaders = rows[i];
    const candidateMap = mapHeaders(candidateHeaders);

    let score = 0;
    if (candidateMap.loadIndex >= 0) score += 5;
    if (candidateMap.velocityIndex >= 0) score += 5;
    if (candidateMap.peakVelocityIndex >= 0) score += 3;
    if (candidateMap.repsIndex >= 0) score += 2;
    if (candidateMap.setsIndex >= 0) score += 2;
    if (candidateMap.athleteIndex >= 0) score += 2;
    if (candidateMap.exerciseIndex >= 0) score += 2;

    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
      bestMap = candidateMap;
    }
  }

  return { index: bestIndex, map: bestMap };
}

/**
 * Converte una stringa di testo delimitato in un dataset VBT tipizzato.
 *
 * @param content - Contenuto testuale del file CSV o TSV
 * @param fileName - Nome del file caricato (utilizzato per dedurre atleta o esercizio)
 * @returns Dataset strutturato ParsedFileDataset
 */
export function readDelimitedText(content: string, fileName: string = ''): ParsedFileDataset {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length === 0) {
    return {
      athleteName: resolveAthleteName('', 'Atleta', fileName),
      exerciseName: 'Sconosciuto',
      headers: [],
      records: [],
      rawRowsCount: 0,
    };
  }

  // Rileva delimitatore prevalente anche in presenza di preamboli multi-riga
  const delimiter = detectDelimiter(lines);

  const rows = lines.map((line) => parseDelimitedLine(line, delimiter));
  const { index: headerRowIndex, map: headerMap } = findHeaderRowIndex(rows);

  const isHeaderless = headerMap.loadIndex < 0 && headerMap.velocityIndex < 0;
  let headers = rows[headerRowIndex] || [];
  const dataRows = rows.slice(headerRowIndex + 1);

  let rawAthlete = '';
  let rawExercise = '';
  const records: RawRepetition[] = [];

  if (isHeaderless) {
    // Fallback a 2 colonne numeriche pure (Carico, Velocità) per file CSV/TSV/XLSX senza intestazione
    const fallbackRecords = extractHeaderlessTwoColumnRecords(rows);
    if (fallbackRecords.length > 0) {
      records.push(...fallbackRecords);
      headers = [];
    }
  } else {
    for (let rIdx = 0; rIdx < dataRows.length; rIdx++) {
      const row = dataRows[rIdx];
      if (row.length < 2) continue;

      if (!rawAthlete && headerMap.athleteIndex >= 0 && row[headerMap.athleteIndex]) {
        rawAthlete = row[headerMap.athleteIndex];
      }
      if (!rawExercise && headerMap.exerciseIndex >= 0 && row[headerMap.exerciseIndex]) {
        rawExercise = row[headerMap.exerciseIndex];
      }

      const loadStr = headerMap.loadIndex >= 0 ? row[headerMap.loadIndex] : '';
      const velStr = headerMap.velocityIndex >= 0 ? row[headerMap.velocityIndex] : '';

      const loadVal = parseFloat(loadStr.replace(',', '.'));
      const velVal = parseFloat(velStr.replace(',', '.'));

      if (!isNaN(loadVal) && loadVal >= 0 && !isNaN(velVal) && velVal > 0) {
        const peakVelStr = headerMap.peakVelocityIndex >= 0 ? row[headerMap.peakVelocityIndex] : '';
        const powerStr = headerMap.powerIndex >= 0 ? row[headerMap.powerIndex] : '';
        const setStr = headerMap.setsIndex >= 0 ? row[headerMap.setsIndex] : '';
        const repStr = headerMap.repsIndex >= 0 ? row[headerMap.repsIndex] : '';

        const peakVel = peakVelStr ? parseFloat(peakVelStr.replace(',', '.')) : undefined;
        const powerVal = powerStr ? parseFloat(powerStr.replace(',', '.')) : undefined;
        const setIdx = setStr ? parseInt(setStr, 10) : undefined;
        const repIdx = repStr ? parseInt(repStr, 10) : undefined;

        records.push({
          load: loadVal,
          velocity: velVal,
          peakVelocity: peakVel && !isNaN(peakVel) ? peakVel : undefined,
          power: powerVal && !isNaN(powerVal) ? powerVal : undefined,
          setIndex: setIdx && !isNaN(setIdx) ? setIdx : undefined,
          repIndex: repIdx && !isNaN(repIdx) ? repIdx : undefined,
        });
      }
    }
  }

  const athleteName = resolveAthleteName(rawAthlete, 'Atleta', fileName);
  const exerciseName = normalizeExercise(rawExercise || fileName);

  return {
    athleteName,
    exerciseName,
    headers,
    records,
    rawRowsCount: lines.length,
  };
}

/**
 * Legge un file binario Excel (.xlsx/.xls) tramite import dinamico di `exceljs`
 * (mantenendo leggero il bundle iniziale Thin Client) e restituisce un `ParsedFileDataset`.
 *
 * @param buffer - Buffer binario ArrayBuffer del foglio Excel
 * @param fileName - Nome file originale per deduzione esercizio/atleta
 * @returns Promise risolta con `ParsedFileDataset`
 */
export async function readExcelWorkbookBuffer(
  buffer: ArrayBuffer,
  fileName: string = ''
): Promise<ParsedFileDataset> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    return readDelimitedText('', fileName);
  }

  const lines: string[] = [];
  worksheet.eachRow((row) => {
    const cells: string[] = [];
    const colCount = row.cellCount;
    for (let colIdx = 1; colIdx <= colCount; colIdx += 1) {
      cells.push(formatExcelCellValue(row.getCell(colIdx).value));
    }
    if (cells.some((c) => c.length > 0)) {
      lines.push(cells.join('\t'));
    }
  });

  return readDelimitedText(lines.join('\n'), fileName);
}
