/**
 * src/services/api/anamnestic-periodization/builders.ts
 *
 * Scopo:
 * Helper puri di validazione durata/frequenza, calcolo riduzione volume di scarico (-40%),
 * guardia legale Art. 348 c.p., riepilogo ternario del triage, filtro anti-leak esercizi esclusi,
 * metriche di volume, selezione deterministica fonti scientifiche e allineamento DUP/BLOCK.
 *
 * Usato da:
 * - `src/services/api/anamnestic-periodization-client.ts`
 *
 * Dipende da:
 * - `src/types/clinical.ts`
 * - `src/types/program.ts`
 * - `src/types/rag.ts`
 * - `src/types/tier.ts`
 * - `src/logic/risk-analyzer.ts` (solo tipo `ClassifiedExerciseCollection`)
 * - `src/data/sources.ts`
 * - `src/services/api/base-bff-client.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/anamnestic-periodization/constants.ts`
 * - `src/services/api/anamnestic-periodization/types.ts`
 *
 * Conforme a ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02/04.
 */

import type { ClinicalCategory, ClinicalCondition } from '../../../types/clinical';
import type {
  FormattedExercise,
  PhaseBlueprint,
  WorkoutProgram,
  WorkoutSession,
} from '../../../types/program';
import type { ScientificSource } from '../../../types/rag';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
  isOrthopedicRehabClinician,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../../types/tier';
import type { ClassifiedExerciseCollection } from '../../../logic/risk-analyzer';
import { scientificSources } from '../../../data/sources';
import { assertMinimumTier } from '../base-bff-client';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  ENDPOINT_PROGRAM_GENERATE,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  type TernaryTriageSummary,
  type Tier2PeriodizationModel,
} from '../contracts';
import {
  CATEGORY_LABELS_IT,
  DEFAULT_BASE_SETS,
  DELOAD_VOLUME_FACTOR,
  DUP_FOCUS_ROTATION,
  FALLBACK_CITATION_SOURCE_IDS,
  MAIN_EXERCISE_DELOAD_BASE_SETS,
  MAX_GROUNDED_SOURCES,
  MAX_TIER2_DAYS_PER_WEEK,
  MAX_TIER2_MACROCYCLE_WEEKS,
  MIN_DELOAD_SETS,
  MIN_GROUNDED_SOURCES,
  MIN_TIER2_DAYS_PER_WEEK,
  MIN_TIER2_MACROCYCLE_WEEKS,
  ONE_DECIMAL_SCALE,
  PERCENT_FULL,
  RESTRICTED_CLINICAL_CATEGORIES,
  SCORE_WEIGHT_CEBM_HIGH,
  SCORE_WEIGHT_CLINICAL_AREA,
  SCORE_WEIGHT_DOI,
  SCORE_WEIGHT_GOAL_MATCH,
  SCORE_WEIGHT_MODEL_MATCH,
  SCORE_WEIGHT_PATIENT_TYPE,
  SCORE_WEIGHT_PMID,
  SCORE_WEIGHT_SPORT_MATCH,
} from './constants';
import type {
  ClinicalRoleGuardResult,
  ExcludedExercisesVerificationResult,
  ProgramVolumeMetrics,
} from './types';

const TIER2_ACCESS_DENIED_MESSAGE =
  'Accesso negato: il Triage Anamnestico 119 e la Periodizzazione 4-24 settimane richiedono almeno il piano Professionista.';

/**
 * Risolve la partizione Silo consentita per Tier 2/3 impedendo accessi su Silo 1 Consumer o Silo 3 Research.
 *
 * @param tier - Livello abbonamento attivo
 * @param requestedSilo - Silo richiesto dal chiamante
 * @returns Partizione Silo valida (`silo1_pro` in Tier 2, `silo2_club_bunker` o `silo1_pro` in Tier 3)
 */
export function resolveTier2EffectiveSilo(
  tier: TierLevel,
  requestedSilo: DataSiloPartition
): DataSiloPartition {
  if (tier === TIER_LEVEL_ELITE && requestedSilo === SILO2_CLUB_BUNKER) {
    return SILO2_CLUB_BUNKER;
  }
  return SILO1_PRO;
}

