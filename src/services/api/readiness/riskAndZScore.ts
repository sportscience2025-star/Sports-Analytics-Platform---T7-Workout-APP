/**
 * src/services/api/readiness/riskAndZScore.ts
 *
 * Scopo:
 * Guardia RBAC/Tier 3/Silo 2 della sezione Readiness, calcolo Robust Z-Score MAD con fallback MeanAD
 * (Pilastro 4), valutazione rischio infortuni a due fasi con Red Flag deterministiche (Pilastro 5),
 * modulazione selettiva dei carichi (Pilastro 6) e generatore input predefinito per atleta.
 *
 * Usato da:
 * - `src/services/api/readiness-client.ts`
 *
 * Dipende da:
 * - `src/types/athlete.ts`
 * - `src/types/readiness.ts`
 * - `src/types/tier.ts`
 * - `src/components/common/ClinicalRedFlagAlert.tsx`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/readiness/constants.ts`
 * - `src/services/api/readiness/types.ts`
 * - `src/services/api/readiness/pvtbAnalytics.ts`
 */

import type { Athlete } from '../../../types/athlete';
import type {
  DecoupledSubScores,
  InjuryAlertLevel,
  InjuryRiskEvaluation,
  PvtBMetrics,
  TrainingReadinessComposite,
} from '../../../types/readiness';
import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  isBunkerStaffRole,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../../types/tier';
import type { ClinicalRedFlagPayload } from '../../../components/common/ClinicalRedFlagAlert';
import {
  API_ERROR_CODE_FORBIDDEN,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
} from '../contracts';
import {
  ACWR_HARD_STOP_THRESHOLD,
  ACWR_RED_FLAG_THRESHOLD,
  ASYMMETRY_HARD_STOP_PCT,
  ASYMMETRY_RED_FLAG_PCT,
  BASELINE_ROLLING_WINDOW_DAYS,
  COMPOSITE_DOMAIN_WEIGHT,
  DOMAIN_CAUTION_THRESHOLD,
  DOMAIN_OVERLOAD_THRESHOLD,
  ENDPOINT_READINESS_EVALUATE,
  ERR_READINESS_ROLE_DENIED,
  ERR_READINESS_SILO2_REQUIRED,
  ERR_READINESS_TIER3_ONLY,
  MAD_NORMAL_CONSISTENCY_CONSTANT,
  MEAN_AD_CONSISTENCY_CONSTANT,
  MIN_BASELINE_SAMPLES,
  NEURAL_ZSCORE_RED_FLAG,
  PVTB_LAPSES_RED_FLAG_COUNT,
  RED_FLAG_MIN_MULTI_TRIGGER,
  TWO_PHASE_RATIONALE_MAX_PCT,
} from './constants';
import {
  clampScore,
  compareDualTestingProtocols,
  computeMean,
  computeMedianFromSorted,
  computePvtBMetricsFromTrials,
  mapSubScoresToFourDomains,
  round1,
  round3,
} from './pvtbAnalytics';
import type {
  BaselineCalibrationStatus,
  LoadModulationRecommendation,
  ReadinessEvaluationInput,
  ReadinessEvaluationResponse,
  ReadinessFourDomainsView,
  RedFlagTrigger,
  RobustZScoreResult,
  ZScoreDirection,
} from './types';

// ============================================================================
// GUARDIA DI ACCESSO TIER 3 / SILO 2 / RBAC BUNKER STAFF
// ============================================================================

/**
 * Verifica in modo rigoroso che il chiamante soddisfi i vincoli Tier 3 Elite Club,
 * partizione `silo2_club_bunker` e ruolo staff operativo (`isBunkerStaffRole`).
 * Esclude esplicitamente `'athlete'` e `'researcher'`, lanciando `ApiGatewayError` 403.
 *
 * @param tier - Piano abbonamento attivo
 * @param siloPartition - Partizione logica dichiarata
 * @param role - Ruolo RBAC dell'utente corrente
 * @param endpoint - Endpoint gateway per diagnostica
 * @param requestId - Identificativo richiesta opzionale
 */
