/**
 * src/physics/pap-benchmark-data.ts
 * Ingestion e Parsing Dati del Protocollo PAP e Misure di Salto Verticale (Optojump / Microgate).
 *
 * Rispetta la Regola 01 (Zero emoji), Regola 02 (Costanti MAIUSCOLE) e Regola R1 (Zero any, TypeScript strict).
 */

import { CM_PER_METER, MS_PER_SECOND } from '../types/physics';
import { calculateRSISi } from './physics-engine';

export const BENCHMARK_TC_SECONDS_HEURISTIC_MAX = 5.0;

export interface JumpRecord {
  athleteName?: string;
  jumpType: string;
  condition: 'pre' | 'post' | string;
  heightCm: number;
  contactTimeMs?: number;
  flightTimeMs?: number;
  rsi?: number;
  powerW?: number;
  trialIndex?: number;
}

export interface PAPDatasetParseResult {
  isPAP: boolean;
  athleteName: string;
  preJumps: JumpRecord[];
  postJumps: JumpRecord[];
  allJumps: JumpRecord[];
  warnings: string[];
}

/**
 * Converte in modo sicuro una cella CSV testuale in numero finito gestendo la virgola decimale.
 *
 * @param rawCell - Cella CSV grezza (potenzialmente undefined).
 * @returns Numero finito oppure undefined se non valido.
 */
function parseCsvCellNumber(rawCell: string | undefined): number | undefined {
  if (typeof rawCell !== 'string' || rawCell.trim().length === 0) {
    return undefined;
  }
  const parsed = parseFloat(rawCell.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Verifica euristica se un insieme di intestazioni o record appartiene a un protocollo PAP.
 *
 * @param headers - Array di intestazioni delle colonne del file.
 * @returns true se il dataset è compatibile con una sperimentazione PAP.
 */
export function isPAPDataset(headers: string[]): boolean {
  const hStr = (headers || []).join(' ').toLowerCase();
  if (
    hStr.includes('pap') ||
    hStr.includes('post activation potentiation') ||
    hStr.includes('post-activation') ||
    hStr.includes('potentiation')
  ) {
    return true;
  }

  if (
    hStr.includes('pre') &&
    hStr.includes('post') &&
    (hStr.includes('rsi') || hStr.includes('cmj') || hStr.includes('sj') || hStr.includes('stiffness'))
  ) {
    return true;
  }

  return false;
}

/**
 * Parsing di righe CSV multi-sezione o tabulari di misure di salto con normalizzazione SI di tc e RSI.
 *
 * @param csvContent - Testo CSV.
 * @returns Struttura tipizzata PAPDatasetParseResult.
 */
export function parseJumpCSV(csvContent: string): PAPDatasetParseResult {
  const lines = (csvContent || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const preJumps: JumpRecord[] = [];
  const postJumps: JumpRecord[] = [];
  const allJumps: JumpRecord[] = [];
  const warnings: string[] = [];
  let athleteName = 'Atleta';

  if (lines.length < 2) {
    return { isPAP: false, athleteName, preJumps, postJumps, allJumps, warnings: ['File vuoto o privo di righe'] };
  }

  const headerLine = lines[0];
  const headers = headerLine.split(/[,;\t]/).map((h) => h.trim().toLowerCase());
  const isPAP = isPAPDataset(headers);

  // Mappatura colonne
  const colIdx = {
    athlete: headers.findIndex((h) => h.includes('atleta') || h.includes('name') || h.includes('athlete')),
    jumpType: headers.findIndex((h) => h.includes('tipo') || h.includes('test') || h.includes('jump')),
    condition: headers.findIndex((h) => h.includes('condiz') || h.includes('timing') || h.includes('stato') || h.includes('fase')),
    height: headers.findIndex((h) => h.includes('height') || h.includes('altezza') || h.includes('h(cm)') || h.includes('h [cm]')),
    contactTime: headers.findIndex((h) => h.includes('contact') || h.includes('contatto') || h.includes('tc') || h.includes('t_cont')),
    flightTime: headers.findIndex((h) => h.includes('flight') || h.includes('volo') || h.includes('tv') || h.includes('t_volo')),
    rsi: headers.findIndex((h) => h.includes('rsi') || h.includes('reactive')),
  };

  const tcHeader = colIdx.contactTime >= 0 ? headers[colIdx.contactTime] : '';
  const tcHeaderIsSeconds = tcHeader.includes('(s)') && !tcHeader.includes('(ms)');
  const tfHeader = colIdx.flightTime >= 0 ? headers[colIdx.flightTime] : '';
  const tfHeaderIsSeconds = tfHeader.includes('(s)') && !tfHeader.includes('(ms)');

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t]/).map((p) => p.trim());
    if (parts.length < 2) continue;

    if (colIdx.athlete >= 0 && parts[colIdx.athlete]) {
      athleteName = parts[colIdx.athlete];
    }

    const typeStr = colIdx.jumpType >= 0 ? (parts[colIdx.jumpType] ?? '') : 'CMJ';
    const condRaw =
      colIdx.condition >= 0
        ? (parts[colIdx.condition] ?? '').toLowerCase()
        : i % 2 === 0
          ? 'post'
          : 'pre';
    const condition = condRaw.includes('post') ? 'post' : 'pre';

    const heightVal = colIdx.height >= 0 ? parseCsvCellNumber(parts[colIdx.height]) : undefined;
    const rawTcVal = colIdx.contactTime >= 0 ? parseCsvCellNumber(parts[colIdx.contactTime]) : undefined;
    const rawTfVal = colIdx.flightTime >= 0 ? parseCsvCellNumber(parts[colIdx.flightTime]) : undefined;
    const rsiVal = colIdx.rsi >= 0 ? parseCsvCellNumber(parts[colIdx.rsi]) : undefined;

    if (heightVal !== undefined && heightVal > 0) {
      const contactTimeMs =
        rawTcVal !== undefined && rawTcVal > 0
          ? tcHeaderIsSeconds || rawTcVal <= BENCHMARK_TC_SECONDS_HEURISTIC_MAX
            ? rawTcVal * MS_PER_SECOND
            : rawTcVal
          : undefined;

      const flightTimeMs =
        rawTfVal !== undefined && rawTfVal > 0
          ? tfHeaderIsSeconds || rawTfVal <= BENCHMARK_TC_SECONDS_HEURISTIC_MAX
            ? rawTfVal * MS_PER_SECOND
            : rawTfVal
          : undefined;

      // Calcolo RSI in unità SI (m/s) coerente con calculateRSI / calculateRSISi
      let computedRsi: number | undefined;
      if (rsiVal !== undefined && rsiVal > 0) {
        computedRsi = rsiVal;
      } else if (contactTimeMs !== undefined && contactTimeMs > 0) {
        computedRsi = parseFloat(
          calculateRSISi(heightVal / CM_PER_METER, contactTimeMs / MS_PER_SECOND).toFixed(4)
        );
      }

      const rec: JumpRecord = {
        athleteName,
        jumpType: typeStr || 'CMJ',
        condition,
        heightCm: heightVal,
        contactTimeMs,
        flightTimeMs,
        rsi: computedRsi,
        trialIndex: i,
      };

      allJumps.push(rec);
      if (condition === 'pre') {
        preJumps.push(rec);
      } else {
        postJumps.push(rec);
      }
    }
  }

  return {
    isPAP: isPAP || (preJumps.length > 0 && postJumps.length > 0),
    athleteName,
    preJumps,
    postJumps,
    allJumps,
    warnings,
  };
}
