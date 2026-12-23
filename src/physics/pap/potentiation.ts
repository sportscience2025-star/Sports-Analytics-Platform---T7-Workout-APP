/**
 * Scopo: Valutazione risposta PAP, metrologia salti MDC 95%, scomposizione RSI, dinamica intra-serie e profilazione neuromuscolare.
 * Usato da: src/physics/pap-stats-engine.ts, src/hooks/usePAPAnalysis.ts, src/services/api/local-simulation-adapter.ts.
 * Dipende da: src/types/pap.ts, src/physics/pap/constants.ts, src/physics/pap/inferentialStats.ts.
 */

import type {
  IntraSetDynamicsResult,
  NeuromuscularProfileResult,
  PearsonCorrelationResult,
  PotentiationClassification,
  PotentiationResponse,
  PowerVsRsiMatrixResult,
  RSIDecomposition,
  SingleJumpEvaluation
} from '../../types/pap';
import {
  ARMS_TRANSFER_EXCELLENT_CM,
  ARMS_TRANSFER_GOOD_CM,
  CONCENTRIC_DEFICIT_SJ_CUTOFF_CM,
  COUPLING_PUSH_R_THRESHOLD,
  CV_DISPERSIVE_LIMIT_PERCENT,
  DEFAULT_REFERENCE_BODY_MASS_KG,
  EUR_BALANCED_LOW_THRESHOLD,
  EUR_HIGH_ELASTIC_THRESHOLD,
  FATIGUE_DECAY_SLOPE_MAX,
  HEAVY_BODY_MASS_CUTOFF_KG,
  HIGH_POWER_WKG_THRESHOLD,
  LATE_ACTIVATION_P_LIMIT,
  LATE_ACTIVATION_SLOPE_MIN,
  LOW_POWER_WKG_THRESHOLD,
  LOW_RSI_THRESHOLD,
  MDC_ABK_PERCENT,
  MDC_CMJ_PERCENT,
  MDC_SJ_PERCENT,
  MIN_PEARSON_SAMPLES,
  POTENTIATION_THRESHOLD_PERCENT,
  RSI_DECOMP_COMBINED_DELTA_RSI_LIMIT_PCT,
  RSI_DECOMP_CONTRACTILE_DELTA_H_MAX_PCT,
  RSI_DECOMP_CONTRACTILE_DELTA_TC_TOLERANCE_PCT,
  RSI_DECOMP_IMPULSE_DELTA_RSI_MIN_PCT,
  RSI_DECOMP_IMPULSE_DELTA_TC_MAX_PCT,
  RSI_DECOMP_PERCENT_SCALE,
  RSI_DECOMP_PUSH_COMPENSATION_DELTA_H_MIN_PCT,
  RSI_DECOMP_PUSH_COMPENSATION_DELTA_TC_MIN_PCT,
  RSI_DECOMP_ROUND_DECIMALS,
  RSI_DECOMP_STIFFNESS_DELTA_RSI_MAX_PCT,
  RSI_DECOMP_STIFFNESS_DELTA_TC_MIN_PCT,
  SAYERS_SJ_CONSTANT,
  SAYERS_SJ_HEIGHT_COEFF,
  SAYERS_SJ_MASS_COEFF,
  SIGNIFICANCE_ALPHA,
  VARIANCE_EPSILON
} from './constants';
import {
  calculateCV,
  calculateCohensD,
  calculatePearsonCorrelation,
  linearRegression
} from './inferentialStats';

const PERCENT_SCALE = 100.0;

/**
 * Calcola la percentuale di variazione di potenziamento: ((post - baseline) / baseline) * 100.
 *
 * @param baseline - Prestazione al baseline (pre-stimolo).
 * @param post - Prestazione dopo stimolo condizionante (post-stimolo).
 * @returns Percentuale di variazione (positiva per incremento, negativa per decremento).
 */
export function calculatePotentiationPercent(baseline: number, post: number): number {
  if (
    typeof baseline !== 'number' ||
    !Number.isFinite(baseline) ||
    baseline <= 0 ||
    typeof post !== 'number' ||
    !Number.isFinite(post)
  ) {
    return 0;
  }
  return parseFloat((((post - baseline) / baseline) * PERCENT_SCALE).toFixed(2));
}

