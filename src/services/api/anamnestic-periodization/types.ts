/**
 * src/services/api/anamnestic-periodization/types.ts
 *
 * Scopo:
 * Interfacce di output per la guardia legale Art. 348 c.p., la verifica anti-leak degli esercizi
 * esclusi dal triage clinico e le metriche volumetriche aggregate del macrociclo Tier 2.
 *
 * Usato da:
 * - `src/services/api/anamnestic-periodization/builders.ts`
 * - `src/services/api/anamnestic-periodization-client.ts`
 *
 * Dipende da:
 * - `src/types/clinical.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02.
 */

import type { ClinicalCategory } from '../../../types/clinical';

/** Esito della valutazione normativa Art. 348 c.p. sul ruolo RBAC e le patologie attive */
export interface ClinicalRoleGuardResult {
  readonly requiresClinicalSupervision: boolean;
  readonly restrictedCategoriesPresent: readonly ClinicalCategory[];
  readonly warningMessage?: string;
}

/** Risultato della verifica anti-leak contro gli esercizi esclusi dal triage clinico */
export interface ExcludedExercisesVerificationResult {
  readonly valid: boolean;
  readonly leakedExerciseIds: readonly string[];
}

/** Metriche aggregate di volume e scarico del macrociclo */
export interface ProgramVolumeMetrics {
  readonly totalWeeks: number;
  readonly loadingWeeks: number;
  readonly deloadWeeks: number;
  readonly deloadWeekNumbers: readonly number[];
  readonly avgWeeklySetsLoading: number;
  readonly avgWeeklySetsDeload: number;
  readonly observedDeloadReductionPct: number;
  readonly configuredDeloadFactor: number;
}
