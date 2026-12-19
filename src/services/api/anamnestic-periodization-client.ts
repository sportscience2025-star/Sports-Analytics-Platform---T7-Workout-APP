/**
 * src/services/api/anamnestic-periodization-client.ts
 * Client orchestratore ADR-01 per Triage Anamnestico 119, Guardia Legale Art. 348 c.p.
 * e Periodizzazione Macrociclo 4-24 settimane Tier 2 (FLOW-3B #09: DUP / BLOCK, scarico -40%).
 *
 * Delega i motori clinici e di periodizzazione esclusivamente tramite `T7EngineAdapter`
 * (`createEngineClient()`), senza importare `src/logic/risk-analyzer.ts`, `src/logic/periodization.ts`
 * o `src/rag/` nei componenti UI.
 *
 * Conforme a:
 * - ADR-01: Thin-Client API Boundary.
 * - ADR-02: Isolamento Silos (`silo1_pro` Tier 2 / `silo2_club_bunker` Tier 3).
 * - GDPR Art. 9 & Art. 348 c.p.: Distinzione legale tra staff sanitario abilitato e preparatori/PT.
 * - Regola 01: TypeScript strict, zero any, zero emoji.
 * - Regola 02: Costanti in MAIUSCOLO, JSDoc completo.
 * - Regola 04: Fonti reali da `src/data/sources.ts`, zero RAG in Tier 2 (`ragUsed: false`).
 */

import type { ClinicalCategory, ClinicalCondition, RiskAnalysisProfile } from '../../types/clinical';
import type { FormattedExercise, PhaseBlueprint, WorkoutProgram, WorkoutSession } from '../../types/program';
import type { ScientificSource } from '../../types/rag';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  isOrthopedicRehabClinician,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import type { ClassifiedExerciseCollection } from '../../logic/risk-analyzer';
import { clinicalConditions } from '../../data/conditions';
import { scientificSources } from '../../data/sources';
import { createEngineClient } from './api-client';
import type { T7EngineAdapter } from './engine-adapter';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  ENDPOINT_CLINICAL_TRIAGE,
  ENDPOINT_PROGRAM_GENERATE,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
  type AnamnesticTriageRequest,
  type AnamnesticTriageResponse,
  type MacrocycleTier2Request,
  type MacrocycleTier2Response,
  type TernaryTriageSummary,
  type Tier2PeriodizationModel,
} from './contracts';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE TIER 2, SCARICO -40% E GUARDIA CLINICA
// ============================================================================

/** Durata minima ammessa per il macrociclo Tier 2 in settimane */
export const MIN_TIER2_MACROCYCLE_WEEKS = 4;

/** Durata massima ammessa per il macrociclo Tier 2 in settimane (6 mesi) */
export const MAX_TIER2_MACROCYCLE_WEEKS = 24;

/** Fattore di carico volumetrico applicato nelle settimane di scarico (-40% volume) */
export const DELOAD_VOLUME_FACTOR = 0.6;

/** Percentuale nominale di riduzione del volume nelle fasi di scarico */
export const DELOAD_VOLUME_REDUCTION_PCT = 40;

/** Quota deterministica di spiegazione AI/scientifica esposta in Tier 2 senza RAG */
export const TIER2_AI_QUOTA_PCT = 70;

/** Categorie cliniche critiche soggette a riserva sanitaria ex Art. 348 c.p. */
export const RESTRICTED_CLINICAL_CATEGORIES: readonly ClinicalCategory[] = Object.freeze([
  'neurologiche',
  'sistemiche',
  'post_chirurgiche',
]);

const MIN_TIER2_DAYS_PER_WEEK = 2;
const MAX_TIER2_DAYS_PER_WEEK = 6;
const MIN_DELOAD_SETS = 1;
const DEFAULT_BASE_SETS = 3;
const MAX_GROUNDED_SOURCES = 6;
const MIN_GROUNDED_SOURCES = 3;
const ONE_DECIMAL_SCALE = 10;
const PERCENT_FULL = 100;

const CATEGORY_LABELS_IT: Readonly<Record<ClinicalCategory, string>> = Object.freeze({
  arti_inferiori: 'Arti inferiori',
  sistemiche: 'Sistemiche',
  colonna: 'Colonna vertebrale',
  arti_superiori: 'Arti superiori',
  neurologiche: 'Neurologiche',
  post_chirurgiche: 'Post-chirurgiche',
  speciali: 'Speciali',
  altri_distretti: 'Altri distretti',
  reumatologiche: 'Reumatologiche',
});

const DUP_FOCUS_ROTATION: readonly string[] = Object.freeze([
  'DUP Forza Massimale & Controllo',
  'DUP Ipertrofia & Tensione Meccanica',
  'DUP Potenza & Velocità Esecutiva',
  'DUP Forza & Stabilità Distrettuale',
  'DUP Ipertrofia & Capacità Metabolica',
  'DUP Potenza & Coordinazione',
]);