/**
 * Classifica la risposta al protocollo PAP secondo soglie di variazione percentuale.
 *
 * @param deltaPercent - Variazione percentuale ((post - baseline) / baseline) * 100.
 * @param thresholdPercent - Soglia di significatività biologica (default 2.5%).
 * @returns Classificazione PotentiationClassification.
 */
export function classifyPotentiationResponse(
  deltaPercent: number,
  thresholdPercent: number = POTENTIATION_THRESHOLD_PERCENT
): PotentiationClassification {
  if (!Number.isFinite(deltaPercent) || !Number.isFinite(thresholdPercent)) {
    return 'Non-Responder';
  }
  if (deltaPercent >= thresholdPercent) {
    return 'Responder';
  }
  if (deltaPercent <= -thresholdPercent) {
    return 'Negative Responder';
  }
  return 'Non-Responder';
}

/**
 * Opzioni per il calcolo della risposta al potenziamento.
 */
export interface PotentiationOptions {
  thresholdPercent?: number;
  pooledSD?: number;
}

/**
 * Calcola l'oggetto completo di risposta PAP con classificazione ed effect size.
 *
 * @param baseline - Prestazione baseline.
 * @param post - Prestazione post.
 * @param options - Configurazione opzionale (thresholdPercent, pooledSD).
 * @returns Risultato completo PotentiationResponse.
 */
export function calculatePotentiationResponse(
  baseline: number,
  post: number,
  options: PotentiationOptions = {}
): PotentiationResponse {
  const safeBaseline = typeof baseline === 'number' && Number.isFinite(baseline) ? baseline : 0;
  const safePost = typeof post === 'number' && Number.isFinite(post) ? post : 0;
  const threshold =
    options.thresholdPercent !== undefined && Number.isFinite(options.thresholdPercent)
      ? options.thresholdPercent
      : POTENTIATION_THRESHOLD_PERCENT;
  const deltaAbsolute = parseFloat((safePost - safeBaseline).toFixed(2));
  const deltaPercent = calculatePotentiationPercent(safeBaseline, safePost);
  const classification = classifyPotentiationResponse(deltaPercent, threshold);
  const isResponder = classification === 'Responder';

  let cohenD: number | undefined;
  let effectSize: string | undefined;

  if (
    options.pooledSD !== undefined &&
    Number.isFinite(options.pooledSD) &&
    options.pooledSD > VARIANCE_EPSILON
  ) {
    const cd = calculateCohensD(safeBaseline, safePost, options.pooledSD);
    cohenD = cd.d;
    effectSize = cd.label;
  }

  return {
    baseline: safeBaseline,
    post: safePost,
    deltaAbsolute,
    deltaPercent,
    classification,
    isResponder,
    cohenD,
    effectSize
  };
}

/**
 * Valuta la variazione di un singolo salto confrontandola con la soglia MDC al 95% di letteratura.
 *
 * @param testType - Tipologia di salto ('SJ' | 'CMJ' | 'ABK').
 * @param preHeight - Altezza salto PRE in cm.
 * @param postHeight - Altezza salto POST in cm.
 * @returns Oggetto SingleJumpEvaluation tipizzato.
 */
