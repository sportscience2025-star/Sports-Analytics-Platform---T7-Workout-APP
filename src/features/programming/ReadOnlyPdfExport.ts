/**
 * src/features/programming/ReadOnlyPdfExport.ts
 * Adapter dedicato per l'esportazione PDF statica in sola lettura (Read-Only)
 * delle schede pre-confezionate Tier 1 e dei riepiloghi post-sessione verso `UnifiedExportService`.
 *
 * Conforme a:
 * - ADR-01 / FLOW-3A: Zero AI, Zero chiamate cloud obbligatorie, funzionamento offline iOS Safari safe.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 */

import {
  unifiedExportService,
  type UnifiedExportResult,
  type UnifiedExportService,
} from '../../services/export/UnifiedExportService';
import type { DataSiloPartition, TierLevel } from '../../types/tier';
import { SILO1_CONSUMER } from '../../types/tier';
import { sanitizeDisplayText } from '../../components/common/ui-state-utils';
import { formatLoad, formatNumericValue, NARROW_NO_BREAK_SPACE } from '../../utils/number-format';
import type { CertifiedT7Card } from '../home/home-mock-data';
import type { CompletedWorkoutSession } from './PersonalRecordDetector';
import type { PrebuiltProgramPreset } from './PrebuiltProgramsCatalog';

// ============================================================================
// COSTANTI DI INTESTAZIONE PDF READ-ONLY (REGOLA 02)
// ============================================================================

export const READONLY_PDF_HEADERS: readonly string[] = Object.freeze([
  'Esercizio',
  'Muscolo Target',
  'Serie',
  'Reps / Durata',
  'Carico Indicativo',
  'Recupero (s)',
  'Note Tecniche',
]);

export const SESSION_PDF_HEADERS: readonly string[] = Object.freeze([
  'Esercizio',
  'Serie',
  'Reps / Tenuta',
  'Carico (kg)',
  'Tonnellaggio (kg)',
  'Stato',
]);

export interface ReadOnlyPdfExportOptions {
  readonly tier?: TierLevel;
  readonly siloPartition?: DataSiloPartition;
  readonly autoDownload?: boolean;
  readonly exportService?: UnifiedExportService;
}

// ============================================================================
// FUNZIONI PUBBLICHE DI ESPORTAZIONE READ-ONLY
// ============================================================================

/**
 * Esporta una scheda pre-confezionata Tier 1 in formato PDF statico non modificabile
 * utilizzando `UnifiedExportService` (Blob binario iOS Safari safe, zero `window.open`).
 *
 * @param program Scheda pre-confezionata offline da esportare
 * @param options Opzioni opzionali per Tier, Silo e trigger download browser
 * @returns Risultato strutturato `UnifiedExportResult` con `format: 'pdf'` e `protected: false`
 */
export async function exportPrebuiltProgramReadOnlyPdf(
  program: PrebuiltProgramPreset,
  options: ReadOnlyPdfExportOptions = {}
): Promise<UnifiedExportResult> {
  const service = options.exportService ?? unifiedExportService;
  const tier: TierLevel = options.tier ?? 'tier1';
  const siloPartition: DataSiloPartition = options.siloPartition ?? SILO1_CONSUMER;
  const autoDownload = options.autoDownload ?? true;

  const rows = program.exercises.map((ex) => [
    sanitizeDisplayText(ex.exerciseName, 'Esercizio'),
    sanitizeDisplayText(ex.primaryMuscle, '-'),
    String(ex.sets),
    sanitizeDisplayText(ex.repsOrDuration, '-'),
    sanitizeDisplayText(ex.indicativeLoadLabel, '-'),
    `${formatNumericValue(ex.restSec, 0)} s`,
    sanitizeDisplayText(ex.technicalNote, '-'),
  ]);

  const subtitle =
    `${program.category} | ${program.sport} | ${program.frequencyPerWeek}x/sett | ` +
    `${program.estimatedDurationMin} min — ${program.staticRationale}`;

  return service.export({
    format: 'pdf',
    filename: `${program.id}_readonly`,
    tier,
    siloPartition,
    title: `${program.title} (Scheda Standard Read-Only)`,
    subtitle,
    headers: READONLY_PDF_HEADERS,
    rows,
    autoDownload,
  });
}

/**
 * Esporta in PDF statico il riepilogo certificato di una sessione conclusa nel Workout Player.
 *
 * @param card Card Certificata T7 generata a fine sessione
 * @param session Dati completi delle serie completate nella sessione
 * @param options Opzioni opzionali per Tier, Silo e trigger download browser
 * @returns Risultato strutturato `UnifiedExportResult` con `format: 'pdf'`
 */
export async function exportSessionSummaryReadOnlyPdf(
  card: CertifiedT7Card,
  session: CompletedWorkoutSession,
  options: ReadOnlyPdfExportOptions = {}
): Promise<UnifiedExportResult> {
  const service = options.exportService ?? unifiedExportService;
  const tier: TierLevel = options.tier ?? 'tier1';
  const siloPartition: DataSiloPartition = options.siloPartition ?? session.siloPartition;
  const autoDownload = options.autoDownload ?? true;

  const rows: string[][] = [];
  for (const ex of session.exercises) {
    for (const set of ex.sets) {
      const repsOrHold =
        set.mode === 'isometric'
          ? `${formatNumericValue(set.isometricSec, 0)}${NARROW_NO_BREAK_SPACE}s`
          : `${formatNumericValue(set.actualReps, 0)} reps`;
      const loadText = set.mode === 'isometric' ? 'Isometria' : formatLoad(set.loadKg);
      const setTonnage =
        set.completed && set.mode !== 'isometric' && set.loadKg > 0 && set.actualReps > 0
          ? formatLoad(set.loadKg * set.actualReps)
          : '0,0 kg';
      rows.push([
        sanitizeDisplayText(ex.exerciseName, 'Esercizio'),
        `#${set.setNumber}`,
        repsOrHold,
        loadText,
        setTonnage,
        set.completed ? 'Completata' : 'Saltata',
      ]);
    }
  }

  const subtitle =
    `Codice: ${card.certificationCode} | Tonnellaggio: ${formatLoad(card.totalVolumeKg)} | ` +
    `Durata: ${card.durationMin} min | PR rilevati: ${card.prCount}`;

  return service.export({
    format: 'pdf',
    filename: `${card.certificationCode}_sessione`,
    tier,
    siloPartition,
    title: `${card.sessionTitle} — Riepilogo Certificato T7`,
    subtitle,
    headers: SESSION_PDF_HEADERS,
    rows,
    autoDownload,
  });
}
