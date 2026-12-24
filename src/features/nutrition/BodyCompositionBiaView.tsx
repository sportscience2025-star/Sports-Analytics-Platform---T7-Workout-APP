/**
 * src/features/nutrition/BodyCompositionBiaView.tsx
 * Composizione corporea avanzata per Piano Pro:
 * - Plicometria Jackson-Pollock 3 pliche (M/F) e 7 pliche (`sex` obbligatorio)
 *   con equazione di Siri e clamp [2%, 70%], FFM e FFMI.
 * - Bioimpedenziometria vettoriale BIVA (Piccoli et al.) con validazione [200, 1200] Ohm,
 *   angolo di fase `Math.atan2(xc, r)` in gradi (°), ellissi di tolleranza R-Xc in SVG.
 *
 * Riferimenti scientifici:
 * - Jackson AS, Pollock ML (1978, 1980) Br J Nutr / Med Sci Sports Exerc.
 * - Siri WE (1961) Body composition from fluid spaces and density.
 * - Piccoli A et al. (1994) Kidney Int, 46(2):534-539.
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02, Regola 04 e Regola 11.
 */

import React, { useState, useCallback } from 'react';
import { FeatureGate } from '../../components/common/FeatureGate';
import type {
  BiaVectorMetrics,
  BiologicalSex,
  BivaCellIntegrityStatus,
  BivaHydrationStatus,
  SkinfoldAssessment,
  ToleranceEllipsePercentile,
} from '../../types/nutrition';
import { asDegrees, asKilograms } from '../../types/physics';

export const SIRI_MIN_BODY_FAT_PCT = 2;
export const SIRI_MAX_BODY_FAT_PCT = 70;
export const BIVA_MIN_RESISTANCE_OHM = 200;
export const BIVA_MAX_RESISTANCE_OHM = 1200;
export const BIVA_MIN_REACTANCE_OHM = 10;
export const BIVA_MAX_REACTANCE_OHM = 200;

const MIN_TOUCH_TARGET_PX = 44;

// Parametri di riferimento medi per adulti attivi (Piccoli et al.)
const PICCOLI_REF_RH_MEAN = 295;
const PICCOLI_REF_RH_SD = 40;
const PICCOLI_REF_XCH_MEAN = 36;
const PICCOLI_REF_XCH_SD = 6;

export interface JacksonPollockResult {
  readonly protocol: SkinfoldAssessment['protocol'];
  readonly bodyDensity: number;
  readonly bodyFatPct: number;
  readonly fatMassKg: number;
  readonly fatFreeMassKg: number;
  readonly ffmi: number;
}

/**
 * Calcola densità corporea (Jackson-Pollock 3/7 pliche), % massa grassa (Siri con clamp [2%, 70%]),
 * massa grassa, massa magra (FFM) e FFMI.
 */
export function calculateJacksonPollockBodyComp(params: {
  readonly skinfold: SkinfoldAssessment;
  readonly ageYears: number;
  readonly weightKg: number;
  readonly heightCm: number;
}): JacksonPollockResult {
  const { skinfold, ageYears, weightKg, heightCm } = params;
  if (!Number.isFinite(ageYears) || ageYears <= 0) {
    throw new Error("L'età deve essere maggiore di 0 anni.");
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(heightCm) || heightCm <= 0) {
    throw new Error('Peso e altezza devono essere maggiori di zero.');
  }

  let bodyDensity: number;
  if (skinfold.protocol === 'jp3_male') {
    const sum = skinfold.chestMm + skinfold.abdomenMm + skinfold.thighMm;
    bodyDensity = 1.10938 - 0.0008267 * sum + 0.0000016 * sum * sum - 0.0002574 * ageYears;
  } else if (skinfold.protocol === 'jp3_female') {
    const sum = skinfold.tricepsMm + skinfold.suprailiacMm + skinfold.thighMm;
    bodyDensity = 1.0994921 - 0.0009929 * sum + 0.0000023 * sum * sum - 0.0001392 * ageYears;
  } else {
    const sum =
      skinfold.chestMm +
      skinfold.midaxillaryMm +
      skinfold.tricepsMm +
      skinfold.subscapularMm +
      skinfold.abdomenMm +
      skinfold.suprailiacMm +
      skinfold.thighMm;
    bodyDensity =
      skinfold.sex === 'male'
        ? 1.112 - 0.00043499 * sum + 0.00000055 * sum * sum - 0.00028826 * ageYears
        : 1.097 - 0.00046971 * sum + 0.00000056 * sum * sum - 0.00012828 * ageYears;
  }

  const rawFatPct = 495 / Math.max(0.5, bodyDensity) - 450;
  const clampedFatPct = Math.max(
    SIRI_MIN_BODY_FAT_PCT,
    Math.min(SIRI_MAX_BODY_FAT_PCT, Math.round(rawFatPct * 10) / 10)
  );
  const fatMassKg = Math.round(((weightKg * clampedFatPct) / 100) * 10) / 10;
  const fatFreeMassKg = Math.round((weightKg - fatMassKg) * 10) / 10;
  const heightM = heightCm / 100;
  const ffmi = Math.round((fatFreeMassKg / (heightM * heightM)) * 10) / 10;

  return {
    protocol: skinfold.protocol,
    bodyDensity: Math.round(bodyDensity * 10000) / 10000,
    bodyFatPct: clampedFatPct,
    fatMassKg,
    fatFreeMassKg,
    ffmi,
  };
}

