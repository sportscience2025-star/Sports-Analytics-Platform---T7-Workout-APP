/**
 * src/features/profile/UserProfileView.tsx
 * Vista master del Profilo Personale Utente (`#profilo` — TASK-039).
 * Integra:
 * - Riepilogo identità e pulsante apertura App Switcher 3-in-1 Bridge
 * - Mio Storico Allenamenti & Card T7 con riuso diretto di `CertifiedT7CardsHistory`
 * - Dossier Salute personale conforme a GDPR Art. 9 (`HealthDossierSection`)
 * - Modale accessibile `AppSwitcherBridgeModal` Tier-aware
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { formatUserRoleLabel } from '../../components/layout/navigation-config';
import { resolveSimulatedUserProfile } from '../../context/AuthContext';
import { useOptionalAuth } from '../../hooks/useAuth';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { CertifiedT7CardsHistory } from '../home/CertifiedT7CardsHistory';
import {
  DEMO_CERTIFIED_T7_CARDS,
  formatSessionDurationMin,
  formatSessionTonnageKg,
} from '../home/home-mock-data';
import {
  profileBridgeClient,
  type BridgeTargetApp,
  type HealthDocumentCategory,
  type PersonalHealthDocument,
  type SsoBridgeTokenResponse,
} from '../../services/api/profile-bridge-client';
import type { AppModuleId } from '../../types';
import { AppSwitcherBridgeModal } from './AppSwitcherBridgeModal';
import { HealthDossierSection } from './HealthDossierSection';

const PAGE_MAX_WIDTH_PX = 1280;
const MIN_TOUCH_HEIGHT_PX = 44;
const CARD_BG = '#151921';
const CARD_BORDER = 'rgba(255, 255, 255, 0.08)';
const SUBTLE_SURFACE = '#1E2430';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';

export interface UserProfileViewProps {
  /** Callback opzionale per navigare verso un altro modulo dell'app (es. Programmazione). */
  readonly onNavigateModule?: (moduleId: AppModuleId) => void;
}

type HistoryFilterMode = 'all' | 'with_pr';

/**
 * Renderizza l'area personale dell'utente con storico Card T7, Dossier Salute e App Switcher 3-in-1.
 */
