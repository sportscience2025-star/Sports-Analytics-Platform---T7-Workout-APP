/**
 * src/services/api/physio-rehab-client.ts
 * Client BFF Thin-Client per il modulo Riabilitazione Fisioterapica (TASK-035B — ex-#12):
 * - Serie longitudinali Scala VAS (0-10) pre/post seduta
 * - Goniometria ROM articolare pre/post seduta in gradi (°)
 * - Protocolli clinici ginocchio (`cli_01..cli_32`) da `kneeClinicalExercises`
 * - Criteri deterministici di avanzamento `RtpPhase` (6 fasi)
 * - Trigger automatico di `ClinicalRedFlagAlert` su peggioramento VAS o perdita ROM
 *
 * Sicurezza:
 * - Accesso riservato ai profili sanitari abilitati (`isClinicalStaff(role)`, Art. 348 c.p. / GDPR Art. 9).
 * - Isolamento rigoroso su `silo1_pro` (Piano Pro) o `silo2_club_bunker` (Piano Club).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import { kneeClinicalExercises } from '../../data/exercises/clinical-knee';
import type { ClinicalRedFlagPayload } from '../../components/common/ClinicalRedFlagAlert';
import type { RtpPhase } from '../../types/athlete';
import {
  TIER_LEVEL_CONSUMER,
  isClinicalStaff,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import {
  athleteScopedStorage,
  type AthleteScopedStorageService,
  type AthleteStorageScope,
} from '../storage/athlete-scoped-storage';
import { generateUuidV4 } from '../../utils/uuid';
import { BaseBffClient, type BaseBffClientOptions } from './base-bff-client';
import {
  API_BASE_PATH,
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  type EngineApiResponse,
} from './contracts';
import { nowMs } from './engine-adapter';

// ============================================================================
// COSTANTI CLINICHE, SOGLIE RED FLAG E CODICI ERRORE (REGOLA 02)
// ============================================================================

export const ENDPOINT_PHYSIO_REHAB_SESSIONS = `${API_BASE_PATH}/physio/rehab/sessions`;
export const ENDPOINT_PHYSIO_KNEE_PRESCRIPTIONS = `${API_BASE_PATH}/physio/rehab/knee-prescriptions`;

export const VAS_MIN_SCORE = 0;
export const VAS_MAX_SCORE = 10;
export const VAS_RED_FLAG_DELTA = 2;
export const VAS_RED_FLAG_ABSOLUTE = 7;
export const VAS_RTP_SAFE_MAX = 3;

export const ROM_MIN_DEG = 0;
export const ROM_MAX_DEG = 180;
export const ROM_RED_FLAG_LOSS_DEG = 10;

export const RTP_PHASE_SEQUENCE: readonly RtpPhase[] = Object.freeze([
  'acute_protection',
  'subacute_reconditioning',
  'basic_strength_eccentric',
  'return_to_run',
  'return_to_training',
  'return_to_competition',
]);

export const RTP_PHASE_LABELS: Readonly<Record<RtpPhase, string>> = Object.freeze({
  acute_protection: 'Fase 1 · Protezione acuta',
  subacute_reconditioning: 'Fase 2 · Ricondizionamento subacuto',
  basic_strength_eccentric: 'Fase 3 · Forza base ed eccentrica',
  return_to_run: 'Fase 4 · Ritorno alla corsa',
  return_to_training: 'Fase 5 · Ritorno in allenamento',
  return_to_competition: 'Fase 6 · Ritorno in gara',
});

export const ERR_PHYSIO_TIER2_REQUIRED = 'PHYSIO_TIER2_REQUIRED';
export const ERR_PHYSIO_CLINICAL_ROLE_REQUIRED = 'PHYSIO_CLINICAL_ROLE_REQUIRED';
export const ERR_PHYSIO_INVALID_VAS = 'PHYSIO_INVALID_VAS';
export const ERR_PHYSIO_INVALID_ROM = 'PHYSIO_INVALID_ROM';
export const ERR_PHYSIO_INVALID_PROTOCOL_ID = 'PHYSIO_INVALID_PROTOCOL_ID';
export const ERR_PHYSIO_RTP_BLOCKED = 'PHYSIO_RTP_BLOCKED';

const PHYSIO_WORKSPACE_KV_KEY = 'physio_rehab_workspace_v1';
const HTTP_STATUS_BAD_REQUEST = 400;

const VALID_CLINICAL_KNEE_IDS: ReadonlySet<string> = new Set(
  kneeClinicalExercises.map((ex) => ex.id)
);

// ============================================================================
// CONTRATTI DTO (TASK-035B)
// ============================================================================

export interface VasPainSessionEntry {
  readonly sessionId: string;
  readonly dateIso: string;
  readonly vasPre: number;
  readonly vasPost: number;
  readonly deltaVas: number;
  readonly notes?: string;
}

export interface RomSessionEntry {
  readonly sessionId: string;
  readonly dateIso: string;
  readonly jointLabel: string;
  readonly movementLabel: string;
  readonly romPreDeg: number;
  readonly romPostDeg: number;
  readonly deltaRomDeg: number;
  readonly source: 'goniometer' | 'manual';
}

export interface ClinicalKneePrescription {
  readonly prescriptionId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly rtpPhase: RtpPhase;
  readonly targetSets: number;
  readonly targetRepsOrSec: string;
  readonly romLimitDeg?: number;
  readonly assignedAt: string;
}

export interface PhysioRehabWorkspace {
  readonly athleteId: string;
  readonly currentRtpPhase: RtpPhase;
  readonly vasSessions: readonly VasPainSessionEntry[];
  readonly romSessions: readonly RomSessionEntry[];
  readonly prescriptions: readonly ClinicalKneePrescription[];
  readonly activeRedFlag: ClinicalRedFlagPayload | null;
}

export interface PhysioAccessContext {
  readonly tier: TierLevel;
  readonly role: UserRole;
  readonly siloPartition: DataSiloPartition;
  readonly athleteId: string;
  readonly athleteName?: string;
  readonly clinicianLabel?: string;
}

export interface RecordVasSessionRequest extends PhysioAccessContext {
  readonly dateIso?: string;
  readonly vasPre: number;
  readonly vasPost: number;
  readonly notes?: string;
}

export interface RecordRomSessionRequest extends PhysioAccessContext {
  readonly dateIso?: string;
  readonly jointLabel: string;
  readonly movementLabel: string;
  readonly romPreDeg: number;
  readonly romPostDeg: number;
  readonly source?: 'goniometer' | 'manual';
}

export interface AssignKneeProtocolRequest extends PhysioAccessContext {
  readonly exerciseId: string;
  readonly rtpPhase?: RtpPhase;
  readonly targetSets: number;
  readonly targetRepsOrSec: string;
  readonly romLimitDeg?: number;
}

export interface RemoveKneeProtocolRequest extends PhysioAccessContext {
  readonly prescriptionId: string;
}

export interface PhysioRtpEvaluation {
  readonly canAdvance: boolean;
  readonly nextPhase: RtpPhase | null;
  readonly blockingReasons: readonly string[];
}

export interface PhysioRehabClientOptions extends BaseBffClientOptions {
  readonly storageService?: AthleteScopedStorageService;
}

// ============================================================================
// HELPER PURI DI VALIDAZIONE CLINICA, RED FLAG E RTP
// ============================================================================

/**
 * Verifica che un ID esercizio appartenga ai 32 protocolli clinici del ginocchio (`cli_01..cli_32`).
 */
