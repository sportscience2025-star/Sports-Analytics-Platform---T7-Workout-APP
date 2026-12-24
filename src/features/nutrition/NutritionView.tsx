/**
 * src/features/nutrition/NutritionView.tsx
 * Vista principale del modulo Diario Nutrizione e Stile di Vita (Piano Base — zero AI, zero wearable, zero ads).
 *
 * Integra:
 * - Monitoraggio cronologico peso e circonferenze con `sex` e `ageYears` (`BodyMetricsTracker`)
 * - Schede educative alimentari pre-confezionate (`NutritionalGuideCard`)
 * - Calcolatore BMR / TDEE (`BmrCaloricCalculator`)
 * - Test del tasso di sudorazione e reintegro idrico (`HydrationSweatCalculator`)
 * - Prontuario integratori AIS / ISSN Gruppi A-D (`SupplementsEvidenceGuide`)
 * - Export PDF statico in sola lettura via `unifiedExportService`
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e Regola 11.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import { ViewStateContainer } from '../../components/common/ViewStateContainer';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import { athleteScopedStorage } from '../../services/storage/athlete-scoped-storage';
import { unifiedExportService } from '../../services/export/UnifiedExportService';
import { generateUuidV4 } from '../../utils/uuid';
import type { BiologicalSex, BodyMetricsEntry } from '../../types/nutrition';
import { SILO1_CONSUMER } from '../../types/tier';
import { BodyMetricsTracker, computeBmi } from './BodyMetricsTracker';
import { NutritionalGuideCard } from './NutritionalGuideCard';
import {
  ACTIVITY_LEVEL_LABELS,
  calculateBmrAndTdee,
  type ActivityLevelId,
  type BmrCalculationResult,
} from './BmrCaloricCalculator';
import {
  calculateHydrationSweatRate,
  type HydrationSweatResult,
} from './HydrationSweatCalculator';
import { SupplementsEvidenceGuide } from './SupplementsEvidenceGuide';
import { BodyCompositionBiaView } from './BodyCompositionBiaView';
import { FfmMealPlanner } from './FfmMealPlanner';

type NutritionTabId = 'metrics' | 'guides' | 'bmr' | 'sweat' | 'supplements' | 'bia' | 'planner';

const BODY_METRICS_KV_KEY = 'nutrition_body_metrics_v1';
const MIN_TOUCH_TARGET_PX = 44;

const BASE_TAB_OPTIONS: ReadonlyArray<{ readonly id: NutritionTabId; readonly label: string }> =
  Object.freeze([
    { id: 'metrics', label: 'Misure corporee' },
    { id: 'guides', label: 'Guide alimentari' },
    { id: 'bmr', label: 'BMR e TDEE' },
    { id: 'sweat', label: 'Test sudorazione' },
    { id: 'supplements', label: 'Integratori AIS' },
  ]);

const PRO_TAB_OPTIONS: ReadonlyArray<{ readonly id: NutritionTabId; readonly label: string }> =
  Object.freeze([
    { id: 'bia', label: 'Composizione BIA' },
    { id: 'planner', label: 'Pianificatore Pro' },
  ]);

/**
 * Vista master del modulo Diario Nutrizione e Stile di Vita.
 */
