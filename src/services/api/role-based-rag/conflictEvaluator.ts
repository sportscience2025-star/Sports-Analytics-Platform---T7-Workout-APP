/**
 * src/services/api/role-based-rag/conflictEvaluator.ts
 *
 * Scopo:
 * Valutatore deterministico dev-only di `club_conflict_rules` con mascheramento `RLS-Before-LLM`
 * (GDPR Art. 9) e costruttori puri delle risposte locali sandbox per upload, query RAG,
 * verifica scheda, baseline sync e salvataggio nella Vault del club.
 *
 * Usato da:
 * - `src/services/api/role-based-rag-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/role-based-rag/constants.ts`
 * - `src/services/api/role-based-rag/types.ts`
 * - `src/services/api/role-based-rag/validatorsAndMasking.ts`
 */

import { isClinicalStaff, type UserRole } from '../../../types/tier';
import {
  DEFAULT_BASELINE_VERSION,
  DEFAULT_CHUNK_BYTES,
  DEFAULT_CLUB_CONFLICT_RULES,
  DEFAULT_RAW_CITATION,
  DEFAULT_RESTRICTED_CLINICAL_DETAIL,
  RAG_EMBEDDING_DIMENSIONS,
  RAG_PRIVACY_LEVEL_KMS,
  RAG_RLS_POLICY_LABEL,
  SQUAT_KEYWORDS,
} from './constants';
import type {
  ClubConflictRule,
  ClubVaultSaveRequest,
  ClubVaultSaveResponse,
  RagConflictAlert,
  RagQueryVerifyRequest,
  RagQueryVerifyResponse,
  SeasonalBaselineSyncRequest,
  SeasonalBaselineSyncResponse,
  UniversalUploadRequest,
  UniversalUploadResponse,
  VerifyWorkoutPlanRequest,
  VerifyWorkoutPlanResponse,
} from './types';
import { buildRlsScopedCitation } from './validatorsAndMasking';

/** Parametri per la valutazione deterministica dei conflitti sulle regole attive del club */
export interface ConflictEvaluationParams {
  readonly athleteId: string;
  readonly exerciseName: string;
  readonly proposedEccentricLoadKg?: number;
  readonly queryText: string;
  readonly userRole: UserRole;
  readonly hasClinicalLicense: boolean;
  readonly rules?: readonly ClubConflictRule[];
}

/**
 * Valuta deterministicamente `club_conflict_rules` in simulazione locale dev-only,
 * applicando lo stesso mascheramento GDPR Art. 9 (`RLS-Before-LLM`) del backend.
 *
 * @param params Contesto atleta, esercizio, carico eccentrico proposto e privilegi utente
 * @returns `RagConflictAlert` se viene violata una regola validata dal clinico, altrimenti `null`
 */
