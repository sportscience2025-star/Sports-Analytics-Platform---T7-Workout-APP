/**
 * src/services/api/anamnestic-periodization-client.ts
 *
 * Scopo:
 * Facade orchestratrice ADR-01 per Triage Anamnestico 119, Guardia Legale Art. 348 c.p.
 * e Periodizzazione Macrociclo 4-24 settimane Tier 2 (FLOW-3B #09: DUP / BLOCK, scarico -40%).
 * Riesporta costanti, tipi e helper dai moduli in `src/services/api/anamnestic-periodization/`
 * e delega i motori clinici/periodizzazione esclusivamente tramite `T7EngineAdapter`.
 *
 * Usato da:
 * - `src/services/api/index.ts`
 * - `src/components/wizard/WorkoutWizardView.tsx`
 * - `src/features/programming/AnamnesticTriageWizard.tsx`
 * - `src/features/programming/MacrocyclePeriodizationView.tsx`
 * - `tests/anamnestic-periodization.test.ts`
 *
 * Dipende da:
 * - `src/types/clinical.ts`
 * - `src/data/conditions.ts`
 * - `src/services/api/api-client.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/anamnestic-periodization/*`
 *
 * Conforme a ADR-01, ADR-02, GDPR Art. 9, Art. 348 c.p., Regole 01/02/04.
 */

import type { RiskAnalysisProfile } from '../../types/clinical';
import { clinicalConditions } from '../../data/conditions';
import { createEngineClient } from './api-client';
import type { T7EngineAdapter } from './engine-adapter';
import {
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  ENDPOINT_CLINICAL_TRIAGE,
  ENDPOINT_PROGRAM_GENERATE,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  type AnamnesticTriageRequest,
  type AnamnesticTriageResponse,
  type MacrocycleTier2Request,
  type MacrocycleTier2Response,
} from './contracts';
import {
  alignProgramToTier2Model,
  assertTier2OrHigherAccess,
  buildTernaryTriageSummary,
  computeProgramVolumeMetrics,
  evaluateClinicalRoleGuard,
  filterExcludedExercisesFromProgram,
  resolveTier2EffectiveSilo,
  selectGroundedTier2Sources,
  validateAndClampDaysPerWeek,
  validateAndClampTier2Weeks,
  verifyNoExcludedExercises,
} from './anamnestic-periodization/builders';
import {
  DELOAD_VOLUME_FACTOR,
  TIER2_AI_QUOTA_PCT,
} from './anamnestic-periodization/constants';

export {
  DELOAD_VOLUME_FACTOR,
  DELOAD_VOLUME_REDUCTION_PCT,
  MAX_TIER2_MACROCYCLE_WEEKS,
  MIN_TIER2_MACROCYCLE_WEEKS,
  RESTRICTED_CLINICAL_CATEGORIES,
  TIER2_AI_QUOTA_PCT,
} from './anamnestic-periodization/constants';

export type {
  ClinicalRoleGuardResult,
  ExcludedExercisesVerificationResult,
  ProgramVolumeMetrics,
} from './anamnestic-periodization/types';

export {
  applyDeloadReductionToSets,
  buildTernaryTriageSummary,
  computeProgramVolumeMetrics,
  evaluateClinicalRoleGuard,
  isDeloadPhase,
  resolveTier2EffectiveSilo,
  selectGroundedTier2Sources,
  validateAndClampTier2Weeks,
  verifyNoExcludedExercises,
} from './anamnestic-periodization/builders';

// ============================================================================
// FACTORY & FUNZIONI ASINCRONE DI ORCHESTRAZIONE API GATEWAY (ADR-01)
// ============================================================================

/**
 * Crea un adapter API standard tramite `createEngineClient()` rispettando ADR-01.
 *
 * @returns Istanza attiva di `T7EngineAdapter`
 */
export function createAnamnesticEngineAdapter(): T7EngineAdapter {
  return createEngineClient();
}

/**
 * Esegue il Triage Anamnestico 119 tramite `T7EngineAdapter.analyzeClinicalRisk`
 * (`POST /api/v1/clinical/triage-impact`), costruisce il classificatore ternario
 * (`EXCLUDED | ADAPTED | AVAILABLE`) e applica la guardia legale Art. 348 c.p.
 *
 * @param adapter - Adapter API conforme a `T7EngineAdapter`
 * @param request - Payload di richiesta triage anamnestico 119
 * @returns Risposta strutturata `AnamnesticTriageResponse`
 */
