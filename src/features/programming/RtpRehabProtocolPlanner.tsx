/**
 * src/features/programming/RtpRehabProtocolPlanner.tsx
 * Pianificatore clinico Return-to-Play (RTP) a 6 fasi (`RTP_TOTAL_PHASES = 6`) su Silo 2 Club Bunker:
 * - Integrato con semaforo deterministico `RtpStatusTrafficLight`
 * - Checklist interattiva dei criteri oggettivi per ciascuna delle 6 fasi
 * - Guardia legale Art. 348 c.p. & GDPR Art. 9 tramite `ClinicalRedFlagAlert` quando l'utente
 *   non soddisfa `isClinicalStaff(role) && hasClinicalLicense`
 * - Zero `TierGatedAdBanner`.
 *
 * Conforme ad ADR-01, ADR-02, Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useMemo, useState, useCallback, useEffect } from 'react';
import {
  AVAILABILITY_FIT,
  type AthleticAvailabilityStatus,
  type RtpPhase,
} from '../../types/athlete';
import {
  isOrthopedicRehabClinician,
  type DataSiloPartition,
  type TierLevel,
  type UserRole,
} from '../../types/tier';
import {
  ClinicalRedFlagAlert,
  type ClinicalRedFlagPayload,
} from '../../components/common/ClinicalRedFlagAlert';
import {
  ACCENT_CYAN,
  ACCENT_INDIGO,
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_MUTED_SAFE,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
  WARNING_BORDER_COLOR,
  WARNING_SURFACE_BG,
  WARNING_TEXT_SAFE,
  extractSafeErrorMessage,
  getCommonFocusStyle,
  sanitizeDisplayText,
} from '../../components/common/ui-state-utils';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { RtpStatusTrafficLight } from '../roster/RtpStatusTrafficLight';
import { formatUserRoleLabel } from '../../utils/domain-labels';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import {
  RTP_TOTAL_PHASES,
  createInitialRtpProtocol,
  teamMicrocycleClient,
  type RtpPhaseRecord,
  type RtpRehabProtocol,
  type RtpStageNumber,
} from '../../services/api/team-microcycle-client';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE RTP 6 FASI (REGOLA 02)
// ============================================================================

const PLANNER_RADIUS_PX = 16;
const SUCCESS_TEXT_SAFE = '#34D399';
const SUCCESS_SURFACE_BG = 'rgba(16, 185, 129, 0.14)';
const SUCCESS_BORDER_COLOR = 'rgba(16, 185, 129, 0.38)';
const DEFAULT_ATHLETE_ID = 'ath_03';
const DEFAULT_ATHLETE_NAME = 'Alessandro Esposito';
const DEFAULT_CLUB_ID = 'CLUB-RISERVATO';
const STORAGE_KEY_RTP_PROTOCOL = 't7_rtp_protocol_v1';
const STORAGE_KEY_RTP_COACH_SIGNOFF = 't7_rtp_coach_signoff_v1';

const RTP_PHASE_TO_STAGE: Readonly<Record<RtpPhase, RtpStageNumber>> = Object.freeze({
  acute_protection: 1,
  subacute_reconditioning: 2,
  basic_strength_eccentric: 3,
  return_to_run: 4,
  return_to_training: 5,
  return_to_competition: 6,
});

/**
 * Converte la fase RTP canonica dell'anagrafica atleta (`RtpPhase`) nello stage numerico [1..6].
 *
 * @param phase - Fase RTP opzionale dell'atleta selezionato
 * @returns Numero fase RTP compreso tra 1 e 6
 */
export function mapRtpPhaseToStageNumber(phase?: RtpPhase): RtpStageNumber {
  if (!phase) {
    return 1;
  }
  return RTP_PHASE_TO_STAGE[phase] ?? 1;
}