/**
 * Verifica che la richiesta non provenga dal piano Tier 1 o da partizione Consumer,
 * riusando `assertMinimumTier` di `base-bff-client.ts` e sollevando 403 Forbidden su violazione.
 *
 * @param tier - Livello di abbonamento dichiarato
 * @param siloPartition - Partizione Silo associata alla richiesta
 * @param endpoint - Endpoint logico per diagnostica errore
 */
export function assertTier2OrHigherAccess(
  tier: TierLevel | undefined,
  siloPartition: DataSiloPartition,
  endpoint: string
): void {
  if (tier !== undefined) {
    assertMinimumTier({
      tier,
      minimumTier: TIER_LEVEL_PRO,
      endpoint,
      message: TIER2_ACCESS_DENIED_MESSAGE,
    });
  }

  if (siloPartition === SILO1_CONSUMER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      retryable: false,
      endpoint,
      message: TIER2_ACCESS_DENIED_MESSAGE,
    });
  }
}

/**
 * Valida e normalizza la durata del macrociclo Tier 2 entro [MIN_TIER2_MACROCYCLE_WEEKS, MAX_TIER2_MACROCYCLE_WEEKS].
 * Solleva ApiGatewayError 422 se il valore non è un numero finito positivo.
 *
 * @param rawWeeks - Numero di settimane richiesto
 * @returns Numero intero di settimane compreso tra 4 e 24
 */
export function validateAndClampTier2Weeks(rawWeeks: number): number {
  if (typeof rawWeeks !== 'number' || !Number.isFinite(rawWeeks) || rawWeeks <= 0) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      retryable: false,
      endpoint: ENDPOINT_PROGRAM_GENERATE,
      message: `Durata macrociclo non valida: inserire un numero finito compreso tra ${MIN_TIER2_MACROCYCLE_WEEKS} e ${MAX_TIER2_MACROCYCLE_WEEKS} settimane.`,
    });
  }

  const rounded = Math.round(rawWeeks);
  return Math.min(MAX_TIER2_MACROCYCLE_WEEKS, Math.max(MIN_TIER2_MACROCYCLE_WEEKS, rounded));
}

/**
 * Valida e limita la frequenza settimanale delle sedute entro [2, 6] giorni/settimana.
 *
 * @param rawDays - Frequenza settimanale richiesta
 * @returns Numero intero di giorni compreso tra 2 e 6
 */
export function validateAndClampDaysPerWeek(rawDays: number): number {
  if (typeof rawDays !== 'number' || !Number.isFinite(rawDays) || rawDays <= 0) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      retryable: false,
      endpoint: ENDPOINT_PROGRAM_GENERATE,
      message: `Frequenza settimanale non valida: inserire un valore compreso tra ${MIN_TIER2_DAYS_PER_WEEK} e ${MAX_TIER2_DAYS_PER_WEEK} sedute.`,
    });
  }
  return Math.min(MAX_TIER2_DAYS_PER_WEEK, Math.max(MIN_TIER2_DAYS_PER_WEEK, Math.round(rawDays)));
}

/**
 * Calcola il numero di serie ridotto per le settimane di scarico applicando `DELOAD_VOLUME_FACTOR` (0.6, -40%).
 * Garantisce almeno 1 serie valida anche su ingressi bassi o non finiti.
 *
 * @param baseSets - Numero di serie prescritte nelle settimane standard di carico
 * @returns Numero intero di serie ridotto per la settimana di scarico
 */
export function applyDeloadReductionToSets(baseSets: number): number {
  const safeBase =
    typeof baseSets === 'number' && Number.isFinite(baseSets) && baseSets > 0
      ? Math.round(baseSets)
      : DEFAULT_BASE_SETS;
  return Math.max(MIN_DELOAD_SETS, Math.round(safeBase * DELOAD_VOLUME_FACTOR));
}

/**
 * Determina in modo deterministico se una fase del macrociclo rappresenta una settimana o blocco di scarico/tapering.
 *
 * @param phase - Fase del programma `PhaseBlueprint`
 * @returns `true` se la fase è una fase di scarico/tapering
 */
