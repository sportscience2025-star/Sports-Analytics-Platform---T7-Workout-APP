/**
 * src/features/nutrition/FfmMealPlanner.tsx
 * Pianificatore multi-giorno tarato sui grammi proteici per kg di massa magra (g/kg FFM),
 * protetto da `LegalRoleGatekeeper` (Art. 348 c.p. / stripping `gram_weights` per coach),
 * importazione dispendio calorico esclusiva da wearable T7 ed export `.xlsx` sbloccato / `.pdf`.
 *
 * Conforme a Regola 01, Regola 02, Regola 05 (`protected: false`) e Regola 11.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import { unifiedExportService } from '../../services/export/UnifiedExportService';
import { CAFFEINE_CURFEW_HOUR_24H, REHYDRATION_RATIO_MAX, REHYDRATION_RATIO_MIN, type MealPlan } from '../../types/nutrition';
import { asKilograms } from '../../types/physics';
import { SILO1_PRO } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import {
  LegalRoleGatekeeper,
  stripGramWeightsForNonClinicalRole,
} from './LegalRoleGatekeeper';
import {
  evaluateSupplementSafety,
  isT7BrandedWearableDevice,
} from './SupplementSafetyFilter';

type DayTypeId = 'rest' | 'training' | 'match';

const MIN_TOUCH_TARGET_PX = 44;

const DAY_TYPE_LABELS: Readonly<Record<DayTypeId, string>> = Object.freeze({
  rest: 'Giorno di riposo',
  training: 'Giorno di allenamento',
  match: 'Giorno di gara',
});

const DAY_CARB_FACTOR_FFM: Readonly<Record<DayTypeId, number>> = Object.freeze({
  rest: 3.5,
  training: 5.5,
  match: 7.5,
});

/**
 * Costruisce un piano giornaliero esemplificativo tarato su `ffmKg` e `proteinPerKgFfm`.
 */
function buildFfmSamplePlan(
  dayType: DayTypeId,
  ffmKg: number,
  proteinPerKgFfm: number,
  t7ExtraKcal: number
): MealPlan {
  const safeFfm = Math.max(20, ffmKg);
  const dailyProtein = Math.round(safeFfm * proteinPerKgFfm);
  const dailyCarbs = Math.round(safeFfm * DAY_CARB_FACTOR_FFM[dayType]);
  const dailyFat = Math.round(safeFfm * 1.0);
  const dailyKcal = dailyProtein * 4 + dailyCarbs * 4 + dailyFat * 9 + Math.max(0, t7ExtraKcal);

  return {
    id: `plan_${dayType}`,
    athleteId: 'active_athlete',
    title: `Piano giornaliero · ${DAY_TYPE_LABELS[dayType]}`,
    date: new Date().toISOString().slice(0, 10),
    dietaryPattern: 'omnivorous',
    planType: 'grammed_clinical',
    prescribedByRole: 'clinical_nutritionist',
    prescribedByUserId: 'clinician',
    dailyEnergyTargetKcal: dailyKcal,
    targetBodyMassKg: asKilograms(Math.round(safeFfm * 1.15)),
    rehydrationRatioRange: [REHYDRATION_RATIO_MIN, REHYDRATION_RATIO_MAX],
    caffeineCurfewHour24h: CAFFEINE_CURFEW_HOUR_24H,
    slots: [
      {
        id: 'slot_breakfast',
        slotLabel: 'Colazione',
        scheduledTime24h: '08:00',
        energyKcal: Math.round(dailyKcal * 0.25),
        proteinGrams: Math.round(dailyProtein * 0.25),
        carbohydratesGrams: Math.round(dailyCarbs * 0.28),
        fatGrams: Math.round(dailyFat * 0.25),
        fluidTargetLiters: 0.5,
        containsCaffeine: false,
        caffeineCurfewHour24h: CAFFEINE_CURFEW_HOUR_24H,
        notes: 'Carboidrati complessi e fonte proteica digeribile.',
      },
      {
        id: 'slot_lunch',
        slotLabel: 'Pranzo',
        scheduledTime24h: '13:00',
        energyKcal: Math.round(dailyKcal * 0.3),
        proteinGrams: Math.round(dailyProtein * 0.3),
        carbohydratesGrams: Math.round(dailyCarbs * 0.32),
        fatGrams: Math.round(dailyFat * 0.3),
        fluidTargetLiters: 0.6,
        containsCaffeine: false,
        caffeineCurfewHour24h: CAFFEINE_CURFEW_HOUR_24H,
        notes: 'Pasto bilanciato con verdure di stagione.',
      },
      {
        id: 'slot_peri',
        slotLabel: 'Spuntino pre/post allenamento',
        scheduledTime24h: '17:00',
        energyKcal: Math.round(dailyKcal * 0.15),
        proteinGrams: Math.round(dailyProtein * 0.15),
        carbohydratesGrams: Math.round(dailyCarbs * 0.2),
        fatGrams: Math.round(dailyFat * 0.1),
        fluidTargetLiters: 0.7,
        containsCaffeine: false,
        caffeineCurfewHour24h: CAFFEINE_CURFEW_HOUR_24H,
        notes: 'Priorità a recupero glicogeno e reidratazione.',
      },
      {
        id: 'slot_dinner',
        slotLabel: 'Cena',
        scheduledTime24h: '20:30',
        energyKcal: Math.round(dailyKcal * 0.3),
        proteinGrams: Math.round(dailyProtein * 0.3),
        carbohydratesGrams: Math.round(dailyCarbs * 0.2),
        fatGrams: Math.round(dailyFat * 0.35),
        fluidTargetLiters: 0.5,
        containsCaffeine: false,
        caffeineCurfewHour24h: CAFFEINE_CURFEW_HOUR_24H,
        notes: 'Recupero serale e qualità del sonno.',
      },
    ],
  };
}