export function assertReadinessTier3Access(
  tier: TierLevel,
  siloPartition: DataSiloPartition,
  role: UserRole,
  endpoint: string,
  requestId?: string
): void {
  if (tier !== TIER_LEVEL_ELITE) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Sezione Readiness avanzata a 6 Pilastri riservata esclusivamente al piano Club Elite.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_READINESS_TIER3_ONLY },
    });
  }

  if (siloPartition !== SILO2_CLUB_BUNKER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Contesto dati protetto del club obbligatorio per il monitoraggio readiness.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_READINESS_SILO2_REQUIRED },
    });
  }

  if (!isBunkerStaffRole(role)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Accesso riservato allo staff tecnico e sanitario autorizzato del club.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_READINESS_ROLE_DENIED, role },
    });
  }
}

// ============================================================================
// PILASTRO 4: ROBUST Z-SCORE MAD CON GESTIONE SINGOLARITA & CALIBRAZIONE
// ============================================================================

/**
 * Calcola lo Z-Score robusto basato su Mediana e MAD (costante di consistenza normale 1.4826).
 * - Se `historicalSamples.length < MIN_BASELINE_SAMPLES` (7): restituisce stato `'CALIBRATING_BASELINE'`,
 *   `robustZScore: 0`, `medianAbsoluteDeviation: 0`.
 * - Se `MAD === 0` (singolarità da serie piatta): applica fallback `MEAN_AD_CONSISTENCY_CONSTANT * MeanAD` (1.2533 * MeanAD);
 *   se ancora 0, restituisce `robustZScore: 0` garantendo assenza totale di `NaN` o divisioni per zero.
 *
 * @param metricName - Nome leggibile della metrica monitorata
 * @param currentValue - Valore odierno della metrica
 * @param historicalSamples - Serie storica individuale (finestra mobile 28 giorni)
 * @param windowDays - Ampiezza della finestra rolling in giorni (default 28)
 * @param direction - Direzione interpretativa opzionale (`higher_is_better` / `lower_is_better`)
 * @returns Risultato statistico robusto completo di stato di calibrazione
 */
export function computeRobustZScoreWindow(
  metricName: string,
  currentValue: number,
  historicalSamples: readonly number[],
  windowDays: number = BASELINE_ROLLING_WINDOW_DAYS,
  direction?: ZScoreDirection
): RobustZScoreResult {
  const finiteSamples = historicalSamples.filter((v) => Number.isFinite(v));
  const safeCurrent = Number.isFinite(currentValue) ? currentValue : 0;
  const safeWindowDays =
    Number.isFinite(windowDays) && windowDays > 0
      ? Math.round(windowDays)
      : BASELINE_ROLLING_WINDOW_DAYS;

  if (finiteSamples.length < MIN_BASELINE_SAMPLES) {
    const partialSorted = [...finiteSamples].sort((a, b) => a - b);
    const partialMedian =
      partialSorted.length > 0 ? round3(computeMedianFromSorted(partialSorted)) : 0;

    return {
      metricName,
      median: partialMedian,
      medianAbsoluteDeviation: 0,
      robustZScore: 0,
      windowDays: safeWindowDays,
      baselineStatus: 'CALIBRATING_BASELINE',
      sampleCount: finiteSamples.length,
      minRequiredSamples: MIN_BASELINE_SAMPLES,
      usedMeanAdFallback: false,
      ...(direction ? { direction } : {}),
    };
  }

  const sorted = [...finiteSamples].sort((a, b) => a - b);
  const median = computeMedianFromSorted(sorted);
  const absDeviations = sorted.map((val) => Math.abs(val - median));
  const sortedDeviations = [...absDeviations].sort((a, b) => a - b);
  const mad = computeMedianFromSorted(sortedDeviations);

  let robustZScore = 0;
  let usedMeanAdFallback = false;

  if (mad > 0) {
    const scale = mad * MAD_NORMAL_CONSISTENCY_CONSTANT;
    robustZScore = scale > 0 ? (safeCurrent - median) / scale : 0;
  } else {
    usedMeanAdFallback = true;
    const meanAd = computeMean(absDeviations);
    const fallbackScale = MEAN_AD_CONSISTENCY_CONSTANT * meanAd;
    robustZScore = fallbackScale > 0 ? (safeCurrent - median) / fallbackScale : 0;
  }

  const safeZScore = Number.isFinite(robustZScore) ? round3(robustZScore) : 0;

  return {
    metricName,
    median: round3(median),
    medianAbsoluteDeviation: round3(mad),
    robustZScore: safeZScore,
    windowDays: safeWindowDays,
    baselineStatus: 'CALIBRATED',
    sampleCount: finiteSamples.length,
    minRequiredSamples: MIN_BASELINE_SAMPLES,
    usedMeanAdFallback,
    ...(direction ? { direction } : {}),
  };
}