export async function runAnamnesticTriage119(
  adapter: T7EngineAdapter,
  request: AnamnesticTriageRequest
): Promise<AnamnesticTriageResponse> {
  assertTier2OrHigherAccess(request.tier, request.siloPartition, ENDPOINT_CLINICAL_TRIAGE);

  const effectiveSilo = resolveTier2EffectiveSilo(
    request.tier ?? 'tier2',
    request.siloPartition
  );

  const clinicalResponse = await adapter.analyzeClinicalRisk({
    athleteId: request.athleteId,
    selectedConditionIds: request.selectedConditionIds,
    allConditions: clinicalConditions,
    siloPartition: effectiveSilo,
  });

  const { riskProfile, activeConditions, classifiedExercises } = clinicalResponse.data;
  const summary = buildTernaryTriageSummary(classifiedExercises);
  const guard = evaluateClinicalRoleGuard(
    request.role,
    request.hasClinicalLicense,
    activeConditions
  );

  const trimmedHistory = request.injuryHistoryNotes.trim();
  const enrichedRiskProfile: RiskAnalysisProfile =
    trimmedHistory.length > 0
      ? {
          ...riskProfile,
          notes: [...riskProfile.notes, `Note anamnestiche pregresse: ${trimmedHistory}`],
        }
      : riskProfile;

  return {
    riskProfile: enrichedRiskProfile,
    activeConditions,
    classifiedExercises,
    summary,
    clinicalGuardWarning: guard.warningMessage,
    requiresClinicalSupervision: guard.requiresClinicalSupervision,
  };
}

/**
 * Genera il macrociclo periodizzato Tier 2 (4-24 settimane, modelli DUP o BLOCK)
 * integrando il triage anamnestico 119, la verifica anti-leak sugli esercizi esclusi,
 * il calcolo dello scarico -40% (`DELOAD_VOLUME_FACTOR = 0.6`), le citazioni reali da
 * `src/data/sources.ts` e la garanzia esplicita `ragUsed: false` (`TIER2_AI_QUOTA_PCT = 70`).
 *
 * @param adapter - Adapter API conforme a `T7EngineAdapter`
 * @param request - Payload completo di configurazione macrociclo Tier 2
 * @returns Risposta completa `MacrocycleTier2Response` pronta per UI ed export
 */
export async function generateTier2Macrocycle(
  adapter: T7EngineAdapter,
  request: MacrocycleTier2Request
): Promise<MacrocycleTier2Response> {
  assertTier2OrHigherAccess(request.tier, request.siloPartition, ENDPOINT_PROGRAM_GENERATE);

  if (request.model !== 'DUP' && request.model !== 'BLOCK') {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      retryable: false,
      endpoint: ENDPOINT_PROGRAM_GENERATE,
      message:
        "Modello di periodizzazione non valido per il piano Professionista: selezionare 'DUP' oppure 'BLOCK'.",
    });
  }

  const validatedWeeks = validateAndClampTier2Weeks(request.durationWeeks);
  const validatedDays = validateAndClampDaysPerWeek(request.daysPerWeek);
  const effectiveSilo = resolveTier2EffectiveSilo(request.tier, request.siloPartition);

  const triage = await runAnamnesticTriage119(adapter, {
    athleteId: request.athleteId,
    selectedConditionIds: request.selectedConditionIds,
    injuryHistoryNotes: request.injuryHistoryNotes,
    role: request.role,
    hasClinicalLicense: request.hasClinicalLicense,
    siloPartition: effectiveSilo,
    tier: request.tier,
  });

  const isClinical =
    triage.activeConditions.length > 0 ||
    request.patientType === 'Clinico' ||
    request.patientType === 'Clinico_Anziano';

  const effectivePatientType: MacrocycleTier2Request['patientType'] =
    request.patientType === 'Clinico_Anziano'
      ? 'Clinico_Anziano'
      : isClinical
        ? 'Clinico'
        : request.patientType;

  const generationResponse = await adapter.generateProgram({
    athleteId: request.athleteId,
    params: {
      athleteName: request.athleteName.trim() || 'Atleta T7',
      patientType: effectivePatientType,
      sport: request.sport.trim() || 'Preparazione Atletica',
      level: request.level,
      goal: request.goal,
      weeks: validatedWeeks,
      days: validatedDays,
    },
    riskProfile: triage.riskProfile,
    selectedConditions: [...triage.activeConditions],
    siloPartition: effectiveSilo,
  });

  const sanitizedProgram = filterExcludedExercisesFromProgram(
    generationResponse.data.program,
    triage.classifiedExercises
  );
  const verification = verifyNoExcludedExercises(sanitizedProgram, triage.classifiedExercises);
  if (!verification.valid) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      retryable: false,
      endpoint: ENDPOINT_PROGRAM_GENERATE,
      message: `Violazione sicurezza clinica: esercizi esclusi rilevati nel programma (${verification.leakedExerciseIds.join(', ')}).`,
    });
  }

  const alignedProgram = alignProgramToTier2Model(
    sanitizedProgram,
    request.model,
    validatedWeeks,
    validatedDays,
    request.injuryHistoryNotes
  );

  const volumeMetrics = computeProgramVolumeMetrics(alignedProgram);
  const groundedSources = selectGroundedTier2Sources({
    isClinical,
    sport: request.sport,
    goal: request.goal,
    model: request.model,
  });

  return {
    program: alignedProgram,
    triage,
    deloadVolumeFactor: DELOAD_VOLUME_FACTOR,
    deloadWeekNumbers: volumeMetrics.deloadWeekNumbers,
    aiQuotaPct: TIER2_AI_QUOTA_PCT,
    ragUsed: false,
    groundedSourceIds: groundedSources.map((source) => source.id),
    groundedSources,
  };
}