export function evaluateSingleJumpMDC(
  testType: 'SJ' | 'CMJ' | 'ABK' | string,
  preHeight: number,
  postHeight: number
): SingleJumpEvaluation {
  let mdcThreshold = MDC_SJ_PERCENT;
  const typeUpper = String(testType || 'SJ').trim().toUpperCase();

  let jumpType: 'SJ' | 'CMJ' | 'ABK' = 'SJ';
  if (typeUpper.includes('CMJ')) {
    mdcThreshold = MDC_CMJ_PERCENT;
    jumpType = 'CMJ';
  } else if (typeUpper.includes('ABK') || typeUpper.includes('ABALAKOV')) {
    mdcThreshold = MDC_ABK_PERCENT;
    jumpType = 'ABK';
  }

  if (
    typeof preHeight !== 'number' ||
    !Number.isFinite(preHeight) ||
    preHeight <= 0 ||
    typeof postHeight !== 'number' ||
    !Number.isFinite(postHeight) ||
    postHeight <= 0
  ) {
    return {
      jumpType,
      preHeightCm: typeof preHeight === 'number' && Number.isFinite(preHeight) && preHeight > 0 ? preHeight : 0,
      postHeightCm: typeof postHeight === 'number' && Number.isFinite(postHeight) && postHeight > 0 ? postHeight : 0,
      deltaPercent: 0,
      mdcPercent: mdcThreshold,
      isRealChange: false,
      classification: 'Invariato (Rumore di Misura)'
    };
  }

  const deltaCm = postHeight - preHeight;
  const deltaPercent = (deltaCm / preHeight) * PERCENT_SCALE;
  const isRealChange = Math.abs(deltaPercent) >= mdcThreshold;

  let classification: 'Potenziamento Reale' | 'Fatica Reale' | 'Invariato (Rumore di Misura)' =
    'Invariato (Rumore di Misura)';
  if (isRealChange) {
    classification = deltaPercent > 0 ? 'Potenziamento Reale' : 'Fatica Reale';
  }

  return {
    jumpType,
    preHeightCm: parseFloat(preHeight.toFixed(2)),
    postHeightCm: parseFloat(postHeight.toFixed(2)),
    deltaPercent: parseFloat(deltaPercent.toFixed(2)),
    mdcPercent: mdcThreshold,
    isRealChange,
    classification
  };
}

/**
 * Scomposizione biomeccanica dei determinanti dell'RSI (Delta RSI = f(Delta TC, Delta H)).
 *
 * @param rsiPre - RSI medio PRE.
 * @param rsiPost - RSI medio POST.
 * @param tcPreSec - Tempo di contatto PRE (secondi).
 * @param tcPostSec - Tempo di contatto POST (secondi).
 * @param hPreCm - Altezza media PRE (cm).
 * @param hPostCm - Altezza media POST (cm).
 * @returns Oggetto conforme all'interfaccia RSIDecomposition.
 */
