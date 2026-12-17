/**
 * src/features/analysis/AnalysisView.tsx
 * Cruscotto Data Analisi VBT & Profilo F-V e Suite PAP & MDC.
 * Integrato con `useTier()` (FeatureGate Tier 2+ su VBT F-V / Encoder / PAP),
 * `useAthleteContext()`, `useBle()` (telemetria live BLE) e `ViewStateContainer`.
 *
 * Conforme ad ADR-01 (Thin Client), Regola 01 (zero emoji, zero nested <main>, strict TS),
 * Regola 02 (costanti in MAIUSCOLO) e Regola 03 (unita SI).
 */

import React, { useState } from 'react';
import { useVbtAnalysis } from './useVbtAnalysis';
import { useTier } from '../../hooks/useTier';
import { ManualInputForm } from './ManualInputForm';
import { ForceVelocityProfiler } from './ForceVelocityProfiler';
import { BryanMannZonesTable } from './BryanMannZonesTable';
import { DeterministGoniometerView } from './DeterministGoniometerView';
import { LiveCameraCorrectionView } from './LiveCameraCorrectionView';
import { TeamLoadFusionView } from './TeamLoadFusionView';
import { RoleBasedRagProxyPanel } from './RoleBasedRagProxyPanel';
import { SprintGaitCockpitView } from './video-biomechanics';
import { PAPAnalysisView } from '../../components/pap/PAPAnalysisView';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { FeatureGate } from '../../components/common/FeatureGate';

type AnalysisSubTab =
  | 'goniometer'
  | 'live_camera'
  | 'kinepose'
  | 'team_fusion'
  | 'rag_enclave'
  | 'vbt'
  | 'pap';

/**
 * View principale del modulo Data Analisi VBT, Biomeccanica e PAP.
 */