export const NutritionView: React.FC = () => {
  const { selectedAthlete } = useAthleteContext();
  const { tier, dataSilo, isTier1 } = useTier();
  const visibleTabs = isTier1 ? BASE_TAB_OPTIONS : [...BASE_TAB_OPTIONS, ...PRO_TAB_OPTIONS];
  const athleteId = selectedAthlete?.id ?? 'default';

  const [activeTab, setActiveTab] = useState<NutritionTabId>('metrics');
  const [entries, setEntries] = useState<readonly BodyMetricsEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  // Stato calcolatore BMR / TDEE
  const [bmrSex, setBmrSex] = useState<BiologicalSex>('male');
  const [bmrAge, setBmrAge] = useState<string>('28');
  const [bmrWeight, setBmrWeight] = useState<string>('74');
  const [bmrHeight, setBmrHeight] = useState<string>('178');
  const [bmrActivity, setBmrActivity] = useState<ActivityLevelId>('moderate');
  const [bmrResult, setBmrResult] = useState<BmrCalculationResult | null>(null);
  const [bmrError, setBmrError] = useState<string | null>(null);

  // Stato test sudorazione Murray & Armstrong
  const [swWeightPre, setSwWeightPre] = useState<string>('74.0');
  const [swWeightPost, setSwWeightPost] = useState<string>('72.9');
  const [swFluidIn, setSwFluidIn] = useState<string>('0.5');
  const [swUrineOut, setSwUrineOut] = useState<string>('0');
  const [swDurationMin, setSwDurationMin] = useState<string>('90');
  const [swResult, setSwResult] = useState<HydrationSweatResult | null>(null);
  const [swError, setSwError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    void athleteScopedStorage
      .getScopedValue<BodyMetricsEntry[]>({ athleteId, siloPartition: dataSilo }, BODY_METRICS_KV_KEY)
      .then((saved) => {
        if (!cancelled && Array.isArray(saved)) {
          setEntries(saved);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [athleteId, dataSilo]);

  const persistEntries = useCallback(
    (next: readonly BodyMetricsEntry[]): void => {
      setEntries(next);
      void athleteScopedStorage.setScopedValue(
        { athleteId, siloPartition: dataSilo },
        BODY_METRICS_KV_KEY,
        next
      );
    },
    [athleteId, dataSilo]
  );

  const handleAddEntry = useCallback(
    (raw: Omit<BodyMetricsEntry, 'id' | 'athleteId' | 'bmi'>): void => {
      const entry: BodyMetricsEntry = {
        ...raw,
        id: `bm_${generateUuidV4().slice(0, 8)}`,
        athleteId,
        bmi: computeBmi(raw.weightKg, raw.heightCm),
      };
      const next = [entry, ...entries].sort((a, b) => b.date.localeCompare(a.date));
      persistEntries(next);
    },
    [athleteId, entries, persistEntries]
  );

  const handleDeleteEntry = useCallback(
    (id: string): void => {
      persistEntries(entries.filter((e) => e.id !== id));
    },
    [entries, persistEntries]
  );

  const handleCalculateBmr = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      try {
        const res = calculateBmrAndTdee({
          sex: bmrSex,
          ageYears: Number(bmrAge),
          weightKg: Number(bmrWeight),
          heightCm: Number(bmrHeight),
          activityLevel: bmrActivity,
        });
        setBmrResult(res);
        setBmrError(null);
      } catch (err: unknown) {
        setBmrResult(null);
        setBmrError(err instanceof Error ? err.message : 'Parametri non validi.');
      }
    },
    [bmrActivity, bmrAge, bmrHeight, bmrSex, bmrWeight]
  );

  const handleCalculateSweat = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      try {
        const res = calculateHydrationSweatRate({
          weightPreKg: Number(swWeightPre),
          weightPostKg: Number(swWeightPost),
          fluidIntakeLiters: Number(swFluidIn),
          urineLossLiters: Number(swUrineOut),
          durationMinutes: Number(swDurationMin),
        });
        setSwResult(res);
        setSwError(null);
      } catch (err: unknown) {
        setSwResult(null);
        setSwError(err instanceof Error ? err.message : 'Parametri non validi.');
      }
    },
    [swDurationMin, swFluidIn, swUrineOut, swWeightPost, swWeightPre]
  );

  const handleExportPdf = useCallback(async (): Promise<void> => {
    setExportMessage(null);
    const rows = entries.map((e) => [
      e.date,
      e.sex === 'female' ? 'Femmina' : e.sex === 'male' ? 'Maschio' : '-',
      e.ageYears ? String(e.ageYears) : '-',
      `${e.weightKg} kg`,
      `${e.heightCm} cm`,
      String(e.bmi),
      `${e.waistCircumferenceCm ?? '-'} / ${e.hipCircumferenceCm ?? '-'} cm`,
    ]);

    try {
      const result = await unifiedExportService.export({
        format: 'pdf',
        filename: 'diario_nutrizione_misure',
        tier,
        siloPartition: SILO1_CONSUMER,
        title: 'Diario Nutrizione e Misure Corporee (Sola lettura)',
        subtitle: 'Documento educativo statico generato in locale.',
        headers: ['Data', 'Sesso', 'Età', 'Peso', 'Altezza', 'BMI', 'Vita / Fianchi'],
        rows: rows.length > 0 ? rows : [['-', '-', '-', '-', '-', '-', '-']],
        autoDownload: true,
      });
      setExportMessage(
        result.ok
          ? `PDF "${result.filename}" generato in locale.`
          : result.message
      );
    } catch (error: unknown) {
      setExportMessage(
        error instanceof Error ? error.message : 'Impossibile generare il PDF in questo momento.'
      );
    }
  }, [entries, tier]);

  const fieldStyle: React.CSSProperties = {
    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
    padding: '0 0.65rem',
    borderRadius: '0.45rem',
    border: '1px solid #334155',
    background: '#080c16',
    color: '#f1f5f9',
    fontSize: '0.84rem',
    boxSizing: 'border-box',
  };

  return (
    <FeatureGate requiredTier="tier1">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            <span
              style={{
                alignSelf: 'flex-start',
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                padding: '0.2rem 0.6rem',
                borderRadius: '999px',
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#34d399',
                border: '1px solid rgba(16, 185, 129, 0.35)',
              }}
            >
              EDUCAZIONE ALIMENTARE
            </span>
            <h2 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 700, color: '#f1f5f9' }}>
              Diario nutrizione e stile di vita
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: '#94a3b8' }}>
              Misure corporee, calcolatori BMR/TDEE e sudorazione, guide alimentari educative e prontuario integratori AIS.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleExportPdf();
            }}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.5rem 1rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(99, 102, 241, 0.55)',
              background: 'rgba(99, 102, 241, 0.18)',
              color: '#e0e7ff',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Esporta diario PDF
          </button>
        </section>

        {exportMessage && (
          <div role="status" aria-live="polite" style={{ padding: '0.7rem 1rem', borderRadius: '0.55rem', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6ee7b7', fontSize: '0.82rem' }}>
            {exportMessage}
          </div>
        )}

        <div role="tablist" aria-label="Sezioni diario nutrizione" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {visibleTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                  padding: '0.45rem 0.95rem',
                  borderRadius: '999px',
                  border: active ? '1px solid rgba(56, 189, 248, 0.65)' : '1px solid rgba(148, 163, 184, 0.3)',
                  background: active ? 'rgba(56, 189, 248, 0.2)' : 'rgba(15, 23, 42, 0.72)',
                  color: active ? '#e0f2fe' : '#cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <ViewStateContainer
          state={isLoading ? 'loading' : 'populated'}
          populatedAriaLabel="Contenuto diario nutrizione"
          loadingProps={{ label: 'Caricamento diario nutrizionale...' }}
        >
          {activeTab === 'metrics' && (
            <BodyMetricsTracker
              entries={entries}
              onAddEntry={handleAddEntry}
              onDeleteEntry={handleDeleteEntry}
            />
          )}

          {activeTab === 'guides' && <NutritionalGuideCard />}

          {activeTab === 'bmr' && (
            <section
              aria-label="Calcolatore BMR e TDEE"
              style={{
                background: '#111827',
                border: '1px solid #1f293d',
                borderRadius: '0.75rem',
                padding: '1.15rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.9rem',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f8fafc' }}>
                  Calcolatore BMR e TDEE
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                  Stima educativa del metabolismo basale e del fabbisogno energetico giornaliero tramite equazioni di Mifflin-St Jeor e Harris-Benedict.
                </p>
              </div>
              <form onSubmit={handleCalculateBmr} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
                  <span>Sesso</span>
                  <select value={bmrSex} onChange={(e) => setBmrSex(e.target.value as BiologicalSex)} style={fieldStyle}>
                    <option value="male">Maschio</option>
                    <option value="female">Femmina</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '100px' }}>
                  <span>Età (anni)</span>
                  <input type="number" min={1} max={120} value={bmrAge} onChange={(e) => setBmrAge(e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '110px' }}>
                  <span>Peso (kg)</span>
                  <input type="number" step="0.1" value={bmrWeight} onChange={(e) => setBmrWeight(e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '110px' }}>
                  <span>Altezza (cm)</span>
                  <input type="number" step="0.5" value={bmrHeight} onChange={(e) => setBmrHeight(e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', flex: '1 1 220px' }}>
                  <span>Livello di attività</span>
                  <select value={bmrActivity} onChange={(e) => setBmrActivity(e.target.value as ActivityLevelId)} style={fieldStyle}>
                    {(Object.keys(ACTIVITY_LEVEL_LABELS) as ActivityLevelId[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {ACTIVITY_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="submit"
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 1rem',
                    borderRadius: '0.5rem',
                    border: '1px solid rgba(56, 189, 248, 0.55)',
                    background: 'rgba(56, 189, 248, 0.16)',
                    color: '#e0f2fe',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  Calcola
                </button>
              </form>
              {bmrError && <div role="alert" style={{ color: '#fda4af', fontSize: '0.8rem' }}>{bmrError}</div>}
              {bmrResult && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                  <div style={{ background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.85rem' }}>
                    <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>BMR (Mifflin-St Jeor)</span>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#38bdf8' }}>{bmrResult.mifflinBmrKcal} kcal/die</div>
                    <span style={{ fontSize: '0.74rem', color: '#cbd5e1' }}>TDEE: {bmrResult.tdeeMifflinKcal} kcal/die</span>
                  </div>
                  <div style={{ background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.85rem' }}>
                    <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>BMR (Harris-Benedict)</span>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#6ee7b7' }}>{bmrResult.harrisBenedictBmrKcal} kcal/die</div>
                    <span style={{ fontSize: '0.74rem', color: '#cbd5e1' }}>TDEE: {bmrResult.tdeeHarrisKcal} kcal/die</span>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === 'sweat' && (
            <section
              aria-label="Test tasso di sudorazione"
              style={{
                background: '#111827',
                border: '1px solid #1f293d',
                borderRadius: '0.75rem',
                padding: '1.15rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.9rem',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f8fafc' }}>
                  Test del tasso di sudorazione
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                  Calcolo completo delle perdite idriche orarie e intervallo consigliato di reintegro post-sessione (120%-150%).
                </p>
              </div>
              <form onSubmit={handleCalculateSweat} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
                  <span>Peso pre (kg)</span>
                  <input type="number" step="0.1" value={swWeightPre} onChange={(e) => setSwWeightPre(e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
                  <span>Peso post (kg)</span>
                  <input type="number" step="0.1" value={swWeightPost} onChange={(e) => setSwWeightPost(e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
                  <span>Liquidi bevuti (L)</span>
                  <input type="number" step="0.1" value={swFluidIn} onChange={(e) => setSwFluidIn(e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
                  <span>Urina persa (L)</span>
                  <input type="number" step="0.1" value={swUrineOut} onChange={(e) => setSwUrineOut(e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
                  <span>Durata (min)</span>
                  <input type="number" step="1" value={swDurationMin} onChange={(e) => setSwDurationMin(e.target.value)} style={fieldStyle} />
                </label>
                <button
                  type="submit"
                  style={{
                    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                    padding: '0.45rem 1rem',
                    borderRadius: '0.5rem',
                    border: '1px solid rgba(16, 185, 129, 0.5)',
                    background: 'rgba(16, 185, 129, 0.16)',
                    color: '#6ee7b7',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  Calcola idratazione
                </button>
              </form>
              {swError && <div role="alert" style={{ color: '#fda4af', fontSize: '0.8rem' }}>{swError}</div>}
              {swResult && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem' }}>
                    <div style={{ background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.85rem' }}>
                      <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>Tasso di sudorazione</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#38bdf8' }}>{swResult.sweatRateLitersPerHour} L/h</div>
                    </div>
                    <div style={{ background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.85rem' }}>
                      <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>Reintegro consigliato</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#6ee7b7' }}>
                        {swResult.rehydrationMinLiters} - {swResult.rehydrationMaxLiters} L
                      </div>
                    </div>
                    <div style={{ background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.85rem' }}>
                      <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>Variazione peso</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#e2e8f0' }}>{swResult.bodyMassChangePct}%</div>
                    </div>
                  </div>
                  {swResult.warningMessage && (
                    <div role="note" style={{ padding: '0.7rem 0.95rem', borderRadius: '0.5rem', background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(245, 158, 11, 0.4)', color: '#fcd34d', fontSize: '0.8rem' }}>
                      {swResult.warningMessage}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {activeTab === 'supplements' && <SupplementsEvidenceGuide />}
          {activeTab === 'bia' && !isTier1 && <BodyCompositionBiaView />}
          {activeTab === 'planner' && !isTier1 && <FfmMealPlanner />}
        </ViewStateContainer>
      </div>
    </FeatureGate>
  );
};