export function decomposeRSI(
  rsiPre: number,
  rsiPost: number,
  tcPreSec: number,
  tcPostSec: number,
  hPreCm: number,
  hPostCm: number
): RSIDecomposition {
  const validRsi = Number.isFinite(rsiPre) && rsiPre > 0 && Number.isFinite(rsiPost) && rsiPost >= 0;
  const validTc = Number.isFinite(tcPreSec) && tcPreSec > 0 && Number.isFinite(tcPostSec) && tcPostSec >= 0;
  const validH = Number.isFinite(hPreCm) && hPreCm > 0 && Number.isFinite(hPostCm) && hPostCm >= 0;

  const deltaRsiPercent = validRsi ? ((rsiPost - rsiPre) / rsiPre) * RSI_DECOMP_PERCENT_SCALE : 0;
  const deltaTcPercent = validTc ? ((tcPostSec - tcPreSec) / tcPreSec) * RSI_DECOMP_PERCENT_SCALE : 0;
  const deltaHPercent = validH ? ((hPostCm - hPreCm) / hPreCm) * RSI_DECOMP_PERCENT_SCALE : 0;

  let mechanism:
    | "Potenziamento d'impulso"
    | 'Fatica da stiffness'
    | 'Fatica contrattile'
    | 'Fatica combinata / mista'
    | 'Compensazione di spinta'
    | 'Stabile' = 'Stabile';
  let interpretation = 'Variazione nei limiti della variabilità fisiologica.';

  if (
    deltaRsiPercent >= RSI_DECOMP_IMPULSE_DELTA_RSI_MIN_PCT &&
    deltaHPercent > 0 &&
    deltaTcPercent <= RSI_DECOMP_IMPULSE_DELTA_TC_MAX_PCT
  ) {
    mechanism = "Potenziamento d'impulso";
    interpretation =
      "Potenziamento d'impulso: la rigidità tendinea è preservata o incrementata (TC stabile o ridotto) con netto guadagno di altezza.";
  } else if (
    deltaTcPercent > RSI_DECOMP_STIFFNESS_DELTA_TC_MIN_PCT &&
    deltaRsiPercent <= RSI_DECOMP_STIFFNESS_DELTA_RSI_MAX_PCT
  ) {
    mechanism = 'Fatica da stiffness';
    interpretation =
      "Fatica da stiffness: cedimento elastico del complesso muscolo-tendineo della caviglia con allungamento dell'ammortizzazione a terra.";
  } else if (
    deltaHPercent <= RSI_DECOMP_CONTRACTILE_DELTA_H_MAX_PCT &&
    Math.abs(deltaTcPercent) <= RSI_DECOMP_CONTRACTILE_DELTA_TC_TOLERANCE_PCT
  ) {
    mechanism = 'Fatica contrattile';
    interpretation =
      'Fatica contrattile periferica: crollo della capacità di spinta verticale in salita a parità di tempo di contatto a terra.';
  } else if (
    deltaRsiPercent < RSI_DECOMP_COMBINED_DELTA_RSI_LIMIT_PCT &&
    deltaHPercent < 0 &&
    deltaTcPercent > 0
  ) {
    mechanism = 'Fatica combinata / mista';
    interpretation =
      'Fatica combinata: decadimento contemporaneo sia della rigidità reattiva a terra che della propulsione concentrica.';
  } else if (
    deltaHPercent > RSI_DECOMP_PUSH_COMPENSATION_DELTA_H_MIN_PCT &&
    deltaTcPercent > RSI_DECOMP_PUSH_COMPENSATION_DELTA_TC_MIN_PCT
  ) {
    mechanism = 'Compensazione di spinta';
    interpretation =
      "Compensazione per spinta concentrica: l'atleta baratta la reattività rapida allungando il tempo a terra per saltare più in alto.";
  }

  const stiffnessDeficitPct =
    deltaTcPercent > 0 ? parseFloat(deltaTcPercent.toFixed(RSI_DECOMP_ROUND_DECIMALS)) : 0;
  const contractileFatiguePct =
    deltaHPercent < 0 ? parseFloat(Math.abs(deltaHPercent).toFixed(RSI_DECOMP_ROUND_DECIMALS)) : 0;

  return {
    deltaRsiPct: parseFloat(deltaRsiPercent.toFixed(RSI_DECOMP_ROUND_DECIMALS)),
    deltaTcPct: parseFloat(deltaTcPercent.toFixed(RSI_DECOMP_ROUND_DECIMALS)),
    deltaHeightPct: parseFloat(deltaHPercent.toFixed(RSI_DECOMP_ROUND_DECIMALS)),
    mechanism,
    interpretation,
    stiffnessDeficitPct,
    contractileFatiguePct
  };
}

/**
 * Singolo rimbalzo nella serie di saltelli reattivi.
 */
export interface ReboundMeasure {
  rsi: number;
  tc: number;
  height: number;
}

/**
 * Analisi della dinamica intra-serie: costanza motoria (CV%), pendenza (slope)
 * e accoppiamento TC <-> Altezza (r di Pearson).
 *
 * @param rebounds - Vettore dei rimbalzi reattivi della serie.
 * @returns Risultato IntraSetDynamicsResult.
 */