export function isValidClinicalKneeProtocolId(exerciseId: string): boolean {
  return VALID_CLINICAL_KNEE_IDS.has((exerciseId || '').trim());
}

/**
 * Applica la guardia legale Art. 348 c.p. / GDPR Art. 9 e il gating minimo Piano Pro.
 */
export function assertPhysioClinicalAccess(
  tier: TierLevel,
  role: UserRole,
  _siloPartition: DataSiloPartition,
  requestId: string,
  endpoint: string
): void {
  if (tier === TIER_LEVEL_CONSUMER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Il modulo di riabilitazione specialistica è disponibile dal Piano Pro.',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_PHYSIO_TIER2_REQUIRED, tier },
    });
  }

  if (!isClinicalStaff(role)) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message: 'Accesso riservato al personale sanitario abilitato (Art. 348 c.p. e GDPR Art. 9).',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_PHYSIO_CLINICAL_ROLE_REQUIRED, role },
    });
  }
}

/**
 * Valuta deterministicamente la presenza di red flag cliniche su VAS e ROM.
 */
export function evaluatePhysioRedFlags(params: {
  readonly athleteName: string;
  readonly latestVas?: VasPainSessionEntry;
  readonly latestRom?: RomSessionEntry;
  readonly clinicianLabel?: string;
}): ClinicalRedFlagPayload | null {
  const reasons: string[] = [];
  const limitations: string[] = [];

  if (params.latestVas) {
    if (params.latestVas.vasPost >= VAS_RED_FLAG_ABSOLUTE) {
      reasons.push(`Dolore post-seduta elevato (VAS ${params.latestVas.vasPost}/10).`);
      limitations.push('Sospendere i carichi ad alto impatto fino a rivalutazione clinica.');
    }
    if (params.latestVas.deltaVas >= VAS_RED_FLAG_DELTA) {
      reasons.push(`Peggioramento del dolore di +${params.latestVas.deltaVas} punti sulla scala VAS.`);
      limitations.push('Ridurre volume ed escursione articolare nella prossima seduta.');
    }
  }

  if (params.latestRom && params.latestRom.deltaRomDeg <= -ROM_RED_FLAG_LOSS_DEG) {
    reasons.push(
      `Perdita di escursione articolare di ${Math.abs(params.latestRom.deltaRomDeg)}° in ${params.latestRom.movementLabel}.`
    );
    limitations.push('Rivalutare infiammazione articolare e proteggere il ROM attuale.');
  }

  if (reasons.length === 0) {
    return null;
  }

  return {
    id: `rf_physio_${Date.now()}`,
    athleteName: params.athleteName || 'Atleta',
    severity: 'hard_stop',
    rtpColor: 'red',
    operationalSummary: reasons.join(' '),
    motorLimitations: limitations,
    authorizingClinicianLabel: params.clinicianLabel || 'Staff Sanitario',
    restrictedClinicalDetail: 'Valutazione VAS/ROM archiviata in cartella riabilitativa protetta.',
  };
}

