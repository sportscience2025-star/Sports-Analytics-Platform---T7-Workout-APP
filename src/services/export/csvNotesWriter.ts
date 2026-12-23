/**
 * src/services/export/csvNotesWriter.ts
 * Scopo: Generazione CSV UTF-8 con BOM e protezione anti-formula injection,
 *        generazione testo strutturato Notes (.txt) UTF-8 e trigger di download Blob DOM-safe.
 * Usato da: UnifiedExportService.
 * Dipende da: types/program, exportTierGuard.
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLO, JSDoc).
 */

import type { WorkoutProgram } from '../../types/program';
import {
  CELL_EMPTY_FALLBACK,
  TABLE_EMPTY_PLACEHOLDER,
  formatSafeCellText,
  type ExportCellValue,
} from './exportTierGuard';

// ============================================================================
// COSTANTI CSV, NOTES E DOWNLOAD BLOB
// ============================================================================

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

const CSV_FORMULA_ESCAPE_PREFIX = "'";
const CSV_LINE_ENDING = '\r\n';
const BLOB_REVOKE_DELAY_MS = 1000;
const TYPEOF_UNDEFINED = 'undefined';
const TYPEOF_FUNCTION = 'function';
const NOTES_SECTION_DIVIDER = '========================================================================';
const NOTES_SUBSECTION_DIVIDER = '------------------------------------------------------------------------';

// ============================================================================
// EXPORT CSV UTF-8 BOM + ANTI FORMULA INJECTION
// ============================================================================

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

// ============================================================================
// EXPORT APPLE NOTES / TXT UTF-8
// ============================================================================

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

// ============================================================================
// TRIGGER DOWNLOAD BLOB (IOS SAFARI PWA SAFE)
// ============================================================================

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