export function isDeloadPhase(phase: PhaseBlueprint): boolean {
  const text = `${phase.name} ${phase.weeklyFocus}`.toLowerCase();
  return (
    text.includes('scarico') ||
    text.includes('tapering') ||
    text.includes('deload') ||
    text.includes('-40%')
  );
}

/**
 * Valuta la guardia normativa Art. 348 c.p. verificando se le condizioni selezionate includono
 * categorie ad alta criticità (`neurologiche`, `sistemiche`, `post_chirurgiche`) e se l'utente
 * possiede ruolo clinico ortopedico/riabilitativo abilitato e licenza clinica attiva.
 *
 * @param role - Ruolo RBAC dell'operatore corrente
 * @param hasClinicalLicense - Flag di abilitazione sanitaria attiva / iscrizione all'albo
 * @param selectedConditions - Patologie cliniche attive selezionate
 * @returns Esito guardia con flag `requiresClinicalSupervision` e messaggio Art. 348 c.p.
 */
export function evaluateClinicalRoleGuard(
  role: UserRole,
  hasClinicalLicense: boolean,
  selectedConditions: readonly ClinicalCondition[]
): ClinicalRoleGuardResult {
  const restrictedCategoriesSet = new Set<ClinicalCategory>();
  const restrictedConditionNames: string[] = [];

  for (const condition of selectedConditions) {
    if (RESTRICTED_CLINICAL_CATEGORIES.includes(condition.category)) {
      restrictedCategoriesSet.add(condition.category);
      restrictedConditionNames.push(condition.name);
    }
  }

  const restrictedCategoriesPresent = Array.from(restrictedCategoriesSet);
  if (restrictedCategoriesPresent.length === 0) {
    return {
      requiresClinicalSupervision: false,
      restrictedCategoriesPresent: [],
      warningMessage: undefined,
    };
  }

  const isLicensedClinician = isOrthopedicRehabClinician(role) && hasClinicalLicense === true;
  if (isLicensedClinician) {
    return {
      requiresClinicalSupervision: false,
      restrictedCategoriesPresent,
      warningMessage: undefined,
    };
  }

  const categoryNames = restrictedCategoriesPresent
    .map((cat) => CATEGORY_LABELS_IT[cat] ?? cat)
    .join(', ');
  const conditionsList = restrictedConditionNames.join(', ');

  return {
    requiresClinicalSupervision: true,
    restrictedCategoriesPresent,
    warningMessage:
      `TUTELA NORMATIVA ART. 348 C.P. (Esercizio abusivo di professione sanitaria): le patologie selezionate (${conditionsList}) rientrano nelle categorie cliniche critiche [${categoryNames}]. ` +
      'La diagnosi e la prescrizione terapeutica/riabilitativa sono riservate per legge a professionisti sanitari abilitati (Medico, Fisioterapista iscritti all\'albo). ' +
      'Un preparatore atletico o personal trainer non sanitario deve operare esclusivamente sotto supervisione diretta e nulla osta scritto dello staff clinico.',
  };
}

/**
 * Costruisce il riepilogo del classificatore ternario (`EXCLUDED`, `ADAPTED`, `AVAILABLE`)
 * a partire dai bucket restituiti dal triage clinico.
 *
 * @param classifiedExercises - Collezione tripartita restituita dall'API triage
 * @returns Oggetto `TernaryTriageSummary` con contatori e liste di esclusi/adattati
 */
export function buildTernaryTriageSummary(
  classifiedExercises: ClassifiedExerciseCollection
): TernaryTriageSummary {
  return {
    excludedCount: classifiedExercises.excluded.length,
    adaptedCount: classifiedExercises.adapted.length,
    availableCount: classifiedExercises.available.length,
    excludedItems: classifiedExercises.excluded,
    adaptedItems: classifiedExercises.adapted,
  };
}

/**
 * Verifica rigorosamente che nessun esercizio classificato come `EXCLUDED` compaia in warmup,
 * esercizi principali/accessori o cooldown di alcuna seduta del programma generato.
 *
 * @param program - Programma di allenamento generato
 * @param classifiedExercises - Classificazione ternaria restituita dal triage clinico
 * @returns Risultato della verifica anti-leak con elenco di eventuali ID violati
 */
