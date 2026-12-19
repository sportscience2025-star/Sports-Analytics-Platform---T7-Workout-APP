/**
 * src/features/readiness/ReadinessDashboardView.tsx
 * Vista principale Readiness — I 6 Pilastri Metodologici (esclusiva Elite Club).
 * - Protetta da `FeatureGate` con blocco esplicito dei ruoli `'athlete'` e `'researcher'`
 * - Orchestrata tramite `ViewStateContainer` (loading, error, empty, populated)
 * - Integra contesto atleta attivo (`useAthleteContext`), RBAC (`useTier`), modale PVT-B 3 minuti,
 *   comparatore Dual-Testing, 4 Domini Disaccoppiati + Z-Score MAD e Modulazione Selettiva dei Carichi
 * - Conforme a Regola 11 (nessun termine architetturale interno, nessuna citazione nell'intestazione,
 *   pannello espandibile dedicato `Riferimenti metodologici`, italiano con accenti, target >= 44px).
 *
 * Conforme ad ADR-01 (Thin-Client), Regola 01 (strict TS, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Athlete, AthleticAvailabilityStatus } from '../../types/athlete';
import type { PvtBMetrics, TestingContext } from '../../types/readiness';
import { TIER_LEVEL_ELITE } from '../../types/tier';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ViewStateContainer,
  type ViewStateStatus,
} from '../../components/common/ViewStateContainer';
import {
  ACCENT_CYAN,
  INFO_BORDER_COLOR,
  INFO_SURFACE_BG,
  MIN_TOUCH_TARGET_PX,
  SUCCESS_BORDER_COLOR,
  SUCCESS_SURFACE_BG,
  SUCCESS_TEXT_SAFE,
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
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { isKeyboardFocusTarget } from '../../hooks/useDismissiblePopover';
import { readApiEnvironment } from '../../services/api/api-client';
import {
  READINESS_BLOCKED_ROLES,
  buildDefaultReadinessInputForAthlete,
  evaluateTwoPhaseInjuryRisk,
  readinessClient,
  type PvtBTrialInput,
  type ReadinessEvaluationInput,
  type ReadinessEvaluationResponse,
} from '../../services/api/readiness-client';
import { DecoupledSubScoresChart } from './DecoupledSubScoresChart';
import { DualTestingProtocolCard } from './DualTestingProtocolCard';
import { LoadModulationAdvisory } from './LoadModulationAdvisory';
import { PvtBTestModal } from './PvtBTestModal';

// ============================================================================
// COSTANTI DI CONFIGURAZIONE VIEW READINESS (REGOLA 02 & REGOLA 11)
// ============================================================================

export const READINESS_VIEW_TITLE = 'Valutazione Readiness & Rischio Infortuni';
export const READINESS_VIEW_SUBTITLE =
  'Monitoraggio integrato della disponibilità psicofisica, vigilanza neurocognitiva e prevenzione infortuni.';
export const READINESS_GATE_TITLE = 'Valutazione Readiness & Rischio Infortuni';
export const READINESS_GATE_DESCRIPTION =
  'La valutazione dei 6 pilastri metodologici, il protocollo PVT-B e la modulazione selettiva dei carichi sono riservati allo staff tecnico e sanitario del piano Elite Club.';

export const READINESS_CONTAINER_RADIUS_PX = 16;
export const READINESS_MAX_WIDTH_PX = 1360;

const AVAILABILITY_LABELS: Readonly<Record<AthleticAvailabilityStatus, string>> =
  Object.freeze({
    fit: 'Idoneo',
    caution: 'Gestione Cautelativa',
    rehab: 'Riatletizzazione',
    injured: 'Indisponibile',
  });

const SCIENTIFIC_REFERENCES: ReadonlyArray<{
  readonly title: string;
  readonly summary: string;
}> = Object.freeze([
  {
    title: 'Basner & Dinges (2011) — Test PVT-B a 3 minuti',
    summary:
      'Validazione della versione breve da 180 secondi con soglia lapsus a 355 ms, risposte valide tra 100 e 2000 ms e metrica di velocità reciproca (1/RT).',
  },
  {
    title: 'Rousseeuw & Croux (1993) — Statistica Robusta MAD',
    summary:
      'Normalizzazione intra-individuale su Mediana e deviazione mediana assoluta (costante 1.4826) con soglia minima di 7 campioni e compensazione su deviazione media (1.2533).',
  },
  {
    title: 'Architettura Predittiva a Due Fasi & Carichi Selettivi',
    summary:
      'Escalation a due livelli: cautela con revisione medica (asimmetria > 15% o ACWR > 1.50), blocco immediato (asimmetria >= 20%, ACWR >= 1.75, >= 5 lapsus PVT-B o >= 2 trigger attivi) e modulazione selettiva per singolo dominio.',
  },
]);

export interface ReadinessDashboardViewProps {
  /** Override opzionale dello stato vista per test e diagnostica. */
  readonly initialStateOverride?: ViewStateStatus;
}