/**
 * Restituisce la fase RTP successiva nella sequenza clinica a 6 fasi.
 */
export function getNextRtpPhase(current: RtpPhase): RtpPhase | null {
  const index = RTP_PHASE_SEQUENCE.indexOf(current);
  if (index < 0 || index >= RTP_PHASE_SEQUENCE.length - 1) {
    return null;
  }
  return RTP_PHASE_SEQUENCE[index + 1];
}

/**
 * Verifica se lo stato corrente consente l'avanzamento alla fase RTP successiva.
 */
export function evaluateRtpAdvancementCriteria(
  workspace: PhysioRehabWorkspace
): PhysioRtpEvaluation {
  const nextPhase = getNextRtpPhase(workspace.currentRtpPhase);
  if (!nextPhase) {
    return {
      canAdvance: false,
      nextPhase: null,
      blockingReasons: ['L’atleta ha già raggiunto l’ultima fase del percorso di rientro in gara.'],
    };
  }

  const blockingReasons: string[] = [];
  if (workspace.activeRedFlag) {
    blockingReasons.push('È attiva un’allerta clinica su dolore VAS o perdita di escursione articolare.');
  }

  const latestVas = workspace.vasSessions[0];
  if (latestVas && latestVas.vasPost > VAS_RTP_SAFE_MAX) {
    blockingReasons.push(
      `Il dolore post-seduta (${latestVas.vasPost}/10) supera la soglia sicura di ${VAS_RTP_SAFE_MAX}/10.`
    );
  }

  return {
    canAdvance: blockingReasons.length === 0,
    nextPhase,
    blockingReasons,
  };
}