export function evaluateDeterministicConflict(
  params: ConflictEvaluationParams
): RagConflictAlert | null {
  const activeRules = (params.rules && params.rules.length > 0
    ? params.rules
    : DEFAULT_CLUB_CONFLICT_RULES
  ).filter((rule) => rule.isActive && rule.validatedByClinician);

  const normalizedTarget = `${params.exerciseName} ${params.queryText}`.toLowerCase();
  const matchedRule = activeRules.find((rule) => {
    const pattern = rule.exercisePattern.toLowerCase();
    const mentionsExercise =
      normalizedTarget.includes(pattern) ||
      SQUAT_KEYWORDS.some((kw) => normalizedTarget.includes(kw));
    if (!mentionsExercise) {
      return false;
    }
    if (typeof params.proposedEccentricLoadKg === 'number') {
      return params.proposedEccentricLoadKg > rule.maxEccentricLoadKg;
    }
    const numericMatch = normalizedTarget.match(/(\d+(?:[.,]\d+)?)\s*kg/i);
    if (numericMatch && numericMatch[1]) {
      const parsedKg = Number.parseFloat(numericMatch[1].replace(',', '.'));
      return Number.isFinite(parsedKg) && parsedKg > rule.maxEccentricLoadKg;
    }
    return normalizedTarget.includes('140');
  });

  if (!matchedRule) {
    return null;
  }

  const canViewClinical = isClinicalStaff(params.userRole) && params.hasClinicalLicense;
  const citation = buildRlsScopedCitation(
    DEFAULT_RAW_CITATION,
    params.userRole,
    params.hasClinicalLicense
  );

  const baseAlert: RagConflictAlert = {
    alertId: `alert_${matchedRule.ruleId.toLowerCase()}`,
    hasConflict: true,
    severity: 'HIGH',
    ruleId: matchedRule.ruleId,
    validatedByClinician: matchedRule.validatedByClinician,
    summary: `Conflitto operativo rilevato per ${params.athleteId}: carico eccentrico superiore al limite (${matchedRule.maxEccentricLoadKg} kg) su vincolo ${matchedRule.jointConstraint}.`,
    motorLimitations: [
      `Carico eccentrico massimo <= ${matchedRule.maxEccentricLoadKg} kg (${matchedRule.jointConstraint})`,
      'Evitare flessione profonda sotto carico eccentrico elevato fino a rivalutazione clinica',
    ],
    sourceCitation: citation,
    suggestedModification:
      'Sostituire lo squat eccentrico pesante con leg press monopodalica a range controllato entro il limite autorizzato.',
    isRoleMasked: !canViewClinical,
  };

  if (canViewClinical) {
    return {
      ...baseAlert,
      restrictedClinicalDetail: DEFAULT_RESTRICTED_CLINICAL_DETAIL,
    };
  }

  return baseAlert;
}

/**
 * Costruisce la risposta locale sandbox per `uploadDocument`.
 *
 * @param request Richiesta upload universale
 * @param requestId Identificativo richiesta
 * @returns Ricevuta simulata `UniversalUploadResponse`
 */
export function buildLocalUniversalUploadResponse(
  request: UniversalUploadRequest,
  requestId: string
): UniversalUploadResponse {
  const chunksCreated = Math.max(1, Math.ceil(request.sizeBytes / DEFAULT_CHUNK_BYTES));
  return {
    status: 'success',
    documentId: `doc_rag_${requestId.slice(0, 8)}`,
    privacyLevel: RAG_PRIVACY_LEVEL_KMS,
    chunksCreated,
    embeddingDimensions: RAG_EMBEDDING_DIMENSIONS,
    roleAccessGranted:
      request.confidentialityLevel === 'RESTRICTED_MEDICAL'
        ? ['team_doctor', 'sports_doctor', 'physiotherapist']
        : ['head_coach', 'sc_coach', 'physiotherapist', 'team_doctor', 'sports_doctor'],
    conflictRulesExtracted:
      request.documentType === 'MEDICAL_REPORT' || request.documentType === 'VOICE_NOTE'
        ? [DEFAULT_CLUB_CONFLICT_RULES[0]]
        : [],
    processingEngine: 'ENGINE_4_SERVER_SIDE',
  };
}

/**
 * Costruisce la risposta locale sandbox per `queryAndVerify`.
 *
 * @param request Richiesta query semantica e verifica conflitti
 * @returns Risposta simulata `RagQueryVerifyResponse`
 */