/**
 * Calcola le metriche BIVA (Piccoli et al.) con controllo rigoroso [200, 1200] Ohm
 * e angolo di fase tramite `Math.atan2(xc, r)`.
 */
export function calculatePiccoliBiva(params: {
  readonly resistanceOhms: number;
  readonly reactanceOhms: number;
  readonly heightCm: number;
}): BiaVectorMetrics {
  const { resistanceOhms: r, reactanceOhms: xc, heightCm } = params;
  if (!Number.isFinite(r) || r < BIVA_MIN_RESISTANCE_OHM || r > BIVA_MAX_RESISTANCE_OHM) {
    throw new Error(
      `La resistenza R deve essere compresa tra ${BIVA_MIN_RESISTANCE_OHM} e ${BIVA_MAX_RESISTANCE_OHM} Ohm.`
    );
  }
  if (!Number.isFinite(xc) || xc < BIVA_MIN_REACTANCE_OHM || xc > BIVA_MAX_REACTANCE_OHM) {
    throw new Error(
      `La reattanza Xc deve essere compresa tra ${BIVA_MIN_REACTANCE_OHM} e ${BIVA_MAX_REACTANCE_OHM} Ohm.`
    );
  }
  if (!Number.isFinite(heightCm) || heightCm <= 0) {
    throw new Error("L'altezza deve essere maggiore di 0 cm.");
  }

  const heightM = heightCm / 100;
  const rOverH = r / heightM;
  const xcOverH = xc / heightM;
  const zOverH = Math.hypot(rOverH, xcOverH);
  const phaseAngleDeg = (Math.atan2(xc, r) * 180) / Math.PI;

  const zR = (rOverH - PICCOLI_REF_RH_MEAN) / PICCOLI_REF_RH_SD;
  const zXc = (xcOverH - PICCOLI_REF_XCH_MEAN) / PICCOLI_REF_XCH_SD;
  const mahalanobisDist = Math.hypot(zR, zXc);

  const toleranceEllipse: ToleranceEllipsePercentile =
    mahalanobisDist <= 1.18
      ? 'percentile_50'
      : mahalanobisDist <= 1.66
        ? 'percentile_75'
        : mahalanobisDist <= 2.45
          ? 'percentile_95'
          : 'outside_95';

  const hydrationStatus: BivaHydrationStatus =
    zR < -1.0 ? 'hyperhydrated' : zR > 1.0 ? 'dehydrated' : 'euhydrated';

  const cellIntegrityStatus: BivaCellIntegrityStatus =
    phaseAngleDeg >= 7.0
      ? 'high_athletic_cell_mass'
      : phaseAngleDeg < 5.5
        ? 'depleted_cell_mass'
        : 'normal_cell_mass';

  return {
    resistanceOhms: Math.round(r * 10) / 10,
    reactanceOhms: Math.round(xc * 10) / 10,
    heightNormalizedResistanceOhmsPerMeter: Math.round(rOverH * 10) / 10,
    heightNormalizedReactanceOhmsPerMeter: Math.round(xcOverH * 10) / 10,
    phaseAngleDegrees: asDegrees(Math.round(phaseAngleDeg * 100) / 100),
    impedanceVectorLengthOhmsPerMeter: Math.round(zOverH * 10) / 10,
    hydrationStatus,
    cellIntegrityStatus,
    toleranceEllipse,
  };
}