export interface RtpRehabProtocolPlannerProps {
  /** Identificativo atleta selezionato. */
  readonly athleteId: string;
  /** Nominativo completo atleta selezionato. */
  readonly athleteName: string;
  /** Stato di disponibilità atletica dell'atleta per il semaforo RTP. */
  readonly availabilityStatus?: AthleticAvailabilityStatus;
  /** Fase RTP canonica letta da `selectedAthlete?.currentRtpPhase`. */
  readonly currentRtpPhase?: RtpPhase;
  /** Identificativo club tenant per chiamate BFF Silo 2. */
  readonly clubId?: string;
  /** Ruolo RBAC dell'utente attivo. */
  readonly role: UserRole;
  /** Flag di abilitazione clinica / iscrizione albo professionale (Art. 348 c.p.). */
  readonly hasClinicalLicense: boolean;
  /** Piano Tier attivo per il check Silo 2. */
  readonly tier: TierLevel;
  /** Partizione Silo attiva. */
  readonly siloPartition: DataSiloPartition;
  /** Nominativo firmatario opzionale mostrato nello storico approvazione fase. */
  readonly approverName?: string;
}

/**
 * Determina il colore semaforo di `ClinicalRedFlagAlert` a partire dallo stato atletico.
 *
 * @param status - Stato di disponibilità atletica
 * @returns Colore semaforo (`green` | `yellow` | `red`)
 */
function resolveAlertColorFromStatus(
  status: AthleticAvailabilityStatus
): ClinicalRedFlagPayload['rtpColor'] {
  if (status === 'fit') {
    return 'green';
  }
  if (status === 'injured') {
    return 'red';
  }
  return 'yellow';
}

/**
 * Pianificatore RTP a 6 fasi con semaforo clinico, checklist criteri oggettivi per fase,
 * `ClinicalRedFlagAlert` per protezione Art. 348 c.p. / GDPR Art. 9 e avanzamento firmato.
 *
 * @param props - Contesto atleta, ruolo RBAC, licenza sanitaria e partizione Silo 2
 * @returns Vista Dark Cockpit per la gestione RTP clinica (Zero TierGatedAdBanner)
 */
