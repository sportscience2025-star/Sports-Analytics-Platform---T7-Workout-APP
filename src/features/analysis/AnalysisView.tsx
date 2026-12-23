/**
 * src/features/analysis/AnalysisView.tsx
 * Scopo: Cruscotto Data Analisi VBT & Profilo F-V e Suite PAP & MDC con caricamento lazy delle schede secondarie.
 * Usato da: `AppShell.tsx`, `src/features/analysis/index.ts`, `tests/goniometer-task024.test.ts`, `tests/live-camera-t7-ble-task025.test.ts`.
 * Dipende da: `useVbtAnalysis`, `useAthleteContext`, `useTier`, `ViewStateContainer`, `FeatureGate`, `LoadingSkeleton`, sotto-viste analisi.
 *
 * Conforme ad ADR-01 (Thin Client), Regola 01 (zero emoji, zero nested <main>, strict TS),
 * Regola 02 (costanti in MAIUSCOLO) e Regola 03 (unita SI).
 */

import React, { Suspense, useState } from 'react';
import { useVbtAnalysis } from './useVbtAnalysis';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { ManualInputForm } from './ManualInputForm';
import { ForceVelocityProfiler } from './ForceVelocityProfiler';
import { BryanMannZonesTable } from './BryanMannZonesTable';
import { DeterministGoniometerView } from './DeterministGoniometerView';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { FeatureGate } from '../../components/common/FeatureGate';
import { LoadingSkeleton } from '../../components/common/LoadingSkeleton';

const LazyLiveCameraCorrectionView = React.lazy(() =>
  import('./LiveCameraCorrectionView').then((mod) => ({
    default: mod.LiveCameraCorrectionView,
  }))
);

const LazySprintGaitCockpitView = React.lazy(() =>
  import('./video-biomechanics').then((mod) => ({
    default: mod.SprintGaitCockpitView,
  }))
);

const LazyTeamLoadFusionView = React.lazy(() =>
  import('./TeamLoadFusionView').then((mod) => ({
    default: mod.TeamLoadFusionView,
  }))
);

const LazyRoleBasedRagProxyPanel = React.lazy(() =>
  import('./RoleBasedRagProxyPanel').then((mod) => ({
    default: mod.RoleBasedRagProxyPanel,
  }))
);

const LazyPAPAnalysisView = React.lazy(() =>
  import('../../components/pap/PAPAnalysisView').then((mod) => ({
    default: mod.PAPAnalysisView,
  }))
);

type AnalysisSubTab =
  | 'goniometer'
  | 'live_camera'
  | 'kinepose'
  | 'team_fusion'
  | 'rag_enclave'
  | 'vbt'
  | 'pap';

interface AnalysisSubTabMeta {
  readonly title: string;
  readonly subtitle: string;
}

const DEFAULT_ATHLETE_DISPLAY_NAME = 'Atleta Attivo';
const LAZY_FALLBACK_SKELETON_ROWS = 4;

/** Titoli e sottotitoli dinamici dell'intestazione Data Analisi per ciascuna sotto-scheda. */
const ANALYSIS_SUBTAB_META: Readonly<Record<AnalysisSubTab, AnalysisSubTabMeta>> = Object.freeze({
  goniometer: {
    title: 'Goniometro video',
    subtitle: 'Misurazione deterministica degli angoli articolari su clip o fermo immagine locale.',
  },
  live_camera: {
    title: 'Camera live e sensori T7',
    subtitle: 'Monitoraggio ottico in tempo reale sincronizzato con sensori e telemetria T7.',
  },
  kinepose: {
    title: 'Suite video: corsa e scatto',
    subtitle: 'Analisi cinematica della meccanica di corsa, degli appoggi e della fase di accelerazione.',
  },
  team_fusion: {
    title: 'Carico squadra',
    subtitle: 'Quadro integrato di carico esterno, carico interno e stato di recupero del gruppo.',
  },
  rag_enclave: {
    title: 'Documenti riservati',
    subtitle: 'Consultazione protetta dell’archivio e verifica di eventuali conflitti tra scheda e referti.',
  },
  vbt: {
    title: 'Analisi VBT',
    subtitle: 'Profilo Forza-Velocità, stima del massimale 1RM, potenza massima e zone di carico.',
  },
  pap: {
    title: 'Analisi PAP',
    subtitle: 'Valutazione dei protocolli di potenziamento post-attivazione e della risposta prestativa.',
  },
});