// ============================================================================
// PILASTRI 5 & 6: MODELLO RISCHIO INFORTUNI A DUE FASI & MODULAZIONE CARICHI
// ============================================================================

/**
 * Costruisce la matrice deterministica di Red Flag clinico-biomeccaniche (Fase 1).
 *
 * @param input - Input completo di valutazione readiness
 * @param activePvt - Prova PVT-B più recente disponibile
 * @returns Array ordinato di trigger Red Flag rilevati
 */
function evaluatePhase1DeterministicRedFlags(
  input: ReadinessEvaluationInput,
  activePvt?: PvtBMetrics
): readonly RedFlagTrigger[] {
  const triggers: RedFlagTrigger[] = [];

  if (
    typeof input.asymmetryPct === 'number' &&
    Number.isFinite(input.asymmetryPct) &&
    input.asymmetryPct > ASYMMETRY_RED_FLAG_PCT
  ) {
    const isHardStop = input.asymmetryPct >= ASYMMETRY_HARD_STOP_PCT;
    triggers.push({
      code: 'ASYMMETRY_RED_FLAG',
      severity: isHardStop ? 'hard_stop' : 'caution',
      title: 'Asimmetria neuromuscolare bilaterale oltre soglia',
      measuredLabel: `${round1(input.asymmetryPct)}%`,
      thresholdLabel: `<= ${ASYMMETRY_RED_FLAG_PCT}%`,
      operationalNote:
        'Sospendere i carichi pliometrici massimali bilaterali e inserire riequilibrio unilaterale controllato.',
    });
  }

  if (
    typeof input.acwrValue === 'number' &&
    Number.isFinite(input.acwrValue) &&
    input.acwrValue > ACWR_RED_FLAG_THRESHOLD
  ) {
    const isHardStop = input.acwrValue >= ACWR_HARD_STOP_THRESHOLD;
    triggers.push({
      code: 'ACWR_RED_FLAG',
      severity: isHardStop ? 'hard_stop' : 'caution',
      title: 'Picco acuto del rapporto carico acuto/cronico',
      measuredLabel: `${input.acwrValue.toFixed(2)}`,
      thresholdLabel: `<= ${ACWR_RED_FLAG_THRESHOLD.toFixed(2)}`,
      operationalNote:
        'Tagliare il volume ad alta velocità di corsa e proteggere le strutture tendinee nelle prossime 48 ore.',
    });
  }

  const neuralZ = (input.zScores ?? []).find((z) => {
    if (z.baselineStatus !== 'CALIBRATED') {
      return false;
    }
    const lowerName = z.metricName.toLowerCase();
    const isNeuralMetric =
      lowerName.includes('pvt') ||
      lowerName.includes('neuro') ||
      lowerName.includes('reattivit');
    if (!isNeuralMetric) {
      return false;
    }
    // Per metriche di latenza (`lower_is_better`), un peggioramento corrisponde a Z-Score positivo >= +1.5
    if (z.direction === 'lower_is_better') {
      return z.robustZScore >= Math.abs(NEURAL_ZSCORE_RED_FLAG);
    }
    return z.robustZScore <= NEURAL_ZSCORE_RED_FLAG;
  });

  const pvtInvalid = activePvt !== undefined && !activePvt.isTestValid;
  const pvtExcessLapses =
    activePvt !== undefined && activePvt.lapsesCount >= PVTB_LAPSES_RED_FLAG_COUNT;

  if (neuralZ !== undefined || pvtInvalid || pvtExcessLapses) {
    const measuredDetail = neuralZ
      ? `Z-Score ${neuralZ.robustZScore.toFixed(2)}`
      : pvtInvalid
        ? 'Prova invalidata (cambio finestra o dati assenti)'
        : `${activePvt?.lapsesCount ?? 0} lapsus (> 355 ms)`;
    const neuralThresholdLabel =
      neuralZ?.direction === 'lower_is_better'
        ? `Z < +${Math.abs(NEURAL_ZSCORE_RED_FLAG)} / Lapsus < ${PVTB_LAPSES_RED_FLAG_COUNT}`
        : `Z > ${NEURAL_ZSCORE_RED_FLAG} / Lapsus < ${PVTB_LAPSES_RED_FLAG_COUNT}`;

    triggers.push({
      code: 'NEURAL_PVT_DEFICIT',
      severity: pvtExcessLapses ? 'hard_stop' : 'caution',
      title: 'Deficit di vigilanza e reattività del sistema nervoso centrale',
      measuredLabel: measuredDetail,
      thresholdLabel: neuralThresholdLabel,
      operationalNote:
        'Ridurre esercitazioni reattive complesse e cambi di direzione ad alta velocità fino al ripristino della vigilanza.',
    });
  }

  if (input.availabilityStatus === 'injured' || input.availabilityStatus === 'rehab') {
    triggers.push({
      code: 'CLINICAL_AVAILABILITY_LOCK',
      severity: input.availabilityStatus === 'injured' ? 'hard_stop' : 'caution',
      title:
        input.availabilityStatus === 'injured'
          ? 'Indisponibilità clinica attiva'
          : 'Atleta in percorso di riatletizzazione controllata',
      measuredLabel:
        input.availabilityStatus === 'injured' ? 'Infortunato' : 'In riatletizzazione',
      thresholdLabel: 'Idoneità piena',
      operationalNote:
        'Applicare esclusivamente i vincoli motori autorizzati dallo staff sanitario.',
    });
  }

  return triggers;
}