// ============================================================================
// CLIENT BFF THIN-CLIENT RIABILITAZIONE (TASK-035B)
// ============================================================================

interface StoredPhysioSnapshot {
  readonly currentRtpPhase: RtpPhase;
  readonly vasSessions: readonly VasPainSessionEntry[];
  readonly romSessions: readonly RomSessionEntry[];
  readonly prescriptions: readonly ClinicalKneePrescription[];
}

const DEFAULT_SNAPSHOT: StoredPhysioSnapshot = Object.freeze({
  currentRtpPhase: 'acute_protection',
  vasSessions: [],
  romSessions: [],
  prescriptions: [],
});

/**
 * Client per gestione scala VAS, goniometria ROM e prescrizioni protocolli `cli_01..cli_32`.
 */
export class PhysioRehabClient extends BaseBffClient {
  private readonly storage: AthleteScopedStorageService;

  public constructor(options: PhysioRehabClientOptions = {}) {
    super(options);
    this.storage = options.storageService ?? athleteScopedStorage;
  }

  private buildScope(ctx: PhysioAccessContext): AthleteStorageScope {
    return { athleteId: ctx.athleteId, siloPartition: ctx.siloPartition };
  }

  private async loadSnapshot(ctx: PhysioAccessContext): Promise<StoredPhysioSnapshot> {
    const saved = await this.storage.getScopedValue<StoredPhysioSnapshot>(
      this.buildScope(ctx),
      PHYSIO_WORKSPACE_KV_KEY
    );
    if (!saved || typeof saved !== 'object') {
      return DEFAULT_SNAPSHOT;
    }
    return {
      currentRtpPhase: RTP_PHASE_SEQUENCE.includes(saved.currentRtpPhase)
        ? saved.currentRtpPhase
        : 'acute_protection',
      vasSessions: Array.isArray(saved.vasSessions) ? saved.vasSessions : [],
      romSessions: Array.isArray(saved.romSessions) ? saved.romSessions : [],
      prescriptions: Array.isArray(saved.prescriptions) ? saved.prescriptions : [],
    };
  }

  private materializeWorkspace(
    ctx: PhysioAccessContext,
    snapshot: StoredPhysioSnapshot
  ): PhysioRehabWorkspace {
    const activeRedFlag = evaluatePhysioRedFlags({
      athleteName: ctx.athleteName ?? 'Atleta',
      latestVas: snapshot.vasSessions[0],
      latestRom: snapshot.romSessions[0],
      clinicianLabel: ctx.clinicianLabel,
    });
    return {
      athleteId: ctx.athleteId,
      currentRtpPhase: snapshot.currentRtpPhase,
      vasSessions: snapshot.vasSessions,
      romSessions: snapshot.romSessions,
      prescriptions: snapshot.prescriptions,
      activeRedFlag,
    };
  }

  private async saveAndBuild(
    ctx: PhysioAccessContext,
    snapshot: StoredPhysioSnapshot
  ): Promise<PhysioRehabWorkspace> {
    await this.storage.setScopedValue(this.buildScope(ctx), PHYSIO_WORKSPACE_KV_KEY, snapshot);
    return this.materializeWorkspace(ctx, snapshot);
  }