export const RtpRehabProtocolPlanner: React.FC<RtpRehabProtocolPlannerProps> = ({
  athleteId,
  athleteName,
  availabilityStatus = AVAILABILITY_FIT,
  currentRtpPhase,
  clubId = DEFAULT_CLUB_ID,
  role,
  hasClinicalLicense,
  tier,
  siloPartition,
  approverName,
}) => {
  const safeAthleteId = sanitizeDisplayText(athleteId, DEFAULT_ATHLETE_ID);
  const safeAthleteName = sanitizeDisplayText(athleteName, DEFAULT_ATHLETE_NAME);
  const initialStageFromAthlete = mapRtpPhaseToStageNumber(currentRtpPhase);

  const storageScope = useMemo(
    () => ({ athleteId: safeAthleteId, siloPartition }),
    [safeAthleteId, siloPartition]
  );

  const [protocol, setProtocol] = useState<RtpRehabProtocol>(() =>
    createInitialRtpProtocol(safeAthleteId, safeAthleteName, initialStageFromAthlete)
  );
  const [selectedViewStage, setSelectedViewStage] = useState<RtpStageNumber>(
    initialStageFromAthlete
  );
  const [coachSignedStages, setCoachSignedStages] = useState<Record<number, boolean>>({});
  const [isAdvancing, setIsAdvancing] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const freshProtocol = createInitialRtpProtocol(
      safeAthleteId,
      safeAthleteName,
      initialStageFromAthlete
    );
    setProtocol(freshProtocol);
    setSelectedViewStage(freshProtocol.currentStage);
    setCoachSignedStages({});
    setActionError(null);
    setActionSuccess(null);

    const hydrateRtp = async (): Promise<void> => {
      const [persistedProtocol, persistedCoachSignoffs] = await Promise.all([
        athleteScopedStorage.getScopedValue<RtpRehabProtocol>(
          storageScope,
          STORAGE_KEY_RTP_PROTOCOL
        ),
        athleteScopedStorage.getScopedValue<Record<number, boolean>>(
          storageScope,
          STORAGE_KEY_RTP_COACH_SIGNOFF
        ),
      ]);
      if (cancelled) {
        return;
      }
      if (
        persistedProtocol &&
        persistedProtocol.athleteId === safeAthleteId &&
        Array.isArray(persistedProtocol.phases) &&
        persistedProtocol.phases.length === RTP_TOTAL_PHASES
      ) {
        setProtocol(persistedProtocol);
        setSelectedViewStage(persistedProtocol.currentStage);
      }
      if (persistedCoachSignoffs && typeof persistedCoachSignoffs === 'object') {
        setCoachSignedStages(persistedCoachSignoffs);
      }
    };
    void hydrateRtp();

    return () => {
      cancelled = true;
    };
  }, [safeAthleteId, safeAthleteName, initialStageFromAthlete, storageScope]);

  const canSignoffClinical = isOrthopedicRehabClinician(role) && hasClinicalLicense === true;
  const canSignoffCoach = role === 'head_coach' || role === 'sc_coach';

  const activePhase = useMemo<RtpPhaseRecord>(() => {
    return (
      protocol.phases.find((phase) => phase.stage === selectedViewStage) ??
      protocol.phases[0]
    );
  }, [protocol.phases, selectedViewStage]);

  const currentStagePhase = useMemo<RtpPhaseRecord>(() => {
    return (
      protocol.phases.find((phase) => phase.stage === protocol.currentStage) ??
      protocol.phases[0]
    );
  }, [protocol.phases, protocol.currentStage]);

  const allCurrentCriteriaMet = useMemo<boolean>(
    () =>
      currentStagePhase.criteria.length > 0 &&
      currentStagePhase.criteria.every((criterion) => criterion.met === true),
    [currentStagePhase]
  );

  const redFlagPayload = useMemo<ClinicalRedFlagPayload>(
    () => ({
      id: `rtp_guard_${protocol.protocolId}`,
      athleteName: safeAthleteName,
      severity: canSignoffClinical ? 'caution' : 'hard_stop',
      rtpColor: resolveAlertColorFromStatus(availabilityStatus),
      operationalSummary: canSignoffClinical
        ? `Accesso clinico verificato (${formatUserRoleLabel(role)}). Avanzamento RTP consentito al completamento dei criteri della Fase ${protocol.currentStage} su ${RTP_TOTAL_PHASES}.`
        : "Art. 348 c.p.: il ruolo o la licenza corrente non consentono la validazione e l'avanzamento clinico delle fasi RTP. Solo Medico Sociale, Medico dello Sport o Fisioterapista con licenza attiva possono firmare il passaggio di fase.",
      motorLimitations: [
        `Fase RTP attiva: ${protocol.currentStage}/${RTP_TOTAL_PHASES} (${currentStagePhase.title})`,
        availabilityStatus === 'injured'
          ? 'Atleta non idoneo a sedute di gruppo: solo protocollo riabilitativo protetto.'
          : "Attenersi rigorosamente ai criteri funzionali prima di incrementare l'impatto.",
      ],
      authorizingClinicianLabel: canSignoffClinical
        ? `Staff Sanitario Abilitato (${formatUserRoleLabel(role)})`
        : 'Richiesta firma Medico Sociale / Fisioterapista',
      restrictedClinicalDetail:
        'Valutazione cartella clinica riservata: monitoraggio edema, stabilità legamentosa e simmetria isocinetica registrati nella scheda protetta.',
      requiresDualSign: true,
      isDoctorSigned: Boolean(currentStagePhase.approvedByRole),
      isCoachSigned: Boolean(coachSignedStages[protocol.currentStage]),
    }),
    [
      protocol.protocolId,
      protocol.currentStage,
      safeAthleteName,
      canSignoffClinical,
      role,
      availabilityStatus,
      currentStagePhase.title,
      currentStagePhase.approvedByRole,
      coachSignedStages,
    ]
  );

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  const handleToggleCriterion = useCallback(
    (stage: RtpStageNumber, criterionId: string): void => {
      if (!canSignoffClinical) {
        return;
      }
      setActionError(null);
      setActionSuccess(null);
      setProtocol((prev) => {
        const nextProtocol: RtpRehabProtocol = {
          ...prev,
          phases: prev.phases.map((phase) =>
            phase.stage === stage
              ? {
                  ...phase,
                  criteria: phase.criteria.map((criterion) =>
                    criterion.id === criterionId
                      ? { ...criterion, met: !criterion.met }
                      : criterion
                  ),
                }
              : phase
          ),
          updatedAtIso: new Date().toISOString(),
        };
        void athleteScopedStorage.setScopedValue(
          storageScope,
          STORAGE_KEY_RTP_PROTOCOL,
          nextProtocol
        );
        return nextProtocol;
      });
    },
    [canSignoffClinical, storageScope]
  );

  const handleToggleCoachSignoff = useCallback((): void => {
    if (!canSignoffCoach) {
      return;
    }
    setCoachSignedStages((prev) => {
      const next = {
        ...prev,
        [protocol.currentStage]: !prev[protocol.currentStage],
      };
      void athleteScopedStorage.setScopedValue(
        storageScope,
        STORAGE_KEY_RTP_COACH_SIGNOFF,
        next
      );
      return next;
    });
  }, [canSignoffCoach, protocol.currentStage, storageScope]);

  const handleAdvancePhase = useCallback(async (): Promise<void> => {
    setActionError(null);
    setActionSuccess(null);
    setIsAdvancing(true);

    try {
      const response = await teamMicrocycleClient.advanceRtpPhase({
        protocol,
        role,
        hasClinicalLicense,
        approverName: approverName ?? `Clinico (${formatUserRoleLabel(role)})`,
        tier,
        siloPartition,
        clubId,
      });
      const nextProtocol = response.data;
      setProtocol(nextProtocol);
      setSelectedViewStage(nextProtocol.currentStage);
      await athleteScopedStorage.setScopedValue(
        storageScope,
        STORAGE_KEY_RTP_PROTOCOL,
        nextProtocol
      );
      setActionSuccess(
        `Fase avanzata con firma clinica a Fase ${nextProtocol.currentStage} / ${RTP_TOTAL_PHASES}.`
      );
    } catch (err) {
      setActionError(
        extractSafeErrorMessage(
          err,
          'Avanzamento fase RTP non autorizzato o criteri clinici incompleti.'
        )
      );
    } finally {
      setIsAdvancing(false);
    }
  }, [protocol, role, hasClinicalLicense, approverName, tier, siloPartition, clubId, storageScope]);

  return (
    <section
      aria-label="Pianificatore Protocolli RTP a 6 Fasi"
      data-rtp-total-phases={RTP_TOTAL_PHASES}
      data-rtp-current-stage={protocol.currentStage}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        padding: '1.25rem',
        borderRadius: `${PLANNER_RADIUS_PX}px`,
        backgroundColor: SURFACE_CARD_BG,
        border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione con Semaforo RTP deterministico */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <h3
            style={{
              margin: 0,
              fontSize: '1.05rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            Protocollo Riabilitativo RTP ({RTP_TOTAL_PHASES} Fasi) — {safeAthleteName}
          </h3>
          <span style={{ fontSize: '0.78rem', color: TEXT_SECONDARY_CONTRAST }}>
            Fase attiva: {protocol.currentStage} di {RTP_TOTAL_PHASES} | Archivio Clinico Riservato
          </span>
        </div>

        <RtpStatusTrafficLight status={availabilityStatus} />
      </div>

      {/* ClinicalRedFlagAlert: obbligatorio se utente non clinico / senza licenza (Art. 348 c.p.) o in rehab/injured */}
      {(!canSignoffClinical || availabilityStatus !== 'fit') && (
        <ClinicalRedFlagAlert
          payload={redFlagPayload}
          variant="banner"
          roleOverride={role}
          hasClinicalLicenseOverride={hasClinicalLicense}
        />
      )}

      {/* Stepper orizzontale delle 6 fasi RTP */}
      <div
        role="tablist"
        aria-label="Fasi del protocollo Return-to-Play"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))',
          gap: '0.5rem',
        }}
      >
        {protocol.phases.map((phase) => {
          const isCurrent = phase.stage === protocol.currentStage;
          const isViewed = phase.stage === selectedViewStage;
          const isCompleted =
            phase.stage < protocol.currentStage || Boolean(phase.approvedAtIso);

          return (
            <button
              key={phase.stage}
              type="button"
              role="tab"
              aria-selected={isViewed}
              data-rtp-stage={phase.stage}
              onClick={() => setSelectedViewStage(phase.stage)}
              onFocus={(e) => handleFocus(`rtp-tab-${phase.stage}`, e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.55rem 0.7rem',
                borderRadius: '10px',
                textAlign: 'left',
                border: `1px solid ${
                  isViewed
                    ? ACCENT_CYAN
                    : isCompleted
                    ? SUCCESS_BORDER_COLOR
                    : isCurrent
                    ? WARNING_BORDER_COLOR
                    : SURFACE_BORDER_SUBTLE
                }`,
                backgroundColor: isViewed
                  ? 'rgba(56, 189, 248, 0.14)'
                  : isCompleted
                  ? SUCCESS_SURFACE_BG
                  : SURFACE_DARK_BG,
                color: TEXT_PRIMARY_CONTRAST,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.2rem',
                ...getCommonFocusStyle(focusedId === `rtp-tab-${phase.stage}`),
              }}
            >
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: ACCENT_CYAN }}>
                FASE {phase.stage} / {RTP_TOTAL_PHASES}
              </span>
              <span style={{ fontSize: '0.74rem', fontWeight: 600, color: TEXT_SECONDARY_CONTRAST }}>
                {isCompleted ? 'Approvata' : isCurrent ? 'In corso' : 'In coda'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Dettaglio fase visualizzata e checklist criteri oggettivi */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          padding: '1rem',
          borderRadius: '12px',
          backgroundColor: SURFACE_DARK_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <h4
            style={{
              margin: 0,
              fontSize: '0.95rem',
              fontWeight: 700,
              color: TEXT_PRIMARY_CONTRAST,
            }}
          >
            {activePhase.title}
          </h4>
          <p
            style={{
              margin: 0,
              fontSize: '0.82rem',
              color: TEXT_SECONDARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            Obiettivo clinico: {activePhase.objective}
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              color: TEXT_MUTED_SAFE,
              textTransform: 'uppercase',
            }}
          >
            Criteri Clinici di Avanzamento
          </span>

          {activePhase.criteria.map((criterion) => (
            <label
              key={criterion.id}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                padding: '0.55rem 0.75rem',
                borderRadius: '10px',
                backgroundColor: criterion.met ? SUCCESS_SURFACE_BG : SURFACE_SUBTLE_BG,
                border: `1px solid ${
                  criterion.met ? SUCCESS_BORDER_COLOR : SURFACE_BORDER_SUBTLE
                }`,
                cursor: canSignoffClinical ? 'pointer' : 'not-allowed',
                color: TEXT_PRIMARY_CONTRAST,
                fontSize: '0.82rem',
              }}
            >
              <input
                type="checkbox"
                checked={criterion.met}
                disabled={!canSignoffClinical}
                onChange={() => handleToggleCriterion(activePhase.stage, criterion.id)}
                style={{
                  width: '20px',
                  height: '20px',
                  accentColor: ACCENT_CYAN,
                  flexShrink: 0,
                }}
              />
              <span>{criterion.label}</span>
            </label>
          ))}
        </div>

        {activePhase.approvedAtIso && (
          <div
            style={{
              padding: '0.6rem 0.8rem',
              borderRadius: '10px',
              backgroundColor: SUCCESS_SURFACE_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              color: SUCCESS_TEXT_SAFE,
              fontSize: '0.78rem',
              fontWeight: 600,
            }}
          >
            Fase approvata da {activePhase.approvedByName} ({activePhase.approvedByRole ? formatUserRoleLabel(activePhase.approvedByRole) : 'Staff sanitario'})
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            {actionError}
          </div>
        )}

        {actionSuccess && (
          <div
            role="status"
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: SUCCESS_SURFACE_BG,
              border: `1px solid ${SUCCESS_BORDER_COLOR}`,
              color: SUCCESS_TEXT_SAFE,
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            {actionSuccess}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            paddingTop: '0.5rem',
            borderTop: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          }}
        >
          <span style={{ fontSize: '0.76rem', color: WARNING_TEXT_SAFE, fontWeight: 600 }}>
            {canSignoffClinical
              ? allCurrentCriteriaMet
                ? `Tutti i criteri della Fase ${protocol.currentStage} sono soddisfatti.`
                : `Completa tutti i criteri della Fase ${protocol.currentStage} prima della firma.`
              : 'Firma clinica bloccata (Art. 348 c.p.): richiesto staff sanitario abilitato.'}
          </span>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {canSignoffCoach && (
              <button
                type="button"
                aria-pressed={Boolean(coachSignedStages[protocol.currentStage])}
                onClick={handleToggleCoachSignoff}
                onFocus={(e) => handleFocus('rtp-coach-sign-btn', e)}
                onBlur={handleBlur}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.55rem 0.95rem',
                  borderRadius: '10px',
                  border: `1px solid ${
                    coachSignedStages[protocol.currentStage]
                      ? SUCCESS_BORDER_COLOR
                      : SURFACE_BORDER_SUBTLE
                  }`,
                  backgroundColor: coachSignedStages[protocol.currentStage]
                    ? SUCCESS_SURFACE_BG
                    : SURFACE_SUBTLE_BG,
                  color: coachSignedStages[protocol.currentStage]
                    ? SUCCESS_TEXT_SAFE
                    : TEXT_PRIMARY_CONTRAST,
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  ...getCommonFocusStyle(focusedId === 'rtp-coach-sign-btn'),
                }}
              >
                {coachSignedStages[protocol.currentStage]
                  ? 'Presa Visione Coach Confermata'
                  : 'Conferma Presa Visione Coach'}
              </button>
            )}

            <button
              type="button"
              disabled={
                isAdvancing ||
                !canSignoffClinical ||
                protocol.currentStage >= RTP_TOTAL_PHASES
              }
              onClick={() => void handleAdvancePhase()}
              onFocus={(e) => handleFocus('rtp-advance-btn', e)}
              onBlur={handleBlur}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.55rem 1.1rem',
                borderRadius: '10px',
                border: `1px solid ${
                  canSignoffClinical ? ACCENT_INDIGO : SURFACE_BORDER_SUBTLE
                }`,
                backgroundColor: canSignoffClinical
                  ? 'rgba(94, 106, 210, 0.25)'
                  : SURFACE_SUBTLE_BG,
                color: canSignoffClinical ? TEXT_PRIMARY_CONTRAST : TEXT_MUTED_SAFE,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor:
                  isAdvancing || !canSignoffClinical || protocol.currentStage >= RTP_TOTAL_PHASES
                    ? 'not-allowed'
                    : 'pointer',
                ...getCommonFocusStyle(focusedId === 'rtp-advance-btn'),
              }}
            >
              {protocol.currentStage >= RTP_TOTAL_PHASES
                ? `Protocollo Completato (Fase ${RTP_TOTAL_PHASES}/${RTP_TOTAL_PHASES})`
                : isAdvancing
                  ? 'Registrazione Firma Clinica...'
                  : `Approva & Avanza a Fase ${protocol.currentStage + 1}`}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