export function analyzeIntraSetDynamics(rebounds: ReboundMeasure[]): IntraSetDynamicsResult {
  const validRebounds = Array.isArray(rebounds)
    ? rebounds.filter(
        (r) =>
          r !== null &&
          r !== undefined &&
          Number.isFinite(r.rsi) &&
          Number.isFinite(r.tc) &&
          Number.isFinite(r.height)
      )
    : [];

  if (validRebounds.length < MIN_PEARSON_SAMPLES) {
    return {
      cvRsi: 0,
      cvTc: 0,
      cvH: 0,
      slopeRsi: 0,
      pSlope: 1.0,
      pattern: 'NON_VALUTABILE',
      couplingR: 0,
      couplingP: 1.0,
      strategy: 'NEUTRA',
      reboundCount: validRebounds.length
    };
  }

  const rsiVals = validRebounds.map((r) => r.rsi);
  const tcVals = validRebounds.map((r) => r.tc);
  const hVals = validRebounds.map((r) => r.height);
  const indices = validRebounds.map((_, i) => i + 1);

  const statsRsi = calculateCV(rsiVals);
  const statsTc = calculateCV(tcVals);
  const statsH = calculateCV(hVals);

  const regRsi = linearRegression(indices, rsiVals);

  let pattern: 'METRONOMICO' | 'ACCENSIONE_TARDIVA' | 'DECADIMENTO_FATICA' | 'DISPERSIVO' | 'NON_VALUTABILE' =
    'METRONOMICO';
  if (regRsi.slope > LATE_ACTIVATION_SLOPE_MIN && regRsi.pValue < LATE_ACTIVATION_P_LIMIT) {
    pattern = 'ACCENSIONE_TARDIVA';
  } else if (regRsi.slope < FATIGUE_DECAY_SLOPE_MAX && regRsi.pValue < SIGNIFICANCE_ALPHA) {
    pattern = 'DECADIMENTO_FATICA';
  } else if (statsRsi.cvPercent > CV_DISPERSIVE_LIMIT_PERCENT) {
    pattern = 'DISPERSIVO';
  }

  const coupling = calculatePearsonCorrelation(tcVals, hVals);
  let strategy: 'ELASTICA_REATTIVA' | 'STRATEGIA_DI_SPINTA' | 'NEUTRA' = 'ELASTICA_REATTIVA';
  if (coupling.r >= COUPLING_PUSH_R_THRESHOLD && coupling.pValue < SIGNIFICANCE_ALPHA) {
    strategy = 'STRATEGIA_DI_SPINTA';
  }

  return {
    cvRsi: statsRsi.cvPercent,
    cvTc: statsTc.cvPercent,
    cvH: statsH.cvPercent,
    slopeRsi: regRsi.slope,
    pSlope: regRsi.pValue,
    pattern,
    couplingR: coupling.r,
    couplingP: coupling.pValue,
    strategy,
    reboundCount: validRebounds.length
  };
}

/**
 * Calcola il profilo neuromuscolare basale: EUR (CMJ/SJ), transfer braccia (ABK-CMJ)
 * e discrimina deficit concentrici mascherati.
 *
 * @param sjHeight - Altezza Squat Jump (cm).
 * @param cmjHeight - Altezza Countermovement Jump (cm).
 * @param abkHeight - Altezza Abalakov Jump (cm, facoltativo).
 * @returns Profilo NeuromuscularProfileResult.
 */
export function computeNeuromuscularProfile(
  sjHeight: number,
  cmjHeight: number,
  abkHeight?: number
): NeuromuscularProfileResult {
  if (
    typeof sjHeight !== 'number' ||
    !Number.isFinite(sjHeight) ||
    sjHeight <= 0 ||
    typeof cmjHeight !== 'number' ||
    !Number.isFinite(cmjHeight) ||
    cmjHeight <= 0
  ) {
    return {
      eurRatio: 0,
      eurPercent: 0,
      classification: 'NON_DETERMINATO',
      hasConcentricDeficit: false,
      armsContributionCm: 0,
      armsTransferQuality: 'NON_DETERMINATO'
    };
  }

  const eurRatio = cmjHeight / sjHeight;
  const eurPercent = ((cmjHeight - sjHeight) / sjHeight) * PERCENT_SCALE;

  let classification: 'ELASTICO_DIPENDENTE' | 'FORZA_DIPENDENTE' | 'MISTO_BILANCIATO' | 'NON_DETERMINATO' =
    'MISTO_BILANCIATO';
  if (eurRatio > EUR_HIGH_ELASTIC_THRESHOLD) {
    classification = 'ELASTICO_DIPENDENTE';
  } else if (eurRatio < EUR_BALANCED_LOW_THRESHOLD) {
    classification = 'FORZA_DIPENDENTE';
  }

  const hasConcentricDeficit =
    eurRatio > EUR_HIGH_ELASTIC_THRESHOLD && sjHeight < CONCENTRIC_DEFICIT_SJ_CUTOFF_CM;

  let armsContributionCm = 0;
  let armsTransferQuality: 'ECCELLENTE_COORDINATIVO' | 'BUONO' | 'RIDOTTO_LIMITATO' | 'INVARIATO' | 'NON_DETERMINATO' =
    'INVARIATO';
  if (typeof abkHeight === 'number' && Number.isFinite(abkHeight) && abkHeight > 0) {
    armsContributionCm = abkHeight - cmjHeight;
    if (armsContributionCm >= ARMS_TRANSFER_EXCELLENT_CM) {
      armsTransferQuality = 'ECCELLENTE_COORDINATIVO';
    } else if (armsContributionCm >= ARMS_TRANSFER_GOOD_CM) {
      armsTransferQuality = 'BUONO';
    } else {
      armsTransferQuality = 'RIDOTTO_LIMITATO';
    }
  }

  return {
    eurRatio: parseFloat(eurRatio.toFixed(3)),
    eurPercent: parseFloat(eurPercent.toFixed(1)),
    classification,
    hasConcentricDeficit,
    armsContributionCm: parseFloat(armsContributionCm.toFixed(2)),
    armsTransferQuality
  };
}