  /**
   * Carica il quadro riabilitativo completo per l'atleta selezionato.
   */
  public async getWorkspace(
    ctx: PhysioAccessContext
  ): Promise<EngineApiResponse<PhysioRehabWorkspace>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertPhysioClinicalAccess(ctx.tier, ctx.role, ctx.siloPartition, requestId, ENDPOINT_PHYSIO_REHAB_SESSIONS);
    const snapshot = await this.loadSnapshot(ctx);
    return this.buildLocalResponse(this.materializeWorkspace(ctx, snapshot), startMs, requestId);
  }

  /**
   * Registra una misurazione longitudinale scala VAS pre/post seduta (0-10).
   */
  public async recordVasSession(
    request: RecordVasSessionRequest
  ): Promise<EngineApiResponse<PhysioRehabWorkspace>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertPhysioClinicalAccess(
      request.tier,
      request.role,
      request.siloPartition,
      requestId,
      ENDPOINT_PHYSIO_REHAB_SESSIONS
    );

    const invalidVas =
      !Number.isFinite(request.vasPre) ||
      !Number.isFinite(request.vasPost) ||
      request.vasPre < VAS_MIN_SCORE ||
      request.vasPre > VAS_MAX_SCORE ||
      request.vasPost < VAS_MIN_SCORE ||
      request.vasPost > VAS_MAX_SCORE;

    if (invalidVas) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'I valori della scala VAS devono essere compresi tra 0 e 10.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PHYSIO_REHAB_SESSIONS,
        details: { errorCode: ERR_PHYSIO_INVALID_VAS },
      });
    }

    const vasPre = Math.round(request.vasPre * 10) / 10;
    const vasPost = Math.round(request.vasPost * 10) / 10;
    const entry: VasPainSessionEntry = {
      sessionId: `vas_${generateUuidV4().slice(0, 8)}`,
      dateIso: request.dateIso ?? new Date().toISOString().slice(0, 10),
      vasPre,
      vasPost,
      deltaVas: Math.round((vasPost - vasPre) * 10) / 10,
      notes: request.notes?.trim() || undefined,
    };

    const snapshot = await this.loadSnapshot(request);
    const updated = await this.saveAndBuild(request, {
      ...snapshot,
      vasSessions: [entry, ...snapshot.vasSessions],
    });
    return this.buildLocalResponse(updated, startMs, requestId);
  }

  /**
   * Registra una misurazione ROM articolare pre/post seduta in gradi (°).
   */
  public async recordRomSession(
    request: RecordRomSessionRequest
  ): Promise<EngineApiResponse<PhysioRehabWorkspace>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertPhysioClinicalAccess(
      request.tier,
      request.role,
      request.siloPartition,
      requestId,
      ENDPOINT_PHYSIO_REHAB_SESSIONS
    );

    const invalidRom =
      !Number.isFinite(request.romPreDeg) ||
      !Number.isFinite(request.romPostDeg) ||
      request.romPreDeg < ROM_MIN_DEG ||
      request.romPreDeg > ROM_MAX_DEG ||
      request.romPostDeg < ROM_MIN_DEG ||
      request.romPostDeg > ROM_MAX_DEG;

    if (invalidRom) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'I valori ROM articolari devono essere compresi tra 0° e 180°.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PHYSIO_REHAB_SESSIONS,
        details: { errorCode: ERR_PHYSIO_INVALID_ROM },
      });
    }

    const romPreDeg = Math.round(request.romPreDeg);
    const romPostDeg = Math.round(request.romPostDeg);
    const entry: RomSessionEntry = {
      sessionId: `rom_${generateUuidV4().slice(0, 8)}`,
      dateIso: request.dateIso ?? new Date().toISOString().slice(0, 10),
      jointLabel: request.jointLabel.trim() || 'Ginocchio',
      movementLabel: request.movementLabel.trim() || 'Flessione',
      romPreDeg,
      romPostDeg,
      deltaRomDeg: romPostDeg - romPreDeg,
      source: request.source ?? 'manual',
    };

    const snapshot = await this.loadSnapshot(request);
    const updated = await this.saveAndBuild(request, {
      ...snapshot,
      romSessions: [entry, ...snapshot.romSessions],
    });
    return this.buildLocalResponse(updated, startMs, requestId);
  }

  /**
   * Prescrive uno dei 32 protocolli clinici del ginocchio (`cli_01..cli_32`).
   */
  public async assignKneeProtocol(
    request: AssignKneeProtocolRequest
  ): Promise<EngineApiResponse<PhysioRehabWorkspace>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertPhysioClinicalAccess(
      request.tier,
      request.role,
      request.siloPartition,
      requestId,
      ENDPOINT_PHYSIO_KNEE_PRESCRIPTIONS
    );

    if (!isValidClinicalKneeProtocolId(request.exerciseId)) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: 'Protocollo clinico non valido: selezionare uno dei 32 esercizi riabilitativi del ginocchio.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PHYSIO_KNEE_PRESCRIPTIONS,
        details: { errorCode: ERR_PHYSIO_INVALID_PROTOCOL_ID, exerciseId: request.exerciseId },
      });
    }

    const exercise = kneeClinicalExercises.find((ex) => ex.id === request.exerciseId);
    const snapshot = await this.loadSnapshot(request);
    const prescription: ClinicalKneePrescription = {
      prescriptionId: `rx_${generateUuidV4().slice(0, 8)}`,
      exerciseId: request.exerciseId,
      exerciseName: exercise?.name ?? request.exerciseId,
      rtpPhase: request.rtpPhase ?? snapshot.currentRtpPhase,
      targetSets: Math.max(1, Math.round(request.targetSets)),
      targetRepsOrSec: request.targetRepsOrSec.trim() || '3x30 s',
      romLimitDeg:
        request.romLimitDeg !== undefined && Number.isFinite(request.romLimitDeg)
          ? Math.max(ROM_MIN_DEG, Math.min(ROM_MAX_DEG, Math.round(request.romLimitDeg)))
          : undefined,
      assignedAt: new Date().toISOString(),
    };

    const updated = await this.saveAndBuild(request, {
      ...snapshot,
      prescriptions: [prescription, ...snapshot.prescriptions],
    });
    return this.buildLocalResponse(updated, startMs, requestId);
  }

  /**
   * Rimuove una prescrizione di protocollo clinico dal piano attivo.
   */
  public async removeKneeProtocol(
    request: RemoveKneeProtocolRequest
  ): Promise<EngineApiResponse<PhysioRehabWorkspace>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertPhysioClinicalAccess(
      request.tier,
      request.role,
      request.siloPartition,
      requestId,
      ENDPOINT_PHYSIO_KNEE_PRESCRIPTIONS
    );

    const snapshot = await this.loadSnapshot(request);
    const updated = await this.saveAndBuild(request, {
      ...snapshot,
      prescriptions: snapshot.prescriptions.filter(
        (rx) => rx.prescriptionId !== request.prescriptionId
      ),
    });
    return this.buildLocalResponse(updated, startMs, requestId);
  }

  /**
   * Avanza l'atleta alla fase `RtpPhase` successiva solo se assenza di red flag e dolore entro soglia.
   */
  public async advanceRtpPhase(
    ctx: PhysioAccessContext
  ): Promise<EngineApiResponse<PhysioRehabWorkspace>> {
    const requestId = generateUuidV4();
    const startMs = nowMs();
    assertPhysioClinicalAccess(
      ctx.tier,
      ctx.role,
      ctx.siloPartition,
      requestId,
      ENDPOINT_PHYSIO_KNEE_PRESCRIPTIONS
    );

    const snapshot = await this.loadSnapshot(ctx);
    const workspace = this.materializeWorkspace(ctx, snapshot);
    const evaluation = evaluateRtpAdvancementCriteria(workspace);

    if (!evaluation.canAdvance || !evaluation.nextPhase) {
      throw new ApiGatewayError({
        code: API_ERROR_CODE_VALIDATION,
        status: HTTP_STATUS_BAD_REQUEST,
        message: evaluation.blockingReasons.join(' ') || 'Impossibile avanzare di fase al momento.',
        retryable: false,
        requestId,
        endpoint: ENDPOINT_PHYSIO_KNEE_PRESCRIPTIONS,
        details: { errorCode: ERR_PHYSIO_RTP_BLOCKED },
      });
    }

    const updated = await this.saveAndBuild(ctx, {
      ...snapshot,
      currentRtpPhase: evaluation.nextPhase,
    });
    return this.buildLocalResponse(updated, startMs, requestId);
  }
}

export function createPhysioRehabClient(options?: PhysioRehabClientOptions): PhysioRehabClient {
  return new PhysioRehabClient(options);
}

export const physioRehabClient = new PhysioRehabClient();
