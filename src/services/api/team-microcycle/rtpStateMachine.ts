/**
 * src/services/api/team-microcycle/rtpStateMachine.ts
 *
 * Scopo:
 * Macchina a stati pura per protocolli clinici Return-to-Play (RTP) a 6 fasi con guardia
 * di accesso Tier 3 + Silo 2 Club Bunker e firma sanitaria obbligatoria ex Art. 348 c.p.
 *
 * Usato da:
 * - `src/services/api/team-microcycle-client.ts`
 *
 * Dipende da:
 * - `src/types/tier.ts`
 * - `src/services/api/contracts.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/team-microcycle/constants.ts`
 * - `src/services/api/team-microcycle/types.ts`
 */

import {
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  isOrthopedicRehabClinician,
  type DataSiloPartition,
  type TierLevel,
} from '../../../types/tier';
import {
  API_ERROR_CODE_FORBIDDEN,
  API_ERROR_CODE_VALIDATION,
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNPROCESSABLE_ENTITY,
} from '../contracts';
import { generateUuidV4 } from '../engine-adapter';
import {
  ENDPOINT_RTP_ADVANCE_PHASE,
  ERR_MDX_SILO2_REQUIRED,
  ERR_MDX_TIER3_ONLY,
  ERR_RTP_CLINICAL_ROLE_REQUIRED,
  ERR_RTP_CRITERIA_INCOMPLETE,
  ID_SLICE_LENGTH,
  RTP_TOTAL_PHASES,
} from './constants';
import type {
  AdvanceRtpPhaseInput,
  RtpPhaseRecord,
  RtpRehabProtocol,
  RtpStageNumber,
} from './types';

// ============================================================================
// GUARDIA DI ACCESSO TIER 3 / SILO 2 & STATO RTP A 6 FASI
// ============================================================================

/**
 * Verifica che i vincoli Tier 3 + Silo 2 Club Bunker siano rispettati, lanciando `ApiGatewayError` 403 altrimenti.
 *
 * @param tier - Piano di abbonamento attivo
 * @param siloPartition - Partizione Silo dichiarata
 * @param endpoint - Endpoint target per diagnostica
 * @param requestId - Identificativo richiesta opzionale
 */
export function assertTier3Silo2Access(
  tier: TierLevel,
  siloPartition: DataSiloPartition,
  endpoint: string,
  requestId?: string
): void {
  if (tier !== TIER_LEVEL_ELITE) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Funzionalita Team Microcycle MD-X, Coach Style Cloning e RTP 6 Fasi riservate a Tier 3 Elite Bunker (HTTP 403).',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_MDX_TIER3_ONLY },
    });
  }

  if (siloPartition !== SILO2_CLUB_BUNKER) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Partizione obbligatoria silo2_club_bunker richiesta per i dati tattici e clinici del club (HTTP 403).',
      retryable: false,
      requestId,
      endpoint,
      details: { errorCode: ERR_MDX_SILO2_REQUIRED },
    });
  }
}

/**
 * Crea un protocollo RTP clinico iniziale a 6 fasi (`RTP_TOTAL_PHASES = 6`) su Silo 2 Bunker.
 *
 * @param athleteId - Identificativo univoco dell'atleta
 * @param athleteName - Nominativo dell'atleta
 * @param initialStage - Fase RTP iniziale opzionale (default `1`)
 * @returns Oggetto `RtpRehabProtocol` con criteri oggettivi per tutte le 6 fasi
 */