/**
 * Atleta per la matrice di correlazione massa vs reattività.
 */
export interface AthleteMassRsiInput {
  athlete?: string;
  bodyMassKg?: number;
  mass?: number | string;
  baselineRsi?: number;
  rsi?: number | string;
}

/**
 * Correlazione di Pearson tra massa corporea e reattività (RSI).
 *
 * @param athletesData - Array con massa e rsi degli atleti.
 * @returns Risultato di correlazione PearsonCorrelationResult.
 */
export function correlateBodyMassWithRsi(
  athletesData: AthleteMassRsiInput[]
): PearsonCorrelationResult {
  if (!Array.isArray(athletesData) || athletesData.length < MIN_PEARSON_SAMPLES) {
    return { r: 0, rSquared: 0, pValue: 1.0, tStat: 0, ci95: [0, 0], isSignificant: false, n: 0 };
  }

  const masses: number[] = [];
  const rsis: number[] = [];

  for (const a of athletesData) {
    const rawMass =
      typeof a.bodyMassKg === 'number'
        ? a.bodyMassKg
        : typeof a.mass === 'number'
          ? a.mass
          : typeof a.mass === 'string'
            ? parseFloat(a.mass)
            : 0;

    const rawRsi =
      typeof a.baselineRsi === 'number'
        ? a.baselineRsi
        : typeof a.rsi === 'number'
          ? a.rsi
          : typeof a.rsi === 'string'
            ? parseFloat(a.rsi)
            : 0;

    if (Number.isFinite(rawMass) && rawMass > 0 && Number.isFinite(rawRsi) && rawRsi > 0) {
      masses.push(rawMass);
      rsis.push(rawRsi);
    }
  }

  return calculatePearsonCorrelation(masses, rsis);
}

/**
 * Calcola la potenza relativa espressa nello Squat Jump (W/kg).
 * Se fornita potenza in Watt, la divide per il peso; altrimenti applica la formula di Sayers et al. (1999).
 *
 * @param jumpHeightCm - Altezza di salto in cm.
 * @param bodyMassKg - Massa corporea in kg.
 * @param peakPowerWatts - Potenza di picco opzionale in Watt.
 * @returns Potenza relativa in W/kg.
 */
export function computeRelativePowerWkg(
  jumpHeightCm: number,
  bodyMassKg: number,
  peakPowerWatts?: number | null
): number {
  if (typeof bodyMassKg !== 'number' || !Number.isFinite(bodyMassKg) || bodyMassKg <= 0) {
    return 0;
  }

  if (typeof peakPowerWatts === 'number' && Number.isFinite(peakPowerWatts) && peakPowerWatts > 0) {
    return parseFloat((peakPowerWatts / bodyMassKg).toFixed(2));
  }

  if (typeof jumpHeightCm !== 'number' || !Number.isFinite(jumpHeightCm) || jumpHeightCm <= 0) {
    return 0;
  }

  const estimatedWatts =
    SAYERS_SJ_HEIGHT_COEFF * jumpHeightCm +
    SAYERS_SJ_MASS_COEFF * bodyMassKg -
    SAYERS_SJ_CONSTANT;
  const validWatts = Math.max(0, estimatedWatts);
  return parseFloat((validWatts / bodyMassKg).toFixed(2));
}