export function verifyNoExcludedExercises(
  program: WorkoutProgram,
  classifiedExercises: ClassifiedExerciseCollection
): ExcludedExercisesVerificationResult {
  const excludedIds = new Set(
    classifiedExercises.excluded.map((ex) => ex.id.trim().toLowerCase())
  );

  if (excludedIds.size === 0) {
    return { valid: true, leakedExerciseIds: [] };
  }

  const leaked = new Set<string>();
  for (const phase of program.phases) {
    for (const session of phase.sessions) {
      const allItems: readonly FormattedExercise[] = [
        ...session.warmup,
        ...session.exercises,
        ...session.cooldown,
      ];
      for (const item of allItems) {
        const normalizedId = item.id.trim().toLowerCase();
        if (excludedIds.has(normalizedId)) {
          leaked.add(item.id);
        }
      }
    }
  }

  const leakedExerciseIds = Array.from(leaked);
  return {
    valid: leakedExerciseIds.length === 0,
    leakedExerciseIds,
  };
}

/**
 * Rimuove qualsiasi esercizio appartenente a `classifiedExercises.excluded` da tutte le sedute
 * del programma (senza mai eseguire fallback silenziosi sul catalogo non filtrato).
 *
 * @param program - Programma di allenamento restituito dall'adapter
 * @param classifiedExercises - Classificazione ternaria del triage clinico
 * @returns Programma sanitizzato garantito privo di esercizi `EXCLUDED`
 */
export function filterExcludedExercisesFromProgram(
  program: WorkoutProgram,
  classifiedExercises: ClassifiedExerciseCollection
): WorkoutProgram {
  const excludedIds = new Set(
    classifiedExercises.excluded.map((ex) => ex.id.trim().toLowerCase())
  );

  if (excludedIds.size === 0) {
    return program;
  }

  const sanitizeList = (items: readonly FormattedExercise[]): FormattedExercise[] =>
    items.filter((item) => !excludedIds.has(item.id.trim().toLowerCase()));

  const sanitizedPhases: PhaseBlueprint[] = program.phases.map((phase) => ({
    ...phase,
    sessions: phase.sessions.map((session): WorkoutSession => ({
      ...session,
      warmup: sanitizeList(session.warmup),
      exercises: sanitizeList(session.exercises),
      cooldown: sanitizeList(session.cooldown),
    })),
  }));

  return {
    ...program,
    phases: sanitizedPhases,
  };
}

/**
 * Calcola le metriche aggregate di volume settimanale, identificando le settimane di scarico
 * e verificando la riduzione effettiva rispetto alle settimane di carico standard.
 *
 * @param program - Macrociclo `WorkoutProgram` strutturato per fasi
 * @returns Metriche volumetriche `ProgramVolumeMetrics`
 */
export function computeProgramVolumeMetrics(program: WorkoutProgram): ProgramVolumeMetrics {
  const deloadWeekNumbers: number[] = [];
  let weekCursor = 1;
  let loadingWeeks = 0;
  let deloadWeeks = 0;
  let totalLoadingWeeklySets = 0;
  let totalDeloadWeeklySets = 0;

  for (const phase of program.phases) {
    const weeksInPhase = Math.max(0, Math.round(phase.durationWeeks));
    const phaseWeeklySets = phase.sessions.reduce(
      (sessionSum, session) =>
        sessionSum +
        session.exercises.reduce(
          (exSum, ex) => exSum + (Number.isFinite(ex.sets) && ex.sets > 0 ? ex.sets : 0),
          0
        ),
      0
    );

    const phaseIsDeload = isDeloadPhase(phase);
    for (let w = 0; w < weeksInPhase; w++) {
      if (phaseIsDeload) {
        deloadWeekNumbers.push(weekCursor);
      }
      weekCursor += 1;
    }

    if (phaseIsDeload) {
      deloadWeeks += weeksInPhase;
      totalDeloadWeeklySets += phaseWeeklySets * weeksInPhase;
    } else {
      loadingWeeks += weeksInPhase;
      totalLoadingWeeklySets += phaseWeeklySets * weeksInPhase;
    }
  }

  const avgWeeklySetsLoading =
    loadingWeeks > 0
      ? Math.round((totalLoadingWeeklySets / loadingWeeks) * ONE_DECIMAL_SCALE) / ONE_DECIMAL_SCALE
      : 0;
  const avgWeeklySetsDeload =
    deloadWeeks > 0
      ? Math.round((totalDeloadWeeklySets / deloadWeeks) * ONE_DECIMAL_SCALE) / ONE_DECIMAL_SCALE
      : 0;
  const observedDeloadReductionPct =
    avgWeeklySetsLoading > 0
      ? Math.round(
          ((avgWeeklySetsLoading - avgWeeklySetsDeload) / avgWeeklySetsLoading) *
            PERCENT_FULL *
            ONE_DECIMAL_SCALE
        ) / ONE_DECIMAL_SCALE
      : 0;

  return {
    totalWeeks: loadingWeeks + deloadWeeks,
    loadingWeeks,
    deloadWeeks,
    deloadWeekNumbers,
    avgWeeklySetsLoading,
    avgWeeklySetsDeload,
    observedDeloadReductionPct,
    configuredDeloadFactor: DELOAD_VOLUME_FACTOR,
  };
}

