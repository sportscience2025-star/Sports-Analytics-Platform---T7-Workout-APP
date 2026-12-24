/**
 * src/features/physio/PhysioRehabView.tsx
 * Vista principale del modulo Riabilitazione Fisioterapica (`'physio_rehab'`).
 * Protetta da `FeatureGate` (`tier2`) e controllo rigoroso `isClinicalStaff(role)` (Art. 348 c.p. / GDPR Art. 9).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ClinicalRedFlagAlert } from '../../components/common/ClinicalRedFlagAlert';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import {
  evaluateRtpAdvancementCriteria,
  physioRehabClient,
  type PhysioRehabClient,
  type PhysioRehabWorkspace,
} from '../../services/api/physio-rehab-client';
import { isClinicalStaff } from '../../types/tier';
import { VasPainSeriesCard } from './VasPainSeriesCard';
import { RomProgressionTracker } from './RomProgressionTracker';
import { KneeProtocolPrescriptionPanel } from './KneeProtocolPrescriptionPanel';

export interface PhysioRehabViewProps {
  /** Client opzionale iniettabile per collaudi unitari. */
  readonly client?: PhysioRehabClient;
  /** Callback opzionale per upgrade dal fallback del Piano Base. */
  readonly onUpgradeClick?: () => void;
}

const EMPTY_WORKSPACE: PhysioRehabWorkspace = {
  athleteId: 'default',
  currentRtpPhase: 'acute_protection',
  vasSessions: [],
  romSessions: [],
  prescriptions: [],
  activeRedFlag: null,
};

/**
 * Vista specialistica per fisioterapisti e medici sportivi:
 * Scala VAS, Goniometria ROM pre/post seduta e protocolli clinici del ginocchio.
 */