/**
 * Analizza la matrice Efficienza Potenza (W/kg) vs RSI per discriminare deficit di RFD precoce.
 *
 * @param relativePowerWkg - Potenza relativa SJ (W/kg).
 * @param rsiMean - RSI medio.
 * @param rsiPeak - RSI di picco.
 * @param bodyMassKg - Massa corporea in kg.
 * @returns Risultato PowerVsRsiMatrixResult.
 */
export function evaluatePowerVsRsiMatrix(
  relativePowerWkg: number,
  rsiMean: number,
  rsiPeak: number,
  bodyMassKg: number
): PowerVsRsiMatrixResult {
  const pWkg =
    typeof relativePowerWkg === 'number' && Number.isFinite(relativePowerWkg) && relativePowerWkg > 0
      ? relativePowerWkg
      : 0;
  const meanRsi =
    typeof rsiMean === 'number' && Number.isFinite(rsiMean) && rsiMean > 0 ? rsiMean : 0;
  const peakRsi =
    typeof rsiPeak === 'number' && Number.isFinite(rsiPeak) && rsiPeak > 0 ? rsiPeak : meanRsi;
  const massKg =
    typeof bodyMassKg === 'number' && Number.isFinite(bodyMassKg) && bodyMassKg > 0
      ? bodyMassKg
      : DEFAULT_REFERENCE_BODY_MASS_KG;

  const efficiencyMean = pWkg > 0 ? meanRsi / pWkg : 0;
  const efficiencyPeak = pWkg > 0 ? peakRsi / pWkg : 0;

  let classification = 'EFFICIENZA_BILANCIATA';
  let rfdDeficitLevel = 'NESSUNO';
  let rationale = '';

  if (
    pWkg >= HIGH_POWER_WKG_THRESHOLD &&
    meanRsi < LOW_RSI_THRESHOLD &&
    massKg < HEAVY_BODY_MASS_CUTOFF_KG
  ) {
    classification = 'DEFICIT_RFD_PRECOCE';
    rfdDeficitLevel = 'MARCATO';
    rationale = `L'atleta esprime elevata potenza su archi temporali estesi (>300 ms, ${pWkg.toFixed(1)} W/kg), ma manifesta un deficit selettivo nello sviluppo rapido di forza nei primi 100 ms (RSI ${meanRsi.toFixed(2)}).`;
  } else if (massKg >= HEAVY_BODY_MASS_CUTOFF_KG && meanRsi < LOW_RSI_THRESHOLD) {
    classification = 'PENALITA_INERZIALE_MASSA';
    rfdDeficitLevel = 'MODERATO';
    rationale = `L'RSI moderato (${meanRsi.toFixed(2)}) è coerente con la taglia corporea elevata (${massKg} kg, correlazione inversa r = -0.77). Non costituisce deficit neuromuscolare rispetto ai pari peso.`;
  } else if (pWkg < LOW_POWER_WKG_THRESHOLD) {
    classification = 'DEFICIT_POTENZA_CONCENTRICA';
    rfdDeficitLevel = 'MODERATO';
    rationale = `Potenza relativa SJ sotto soglia (${pWkg.toFixed(1)} W/kg): il collo di bottiglia risiede nella forza concentrica propulsiva a monte e non nella reattività di caviglia.`;
  } else {
    classification = 'EFFICIENZA_BILANCIATA';
    rfdDeficitLevel = 'NESSUNO';
    rationale = `Rapporto armonico tra potenza propulsiva (${pWkg.toFixed(1)} W/kg) e reattività fast-SSC (RSI ${meanRsi.toFixed(2)}, picco ${peakRsi.toFixed(2)}).`;
  }

  return {
    efficiencyMean: parseFloat(efficiencyMean.toFixed(4)),
    efficiencyPeak: parseFloat(efficiencyPeak.toFixed(4)),
    relativePowerWkg: parseFloat(pWkg.toFixed(2)),
    classification,
    rfdDeficitLevel,
    rationale
  };
}