/**
 * Contenuto isolato del sotto-tab Profilo Forza-Velocità (VBT).
 * Montato esclusivamente quando la scheda `'vbt'` è attiva così che errori o
 * aggiornamenti BLE non nascondano né influenzino le altre schede di analisi.
 */
const VbtAnalysisPanel: React.FC = () => {
  const {
    athleteName,
    setAthleteName,
    exerciseName,
    setExerciseName,
    mvt,
    stepMvt,
    setMvt,
    regressionModel,
    setRegressionModel,
    includeBodyMass,
    setIncludeBodyMass,
    detectedInstrumentLabel,
    selectedAthlete,
    points,
    addPoint,
    removePoint,
    clearPoints,
    loadDemoData,
    handleFileUpload,
    results,
    isValid,
    isAnalyzing,
    analysisError,
    executionSource,
    bleConnected,
    bleSimulatorActive,
    bleStatusLabel,
    liveVelocityMps,
    livePowerW,
    liveBleRepsCount,
    bleNotice,
  } = useVbtAnalysis();

  const panelState = analysisError
    ? 'error'
    : isAnalyzing && !results
      ? 'loading'
      : 'populated';

  return (
    <ViewStateContainer
      state={panelState}
      populatedAriaLabel="Modulo Profilo Forza-Velocità (VBT)"
      loadingProps={{
        variant: 'chart',
        rows: 3,
        label: `Calcolo regressione VBT per ${athleteName}...`,
      }}
      errorProps={{
        title: 'Errore calcolo biomeccanico',
        error: analysisError,
        onRetry: loadDemoData,
      }}
      emptyProps={{
        title: 'Nessun dato disponibile',
        description: 'Inserisci almeno due punti di carico e velocità per avviare la profilazione.',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Barra Telemetria Live BLE quando Encoder o Simulatore è attivo */}
        {(bleConnected || bleSimulatorActive) && (
          <section
            role="status"
            aria-label="Acquisizione sensore VBT attiva"
            style={{
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              borderRadius: '0.75rem',
              padding: '0.85rem 1.15rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
              <strong style={{ fontSize: '0.85rem', color: '#34d399' }}>
                Streaming VBT attivo: {bleStatusLabel}
              </strong>
              <span style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
                {bleNotice ?? 'Le ripetizioni acquisite dal trasduttore lineare vengono integrate con il carico bilanciere configurato.'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.8rem', color: '#f1f5f9' }}>
              <span>
                Vel. istantanea:{' '}
                <strong style={{ color: '#38bdf8' }}>
                  {liveVelocityMps !== null ? `${liveVelocityMps.toFixed(2)} m/s` : '--'}
                </strong>
              </span>
              <span>
                Potenza:{' '}
                <strong style={{ color: '#fbbf24' }}>
                  {livePowerW !== null ? `${Math.round(livePowerW)} W` : '--'}
                </strong>
              </span>
              <span>
                Ripetizioni acquisite: <strong style={{ color: '#34d399' }}>{liveBleRepsCount}</strong>
              </span>
            </div>
          </section>
        )}

        {/* Layout a 2 Colonne Responsive */}
        <div className="vbt-dashboard-grid">
          {/* Colonna Sinistra: Form Inserimento Dati */}
          <aside style={{ minWidth: 0, maxWidth: '100%' }}>
            <ManualInputForm
              athleteName={athleteName}
              onAthleteChange={setAthleteName}
              exerciseName={exerciseName}
              onExerciseChange={setExerciseName}
              mvt={mvt}
              onMvtStep={stepMvt}
              onMvtSet={setMvt}
              regressionModel={regressionModel}
              onRegressionModelChange={setRegressionModel}
              points={points}
              onAddPoint={addPoint}
              onRemovePoint={removePoint}
              onClearPoints={clearPoints}
              onLoadDemo={loadDemoData}
              onFileDrop={handleFileUpload}
            />
          </aside>

          {/* Colonna Destra: Risultati Profilo */}
          <section
            aria-label="Risultati Profilo Carico-Velocità"
            style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0, maxWidth: '100%' }}
          >
            <div
              style={{
                background: 'var(--bg-surface, #111827)',
                border: '1px solid var(--border, #1f293d)',
                borderRadius: '0.75rem',
                padding: '1rem 1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#f1f5f9', margin: 0 }}>
                  Profilo Carico-Velocità — {athleteName || 'Atleta'} [{exerciseName}]
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                  MVT configurata: <strong style={{ color: '#38bdf8' }}>{mvt.toFixed(2)} m/s</strong> •{' '}
                  {points.length} punti sperimentali
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {detectedInstrumentLabel ? (
                  <span
                    style={{
                      background: 'rgba(56, 189, 248, 0.12)',
                      color: '#38bdf8',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      padding: '0.25rem 0.65rem',
                      borderRadius: '999px',
                      fontSize: '0.73rem',
                      fontWeight: 600,
                    }}
                  >
                    {detectedInstrumentLabel}
                  </span>
                ) : null}
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    minHeight: '44px',
                    fontSize: '0.76rem',
                    color: '#cbd5e1',
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '999px',
                    padding: '0.25rem 0.75rem',
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeBodyMass}
                    onChange={(event) => setIncludeBodyMass(event.target.checked)}
                  />
                  <span>
                    {`Massa corporea (${selectedAthlete?.currentWeightKg ?? '--'} kg)`}
                  </span>
                </label>
              </div>
            </div>

            {isValid && results ? (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                    gap: '0.85rem',
                  }}
                >
                  <div
                    style={{
                      background: 'var(--t7-bg-surface-1, #11141A)',
                      border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                      borderRadius: 'var(--t7-radius-md, 10px)',
                      padding: '1rem',
                    }}
                  >
                    <span style={{ fontSize: '0.6875rem', color: 'var(--t7-text-muted, #7A8599)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                      1RM Stimato (MVT {mvt.toFixed(2)} m/s)
                    </span>
                    <div className="t7-tabular" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--t7-status-optimal, #16C784)', marginTop: '0.3rem', whiteSpace: 'nowrap' }}>
                      {results.oneRM.value} <span style={{ fontSize: '0.95rem', color: 'var(--t7-text-secondary, #A3ADBD)', fontWeight: 500 }}>kg</span>
                    </div>
                    <span className="t7-tabular" style={{ fontSize: '0.75rem', color: 'var(--t7-text-secondary, #A3ADBD)', display: 'block', marginTop: '0.25rem' }}>
                      IC 95%: [{results.oneRM.ci95Min} - {results.oneRM.ci95Max}] kg
                    </span>
                  </div>

                  <div
                    style={{
                      background: 'var(--t7-bg-surface-1, #11141A)',
                      border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                      borderRadius: 'var(--t7-radius-md, 10px)',
                      padding: '1rem',
                    }}
                  >
                    <span style={{ fontSize: '0.6875rem', color: 'var(--t7-text-muted, #7A8599)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                      Forza Massimale F0 (v=0)
                    </span>
                    <div className="t7-tabular" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--t7-text-primary, #F3F5F7)', marginTop: '0.3rem', whiteSpace: 'nowrap' }}>
                      {results.f0_N} <span style={{ fontSize: '0.95rem', color: 'var(--t7-text-secondary, #A3ADBD)', fontWeight: 500 }}>N</span>
                    </div>
                    <span className="t7-tabular" style={{ fontSize: '0.75rem', color: 'var(--t7-text-secondary, #A3ADBD)', display: 'block', marginTop: '0.25rem' }}>
                      F0 eq: {results.f0_kg} kg &middot; V0: {results.v0} m/s
                    </span>
                  </div>

                  <div
                    style={{
                      background: 'var(--t7-bg-surface-1, #11141A)',
                      border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                      borderRadius: 'var(--t7-radius-md, 10px)',
                      padding: '1rem',
                    }}
                  >
                    <span style={{ fontSize: '0.6875rem', color: 'var(--t7-text-muted, #7A8599)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                      Potenza Massima Pmax
                    </span>
                    <div className="t7-tabular" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--t7-status-caution, #F0B429)', marginTop: '0.3rem', whiteSpace: 'nowrap' }}>
                      {results.pmax} <span style={{ fontSize: '0.95rem', color: 'var(--t7-text-secondary, #A3ADBD)', fontWeight: 500 }}>W</span>
                    </div>
                    <span className="t7-tabular" style={{ fontSize: '0.75rem', color: 'var(--t7-text-secondary, #A3ADBD)', display: 'block', marginTop: '0.25rem' }}>
                      Carico Ottimale: {results.pmaxLoad} kg &middot; {results.pmaxVelocity} m/s
                    </span>
                  </div>

                  <div
                    style={{
                      background: 'var(--t7-bg-surface-1, #11141A)',
                      border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                      borderRadius: 'var(--t7-radius-md, 10px)',
                      padding: '1rem',
                    }}
                  >
                    <span style={{ fontSize: '0.6875rem', color: 'var(--t7-text-muted, #7A8599)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                      R2 Affidabilità Regressione
                    </span>
                    <div className="t7-tabular" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--t7-text-primary, #F3F5F7)', marginTop: '0.3rem', whiteSpace: 'nowrap' }}>
                      {results.rSquared.toFixed(3)}
                    </div>
                    <span className="t7-tabular" style={{ fontSize: '0.75rem', color: 'var(--t7-text-secondary, #A3ADBD)', display: 'block', marginTop: '0.25rem' }}>
                      {results.qualityLabel} &middot; SEE: {results.see}
                    </span>
                  </div>
                </div>

                <ForceVelocityProfiler
                  points={points}
                  results={results}
                  mvt={mvt}
                  executionSource={executionSource}
                />

                <BryanMannZonesTable results={results} />
              </>
            ) : (
              <div
                style={{
                  background: 'var(--bg-surface, #111827)',
                  border: '1px dashed var(--border, #1f293d)',
                  borderRadius: '0.75rem',
                  padding: '3rem 2rem',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '1rem',
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    background: 'rgba(99, 102, 241, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#6366f1',
                  }}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="18" y1="20" x2="18" y2="10" />
                    <line x1="12" y1="20" x2="12" y2="4" />
                    <line x1="6" y1="20" x2="6" y2="14" />
                  </svg>
                </div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f1f5f9', margin: 0 }}>
                  Dati di misurazione insufficienti
                </h3>
                <p style={{ fontSize: '0.875rem', color: '#94a3b8', margin: 0, maxWidth: '420px' }}>
                  Per calcolare la regressione lineare e stimare il massimale 1RM, inserisci almeno 2 punti distinti di carico e velocità nella colonna a sinistra oppure carica i dati dimostrativi.
                </p>
                <button
                  type="button"
                  onClick={loadDemoData}
                  style={{
                    background: '#6366f1',
                    color: '#ffffff',
                    border: 'none',
                    minHeight: '44px',
                    padding: '0.55rem 1.1rem',
                    borderRadius: '0.375rem',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Carica dati dimostrativi (Squat)
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </ViewStateContainer>
  );
};

/**
 * View principale del modulo Data Analysis VBT, Biomeccanica e Analisi (PAP).
 */
export const AnalysisView: React.FC = () => {
  const { isTier1 } = useTier();
  const { selectedAthlete, athleteFullName } = useAthleteContext();
  const [activeSubTab, setActiveSubTab] = useState<AnalysisSubTab>('vbt');
  const [showMethodReferences, setShowMethodReferences] = useState<boolean>(false);

  const athleteName = athleteFullName.trim() || DEFAULT_ATHLETE_DISPLAY_NAME;
  const activeSubTabMeta = ANALYSIS_SUBTAB_META[activeSubTab];
  const viewState = !selectedAthlete ? 'empty' : 'populated';

  return (
    <ViewStateContainer
      state={viewState}
      populatedAriaLabel="Modulo Data Analysis e Biomeccanica"
      emptyProps={{
        title: 'Nessun atleta selezionato',
        description:
          'Seleziona un atleta dal Selettore Globale in alto per avviare la Data Analysis, il goniometro video e i protocolli PAP.',
      }}
    >
      <div className="analysis-view-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* Header Modulo */}
        <section
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            borderBottom: '1px solid var(--border, #1f293d)',
            paddingBottom: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  background: 'rgba(6, 182, 212, 0.15)',
                  color: '#06b6d4',
                  border: '1px solid rgba(6, 182, 212, 0.3)',
                }}
              >
                DATA ANALYSIS {isTier1 ? '• GONIOMETRO VIDEO' : ''}
              </span>
              {isTier1 && (
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: '#94a3b8',
                    background: 'rgba(255, 255, 255, 0.04)',
                    padding: '0.2rem 0.55rem',
                    borderRadius: '999px',
                  }}
                >
                  Trigonometria deterministica
                </span>
              )}
              <span
                style={{
                  fontSize: '0.75rem',
                  color: '#38bdf8',
                  background: 'rgba(56, 189, 248, 0.1)',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  fontWeight: 600,
                }}
              >
                Atleta: {athleteName}
              </span>
            </div>
            <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0, color: 'var(--text-primary, #f1f5f9)' }}>
              {isTier1
                ? 'Revisione Biomeccanica Angoli Principali'
                : activeSubTabMeta.title}
            </h2>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary, #94a3b8)' }}>
              {isTier1
                ? 'Goniometro video deterministico su clip o fermo immagine locale.'
                : activeSubTabMeta.subtitle}
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              flexWrap: 'wrap',
              minWidth: 0,
              maxWidth: '100%',
            }}
          >
            {!isTier1 && (
              <div
                role="tablist"
                aria-label="Modalità analisi biomeccanica"
                className="t7-subtab-rail"
                style={{
                  background: 'var(--bg-surface, #111827)',
                  border: '1px solid var(--border, #1f293d)',
                  padding: '0.3rem',
                  borderRadius: '0.65rem',
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'goniometer'}
                  onClick={() => setActiveSubTab('goniometer')}
                  style={{
                    minHeight: '44px',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: activeSubTab === 'goniometer' ? '#fbbf24' : 'transparent',
                    color: activeSubTab === 'goniometer' ? '#0b0e14' : '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Goniometro video
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'live_camera'}
                  onClick={() => setActiveSubTab('live_camera')}
                  style={{
                    minHeight: '44px',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: activeSubTab === 'live_camera' ? '#38bdf8' : 'transparent',
                    color: activeSubTab === 'live_camera' ? '#0b0e14' : '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Fotocamera dal vivo e sensori T7
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'kinepose'}
                  onClick={() => setActiveSubTab('kinepose')}
                  style={{
                    minHeight: '44px',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: activeSubTab === 'kinepose' ? '#fbbf24' : 'transparent',
                    color: activeSubTab === 'kinepose' ? '#0b0e14' : '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Corsa e scatto
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'team_fusion'}
                  onClick={() => setActiveSubTab('team_fusion')}
                  style={{
                    minHeight: '44px',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: activeSubTab === 'team_fusion' ? '#10b981' : 'transparent',
                    color: activeSubTab === 'team_fusion' ? '#0b0e14' : '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Carico squadra
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'rag_enclave'}
                  onClick={() => setActiveSubTab('rag_enclave')}
                  style={{
                    minHeight: '44px',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: activeSubTab === 'rag_enclave' ? '#38bdf8' : 'transparent',
                    color: activeSubTab === 'rag_enclave' ? '#0b0e14' : '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Documenti riservati
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'vbt'}
                  onClick={() => setActiveSubTab('vbt')}
                  style={{
                    minHeight: '44px',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: activeSubTab === 'vbt' ? '#06b6d4' : 'transparent',
                    color: activeSubTab === 'vbt' ? '#0b0e14' : '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Profilo VBT
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'pap'}
                  onClick={() => setActiveSubTab('pap')}
                  style={{
                    minHeight: '44px',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: activeSubTab === 'pap' ? '#6366f1' : 'transparent',
                    color: activeSubTab === 'pap' ? '#ffffff' : '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Analisi PAP
                </button>
              </div>
            )}

            <button
              type="button"
              aria-expanded={showMethodReferences}
              onClick={() => setShowMethodReferences((prev) => !prev)}
              style={{
                minHeight: '44px',
                padding: '0.45rem 0.9rem',
                borderRadius: '0.5rem',
                border: '1px solid var(--border, #1f293d)',
                background: 'var(--bg-surface, #111827)',
                color: '#cbd5e1',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Riferimenti metodologici
            </button>
          </div>
        </section>

        {showMethodReferences && (
          <section
            aria-label="Riferimenti metodologici Data Analysis"
            style={{
              background: 'var(--bg-surface, #111827)',
              border: '1px solid var(--border, #1f293d)',
              borderRadius: '0.75rem',
              padding: '1rem 1.15rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#f1f5f9' }}>
              Riferimenti metodologici
            </h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1', lineHeight: 1.5 }}>
              Samozino &amp; Gonzalez-Badillo (2012-2024): modellazione lineare Forza-Velocità, stima del massimale 1RM alla soglia minima di velocità (MVT) e profilazione della potenza meccanica ottimale.
            </p>
          </section>
        )}

        {/* Accesso Piano Pro+ su VBT, sensori e Analisi (PAP) */}
        <FeatureGate
          requiredTier="tier2"
          featureKey="canAccessAdvancedBiomechanics"
          title="Data Analysis VBT & Analisi (PAP)"
          description="La profilazione Forza-Velocità (VBT), l'importazione da sensori di velocità o fogli Excel e la suite Analisi (PAP) sono disponibili dal Piano Pro."
          fallback={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <DeterministGoniometerView />

              <FeatureGate
                requiredTier="tier2"
                featureKey="canAccessAdvancedBiomechanics"
                title="Sblocca Profilo Forza-Velocità (VBT), Sensori e Analisi (PAP)"
                description="Passa a Piano Pro o Elite per attivare la regressione Carico-Velocità, l'importazione dai sensori di velocità e l'Analisi (PAP)."
              >
                <></>
              </FeatureGate>
            </div>
          }
        >
          {activeSubTab === 'goniometer' ? (
            <DeterministGoniometerView />
          ) : activeSubTab === 'vbt' ? (
            <VbtAnalysisPanel />
          ) : (
            <Suspense fallback={<LoadingSkeleton rows={LAZY_FALLBACK_SKELETON_ROWS} />}>
              {activeSubTab === 'live_camera' ? (
                <LazyLiveCameraCorrectionView />
              ) : activeSubTab === 'kinepose' ? (
                <LazySprintGaitCockpitView />
              ) : activeSubTab === 'team_fusion' ? (
                <LazyTeamLoadFusionView />
              ) : activeSubTab === 'rag_enclave' ? (
                <LazyRoleBasedRagProxyPanel />
              ) : (
                <LazyPAPAnalysisView />
              )}
            </Suspense>
          )}
        </FeatureGate>
      </div>
    </ViewStateContainer>
  );
};