export const PhysioRehabView: React.FC<PhysioRehabViewProps> = ({
  client = physioRehabClient,
  onUpgradeClick,
}) => {
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const { tier, role, dataSilo, isTier1 } = useTier();

  const isAuthorizedClinician = isClinicalStaff(role);
  const athleteId = selectedAthlete?.id ?? 'default';
  const athleteDisplayName = athleteFullName || 'Atleta';

  const [workspace, setWorkspace] = useState<PhysioRehabWorkspace>(EMPTY_WORKSPACE);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const accessCtx = useMemo(
    () => ({
      tier,
      role,
      siloPartition: dataSilo,
      athleteId,
      athleteName: athleteDisplayName,
    }),
    [athleteDisplayName, athleteId, dataSilo, role, tier]
  );

  const loadWorkspace = useCallback(async (): Promise<void> => {
    if (isTier1 || !isAuthorizedClinician) return;
    setErrorMessage(null);
    try {
      const res = await client.getWorkspace(accessCtx);
      setWorkspace(res.data);
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Errore nel caricamento dati.');
    }
  }, [accessCtx, client, isAuthorizedClinician, isTier1]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleRecordVas = useCallback(
    async (input: { readonly vasPre: number; readonly vasPost: number; readonly notes?: string }): Promise<void> => {
      const res = await client.recordVasSession({ ...accessCtx, ...input });
      setWorkspace(res.data);
      setStatusMessage('Seduta VAS registrata correttamente.');
    },
    [accessCtx, client]
  );

  const handleRecordRom = useCallback(
    async (input: {
      readonly jointLabel: string;
      readonly movementLabel: string;
      readonly romPreDeg: number;
      readonly romPostDeg: number;
      readonly source: 'goniometer' | 'manual';
    }): Promise<void> => {
      const res = await client.recordRomSession({ ...accessCtx, ...input });
      setWorkspace(res.data);
      setStatusMessage('Misurazione ROM registrata correttamente.');
    },
    [accessCtx, client]
  );

  const handleAssignProtocol = useCallback(
    async (input: {
      readonly exerciseId: string;
      readonly targetSets: number;
      readonly targetRepsOrSec: string;
      readonly romLimitDeg?: number;
    }): Promise<void> => {
      const res = await client.assignKneeProtocol({ ...accessCtx, ...input });
      setWorkspace(res.data);
      setStatusMessage('Protocollo clinico assegnato al piano riabilitativo.');
    },
    [accessCtx, client]
  );

  const handleRemoveProtocol = useCallback(
    async (prescriptionId: string): Promise<void> => {
      const res = await client.removeKneeProtocol({ ...accessCtx, prescriptionId });
      setWorkspace(res.data);
      setStatusMessage('Protocollo rimosso dal piano attivo.');
    },
    [accessCtx, client]
  );

  const handleAdvanceRtp = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    try {
      const res = await client.advanceRtpPhase(accessCtx);
      setWorkspace(res.data);
      setStatusMessage('Avanzamento alla fase RTP successiva registrato.');
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Avanzamento non consentito.');
    }
  }, [accessCtx, client]);

  const rtpEvaluation = useMemo(
    () => evaluateRtpAdvancementCriteria(workspace),
    [workspace]
  );

  return (
    <FeatureGate
      requiredTier="tier2"
      title="Riabilitazione e monitoraggio VAS/ROM"
      description="Workflow clinico dedicato a fisioterapisti e medici dello sport con scala VAS, goniometria ROM e protocolli riabilitativi."
      onUpgradeClick={onUpgradeClick}
    >
      {!isAuthorizedClinician ? (
        <section
          role="alert"
          aria-label="Accesso riservato allo staff sanitario"
          style={{
            maxWidth: '720px',
            margin: '1.5rem auto',
            padding: '1.5rem',
            borderRadius: '0.75rem',
            background: 'rgba(244, 63, 94, 0.1)',
            border: '1px solid rgba(244, 63, 94, 0.4)',
            color: '#fecdd3',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.2rem', color: '#fda4af' }}>
            Accesso riservato al personale sanitario
          </h2>
          <p style={{ margin: 0, fontSize: '0.86rem', color: '#e2e8f0', lineHeight: 1.5 }}>
            La gestione della scala del dolore VAS, della goniometria ROM pre/post seduta e dei protocolli riabilitativi clinici è consentita esclusivamente a fisioterapisti, medici e personale sanitario abilitato (Art. 348 c.p. e GDPR Art. 9).
          </p>
        </section>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <section
            style={{
              borderBottom: '1px solid var(--border, #1f293d)',
              paddingBottom: '0.9rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.16)',
                  color: '#34d399',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                }}
              >
                AREA SANITARIA
              </span>
              <span style={{ fontSize: '0.78rem', color: '#38bdf8', fontWeight: 600 }}>
                Atleta: {athleteDisplayName}
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.55rem', fontWeight: 700, color: '#f1f5f9' }}>
              Riabilitazione fisioterapica
            </h2>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
              Monitoraggio longitudinale del dolore (VAS), progressione ROM in gradi (°) e protocolli clinici del ginocchio.
            </p>
          </section>

          {workspace.activeRedFlag && (
            <ClinicalRedFlagAlert payload={workspace.activeRedFlag} variant="banner" />
          )}

          {statusMessage && (
            <div role="status" aria-live="polite" style={{ padding: '0.7rem 0.95rem', borderRadius: '0.55rem', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6ee7b7', fontSize: '0.82rem' }}>
              {statusMessage}
            </div>
          )}

          {errorMessage && (
            <div role="alert" style={{ padding: '0.7rem 0.95rem', borderRadius: '0.55rem', background: 'rgba(244, 63, 94, 0.14)', border: '1px solid rgba(244, 63, 94, 0.4)', color: '#fda4af', fontSize: '0.82rem' }}>
              {errorMessage}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: '1.15rem' }}>
            <VasPainSeriesCard
              sessions={workspace.vasSessions}
              onRecordSession={handleRecordVas}
            />
            <RomProgressionTracker
              sessions={workspace.romSessions}
              onRecordRom={handleRecordRom}
            />
          </div>

          <KneeProtocolPrescriptionPanel
            currentRtpPhase={workspace.currentRtpPhase}
            rtpEvaluation={rtpEvaluation}
            prescriptions={workspace.prescriptions}
            onAssignProtocol={handleAssignProtocol}
            onRemoveProtocol={handleRemoveProtocol}
            onAdvanceRtpPhase={handleAdvanceRtp}
          />
        </div>
      )}
    </FeatureGate>
  );
};