/**
 * Pianificatore pasti multi-giorno basato su `g/kg FFM` con split legale e export Excel/PDF.
 */
export const FfmMealPlanner: React.FC = () => {
  const { tier, canPrescribeDiet } = useTier();
  const [dayType, setDayType] = useState<DayTypeId>('training');
  const [ffmKg, setFfmKg] = useState<string>('64');
  const [proteinRatio, setProteinRatio] = useState<string>('2.0');
  const [wearableName, setWearableName] = useState<string>('T7-Pulse-Band');
  const [wearableKcal, setWearableKcal] = useState<string>('450');
  const [wearableStatus, setWearableStatus] = useState<string | null>(null);
  const [t7ExtraKcal, setT7ExtraKcal] = useState<number>(0);

  const [caffeineMg, setCaffeineMg] = useState<string>('150');
  const [caffeineHour, setCaffeineHour] = useState<string>('14');
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const rawPlan = useMemo(
    () =>
      buildFfmSamplePlan(
        dayType,
        Number(ffmKg) || 64,
        Math.max(1.2, Math.min(3.0, Number(proteinRatio) || 2.0)),
        t7ExtraKcal
      ),
    [dayType, ffmKg, proteinRatio, t7ExtraKcal]
  );

  const coachPlan = useMemo(
    () => stripGramWeightsForNonClinicalRole(rawPlan, false),
    [rawPlan]
  );

  const safetyReport = useMemo(
    () =>
      evaluateSupplementSafety([
        {
          id: 'caf_check',
          name: 'Caffeina',
          group: 'A',
          doseMg: Number(caffeineMg) || 0,
          hour24h: Number(caffeineHour) || 0,
          containsCaffeine: true,
        },
      ]),
    [caffeineHour, caffeineMg]
  );

  const handleImportWearable = useCallback((): void => {
    if (!isT7BrandedWearableDevice(wearableName)) {
      setT7ExtraKcal(0);
      setWearableStatus(
        'Dispositivo non riconosciuto: nel Piano Pro è consentita l’importazione esclusiva da wearable a marchio T7.'
      );
      return;
    }
    const kcal = Math.max(0, Math.round(Number(wearableKcal) || 0));
    setT7ExtraKcal(kcal);
    setWearableStatus(`Importati ${kcal} kcal dal dispositivo verificato ${wearableName}.`);
  }, [wearableKcal, wearableName]);

  const handleExport = useCallback(
    async (format: 'xlsx' | 'pdf'): Promise<void> => {
      const planToExport = canPrescribeDiet ? rawPlan : coachPlan;
      const headers = canPrescribeDiet
        ? ['Pasto', 'Orario', 'Energia (kcal)', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)', 'Liquidi (L)', 'Note']
        : ['Pasto', 'Orario', 'Liquidi (L)', 'Indicazioni educative'];

      const rows = planToExport.slots.map((slot) =>
        canPrescribeDiet
          ? [
              slot.slotLabel,
              slot.scheduledTime24h,
              String(slot.energyKcal ?? '-'),
              String(slot.proteinGrams ?? '-'),
              String(slot.carbohydratesGrams ?? '-'),
              String(slot.fatGrams ?? '-'),
              String(slot.fluidTargetLiters ?? '-'),
              slot.notes ?? '-',
            ]
          : [
              slot.slotLabel,
              slot.scheduledTime24h,
              String(slot.fluidTargetLiters ?? '-'),
              slot.notes ?? '-',
            ]
      );

      const res = await unifiedExportService.export({
        format,
        filename: `piano_nutrizione_${dayType}`,
        tier,
        siloPartition: SILO1_PRO,
        title: planToExport.title,
        subtitle: canPrescribeDiet
          ? `Target proteico: ${proteinRatio} g/kg FFM (${ffmKg} kg FFM)`
          : 'Guida educativa porzioni e timing (priva di grammature)',
        headers,
        rows,
        autoDownload: true,
      });
      setExportStatus(
        res.ok
          ? `Esportazione ${format.toUpperCase()} "${res.filename}" completata.`
          : res.message
      );
    },
    [canPrescribeDiet, coachPlan, dayType, ffmKg, proteinRatio, rawPlan, tier]
  );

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

  const renderPlanTable = (plan: MealPlan, showGrams: boolean): React.ReactNode => (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', color: '#e2e8f0' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid #1f293d', textAlign: 'left', color: '#94a3b8' }}>
            <th style={{ padding: '0.55rem' }}>Pasto</th>
            <th style={{ padding: '0.55rem' }}>Orario</th>
            {showGrams && (
              <>
                <th style={{ padding: '0.55rem' }}>kcal</th>
                <th style={{ padding: '0.55rem' }}>P (g)</th>
                <th style={{ padding: '0.55rem' }}>C (g)</th>
                <th style={{ padding: '0.55rem' }}>G (g)</th>
              </>
            )}
            <th style={{ padding: '0.55rem' }}>Liquidi</th>
            <th style={{ padding: '0.55rem' }}>Note</th>
          </tr>
        </thead>
        <tbody>
          {plan.slots.map((slot) => (
            <tr key={slot.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <td style={{ padding: '0.55rem', fontWeight: 600 }}>{slot.slotLabel}</td>
              <td style={{ padding: '0.55rem' }}>{slot.scheduledTime24h}</td>
              {showGrams && (
                <>
                  <td style={{ padding: '0.55rem' }}>{slot.energyKcal ?? '-'}</td>
                  <td style={{ padding: '0.55rem' }}>{slot.proteinGrams ?? '-'}</td>
                  <td style={{ padding: '0.55rem' }}>{slot.carbohydratesGrams ?? '-'}</td>
                  <td style={{ padding: '0.55rem' }}>{slot.fatGrams ?? '-'}</td>
                </>
              )}
              <td style={{ padding: '0.55rem' }}>{slot.fluidTargetLiters ?? '-'} L</td>
              <td style={{ padding: '0.55rem', color: '#cbd5e1' }}>{slot.notes ?? '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <FeatureGate
      requiredTier="tier2"
      title="Pianificatore nutrizionale professionale"
      description="Pianificazione multi-giorno su massa magra (g/kg FFM), filtro sicurezza caffeina ed export Excel sbloccato."
    >
      <section
        aria-label="Pianificatore pasti FFM"
        style={{
          background: '#111827',
          border: '1px solid #1f293d',
          borderRadius: '0.75rem',
          padding: '1.15rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#f8fafc' }}>
            Pianificazione giornaliera su massa magra (FFM)
          </h3>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                void handleExport('xlsx');
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.95rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(16, 185, 129, 0.5)',
                background: 'rgba(16, 185, 129, 0.16)',
                color: '#6ee7b7',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Esporta Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => {
                void handleExport('pdf');
              }}
              style={{
                minHeight: `${MIN_TOUCH_TARGET_PX}px`,
                padding: '0.45rem 0.95rem',
                borderRadius: '0.5rem',
                border: '1px solid rgba(99, 102, 241, 0.5)',
                background: 'rgba(99, 102, 241, 0.16)',
                color: '#e0e7ff',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              Esporta PDF
            </button>
          </div>
        </div>

        {exportStatus && (
          <div role="status" style={{ fontSize: '0.8rem', color: '#6ee7b7' }}>
            {exportStatus}
          </div>
        )}

        {/* Controlli giornata e FFM */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', color: '#cbd5e1' }}>
            <span>Giornata tipo</span>
            <select value={dayType} onChange={(e) => setDayType(e.target.value as DayTypeId)} style={fieldStyle}>
              {(Object.keys(DAY_TYPE_LABELS) as DayTypeId[]).map((id) => (
                <option key={id} value={id}>
                  {DAY_TYPE_LABELS[id]}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', color: '#cbd5e1', width: '115px' }}>
            <span>FFM (kg)</span>
            <input type="number" step="0.5" value={ffmKg} onChange={(e) => setFfmKg(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
            <span>Target g/kg FFM</span>
            <input type="number" step="0.1" min="1.2" max="3.0" value={proteinRatio} onChange={(e) => setProteinRatio(e.target.value)} style={fieldStyle} />
          </label>
        </div>

        {/* Split legale Server-Driven */}
        <LegalRoleGatekeeper
          clinicalView={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.84rem', color: '#38bdf8', fontWeight: 700 }}>
                Target energetico stimato: {rawPlan.dailyEnergyTargetKcal} kcal/die
              </div>
              {renderPlanTable(rawPlan, true)}
            </div>
          }
          coachEducationalView={renderPlanTable(coachPlan, false)}
        />

        {/* Importazione esclusiva wearable T7 */}
        <div style={{ borderTop: '1px solid #1f293d', paddingTop: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', color: '#cbd5e1', flex: '1 1 180px' }}>
            <span>Dispositivo wearable (solo T7)</span>
            <input type="text" value={wearableName} onChange={(e) => setWearableName(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', color: '#cbd5e1', width: '125px' }}>
            <span>Dispendio (kcal)</span>
            <input type="number" value={wearableKcal} onChange={(e) => setWearableKcal(e.target.value)} style={fieldStyle} />
          </label>
          <button
            type="button"
            onClick={handleImportWearable}
            style={{
              minHeight: `${MIN_TOUCH_TARGET_PX}px`,
              padding: '0.45rem 0.95rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(56, 189, 248, 0.5)',
              background: 'rgba(56, 189, 248, 0.14)',
              color: '#e0f2fe',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxSizing: 'border-box',
            }}
          >
            Importa da wearable T7
          </button>
          {wearableStatus && (
            <span style={{ width: '100%', fontSize: '0.78rem', color: t7ExtraKcal > 0 ? '#6ee7b7' : '#fcd34d' }}>
              {wearableStatus}
            </span>
          )}
        </div>

        {/* Controllo rapido curfew caffeina */}
        <div style={{ borderTop: '1px solid #1f293d', paddingTop: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
            <span>Caffeina (mg)</span>
            <input type="number" value={caffeineMg} onChange={(e) => setCaffeineMg(e.target.value)} style={fieldStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem', color: '#cbd5e1', width: '130px' }}>
            <span>Orario (0-23)</span>
            <input type="number" min="0" max="23" value={caffeineHour} onChange={(e) => setCaffeineHour(e.target.value)} style={fieldStyle} />
          </label>
          <div style={{ flex: '1 1 220px', fontSize: '0.78rem', color: safetyReport.isSafe ? '#6ee7b7' : '#fda4af' }}>
            {safetyReport.violations.length === 0
              ? 'Assunzione caffeina conforme alle soglie di sicurezza.'
              : safetyReport.violations.map((v) => v.message).join(' ')}
          </div>
        </div>
      </section>
    </FeatureGate>
  );
};