const FALLBACK_CITATION_SOURCE_IDS: readonly string[] = Object.freeze([
  'sci_vbt_gonzalez_2017',
  'sci_hypertrophy_schoenfeld_2010',
  'sci_sprint_morin_2011',
  'sci_indiv_tourny_2019',
]);

// ============================================================================
// TIPI DI OUTPUT PER GUARDIA CLINICA, ANTI-LEAK E METRICHE VOLUME
// ============================================================================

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

// ============================================================================
// HELPER DI VALIDAZIONE, SCARICO, GUARDIA LEGALE E ANTI-LEAK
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
 * sollevando ApiGatewayError 403 Forbidden in caso di violazione.
 *
 * @param tier - Livello di abbonamento dichiarato
 * @param siloPartition - Partizione Silo associata alla richiesta
 * @param endpoint - Endpoint logico per diagnostica errore
 */
function assertTier2OrHigherAccess(
  tier: TierLevel | undefined,
  siloPartition: DataSiloPartition,
  endpoint: string
): void {
  if (tier === TIER_LEVEL_CONSUMER || siloPartition === SILO1_CONSUMER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      retryable: false,
      endpoint,
      message:
        'Accesso negato: il Triage Anamnestico 119 e la Periodizzazione 4-24 settimane richiedono almeno il piano Professionista.',
    });
  }
}

/**
 * Valida e normalizza la durata del macrociclo Tier 2 entro [MIN_TIER2_MACROCYCLE_WEEKS, MAX_TIER2_MACROCYCLE_WEEKS].
 * Solleva ApiGatewayError 422 se il valore non e un numero finito positivo.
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
function validateAndClampDaysPerWeek(rawDays: number): number {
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
 * @returns true se la fase e una fase di scarico/tapering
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
 * categorie ad alta criticita (`neurologiche`, `sistemiche`, `post_chirurgiche`) e se l'utente
 * possiede ruolo clinico ortopedico/riabilitativo abilitato (`isOrthopedicRehabClinician(role)`) e licenza clinica attiva.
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
function filterExcludedExercisesFromProgram(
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
 * Non usa mai RAG vettoriale e non genera DOI fittizi.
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
      score += 3;
    }
    if (source.pmid && source.pmid.trim().length > 0) {
      score += 2;
    }
    if (source.cebmLevel === '1a' || source.cebmLevel === '1b') {
      score += 2;
    }

    if (source.rules?.patientTypes?.includes(patientTypeFilter)) {
      score += 3;
    }
    if (
      params.isClinical &&
      (source.area === 'Clinico' || source.area === 'Riabilitazione' || source.area === 'Prevenzione Infortuni')
    ) {
      score += 4;
    }

    if (sportLower.length > 0 && source.rules?.sports?.some((s) => sportLower.includes(s.toLowerCase()) || s.toLowerCase().includes(sportLower))) {
      score += 3;
    }

    if (
      (goalLower.includes('forza') && (text.includes('strength') || text.includes('forza'))) ||
      (goalLower.includes('ipertrofia') && (text.includes('hypertrophy') || text.includes('ipertrofia'))) ||
      (goalLower.includes('potenza') && (text.includes('power') || text.includes('velocity') || text.includes('potenza')))
    ) {
      score += 2;
    }

    if (params.model === 'DUP' && (text.includes('undulating') || text.includes('ondulat') || text.includes('hypertrophy'))) {
      score += 3;
    }
    if (params.model === 'BLOCK' && (text.includes('block') || text.includes('taper') || text.includes('periodiz'))) {
      score += 3;
    }

    if (score > 0) {
      scored.push({ source, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const selected: ScientificSource[] = scored.slice(0, MAX_GROUNDED_SOURCES).map((item) => item.source);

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
function alignProgramToTier2Model(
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
          ex.category === 'Main' ? 4 : DEFAULT_BASE_SETS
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

// ============================================================================
// FUNZIONI ASINCRONE DI ORCHESTRAZIONE API GATEWAY (ADR-01)
// ============================================================================

/**
 * Esegue il Triage Anamnestico 119 tramite `T7EngineAdapter.analyzeClinicalRisk` (`POST /api/v1/clinical/triage-impact`),
 * costruisce il classificatore ternario (`EXCLUDED | ADAPTED | AVAILABLE`) e applica la guardia legale Art. 348 c.p.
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
 * il calcolo dello scarico -40% (`DELOAD_VOLUME_FACTOR = 0.6`), le citazioni reali da `src/data/sources.ts`
 * e la garanzia esplicita `ragUsed: false` (`TIER2_AI_QUOTA_PCT = 70`).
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
      message: "Modello di periodizzazione non valido per il piano Professionista: selezionare 'DUP' oppure 'BLOCK'.",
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