const HYDRATION_LABELS: Readonly<Record<BivaHydrationStatus, string>> = Object.freeze({
  dehydrated: 'Disidratazione relativa',
  euhydrated: 'Normoidratazione',
  hyperhydrated: 'Iperidratazione relativa',
});

const CELL_LABELS: Readonly<Record<BivaCellIntegrityStatus, string>> = Object.freeze({
  depleted_cell_mass: 'Integrità cellulare ridotta',
  normal_cell_mass: 'Massa cellulare nella norma',
  high_athletic_cell_mass: 'Profilo atletico elevato',
});

const ELLIPSE_LABELS: Readonly<Record<ToleranceEllipsePercentile, string>> = Object.freeze({
  percentile_50: 'Entro ellisse 50%',
  percentile_75: 'Entro ellisse 75%',
  percentile_95: 'Entro ellisse 95%',
  outside_95: 'Fuori ellisse 95%',
});

/**
 * Vista interattiva per plicometria Jackson-Pollock (3/7 pliche) e BIVA Piccoli R-Xc.
 */
export const BodyCompositionBiaView: React.FC = () => {
  const [protocol, setProtocol] = useState<'jp3_male' | 'jp3_female' | 'jp7'>('jp3_male');
  const [jpSex, setJpSex] = useState<BiologicalSex>('male');
  const [ageYears, setAgeYears] = useState<string>('28');
  const [weightKg, setWeightKg] = useState<string>('76');
  const [heightCm, setHeightCm] = useState<string>('180');
  const [chest, setChest] = useState<string>('10');
  const [abdomen, setAbdomen] = useState<string>('16');
  const [thigh, setThigh] = useState<string>('14');
  const [triceps, setTriceps] = useState<string>('12');
  const [suprailiac, setSuprailiac] = useState<string>('14');
  const [midaxillary, setMidaxillary] = useState<string>('11');
  const [subscapular, setSubscapular] = useState<string>('12');
  const [jpResult, setJpResult] = useState<JacksonPollockResult | null>(null);
  const [jpError, setJpError] = useState<string | null>(null);

  const [rOhm, setROhm] = useState<string>('520');
  const [xcOhm, setXcOhm] = useState<string>('64');
  const [bivaResult, setBivaResult] = useState<BiaVectorMetrics | null>(null);
  const [bivaError, setBivaError] = useState<string | null>(null);

  const handleComputeJp = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      try {
        const skinfold: SkinfoldAssessment =
          protocol === 'jp3_male'
            ? {
                protocol: 'jp3_male',
                chestMm: Number(chest),
                abdomenMm: Number(abdomen),
                thighMm: Number(thigh),
              }
            : protocol === 'jp3_female'
              ? {
                  protocol: 'jp3_female',
                  tricepsMm: Number(triceps),
                  suprailiacMm: Number(suprailiac),
                  thighMm: Number(thigh),
                }
              : {
                  protocol: 'jp7',
                  sex: jpSex,
                  chestMm: Number(chest),
                  midaxillaryMm: Number(midaxillary),
                  tricepsMm: Number(triceps),
                  subscapularMm: Number(subscapular),
                  abdomenMm: Number(abdomen),
                  suprailiacMm: Number(suprailiac),
                  thighMm: Number(thigh),
                };

        const res = calculateJacksonPollockBodyComp({
          skinfold,
          ageYears: Number(ageYears),
          weightKg: asKilograms(Number(weightKg)),
          heightCm: Number(heightCm),
        });
        setJpResult(res);
        setJpError(null);
      } catch (error: unknown) {
        setJpResult(null);
        setJpError(error instanceof Error ? error.message : 'Valori plicometrici non validi.');
      }
    },
    [abdomen, ageYears, chest, heightCm, jpSex, midaxillary, protocol, subscapular, suprailiac, thigh, triceps, weightKg]
  );

  const handleComputeBiva = useCallback(
    (event: React.FormEvent<HTMLFormElement>): void => {
      event.preventDefault();
      try {
        const res = calculatePiccoliBiva({
          resistanceOhms: Number(rOhm),
          reactanceOhms: Number(xcOhm),
          heightCm: Number(heightCm),
        });
        setBivaResult(res);
        setBivaError(null);
      } catch (error: unknown) {
        setBivaResult(null);
        setBivaError(error instanceof Error ? error.message : 'Valori BIA non validi.');
      }
    },
    [heightCm, rOhm, xcOhm]
  );

  const fieldStyle: React.CSSProperties = {
    minHeight: `${MIN_TOUCH_TARGET_PX}px`,
    padding: '0 0.6rem',
    borderRadius: '0.45rem',
    border: '1px solid #334155',
    background: '#080c16',
    color: '#f1f5f9',
    fontSize: '0.84rem',
    boxSizing: 'border-box',
  };

  // Coordinate punto vettoriale nel piano SVG R/H vs Xc/H
  const svgW = 340;
  const svgH = 220;
  const cx = svgW / 2;
  const cy = svgH / 2;
  const pointX = bivaResult
    ? Math.max(20, Math.min(svgW - 20, cx + ((bivaResult.heightNormalizedResistanceOhmsPerMeter - PICCOLI_REF_RH_MEAN) / PICCOLI_REF_RH_SD) * 38))
    : cx;
  const pointY = bivaResult
    ? Math.max(20, Math.min(svgH - 20, cy - ((bivaResult.heightNormalizedReactanceOhmsPerMeter - PICCOLI_REF_XCH_MEAN) / PICCOLI_REF_XCH_SD) * 28))
    : cy;

  return (
    <FeatureGate
      requiredTier="tier2"
      title="Composizione corporea: Jackson-Pollock e BIVA"
      description="Plicometria 3 e 7 pliche con equazione di Siri e grafico vettoriale R-Xc secondo Piccoli et al."
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: '1.15rem' }}>
        {/* Card Plicometria Jackson-Pollock */}
        <section
          aria-label="Plicometria Jackson-Pollock"
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.75rem',
            padding: '1.1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
            Plicometria Jackson-Pollock (3 e 7 pliche)
          </h3>

          <form onSubmit={handleComputeJp} style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '0.5rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                <span>Protocollo</span>
                <select value={protocol} onChange={(e) => setProtocol(e.target.value as 'jp3_male' | 'jp3_female' | 'jp7')} style={fieldStyle}>
                  <option value="jp3_male">JP3 Maschio</option>
                  <option value="jp3_female">JP3 Femmina</option>
                  <option value="jp7">JP7 (7 pliche)</option>
                </select>
              </label>
              {protocol === 'jp7' && (
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                  <span>Sesso</span>
                  <select value={jpSex} onChange={(e) => setJpSex(e.target.value as BiologicalSex)} style={fieldStyle}>
                    <option value="male">Maschio</option>
                    <option value="female">Femmina</option>
                  </select>
                </label>
              )}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                <span>Età</span>
                <input type="number" value={ageYears} onChange={(e) => setAgeYears(e.target.value)} style={fieldStyle} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                <span>Peso (kg)</span>
                <input type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} style={fieldStyle} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                <span>Altezza (cm)</span>
                <input type="number" step="0.5" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} style={fieldStyle} />
              </label>
              {(protocol === 'jp3_male' || protocol === 'jp7') && (
                <>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                    <span>Petto (mm)</span>
                    <input type="number" step="0.5" value={chest} onChange={(e) => setChest(e.target.value)} style={fieldStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                    <span>Addome (mm)</span>
                    <input type="number" step="0.5" value={abdomen} onChange={(e) => setAbdomen(e.target.value)} style={fieldStyle} />
                  </label>
                </>
              )}
              {(protocol === 'jp3_female' || protocol === 'jp7') && (
                <>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                    <span>Tricipite (mm)</span>
                    <input type="number" step="0.5" value={triceps} onChange={(e) => setTriceps(e.target.value)} style={fieldStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                    <span>Sovrailiaca (mm)</span>
                    <input type="number" step="0.5" value={suprailiac} onChange={(e) => setSuprailiac(e.target.value)} style={fieldStyle} />
                  </label>
                </>
              )}
              {protocol === 'jp7' && (
                <>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                    <span>Ascellare (mm)</span>
                    <input type="number" step="0.5" value={midaxillary} onChange={(e) => setMidaxillary(e.target.value)} style={fieldStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                    <span>Sottoscapolare (mm)</span>
                    <input type="number" step="0.5" value={subscapular} onChange={(e) => setSubscapular(e.target.value)} style={fieldStyle} />
                  </label>
                </>
              )}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
                <span>Coscia (mm)</span>
                <input type="number" step="0.5" value={thigh} onChange={(e) => setThigh(e.target.value)} style={fieldStyle} />
              </label>
            </div>

            {jpError && <div role="alert" style={{ color: '#fda4af', fontSize: '0.78rem' }}>{jpError}</div>}

            <button
              type="submit"
              style={{
                alignSelf: 'flex-start',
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
              Calcola composizione
            </button>
          </form>

          {jpResult && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.55rem', fontSize: '0.8rem' }}>
              <div style={{ background: '#080c16', padding: '0.65rem', borderRadius: '0.45rem', border: '1px solid #1f293d' }}>
                <span style={{ color: '#94a3b8' }}>Massa grassa (Siri)</span>
                <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#38bdf8' }}>{jpResult.bodyFatPct}% ({jpResult.fatMassKg} kg)</div>
              </div>
              <div style={{ background: '#080c16', padding: '0.65rem', borderRadius: '0.45rem', border: '1px solid #1f293d' }}>
                <span style={{ color: '#94a3b8' }}>Massa magra (FFM)</span>
                <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#6ee7b7' }}>{jpResult.fatFreeMassKg} kg · FFMI {jpResult.ffmi}</div>
              </div>
            </div>
          )}
        </section>

        {/* Card BIVA Vettoriale (Piccoli et al.) */}
        <section
          aria-label="Bioimpedenziometria vettoriale BIVA"
          style={{
            background: '#111827',
            border: '1px solid #1f293d',
            borderRadius: '0.75rem',
            padding: '1.1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
            BIVA vettoriale (grafico R-Xc)
          </h3>

          <form onSubmit={handleComputeBiva} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1', width: '115px' }}>
              <span>R (Ohm)</span>
              <input type="number" value={rOhm} onChange={(e) => setROhm(e.target.value)} style={fieldStyle} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#cbd5e1', width: '115px' }}>
              <span>Xc (Ohm)</span>
              <input type="number" value={xcOhm} onChange={(e) => setXcOhm(e.target.value)} style={fieldStyle} />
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
              Analizza vettore
            </button>
          </form>

          {bivaError && <div role="alert" style={{ color: '#fda4af', fontSize: '0.78rem' }}>{bivaError}</div>}

          <div style={{ background: '#080c16', border: '1px solid #1f293d', borderRadius: '0.55rem', padding: '0.6rem' }}>
            <svg
              role="img"
              aria-label="Piano vettoriale BIVA R-Xc con ellissi di tolleranza 50, 75 e 95 percento"
              viewBox={`0 0 ${svgW} ${svgH}`}
              style={{ width: '100%', height: 'auto', display: 'block' }}
            >
              <line x1={cx} y1={12} x2={cx} y2={svgH - 12} stroke="rgba(148,163,184,0.22)" />
              <line x1={12} y1={cy} x2={svgW - 12} y2={cy} stroke="rgba(148,163,184,0.22)" />
              <ellipse cx={cx} cy={cy} rx="115" ry="82" fill="none" stroke="rgba(245,158,11,0.4)" strokeDasharray="4 4" />
              <ellipse cx={cx} cy={cy} rx="78" ry="56" fill="none" stroke="rgba(56,189,248,0.48)" />
              <ellipse cx={cx} cy={cy} rx="48" ry="34" fill="rgba(16,185,129,0.08)" stroke="rgba(16,185,129,0.6)" />
              {bivaResult && (
                <>
                  <line x1={cx} y1={cy} x2={pointX} y2={pointY} stroke="#38bdf8" strokeWidth="2" />
                  <circle cx={pointX} cy={pointY} r="5" fill="#38bdf8" />
                </>
              )}
              <text x="16" y={svgH - 16} fill="#94a3b8" fontSize="10">R/H (Ohm/m)</text>
              <text x={svgW - 65} y="22" fill="#94a3b8" fontSize="10">Xc/H</text>
            </svg>
          </div>

          {bivaResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', color: '#e2e8f0' }}>
              <span>
                <strong>Angolo di fase:</strong> {bivaResult.phaseAngleDegrees}° · <strong>R/H:</strong> {bivaResult.heightNormalizedResistanceOhmsPerMeter} Ohm/m · <strong>Xc/H:</strong> {bivaResult.heightNormalizedReactanceOhmsPerMeter} Ohm/m
              </span>
              <span style={{ color: '#6ee7b7' }}>
                {HYDRATION_LABELS[bivaResult.hydrationStatus]} · {CELL_LABELS[bivaResult.cellIntegrityStatus]} · {ELLIPSE_LABELS[bivaResult.toleranceEllipse]}
              </span>
            </div>
          )}
        </section>
      </div>
    </FeatureGate>
  );
};