export const AnalysisView: React.FC = () => {
  const { isTier1 } = useTier();
  const [activeSubTab, setActiveSubTab] = useState<AnalysisSubTab>('vbt');

  const {
    selectedAthlete,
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
  } = useVbtAnalysis();

  const viewState = !selectedAthlete
    ? 'empty'
    : analysisError && !isTier1
      ? 'error'
      : isAnalyzing && !results && !isTier1
        ? 'loading'
        : 'populated';

  return (
    <ViewStateContainer
      state={viewState}
      populatedAriaLabel="Modulo Data Analisi VBT e PAP"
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
        title: 'Nessun atleta selezionato',
        description:
          'Seleziona un atleta dal Selettore Globale in alto per avviare l\'analisi VBT e i protocolli PAP.',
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
                DATA ANALISI {isTier1 ? '• GONIOMETRO 2D' : '& VBT'}
              </span>
              <span
                style={{
                  fontSize: '0.75rem',
                  color: '#94a3b8',
                  background: 'rgba(255, 255, 255, 0.04)',
                  padding: '0.2rem 0.55rem',
                  borderRadius: '999px',
                }}
              >
                {isTier1
                  ? 'Trigonometria Deterministica (Zero AI)'
                  : 'Samozino & Gonzalez-Badillo (2012-2024)'}
              </span>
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
                : 'Valutazione Profilo Carico-Velocita (F-V) & PAP'}
            </h2>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary, #94a3b8)' }}>
              {isTier1
                ? 'Goniometro digitale deterministico su clip video o fermo immagine locale (Silo 1 Consumer).'
                : 'Modellazione biomeccanica predittiva del massimale 1RM, F0, Pmax, zone Bryan Mann e potenziamento PAP.'}
            </p>
          </div>

          {!isTier1 && (
            <div
              role="tablist"
              aria-label="Modalita analisi biomeccanica"
              style={{
                display: 'inline-flex',
                flexWrap: 'wrap',
                gap: '0.4rem',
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
                Goniometro 2D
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
                Live Camera AI 70% &amp; T7 BLE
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
                Kinepose Gait (Tier 3)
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
                Team GPS/HRV (Tier 3)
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
                RAG Privato &amp; Bridge (Tier 3)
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
                Profilo VBT (F-V)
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
                Analisi PAP &amp; MDC
              </button>
            </div>
          )}
        </section>

        {/* FeatureGate Tier 2+ su VBT F-V, ingestione encoder e PAP */}
        <FeatureGate
          requiredTier="tier2"
          featureKey="canAccessAdvancedBiomechanics"
          title="Biomeccanica Avanzata VBT & Suite PAP"
          description="La profilazione Forza-Velocita (F-V), l'importazione da encoder lineari BLE/Excel e la suite statistica PAP (MDC 95%) sono disponibili dal piano Tier 2 Pro."
          fallback={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <DeterministGoniometerView />

              <FeatureGate
                requiredTier="tier2"
                featureKey="canAccessAdvancedBiomechanics"
                title="Sblocca Profilo VBT (F-V), Encoder BLE e Analisi PAP"
                description="Passa a Tier 2 Pro o Tier 3 Elite per attivare la regressione Carico-Velocita OLS/Quadratica, l'ingestione encoder e il calcolo MDC 95%."
              >
                <></>
              </FeatureGate>
            </div>
          }
        >
          {activeSubTab === 'goniometer' ? (
            <DeterministGoniometerView />
          ) : activeSubTab === 'live_camera' ? (
            <LiveCameraCorrectionView />
          ) : activeSubTab === 'kinepose' ? (
            <SprintGaitCockpitView />
          ) : activeSubTab === 'team_fusion' ? (
            <TeamLoadFusionView />
          ) : activeSubTab === 'rag_enclave' ? (
            <RoleBasedRagProxyPanel />
          ) : activeSubTab === 'pap' ? (
            <PAPAnalysisView />
          ) : (
            <>
              {/* Barra Telemetria Live BLE quando Encoder o Simulatore e attivo */}
              {(bleConnected || bleSimulatorActive) && (
                <section
                  role="status"
                  aria-label="Streaming telemetria VBT BLE attiva"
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
                      Streaming VBT Attivo: {bleStatusLabel}
                    </strong>
                    <span style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
                      Le ripetizioni acquisite dal trasduttore lineare vengono integrate nella sessione VBT corrente.
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center', fontSize: '0.8rem', color: '#f1f5f9' }}>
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
                      Rep BLE acquisite: <strong style={{ color: '#34d399' }}>{liveBleRepsCount}</strong>
                    </span>
                  </div>
                </section>
              )}

              {/* Layout a 2 Colonne Responsive */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
                  gap: '1.5rem',
                  alignItems: 'start',
                }}
                className="vbt-dashboard-grid"
              >
                {/* Colonna Sinistra: Form Ingestione Dati */}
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

                {/* Colonna Destra: Dashboard Risultati (usa <section> senza <main> annidato) */}
                <section
                  aria-label="Risultati Profilo Carico-Velocita"
                  style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0, maxWidth: '100%' }}
                >
                  {/* Header Dashboard Destro */}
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
                        Profilo Carico-Velocita — {athleteName || 'Atleta'} [{exerciseName}]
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
                          fontSize: '0.76rem',
                          color: '#cbd5e1',
                          background: 'rgba(255, 255, 255, 0.04)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: '999px',
                          padding: '0.25rem 0.65rem',
                          cursor: 'pointer',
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
                      <span
                        style={{
                          background: 'rgba(99, 102, 241, 0.15)',
                          color: '#818cf8',
                          border: '1px solid rgba(99, 102, 241, 0.3)',
                          padding: '0.25rem 0.65rem',
                          borderRadius: '999px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}
                      >
                        VBT Mode
                      </span>
                    </div>
                  </div>

                  {isValid && results ? (
                    <>
                      {/* Le 4 KPI Card */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                          gap: '0.85rem',
                        }}
                      >
                        {/* KPI 1: 1RM Stimato */}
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

                        {/* KPI 2: Forza Massimale F0 */}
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

                        {/* KPI 3: Potenza Massima Pmax */}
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

                        {/* KPI 4: R2 Affidabilita */}
                        <div
                          style={{
                            background: 'var(--t7-bg-surface-1, #11141A)',
                            border: '1px solid var(--t7-border-subtle, rgba(255, 255, 255, 0.08))',
                            borderRadius: 'var(--t7-radius-md, 10px)',
                            padding: '1rem',
                          }}
                        >
                          <span style={{ fontSize: '0.6875rem', color: 'var(--t7-text-muted, #7A8599)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                            R2 Affidabilita Regressione
                          </span>
                          <div className="t7-tabular" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--t7-text-primary, #F3F5F7)', marginTop: '0.3rem', whiteSpace: 'nowrap' }}>
                            {results.rSquared.toFixed(3)}
                          </div>
                          <span className="t7-tabular" style={{ fontSize: '0.75rem', color: 'var(--t7-text-secondary, #A3ADBD)', display: 'block', marginTop: '0.25rem' }}>
                            {results.qualityLabel} &middot; SEE: {results.see}
                          </span>
                        </div>
                      </div>

                      {/* Grafici Interattivi Chart.js (Lineare OLS / Polinomiale 2° Grado) */}
                      <ForceVelocityProfiler
                        points={points}
                        results={results}
                        mvt={mvt}
                        executionSource={executionSource}
                      />

                      {/* Tabella Bryan Mann & Slider Sbilanciamento */}
                      <BryanMannZonesTable results={results} />
                    </>
                  ) : (
                    /* Empty State / Not enough points */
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
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="20" x2="18" y2="10" />
                          <line x1="12" y1="20" x2="12" y2="4" />
                          <line x1="6" y1="20" x2="6" y2="14" />
                        </svg>
                      </div>
                      <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f1f5f9', margin: 0 }}>
                        Dati di misurazione insufficienti
                      </h3>
                      <p style={{ fontSize: '0.875rem', color: '#94a3b8', margin: 0, maxWidth: '420px' }}>
                        Per calcolare la regressione OLS e stimare il massimale 1RM, inserisci almeno 2 punti distinti di carico e velocita nella colonna a sinistra oppure carica i dati dimostrativi.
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
                        Carica Dati Demo (Squat)
                      </button>
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </FeatureGate>
      </div>
    </ViewStateContainer>
  );
};