/**
 * Costruisce le prescrizioni selettive di modulazione del carico (Pilastro 6)
 * combinando i 4 domini disaccoppiati e i trigger della Fase 1.
 *
 * @param fourDomains - Punteggi dei 4 domini indipendenti
 * @param triggers - Red Flag rilevate in Fase 1
 * @param alertLevel - Livello complessivo di allerta
 * @returns Raccomandazioni operative differenziate per dominio di stimolo
 */
function buildSelectiveLoadModulations(
  fourDomains: ReadinessFourDomainsView,
  triggers: readonly RedFlagTrigger[],
  alertLevel: InjuryAlertLevel
): readonly LoadModulationRecommendation[] {
  const recommendations: LoadModulationRecommendation[] = [];
  const hasAsymmetryFlag = triggers.some((t) => t.code === 'ASYMMETRY_RED_FLAG');
  const hasAcwrFlag = triggers.some((t) => t.code === 'ACWR_RED_FLAG');
  const hasNeuralFlag = triggers.some((t) => t.code === 'NEURAL_PVT_DEFICIT');
  const hasClinicalLock = triggers.some((t) => t.code === 'CLINICAL_AVAILABILITY_LOCK');

  if (hasClinicalLock) {
    recommendations.push({
      id: 'mod_clinical_lock',
      stimulusDomain: 'Carico di Gruppo e Contrasti',
      action: 'BLOCKED',
      intensityModifierPct: -100,
      volumeModifierPct: -100,
      rationale:
        'Atleta escluso dal lavoro di squadra: consentite solo progressioni protette validate dallo staff sanitario.',
    });
  }

  if (hasAsymmetryFlag || fourDomains.neuromuscularScore < DOMAIN_OVERLOAD_THRESHOLD) {
    recommendations.push({
      id: 'mod_asymmetry_eccentric',
      stimulusDomain: 'Pliometria Massimale e Carichi Eccentrici Bilaterali',
      action: hasAsymmetryFlag ? 'BLOCKED' : 'REDUCED',
      intensityModifierPct: hasAsymmetryFlag ? -40 : -20,
      volumeModifierPct: hasAsymmetryFlag ? -50 : -30,
      rationale:
        'Asimmetria o fatica neuromuscolare acuta: sostituire i salti reattivi ad alto impatto con forza isometrica ed eccentrica unilaterale controllata.',
    });
  } else {
    recommendations.push({
      id: 'mod_neuromuscular_ok',
      stimulusDomain: 'Forza e Potenza Neuromuscolare',
      action: 'MAINTAINED',
      intensityModifierPct: 0,
      volumeModifierPct: 0,
      rationale:
        'Profilo neuromuscolare stabile: mantenere intensità target e monitoraggio velocità concentrica.',
    });
  }

  if (hasAcwrFlag || fourDomains.workloadToleranceScore < DOMAIN_OVERLOAD_THRESHOLD) {
    recommendations.push({
      id: 'mod_acwr_metabolic',
      stimulusDomain: 'Corsa ad Alta Velocità e Volume Metabolico',
      action: 'REDUCED',
      intensityModifierPct: -15,
      volumeModifierPct: -35,
      rationale:
        'Tolleranza al carico compressa o ACWR elevato: tagliare il volume di sprint ripetuti mantenendo qualità tecnica breve.',
    });
  }

  if (hasNeuralFlag || fourDomains.neurocognitiveScore < DOMAIN_OVERLOAD_THRESHOLD) {
    recommendations.push({
      id: 'mod_neural_cognitive',
      stimulusDomain: 'Esercitazioni Reattive ad Alta Complessità Cognitiva',
      action: 'REDUCED',
      intensityModifierPct: -25,
      volumeModifierPct: -30,
      rationale:
        'Rallentamento neurocognitivo al test PVT-B: ridurre stimoli decisionali complessi per contenere il rischio di infortunio da ritardo di risposta.',
    });
  }

  if (fourDomains.physiologicalScore < DOMAIN_CAUTION_THRESHOLD || alertLevel !== 'optimal') {
    recommendations.push({
      id: 'mod_recovery_priority',
      stimulusDomain: 'Rigenerazione Autonomica e Mobilità Controllata',
      action: 'PRIORITIZED',
      intensityModifierPct: 0,
      volumeModifierPct: 20,
      rationale:
        'Inserire protocollo di recupero parasimpatico, igiene del sonno e decompressione articolare post-seduta.',
    });
  }

  return recommendations;
}