export function createInitialRtpProtocol(
  athleteId: string,
  athleteName: string,
  initialStage: RtpStageNumber = 1
): RtpRehabProtocol {
  const safeId = athleteId.trim() || 'ath_01';
  const safeName = athleteName.trim() || 'Atleta';
  const clampedInitialStage = Math.max(1, Math.min(RTP_TOTAL_PHASES, initialStage)) as RtpStageNumber;

  const basePhases: readonly RtpPhaseRecord[] = [
    {
      stage: 1,
      title: 'Fase 1 — Protezione Acuta & Controllo Dolore',
      objective: 'Riduzione edema, controllo infiammazione e recupero estensione passiva completa.',
      criteria: [
        { id: 'rtp1_pain', label: 'Dolore a riposo e durante isometria <= 2/10 VAS', met: false },
        { id: 'rtp1_effusion', label: 'Versamento articolare assente o minimo (test ballottamento negativo)', met: false },
        { id: 'rtp1_ext', label: 'Estensione completa simmetrica (0 gradi) raggiunta', met: false },
      ],
    },
    {
      stage: 2,
      title: 'Fase 2 — Ricondizionamento Subacuto & ROM Funzionale',
      objective: 'Ripristino ROM articolare completo e attivazione neuromuscolare a catena chiusa.',
      criteria: [
        { id: 'rtp2_rom', label: 'Escursione articolare (ROM) >= 90% rispetto al controlaterale', met: false },
        { id: 'rtp2_gait', label: 'Deambulazione fluida senza zoppia o compensi pelvici', met: false },
        { id: 'rtp2_iso', label: 'Tenuta isometrica monolaterale controllata senza valgo dinamico', met: false },
      ],
    },
    {
      stage: 3,
      title: 'Fase 3 — Forza Base & Controllo Eccentrico',
      objective: 'Costruzione forza simmetrica e tolleranza al carico meccanico progressivo.',
      criteria: [
        { id: 'rtp3_lsi', label: 'Limb Symmetry Index (LSI) forza quadricipiti/ischiocrurali >= 80%', met: false },
        { id: 'rtp3_ecc', label: 'Controllo eccentrico mono-podalico verificato senza dolore', met: false },
        { id: 'rtp3_clinical', label: 'Zero riacutizzazioni post-seduta nelle 24 ore successive', met: false },
      ],
    },
    {
      stage: 4,
      title: 'Fase 4 — Return to Run & Cambi di Direzione Lineari',
      objective: 'Reintroduzione progressione corsa lineare, decelerazioni controllate e stiffness.',
      criteria: [
        { id: 'rtp4_lsi', label: 'LSI forza >= 85% e hop test monopodalico >= 85%', met: false },
        { id: 'rtp4_run', label: 'Completamento protocollo corsa progressiva fino a 85% Vmax senza compensi', met: false },
      ],
    },
    {
      stage: 5,
      title: 'Fase 5 — Return to Training (Gruppo Adattato)',
      objective: 'Inserimento progressivo nelle esercitazioni tecniche con gruppo e contrasti controllati.',
      criteria: [
        { id: 'rtp5_lsi', label: 'LSI forza e test balistici >= 90% rispetto al controlaterale', met: false },
        { id: 'rtp5_cod', label: 'Superamento test reattivi e cambi di direzione multi-planari (T-Test / 505)', met: false },
        { id: 'rtp5_load', label: 'Carico acuto/cronico stabile in allenamento tecnico non-contact', met: false },
      ],
    },
    {
      stage: 6,
      title: 'Fase 6 — Return to Competition (Idoneita Gara Ufficiale)',
      objective: 'Validazione definitiva al rientro in partita ufficiale senza restrizioni.',
      criteria: [
        { id: 'rtp6_full', label: 'Almeno 2 settimane complete di allenamento pieno con il gruppo senza limiti', met: false },
        { id: 'rtp6_lsi95', label: 'LSI >= 95% su test forza, VBT e salto reattivo', met: false },
        { id: 'rtp6_sign', label: 'Nulla osta definitivo medico sociale e staff fisioterapico', met: false },
      ],
    },
  ];

  const phases: readonly RtpPhaseRecord[] = basePhases.map((phase) =>
    phase.stage < clampedInitialStage
      ? {
          ...phase,
          criteria: phase.criteria.map((c) => ({ ...c, met: true })),
        }
      : phase
  );

  return {
    protocolId: `rtp_${safeId}_${generateUuidV4().slice(0, ID_SLICE_LENGTH)}`,
    athleteId: safeId,
    athleteName: safeName,
    currentStage: clampedInitialStage,
    siloPartition: SILO2_CLUB_BUNKER as 'silo2_club_bunker',
    phases,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Avanza il protocollo RTP alla fase successiva (fino a `RTP_TOTAL_PHASES = 6`)
 * esclusivamente se l'utente appartiene allo staff clinico ortopedico/riabilitativo abilitato
 * (`isOrthopedicRehabClinician(role) && hasClinicalLicense`, Art. 348 c.p.)
 * e tutti i criteri della fase corrente risultano soddisfatti (`met === true`).
 *
 * @param input - Protocollo corrente, ruolo RBAC, flag licenza clinica e firma opzionale
 * @returns Nuovo `RtpRehabProtocol` aggiornato alla fase successiva
 */
export function advanceRtpPhaseWithClinicalSignoff(
  input: AdvanceRtpPhaseInput
): RtpRehabProtocol {
  if (input.tier !== undefined && input.siloPartition !== undefined) {
    assertTier3Silo2Access(
      input.tier,
      input.siloPartition,
      ENDPOINT_RTP_ADVANCE_PHASE
    );
  }

  if (!isOrthopedicRehabClinician(input.role) || input.hasClinicalLicense !== true) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_FORBIDDEN,
      status: HTTP_STATUS_FORBIDDEN,
      message:
        'Art. 348 c.p.: solo Medico Sociale, Medico dello Sport o Fisioterapista con licenza clinica attiva puo approvare l avanzamento di fase RTP.',
      retryable: false,
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      details: { errorCode: ERR_RTP_CLINICAL_ROLE_REQUIRED },
    });
  }

  const currentPhase = input.protocol.phases.find(
    (phase) => phase.stage === input.protocol.currentStage
  );

  if (!currentPhase) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message: 'Fase RTP corrente non trovata nel protocollo.',
      retryable: false,
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      details: { errorCode: ERR_RTP_CRITERIA_INCOMPLETE },
    });
  }

  const allCriteriaMet =
    currentPhase.criteria.length > 0 &&
    currentPhase.criteria.every((criterion) => criterion.met === true);

  if (!allCriteriaMet) {
    throw new ApiGatewayError({
      code: API_ERROR_CODE_VALIDATION,
      status: HTTP_STATUS_UNPROCESSABLE_ENTITY,
      message:
        'Impossibile avanzare la fase RTP: tutti i criteri clinici della fase attiva devono essere soddisfatti.',
      retryable: false,
      endpoint: ENDPOINT_RTP_ADVANCE_PHASE,
      details: { errorCode: ERR_RTP_CRITERIA_INCOMPLETE },
    });
  }

  const nowIso = new Date().toISOString();
  const approverName = input.approverName?.trim() || 'Staff Clinico Abilitato';
  const nextStageValue = Math.min(
    RTP_TOTAL_PHASES,
    input.protocol.currentStage + 1
  ) as RtpStageNumber;

  const updatedPhases: readonly RtpPhaseRecord[] = input.protocol.phases.map((phase) =>
    phase.stage === input.protocol.currentStage
      ? {
          ...phase,
          approvedByRole: input.role,
          approvedByName: approverName,
          approvedAtIso: nowIso,
        }
      : phase
  );

  return {
    ...input.protocol,
    currentStage: nextStageValue,
    phases: updatedPhases,
    updatedAtIso: nowIso,
  };
}