export function buildLocalRagQueryResponse(
  request: RagQueryVerifyRequest
): RagQueryVerifyResponse {
  const canSeeMedical = isClinicalStaff(request.userRole) && Boolean(request.hasClinicalLicense);
  const scopedCitation = buildRlsScopedCitation(
    DEFAULT_RAW_CITATION,
    request.userRole,
    Boolean(request.hasClinicalLicense)
  );
  const conflictAlert = evaluateDeterministicConflict({
    athleteId: request.athleteId,
    exerciseName: request.proposedExerciseName ?? request.query,
    proposedEccentricLoadKg: request.proposedEccentricLoadKg,
    queryText: request.query,
    userRole: request.userRole,
    hasClinicalLicense: Boolean(request.hasClinicalLicense),
    rules: request.customRules,
  });

  const tonePrefix = request.enableCoachStyleCloning
    ? 'Indicazione operativa nello stile del mister: '
    : 'Analisi tecnica archivio del club: ';
  const answerText = conflictAlert
    ? `${tonePrefix}rilevato vincolo attivo su ${conflictAlert.motorLimitations[0] ?? 'carico eccentrico'}. ${conflictAlert.suggestedModification}`
    : `${tonePrefix}nessuna violazione rilevata sulle regole attive nell'archivio del club (${request.targetLanguage.toUpperCase()}).`;

  return {
    status: conflictAlert ? 'conflict_detected' : 'ok',
    answer: answerText,
    rlsEnforced: true,
    rlsPolicy: RAG_RLS_POLICY_LABEL,
    embeddingDimensions: RAG_EMBEDDING_DIMENSIONS,
    isRoleMasked: !canSeeMedical,
    coachStyleToneApplied: request.enableCoachStyleCloning,
    targetLanguage: request.targetLanguage,
    citations: [scopedCitation],
    conflictAlert,
  };
}

/**
 * Costruisce la risposta locale sandbox per `verifyWorkoutPlan`.
 *
 * @param request Proposta esercizio da verificare rispetto alle regole attive
 * @returns Risposta simulata `VerifyWorkoutPlanResponse`
 */
export function buildLocalVerifyPlanResponse(
  request: VerifyWorkoutPlanRequest
): VerifyWorkoutPlanResponse {
  const canSeeMedical = isClinicalStaff(request.userRole) && Boolean(request.hasClinicalLicense);
  const activeRules = (request.customRules && request.customRules.length > 0
    ? request.customRules
    : DEFAULT_CLUB_CONFLICT_RULES
  ).filter((rule) => rule.isActive);

  const conflictAlert = evaluateDeterministicConflict({
    athleteId: request.athleteId,
    exerciseName: request.exerciseName,
    proposedEccentricLoadKg: request.proposedEccentricLoadKg,
    queryText: request.exerciseName,
    userRole: request.userRole,
    hasClinicalLicense: Boolean(request.hasClinicalLicense),
    rules: activeRules,
  });

  return {
    status: conflictAlert ? 'conflict_detected' : 'validated',
    rlsEnforced: true,
    conflictAlert,
    checkedRulesCount: activeRules.length,
    isRoleMasked: !canSeeMedical,
  };
}

/**
 * Costruisce la risposta locale sandbox per `syncSeasonalBaseline`.
 *
 * @param request Parametri metrici e scope stagionale
 * @returns Risposta simulata `SeasonalBaselineSyncResponse`
 */
export function buildLocalBaselineSyncResponse(
  request: SeasonalBaselineSyncRequest
): SeasonalBaselineSyncResponse {
  return {
    status: 'accepted',
    baselineVersion: DEFAULT_BASELINE_VERSION,
    athleteId: request.athleteId,
    metricKey: request.metricKey,
    acceptedValue: Number(request.metricValue.toFixed(3)),
    unit: request.unit,
    outlierFilterMode: 'MAD_IQR_SERVER_SIDE',
    filteredOutlierCount: 0,
    propagatedModules: ['programming', 'readiness'],
    syncedAtIso: new Date().toISOString(),
  };
}

/**
 * Costruisce la risposta locale sandbox per `saveClipToClubVault`.
 *
 * @param request Metadati della clip e correzioni biomeccaniche
 * @param requestId Identificativo richiesta
 * @returns Risposta simulata `ClubVaultSaveResponse`
 */
export function buildLocalVaultSaveResponse(
  request: ClubVaultSaveRequest,
  requestId: string
): ClubVaultSaveResponse {
  return {
    status: 'saved',
    vaultExerciseId: `vault_ex_${requestId.slice(0, 8)}`,
    clubId: request.clubId,
    watermarkToken: `T7-KMS-WM-${request.clubId.toUpperCase()}-${requestId.slice(0, 6).toUpperCase()}`,
    catalogModule: 'FLOW_2C_CATALOG',
    correctionsCount: request.corrections.length,
    savedAtIso: new Date().toISOString(),
  };
}