/**
 * Esegue la valutazione completa a 6 pilastri (Due Fasi, 4 Domini Disaccoppiati, MAD Z-Score e Modulazione)
 * imponendo il confine Tier 3 Elite + Silo 2 + Staff del club.
 *
 * @param input - Payload completo della valutazione atleta
 * @returns Risposta strutturata con punteggi disaccoppiati, Z-Score, Red Flag e modulazione carichi
 */
export function evaluateTwoPhaseInjuryRisk(
  input: ReadinessEvaluationInput
): ReadinessEvaluationResponse {
  assertReadinessTier3Access(
    input.tier,
    input.siloPartition,
    input.role,
    ENDPOINT_READINESS_EVALUATE
  );

  const activePvt = input.pvtPreSession ?? input.pvtMorning;
  const fourDomains = mapSubScoresToFourDomains(input.subScores, activePvt);
  const dualComparison =
    input.pvtMorning && input.pvtPreSession
      ? compareDualTestingProtocols(input.pvtMorning, input.pvtPreSession)
      : null;

  const zScores = input.zScores ?? [];
  const hasCalibratingSeries = zScores.some(
    (z) => z.baselineStatus === 'CALIBRATING_BASELINE'
  );
  const baselineStatus: BaselineCalibrationStatus =
    zScores.length === 0 || hasCalibratingSeries ? 'CALIBRATING_BASELINE' : 'CALIBRATED';

  const redFlagTriggers = evaluatePhase1DeterministicRedFlags(input, activePvt);
  const hasRedFlags = redFlagTriggers.length > 0;
  const hasHardStop = redFlagTriggers.some((t) => t.severity === 'hard_stop');
  const minDomainScore = Math.min(
    fourDomains.physiologicalScore,
    fourDomains.neurocognitiveScore,
    fourDomains.neuromuscularScore,
    fourDomains.workloadToleranceScore
  );

  let alertLevel: InjuryAlertLevel = 'optimal';
  if (
    hasHardStop ||
    redFlagTriggers.length >= RED_FLAG_MIN_MULTI_TRIGGER ||
    input.availabilityStatus === 'injured'
  ) {
    alertLevel = 'clinical_restriction';
  } else if (hasRedFlags || minDomainScore < DOMAIN_OVERLOAD_THRESHOLD) {
    alertLevel = 'high_fatigue_overload';
  } else if (
    minDomainScore < DOMAIN_CAUTION_THRESHOLD ||
    input.availabilityStatus === 'caution' ||
    dualComparison?.acuteNeuralDropDetected === true
  ) {
    alertLevel = 'moderate_monitor';
  }

  const medicalReviewRequired =
    hasRedFlags &&
    redFlagTriggers.some(
      (t) =>
        t.severity === 'hard_stop' ||
        t.code === 'ASYMMETRY_RED_FLAG' ||
        t.code === 'ACWR_RED_FLAG' ||
        t.code === 'CLINICAL_AVAILABILITY_LOCK'
    );

  // Fase 2: indice ponderato esposto solo per tracciamento macro (mai in sostituzione dei 4 domini)
  const compositeScore = clampScore(
    fourDomains.physiologicalScore * COMPOSITE_DOMAIN_WEIGHT +
      fourDomains.neurocognitiveScore * COMPOSITE_DOMAIN_WEIGHT +
      fourDomains.neuromuscularScore * COMPOSITE_DOMAIN_WEIGHT +
      fourDomains.workloadToleranceScore * COMPOSITE_DOMAIN_WEIGHT
  );

  const contributingRiskFactors: string[] = redFlagTriggers.map(
    (trigger) => `${trigger.title} (${trigger.measuredLabel})`
  );
  if (fourDomains.physiologicalScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Recupero fisiologico ridotto (${fourDomains.physiologicalScore}/100)`
    );
  }
  if (fourDomains.neurocognitiveScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Vigilanza neurocognitiva ridotta (${fourDomains.neurocognitiveScore}/100)`
    );
  }
  if (fourDomains.neuromuscularScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Prontezza neuromuscolare ridotta (${fourDomains.neuromuscularScore}/100)`
    );
  }
  if (fourDomains.workloadToleranceScore < DOMAIN_CAUTION_THRESHOLD) {
    contributingRiskFactors.push(
      `Tolleranza al carico ridotta (${fourDomains.workloadToleranceScore}/100)`
    );
  }

  const loadModulationRecommendations = buildSelectiveLoadModulations(
    fourDomains,
    redFlagTriggers,
    alertLevel
  );

  const recommendationSummary = hasRedFlags
    ? `Rilevate ${redFlagTriggers.length} segnalazioni critiche di Fase 1: applicare modulazione selettiva immediata dei carichi.`
    : alertLevel === 'moderate_monitor'
      ? 'Monitoraggio attivo consigliato: modulare selettivamente il dominio sotto soglia preservando la qualità tecnica.'
      : 'Tutti i domini risultano stabili: procedere con il programma tecnico-atletico previsto.';

  const evaluationDate = new Date().toISOString();

  const riskEvaluation: InjuryRiskEvaluation = {
    athleteId: input.athleteId,
    evaluationDate,
    alertLevel,
    hasRedFlags,
    twoPhaseRationalePercentage: TWO_PHASE_RATIONALE_MAX_PCT,
    contributingRiskFactors,
    medicalReviewRequired,
  };

  const composite: TrainingReadinessComposite = {
    athleteId: input.athleteId,
    date: evaluationDate,
    compositeScore,
    subScores: input.subScores,
    alertLevel,
    pvtMetrics: activePvt,
    calculatedZScores: zScores,
    recommendationSummary,
  };

  const clinicalRedFlagPayload: ClinicalRedFlagPayload | null = hasRedFlags
    ? {
        id: `rf_${input.athleteId}_${evaluationDate.slice(0, 10)}`,
        athleteName: input.athleteName,
        severity: alertLevel === 'clinical_restriction' ? 'hard_stop' : 'caution',
        rtpColor: alertLevel === 'clinical_restriction' ? 'red' : 'yellow',
        operationalSummary: recommendationSummary,
        motorLimitations: redFlagTriggers.map((t) => t.operationalNote),
        authorizingClinicianLabel: 'Protocollo Pre-Sessione Staff Tecnico e Sanitario',
        restrictedClinicalDetail:
          input.restrictedClinicalDetail ??
          `Fattori rilevati: ${contributingRiskFactors.join('; ')}. Verifica clinica raccomandata prima del carico massimale.`,
        requiresDualSign: alertLevel === 'clinical_restriction',
        isDoctorSigned: false,
        isCoachSigned: false,
      }
    : null;

  return {
    composite,
    fourDomains,
    zScores,
    riskEvaluation,
    redFlagTriggers,
    loadModulationRecommendations,
    clinicalRedFlagPayload,
    dualComparison,
    baselineStatus,
  };
}

/**
 * Genera un set di input realistici e deterministici per l'atleta selezionato nel contesto attivo,
 * includendo serie storiche per il calcolo dello Z-Score MAD e doppio test PVT-B.
 *
 * @param athlete - Profilo atleta attivo (opzionale)
 * @param role - Ruolo RBAC corrente
 * @param tier - Piano attivo
 * @param siloPartition - Partizione dati corrente
 * @returns Input pronto per la valutazione readiness lato server
 */
export function buildDefaultReadinessInputForAthlete(
  athlete: Athlete | null,
  role: UserRole,
  tier: TierLevel,
  siloPartition: DataSiloPartition
): ReadinessEvaluationInput {
  const athleteId = athlete?.id ?? 'athlete_default';
  const athleteName = athlete
    ? `${athlete.name} ${athlete.surname}`.trim()
    : 'Atleta Selezionato';
  const availability = athlete?.availabilityStatus ?? 'fit';

  const isCaution = availability === 'caution';
  const isRehabOrInjured = availability === 'rehab' || availability === 'injured';

  const subScores: DecoupledSubScores = isRehabOrInjured
    ? {
        sleepScore: 68,
        hrvRmssdScore: 54,
        neuromuscularScore: 46,
        workloadBalanceScore: 48,
        subjectiveWellnessScore: 58,
      }
    : isCaution
      ? {
          sleepScore: 72,
          hrvRmssdScore: 64,
          neuromuscularScore: 68,
          workloadBalanceScore: 61,
          subjectiveWellnessScore: 70,
        }
      : {
          sleepScore: 86,
          hrvRmssdScore: 82,
          neuromuscularScore: 88,
          workloadBalanceScore: 84,
          subjectiveWellnessScore: 85,
        };

  const morningTrials = isRehabOrInjured
    ? [268, 274, 282, 290, 276, 365, 285, 292]
    : [228, 234, 240, 232, 245, 238, 241, 236];

  const preSessionTrials = isRehabOrInjured
    ? [298, 312, 362, 378, 305, 390, 368, 372, 384]
    : isCaution
      ? [258, 266, 272, 264, 360, 275, 268, 270]
      : [226, 231, 235, 229, 242, 233, 237, 234];

  const pvtMorning = computePvtBMetricsFromTrials(
    morningTrials,
    'morning_fasted',
    false
  );
  const pvtPreSession = computePvtBMetricsFromTrials(
    preSessionTrials,
    'pre_session_acute',
    false
  );

  // Per atleti in rehab simuliamo fase di calibrazione (< 7 campioni) su uno degli indicatori
  const hrvHistory = isRehabOrInjured
    ? [62, 60, 58, 61]
    : [74, 76, 72, 75, 78, 74, 73, 76, 77, 75];
  const pvtSpeedHistory = isRehabOrInjured
    ? [3.95, 3.88, 3.92, 3.85, 3.9, 3.87, 3.91, 3.86]
    : [4.25, 4.18, 4.3, 4.22, 4.28, 4.2, 4.24, 4.27];
  const cmjPowerHistory = [52.4, 52.4, 52.4, 52.4, 53.0, 52.4, 52.4, 51.8];

  const zScores: readonly RobustZScoreResult[] = [
    computeRobustZScoreWindow(
      'HRV Notturna (rMSSD)',
      isRehabOrInjured ? 50 : isCaution ? 66 : 76,
      hrvHistory
    ),
    computeRobustZScoreWindow(
      'Velocità Reattiva PVT-B (1/RT)',
      pvtPreSession.meanSpeedInvRt,
      pvtSpeedHistory
    ),
    computeRobustZScoreWindow(
      'Potenza Relativa Salto (W/kg)',
      isRehabOrInjured ? 46.2 : isCaution ? 50.1 : 52.6,
      cmjPowerHistory
    ),
  ];

  return {
    tier,
    siloPartition,
    role,
    athleteId,
    athleteName,
    subScores,
    asymmetryPct: isRehabOrInjured ? 17.4 : isCaution ? 11.2 : 4.8,
    acwrValue: isRehabOrInjured ? 1.56 : isCaution ? 1.34 : 1.08,
    pvtMorning,
    pvtPreSession,
    zScores,
    availabilityStatus: availability,
  };
}