export const UserProfileView: React.FC<UserProfileViewProps> = ({ onNavigateModule }) => {
  const { tier, role, dataSilo, simulatorEnabled } = useTier();
  const auth = useOptionalAuth();
  const { selectedAthlete } = useAthleteContext();

  const isAuthenticated = auth?.isAuthenticated === true;
  const canAccessDossier = isAuthenticated || simulatorEnabled;
  const simulatedProfile = resolveSimulatedUserProfile(role);
  const displayName = auth?.claims?.displayName || simulatedProfile.displayName;
  const displayEmail = auth?.claims?.email || simulatedProfile.email;

  const [historyFilter, setHistoryFilter] = useState<HistoryFilterMode>('all');
  const [documents, setDocuments] = useState<readonly PersonalHealthDocument[]>([]);
  const [isUploadingDoc, setIsUploadingDoc] = useState<boolean>(false);
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [isSwitcherOpen, setIsSwitcherOpen] = useState<boolean>(false);
  const [isSwitchingApp, setIsSwitchingApp] = useState<boolean>(false);
  const [lastBridgeResult, setLastBridgeResult] = useState<SsoBridgeTokenResponse | null>(null);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  useEffect(() => {
    if (!canAccessDossier) {
      setDocuments([]);
      return;
    }
    let cancelled = false;
    profileBridgeClient
      .listHealthDocuments({ tier, isAuthenticated, simulatorEnabled })
      .then((res) => {
        if (!cancelled) {
          setDocuments(res.data);
          setDossierError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDossierError(
            err instanceof Error ? err.message : 'Impossibile caricare il dossier salute.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [canAccessDossier, isAuthenticated, simulatorEnabled, tier]);

  const personalCards = useMemo(() => {
    const byAthlete = selectedAthlete
      ? DEMO_CERTIFIED_T7_CARDS.filter((card) => card.athleteId === selectedAthlete.id)
      : DEMO_CERTIFIED_T7_CARDS;
    const base = byAthlete.length > 0 ? byAthlete : DEMO_CERTIFIED_T7_CARDS;
    if (historyFilter === 'with_pr') {
      return base.filter((card) => card.prCount > 0);
    }
    return base;
  }, [selectedAthlete, historyFilter]);

  const totalVolumeKg = useMemo(
    () => personalCards.reduce((sum, card) => sum + card.totalVolumeKg, 0),
    [personalCards]
  );
  const totalPrs = useMemo(
    () => personalCards.reduce((sum, card) => sum + card.prCount, 0),
    [personalCards]
  );
  const avgDurationMin = useMemo(() => {
    if (personalCards.length === 0) {
      return 0;
    }
    return Math.round(
      personalCards.reduce((sum, card) => sum + card.durationMin, 0) / personalCards.length
    );
  }, [personalCards]);

  const handleUploadDocument = useCallback(
    async (payload: {
      readonly title: string;
      readonly category: HealthDocumentCategory;
      readonly fileName: string;
      readonly mimeType: string;
      readonly sizeBytes: number;
      readonly expiresAt?: string;
    }): Promise<void> => {
      setIsUploadingDoc(true);
      setDossierError(null);
      try {
        const res = await profileBridgeClient.uploadHealthDocument({
          tier,
          isAuthenticated,
          simulatorEnabled,
          ...payload,
        });
        setDocuments((prev) => [res.data, ...prev]);
      } catch (err) {
        setDossierError(
          err instanceof Error ? err.message : 'Errore durante il caricamento del documento.'
        );
      } finally {
        setIsUploadingDoc(false);
      }
    },
    [isAuthenticated, simulatorEnabled, tier]
  );

  const handleSelectBridgeTarget = useCallback(
    async (targetApp: BridgeTargetApp, ghostMode: boolean): Promise<void> => {
      setIsSwitchingApp(true);
      setBridgeError(null);
      try {
        const res = await profileBridgeClient.requestBridgeToken({
          targetApp,
          tier,
          siloPartition: dataSilo,
          ghostMode,
        });
        setLastBridgeResult(res.data);
      } catch (err) {
        setBridgeError(
          err instanceof Error ? err.message : 'Impossibile completare il passaggio di applicazione.'
        );
      } finally {
        setIsSwitchingApp(false);
      }
    },
    [dataSilo, tier]
  );

  return (
    <main
      style={{
        maxWidth: `${PAGE_MAX_WIDTH_PX}px`,
        margin: '0 auto',
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        boxSizing: 'border-box',
      }}
    >
      <header
        style={{
          backgroundColor: CARD_BG,
          border: `1px solid ${CARD_BORDER}`,
          borderRadius: '16px',
          padding: '1.25rem',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: TEXT_PRIMARY }}>
            Profilo personale
          </h1>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.9375rem', color: TEXT_SECONDARY }}>
            {displayName} · {displayEmail} · {formatUserRoleLabel(role)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsSwitcherOpen(true)}
          style={{
            minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
            padding: '0.625rem 1.125rem',
            borderRadius: '10px',
            border: `1px solid ${COLOR_ACCENT}`,
            backgroundColor: 'rgba(94, 106, 210, 0.22)',
            color: TEXT_PRIMARY,
            fontSize: '0.875rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Apri App Switcher 3-in-1
        </button>
      </header>

      {dossierError && (
        <div
          role="alert"
          style={{
            padding: '0.875rem 1rem',
            borderRadius: '12px',
            border: '1px solid #F04438',
            backgroundColor: 'rgba(240, 68, 56, 0.14)',
            color: TEXT_PRIMARY,
            fontSize: '0.875rem',
          }}
        >
          {dossierError}
        </div>
      )}

      <section
        aria-labelledby="profile-history-heading"
        style={{
          backgroundColor: CARD_BG,
          border: `1px solid ${CARD_BORDER}`,
          borderRadius: '16px',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <div>
            <h2 id="profile-history-heading" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: TEXT_PRIMARY }}>
              Mio storico allenamenti e Card T7
            </h2>
            <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
              Riepilogo personale delle sessioni certificate e dei record raggiunti.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setHistoryFilter('all')}
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                padding: '0.5rem 0.875rem',
                borderRadius: '10px',
                border: `1px solid ${historyFilter === 'all' ? COLOR_ACCENT : CARD_BORDER}`,
                backgroundColor: historyFilter === 'all' ? 'rgba(94, 106, 210, 0.22)' : SUBTLE_SURFACE,
                color: TEXT_PRIMARY,
                fontSize: '0.8125rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Tutte le sessioni
            </button>
            <button
              type="button"
              onClick={() => setHistoryFilter('with_pr')}
              style={{
                minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                padding: '0.5rem 0.875rem',
                borderRadius: '10px',
                border: `1px solid ${historyFilter === 'with_pr' ? COLOR_ACCENT : CARD_BORDER}`,
                backgroundColor: historyFilter === 'with_pr' ? 'rgba(94, 106, 210, 0.22)' : SUBTLE_SURFACE,
                color: TEXT_PRIMARY,
                fontSize: '0.8125rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Solo con record (PR)
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '0.75rem',
          }}
        >
          <div style={{ backgroundColor: SUBTLE_SURFACE, border: `1px solid ${CARD_BORDER}`, borderRadius: '12px', padding: '0.875rem' }}>
            <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Sessioni certificate</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY }}>{personalCards.length}</div>
          </div>
          <div style={{ backgroundColor: SUBTLE_SURFACE, border: `1px solid ${CARD_BORDER}`, borderRadius: '12px', padding: '0.875rem' }}>
            <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Volume totale</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY }}>
              {formatSessionTonnageKg(totalVolumeKg)}
            </div>
          </div>
          <div style={{ backgroundColor: SUBTLE_SURFACE, border: `1px solid ${CARD_BORDER}`, borderRadius: '12px', padding: '0.875rem' }}>
            <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Durata media</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY }}>
              {formatSessionDurationMin(avgDurationMin)}
            </div>
          </div>
          <div style={{ backgroundColor: SUBTLE_SURFACE, border: `1px solid ${CARD_BORDER}`, borderRadius: '12px', padding: '0.875rem' }}>
            <div style={{ fontSize: '0.75rem', color: TEXT_SECONDARY }}>Record registrati (PR)</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY }}>{totalPrs}</div>
          </div>
        </div>

        <CertifiedT7CardsHistory
          cards={personalCards}
          showAthleteName={false}
          allowSharing={role !== 'researcher'}
          onExploreProgramming={() => onNavigateModule?.('programming')}
        />
      </section>

      <HealthDossierSection
        documents={documents}
        canAccessDossier={canAccessDossier}
        isUploading={isUploadingDoc}
        onUploadDocument={(payload) => {
          void handleUploadDocument(payload);
        }}
      />

      <AppSwitcherBridgeModal
        isOpen={isSwitcherOpen}
        tier={tier}
        isSwitching={isSwitchingApp}
        lastBridgeResult={lastBridgeResult}
        errorMessage={bridgeError}
        onClose={() => setIsSwitcherOpen(false)}
        onSelectTarget={(targetApp, ghostMode) => {
          void handleSelectBridgeTarget(targetApp, ghostMode);
        }}
      />
    </main>
  );
};