/**
 * Seleziona deterministicamente fonti peer-reviewed reali da `src/data/sources.ts`
 * per alimentare la spiegazione AI deterministica del 70% in Tier 2 (`ragUsed: false`).
 *
 * @param params - Contesto clinico, sport, obiettivo e modello DUP/BLOCK
 * @returns Elenco immutabile di `ScientificSource` reali
 */
export function selectGroundedTier2Sources(params: {
  readonly isClinical: boolean;
  readonly sport: string;
  readonly goal: string;
  readonly model: Tier2PeriodizationModel;
}): readonly ScientificSource[] {
  const sportLower = params.sport.trim().toLowerCase();
  const goalLower = params.goal.trim().toLowerCase();
  const patientTypeFilter = params.isClinical ? 'Clinico' : 'Atleta';

  const scored: Array<{ readonly source: ScientificSource; readonly score: number }> = [];

  for (const source of scientificSources) {
    let score = 0;
    const text = `${source.title} ${source.area} ${source.abstract}`.toLowerCase();

    if (source.doi && source.doi.trim().length > 0) {
      score += SCORE_WEIGHT_DOI;
    }
    if (source.pmid && source.pmid.trim().length > 0) {
      score += SCORE_WEIGHT_PMID;
    }
    if (source.cebmLevel === '1a' || source.cebmLevel === '1b') {
      score += SCORE_WEIGHT_CEBM_HIGH;
    }

    if (source.rules?.patientTypes?.includes(patientTypeFilter)) {
      score += SCORE_WEIGHT_PATIENT_TYPE;
    }
    if (
      params.isClinical &&
      (source.area === 'Clinico' ||
        source.area === 'Riabilitazione' ||
        source.area === 'Prevenzione Infortuni')
    ) {
      score += SCORE_WEIGHT_CLINICAL_AREA;
    }

    if (
      sportLower.length > 0 &&
      source.rules?.sports?.some(
        (s) => sportLower.includes(s.toLowerCase()) || s.toLowerCase().includes(sportLower)
      )
    ) {
      score += SCORE_WEIGHT_SPORT_MATCH;
    }

    if (
      (goalLower.includes('forza') && (text.includes('strength') || text.includes('forza'))) ||
      (goalLower.includes('ipertrofia') &&
        (text.includes('hypertrophy') || text.includes('ipertrofia'))) ||
      (goalLower.includes('potenza') &&
        (text.includes('power') || text.includes('velocity') || text.includes('potenza')))
    ) {
      score += SCORE_WEIGHT_GOAL_MATCH;
    }

    if (
      params.model === 'DUP' &&
      (text.includes('undulating') || text.includes('ondulat') || text.includes('hypertrophy'))
    ) {
      score += SCORE_WEIGHT_MODEL_MATCH;
    }
    if (
      params.model === 'BLOCK' &&
      (text.includes('block') || text.includes('taper') || text.includes('periodiz'))
    ) {
      score += SCORE_WEIGHT_MODEL_MATCH;
    }

    if (score > 0) {
      scored.push({ source, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const selected: ScientificSource[] = scored
    .slice(0, MAX_GROUNDED_SOURCES)
    .map((item) => item.source);

  if (selected.length < MIN_GROUNDED_SOURCES) {
    for (const fallbackId of FALLBACK_CITATION_SOURCE_IDS) {
      if (selected.length >= MAX_GROUNDED_SOURCES) {
        break;
      }
      const found = scientificSources.find((s) => s.id === fallbackId);
      if (found && !selected.some((existing) => existing.id === found.id)) {
        selected.push(found);
      }
    }
  }

  return selected;
}

/**
 * Adatta la struttura delle fasi e i titoli/focus di seduta al modello scelto (`DUP` | `BLOCK`)
 * preservando integralmente la sicurezza clinica, i vincoli ROM, gli RPE cap e il volume di scarico (-40%).
 *
 * @param program - Programma base restituito da `adapter.generateProgram`
 * @param model - Modello esplicito richiesto in Tier 2 (`DUP` | `BLOCK`)
 * @param durationWeeks - Durata validata in [4, 24]
 * @param daysPerWeek - Frequenza settimanale validata in [2, 6]
 * @param injuryHistoryNotes - Note anamnestiche inserite dall'operatore
 * @returns Programma allineato al modello richiesto
 */
export function alignProgramToTier2Model(
  program: WorkoutProgram,
  model: Tier2PeriodizationModel,
  durationWeeks: number,
  daysPerWeek: number,
  injuryHistoryNotes: string
): WorkoutProgram {
  const modelLabel =
    model === 'DUP'
      ? 'Daily Undulating Periodization (DUP - Ondulata Giornaliera)'
      : 'Periodizzazione a Blocchi Concentrati (BLOCK - Issurin)';

  const alignedPhases: PhaseBlueprint[] = program.phases.map((phase, phaseArrayIdx) => {
    const deload = isDeloadPhase(phase);
    const updatedSessions: WorkoutSession[] = phase.sessions.map((session, sessionIdx) => {
      const updatedExercises: FormattedExercise[] = session.exercises.map((ex) => {
        if (!deload) {
          return ex;
        }
        // Garantisce che anche in caso di adapter mock il volume di scarico rispetti DELOAD_VOLUME_FACTOR
        const targetDeloadSets = applyDeloadReductionToSets(
          ex.category === 'Main' ? MAIN_EXERCISE_DELOAD_BASE_SETS : DEFAULT_BASE_SETS
        );
        return {
          ...ex,
          sets: Math.min(ex.sets, targetDeloadSets),
        };
      });

      const nextFocus =
        model === 'DUP' && !deload
          ? `${DUP_FOCUS_ROTATION[sessionIdx % DUP_FOCUS_ROTATION.length]} | ${session.focus}`
          : session.focus;

      return {
        ...session,
        focus: nextFocus,
        exercises: updatedExercises,
      };
    });

    const phaseTitleSuffix =
      model === 'DUP' && !deload && !phase.name.includes('DUP')
        ? ` [DUP Mesociclo ${phaseArrayIdx + 1}]`
        : model === 'BLOCK' && !deload && !phase.name.includes('BLOCK')
          ? ` [BLOCK Mesociclo ${phaseArrayIdx + 1}]`
          : '';

    return {
      ...phase,
      name: `${phase.name}${phaseTitleSuffix}`,
      sessions: updatedSessions,
    };
  });

  const cleanNotes = injuryHistoryNotes.trim();
  const athleteProfileWithHistory =
    cleanNotes.length > 0
      ? `${program.rationale.athleteProfile} Anamnesi integrata: ${cleanNotes}`
      : program.rationale.athleteProfile;

  return {
    ...program,
    durationWeeks,
    totalWeeks: durationWeeks,
    daysPerWeek,
    periodizationMethod: model,
    phases: alignedPhases,
    rationale: {
      ...program.rationale,
      athleteProfile: athleteProfileWithHistory,
      periodizationArchitecture: `${modelLabel}. ${program.rationale.periodizationArchitecture}`,
    },
  };
}