/**
 * Workspace interno della vista Readiness renderizzato esclusivamente dietro `FeatureGate` Elite Club.
 *
 * @param props - Eventuale override diagnostico dello stato UI
 * @returns Vista completa con controlli atleta, test PVT-B, 4 domini, Z-Score MAD e modulazione carichi
 */
const ReadinessWorkspace: React.FC<ReadinessDashboardViewProps> = ({
  initialStateOverride,
}) => {
  const { tier, role, hasClinicalLicense, dataSilo } = useTier();
  const { selectedAthlete, roster, allAthletes, athleteFullName, teamName } =
    useAthleteContext();

  const activeAthlete: Athlete | null = useMemo(() => {
    if (selectedAthlete) {
      return selectedAthlete;
    }
    if (roster.length > 0) {
      return roster[0];
    }
    if (allAthletes.length > 0) {
      return allAthletes[0];
    }
    return null;
  }, [selectedAthlete, roster, allAthletes]);

  const safeAthleteName = sanitizeDisplayText(
    athleteFullName || (activeAthlete ? `${activeAthlete.name} ${activeAthlete.surname}` : ''),
    'Atleta Selezionato'
  );
  const safeTeamName = sanitizeDisplayText(teamName, 'Squadra Principale');

  const [isPvtModalOpen, setIsPvtModalOpen] = useState<boolean>(false);
  const [pvtModalContext, setPvtModalContext] =
    useState<TestingContext>('pre_session_acute');
  const [customMorningPvt, setCustomMorningPvt] = useState<PvtBMetrics | undefined>(
    undefined
  );
  const [customPreSessionPvt, setCustomPreSessionPvt] = useState<PvtBMetrics | undefined>(
    undefined
  );
  const [showMethodReferences, setShowMethodReferences] = useState<boolean>(false);
  const [acknowledgedAlertId, setAcknowledgedAlertId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [asyncErrorMessage, setAsyncErrorMessage] = useState<string | null>(null);
  const [syncedEvaluation, setSyncedEvaluation] =
    useState<ReadinessEvaluationResponse | null>(null);

  // Reset delle prove locali al cambio atleta attivo
  useEffect(() => {
    setCustomMorningPvt(undefined);
    setCustomPreSessionPvt(undefined);
    setAcknowledgedAlertId(null);
    setAsyncErrorMessage(null);
    setSyncedEvaluation(null);
  }, [activeAthlete?.id]);

  const evaluationInput = useMemo<ReadinessEvaluationInput | null>(() => {
    if (!activeAthlete) {
      return null;
    }
    const base = buildDefaultReadinessInputForAthlete(
      activeAthlete,
      role,
      tier,
      dataSilo
    );
    return {
      ...base,
      pvtMorning: customMorningPvt ?? base.pvtMorning,
      pvtPreSession: customPreSessionPvt ?? base.pvtPreSession,
    };
  }, [activeAthlete, role, tier, dataSilo, customMorningPvt, customPreSessionPvt]);

  const localEvaluationResult = useMemo<{
    readonly data: ReadinessEvaluationResponse | null;
    readonly error: string | null;
  }>(() => {
    if (!evaluationInput) {
      return { data: null, error: null };
    }
    try {
      return {
        data: evaluateTwoPhaseInjuryRisk(evaluationInput),
        error: null,
      };
    } catch (err) {
      return {
        data: null,
        error: extractSafeErrorMessage(
          err,
          'Impossibile elaborare la valutazione readiness corrente.'
        ),
      };
    }
  }, [evaluationInput]);

  const isCloudReadinessEnabled = useMemo<boolean>(
    () => readApiEnvironment().useCloudBackend,
    []
  );

  // Sincronizzazione asincrona BFF client-side solo quando il backend cloud è attivo
  // (in locale offline localEvaluationResult è già sincrono e identico, evitando doppio calcolo).
  useEffect(() => {
    if (!evaluationInput || !isCloudReadinessEnabled) {
      return;
    }
    let cancelled = false;
    void readinessClient
      .evaluateReadiness(evaluationInput)
      .then((response) => {
        if (!cancelled) {
          setSyncedEvaluation(response.data);
          setAsyncErrorMessage(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setAsyncErrorMessage(
            extractSafeErrorMessage(
              err,
              'Errore di sincronizzazione nella valutazione readiness.'
            )
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [evaluationInput, isCloudReadinessEnabled]);

  const activeEvaluation = syncedEvaluation ?? localEvaluationResult.data;
  const resolvedError = asyncErrorMessage ?? localEvaluationResult.error;

  const resolvedViewState: ViewStateStatus = useMemo(() => {
    if (initialStateOverride !== undefined) {
      return initialStateOverride;
    }
    if (resolvedError !== null) {
      return 'error';
    }
    if (!activeAthlete || !activeEvaluation) {
      return 'empty';
    }
    return 'populated';
  }, [initialStateOverride, resolvedError, activeAthlete, activeEvaluation]);

  const handleOpenPvtModal = useCallback((context: TestingContext): void => {
    setPvtModalContext(context);
    setIsPvtModalOpen(true);
  }, []);

  const handleClosePvtModal = useCallback((): void => {
    setIsPvtModalOpen(false);
  }, []);

  const handleSubmitPvtMetrics = useCallback(
    (
      metrics: PvtBMetrics,
      trials: readonly PvtBTrialInput[],
      wasTabHidden: boolean
    ): void => {
      if (metrics.context === 'morning_fasted') {
        setCustomMorningPvt(metrics);
      } else {
        setCustomPreSessionPvt(metrics);
      }

      if (activeAthlete) {
        void readinessClient
          .submitPvtBTest({
            tier,
            siloPartition: dataSilo,
            role,
            athleteId: activeAthlete.id,
            context: metrics.context,
            trials,
            wasTabHidden,
            testTimestamp: metrics.testTimestamp,
          })
          .catch(() => {
            // Il client accoda automaticamente in offline sync queue su errori di rete
          });
      }
    },
    [activeAthlete, tier, dataSilo, role]
  );

  const handleFocus = useCallback(
    (id: string, event: React.FocusEvent<HTMLButtonElement>): void => {
      if (isKeyboardFocusTarget(event.currentTarget)) {
        setFocusedId(id);
      }
    },
    []
  );

  const handleBlur = useCallback((): void => {
    setFocusedId(null);
  }, []);

  const availabilityStatus = activeAthlete?.availabilityStatus ?? 'fit';
  const availabilityLabel = AVAILABILITY_LABELS[availabilityStatus];

  return (
    <div
      style={{
        width: '100%',
        maxWidth: `${READINESS_MAX_WIDTH_PX}px`,
        minWidth: 0,
        margin: '0 auto',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        color: TEXT_PRIMARY_CONTRAST,
        boxSizing: 'border-box',
      }}
    >
      {/* Intestazione pulita senza citazioni o termini interni */}
      <header
        style={{
          backgroundColor: SURFACE_CARD_BG,
          border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
          borderRadius: `${READINESS_CONTAINER_RADIUS_PX}px`,
          padding: '1.15rem 1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', flex: 1 }}>
          <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>
            {READINESS_VIEW_TITLE}
          </h1>
          <p
            style={{
              margin: 0,
              fontSize: '0.88rem',
              color: TEXT_SECONDARY_CONTRAST,
              lineHeight: 1.45,
            }}
          >
            {READINESS_VIEW_SUBTITLE}
          </p>

          {activeAthlete && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                flexWrap: 'wrap',
                marginTop: '0.25rem',
              }}
            >
              <span style={{ fontSize: '0.86rem', fontWeight: 700, color: ACCENT_CYAN }}>
                {safeAthleteName}
              </span>
              <span style={{ fontSize: '0.8rem', color: TEXT_MUTED_SAFE }}>
                · {safeTeamName}
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.18rem 0.6rem',
                  borderRadius: '999px',
                  backgroundColor:
                    availabilityStatus === 'fit' ? SUCCESS_SURFACE_BG : WARNING_SURFACE_BG,
                  border: `1px solid ${
                    availabilityStatus === 'fit'
                      ? SUCCESS_BORDER_COLOR
                      : WARNING_BORDER_COLOR
                  }`,
                  color:
                    availabilityStatus === 'fit' ? SUCCESS_TEXT_SAFE : WARNING_TEXT_SAFE,
                }}
              >
                Disponibilità: {availabilityLabel}
              </span>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => handleOpenPvtModal('pre_session_acute')}
            onFocus={(e) => handleFocus('open-pvtb', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 1.05rem',
              borderRadius: '10px',
              border: `1px solid ${INFO_BORDER_COLOR}`,
              backgroundColor: INFO_SURFACE_BG,
              color: ACCENT_CYAN,
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedId === 'open-pvtb'),
            }}
          >
            Avvia Test PVT-B (3 min)
          </button>

          <button
            type="button"
            aria-expanded={showMethodReferences}
            onClick={() => setShowMethodReferences((prev) => !prev)}
            onFocus={(e) => handleFocus('toggle-refs', e)}
            onBlur={handleBlur}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              minWidth: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.55rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
              backgroundColor: SURFACE_SUBTLE_BG,
              color: TEXT_SECONDARY_CONTRAST,
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              ...getCommonFocusStyle(focusedId === 'toggle-refs'),
            }}
          >
            Riferimenti metodologici
          </button>
        </div>
      </header>

      {/* Pannello espandibile dedicato alle fonti scientifiche (chiuso di default) */}
      {showMethodReferences && (
        <section
          aria-label="Riferimenti metodologici e fonti scientifiche"
          style={{
            backgroundColor: SURFACE_CARD_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: `${READINESS_CONTAINER_RADIUS_PX}px`,
            padding: '1rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700 }}>
            Riferimenti metodologici
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: '0.7rem',
            }}
          >
            {SCIENTIFIC_REFERENCES.map((refItem) => (
              <article
                key={refItem.title}
                style={{
                  padding: '0.75rem',
                  borderRadius: '10px',
                  backgroundColor: SURFACE_DARK_BG,
                  border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                }}
              >
                <div
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: ACCENT_CYAN,
                    marginBottom: '0.25rem',
                  }}
                >
                  {refItem.title}
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.78rem',
                    color: TEXT_SECONDARY_CONTRAST,
                    lineHeight: 1.45,
                  }}
                >
                  {refItem.summary}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Orchestrazione dei 4 stati UI standardizzati */}
      <ViewStateContainer
        state={resolvedViewState}
        populatedAriaLabel="Contenuto valutazione readiness a 6 pilastri"
        loadingProps={{
          label: 'Caricamento valutazione readiness',
          rows: 4,
        }}
        emptyProps={{
          title: 'Nessun atleta selezionato',
          description:
            'Seleziona un atleta dal contesto attivo per visualizzare vigilanza PVT-B, domini disaccoppiati e modulazione dei carichi.',
        }}
        errorProps={{
          title: 'Errore durante la valutazione readiness',
          message:
            resolvedError ??
            'Impossibile completare l\'elaborazione dei dati readiness correnti.',
          onRetry: () => {
            setAsyncErrorMessage(null);
            setSyncedEvaluation(null);
          },
        }}
      >
        {activeEvaluation && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {acknowledgedAlertId && (
              <div
                role="status"
                style={{
                  padding: '0.7rem 0.95rem',
                  borderRadius: '12px',
                  backgroundColor: SUCCESS_SURFACE_BG,
                  border: `1px solid ${SUCCESS_BORDER_COLOR}`,
                  color: SUCCESS_TEXT_SAFE,
                  fontSize: '0.82rem',
                  fontWeight: 600,
                }}
              >
                Presa visione dell'allerta operativa registrata per {safeAthleteName}.
              </div>
            )}

            <DualTestingProtocolCard
              morningMetrics={activeEvaluation.dualComparison?.morningMetrics}
              preSessionMetrics={activeEvaluation.dualComparison?.preSessionMetrics}
              comparison={activeEvaluation.dualComparison}
              onLaunchPvtTest={handleOpenPvtModal}
            />

            <div className="readiness-table-wrapper" style={{ maxWidth: '100%', overflowX: 'auto', minWidth: 0 }}>
              <DecoupledSubScoresChart
                fourDomains={activeEvaluation.fourDomains}
                baselineStatus={activeEvaluation.baselineStatus}
                zScores={activeEvaluation.zScores}
              />
            </div>

            <LoadModulationAdvisory
              riskEvaluation={activeEvaluation.riskEvaluation}
              redFlagTriggers={activeEvaluation.redFlagTriggers}
              recommendations={activeEvaluation.loadModulationRecommendations}
              clinicalRedFlagPayload={activeEvaluation.clinicalRedFlagPayload}
              recommendationSummary={activeEvaluation.composite.recommendationSummary}
              roleOverride={role}
              hasClinicalLicenseOverride={hasClinicalLicense}
              onAcknowledgeRedFlag={(alertId) => setAcknowledgedAlertId(alertId)}
            />
          </div>
        )}
      </ViewStateContainer>

      <PvtBTestModal
        isOpen={isPvtModalOpen}
        initialContext={pvtModalContext}
        athleteName={safeAthleteName}
        onClose={handleClosePvtModal}
        onSubmitMetrics={handleSubmitPvtMetrics}
      />
    </div>
  );
};

/**
 * Vista Readiness Section (6 Pilastri Metodologici) protetta da `FeatureGate` Elite Club
 * con esclusione esplicita dei ruoli `'athlete'` e `'researcher'`.
 *
 * @param props - Proprietà opzionali di test per stato iniziale
 * @returns Vista protetta da controllo piano e ruolo operativo
 */
export const ReadinessDashboardView: React.FC<ReadinessDashboardViewProps> = (props) => {
  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      blockedRoles={READINESS_BLOCKED_ROLES}
      title={READINESS_GATE_TITLE}
      description={READINESS_GATE_DESCRIPTION}
    >
      <ReadinessWorkspace {...props} />
    </FeatureGate>
  );
};

export default ReadinessDashboardView;
